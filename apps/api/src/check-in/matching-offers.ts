import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { transaction } from '../../../../packages/database/src/transaction.js';
import { checkInOpen, type EventRow } from './events.js';
import { databaseNow, type Database } from './http.js';
import { findMatchingCrew, loadMatchingTemplates, loadMatchingZones, type MatchingTemplate, type MatchingZone } from './matching-eligibility.js';
import { reconcileEventOffers } from './matching-responses.js';
import { hasCrewCapacity, matchingInterval } from './matching-timing.js';

async function selectTemplateCandidate(client: Database, eventId: string, now: Date, endsAt: Date, template: MatchingTemplate) {
  const interval = matchingInterval(now, template.durationMinutes, [endsAt]);
  if (!interval) return null;
  const roster = await findMatchingCrew(client, eventId, now, interval.endsAt);
  if (!roster) return null;
  const zones = await loadMatchingZones(client, eventId, now, interval.endsAt, template);
  const zone = await findZoneWithCapacity(client, eventId, interval, zones);
  return zone ? { crewId: roster.id, roster, zoneId: zone.id, interval, template } : null;
}

export async function findZoneWithCapacity(
  client: Database, eventId: string, interval: { startsAt: Date; endsAt: Date }, zones: MatchingZone[],
) {
  if (zones.length === 0) return undefined;
  type Reservation = { zoneId: string; startsAt: Date; endsAt: Date; seats: number };
  const { rows } = await client.query<Reservation>(
    `SELECT r.zone_id AS "zoneId", r.starts_at AS "startsAt", r.ends_at AS "endsAt", r.seats
     FROM foundation_app.matching_reservation r
     JOIN foundation_app.matching_offer o ON (o.event_id, o.id) = (r.event_id, r.offer_id)
     WHERE r.event_id = $1 AND r.zone_id = ANY($2::uuid[]) AND r.starts_at < $4 AND r.ends_at > $3
       AND (o.state IN ('CONFIRMED', 'IN_PROGRESS') OR (o.state = 'OFFERED' AND o.deadline > $3))`,
    [eventId, zones.map((zone) => zone.id), interval.startsAt, interval.endsAt],
  );
  const reservations = new Map<string, Reservation[]>();
  for (const reservation of rows) {
    const zoneReservations = reservations.get(reservation.zoneId) ?? [];
    zoneReservations.push(reservation);
    reservations.set(reservation.zoneId, zoneReservations);
  }
  return zones.find(({ id, capacity }) => hasCrewCapacity(interval, capacity, reservations.get(id) ?? []));
}

async function selectCandidate(client: Database, eventId: string, now: Date, endsAt: Date) {
  for (const template of await loadMatchingTemplates(client, eventId)) {
    const candidate = await selectTemplateCandidate(client, eventId, now, endsAt, template);
    if (candidate) return candidate;
  }
  return null;
}

export async function createMatchingOffer(database: Pool, eventId: string): Promise<string | null> {
  // No lock is needed for this hint. Recheck all eligibility and capacity after acquiring the event lock.
  const { rows: [hint] } = await database.query<Pick<EventRow, 'state' | 'starts_at' | 'ends_at'> & {
    now: Date; cleanup: boolean;
  }>(
    `SELECT e.state, e.starts_at, e.ends_at, statement_timestamp() AS now, EXISTS (
       SELECT 1 FROM foundation_app.matching_offer o
       WHERE o.event_id = e.id AND (
         (o.state = 'OFFERED' AND o.deadline <= statement_timestamp())
         OR (o.state = 'CONFIRMED' AND o.arrival_deadline <= statement_timestamp())
         OR (o.state = 'IN_PROGRESS' AND o.finish_deadline <= statement_timestamp())
       )
     ) OR EXISTS (
       SELECT 1 FROM foundation_app.matching_hold h
       JOIN foundation_app.matching_offer o ON (o.event_id, o.id) = (h.event_id, h.offer_id)
       JOIN foundation_app.matching_reservation r ON (r.event_id, r.offer_id) = (o.event_id, o.id)
       WHERE h.event_id = e.id AND o.state = 'CONFIRMED' AND o.confirmed_at IS NULL AND r.ends_at <= statement_timestamp()
     ) AS cleanup
     FROM foundation_app.event e WHERE e.id = $1`, [eventId],
  );
  if (!hint || (!hint.cleanup && (!checkInOpen(hint, hint.now) ||
      !await selectCandidate(database, eventId, hint.now, hint.ends_at)))) return null;

  return transaction(database, async (client) => {
    const { rows: [event] } = await client.query<EventRow>(
      'SELECT * FROM foundation_app.event WHERE id = $1 FOR UPDATE SKIP LOCKED', [eventId],
    );
    // The next sweep retries work if a guest or organizer already holds this lock.
    if (!event) return null;
    const now = await databaseNow(client);
    await reconcileEventOffers(client, eventId, now);
    await client.query(
      `DELETE FROM foundation_app.matching_hold h USING foundation_app.matching_offer o, foundation_app.matching_reservation r
       WHERE (h.event_id, h.offer_id) = (o.event_id, o.id) AND (r.event_id, r.offer_id) = (o.event_id, o.id)
         AND o.event_id = $1 AND o.state = 'CONFIRMED' AND o.confirmed_at IS NULL AND r.ends_at <= $2`, [eventId, now],
    );
    if (!checkInOpen(event, now)) return null;
    const candidate = await selectCandidate(client, eventId, now, event.ends_at);
    if (!candidate) return null;
    const { crewId, roster, zoneId, interval, template } = candidate;

    const id = randomUUID();
    await client.query(
      `INSERT INTO foundation_app.matching_offer
         (event_id, id, crew_id, crew_version, template_code, template_version, created_at, deadline)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [eventId, id, crewId, roster.version, template.code, template.version, now, interval.deadline],
    );
    await client.query(
      `INSERT INTO foundation_app.matching_invitation (event_id, offer_id, attendance_id)
       SELECT $1, $2, unnest($3::uuid[])`,
      [eventId, id, roster.attendanceIds],
    );
    await client.query(
      `INSERT INTO foundation_app.matching_hold (event_id, offer_id, attendance_id)
       SELECT $1, $2, unnest($3::uuid[])`,
      [eventId, id, roster.attendanceIds],
    );
    await client.query(
      `INSERT INTO foundation_app.matching_reservation
         (event_id, offer_id, zone_id, starts_at, ends_at, seats)
       VALUES ($1, $2, $3, $4, $5, 2)`,
      [eventId, id, zoneId, interval.startsAt, interval.endsAt],
    );
    await client.query(
      'INSERT INTO foundation_app.matching_outbox (event_id, offer_id, revision) VALUES ($1, $2, 1)',
      [eventId, id],
    );
    return id;
  });
}
