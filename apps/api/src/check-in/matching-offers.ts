import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { transaction } from '../../../../packages/database/src/transaction.js';
import { checkInOpen, loadEvent } from './events.js';
import { databaseNow } from './http.js';
import { loadMatchingRoster, loadMatchingZones } from './matching-eligibility.js';
import { reconcileEventOffers } from './matching-responses.js';
import { hasCrewCapacity, matchingInterval } from './matching-timing.js';

const starterDurationMinutes = 5;

async function selectCandidate(client: PoolClient, eventId: string, now: Date, endsAt: Date) {
  const interval = matchingInterval(now, starterDurationMinutes, [endsAt]);
  if (!interval) return null;

  const zones = await loadMatchingZones(client, eventId, now, interval.endsAt);
  let zoneId: string | undefined;
  for (const zone of zones) {
    const { rows: reservations } = await client.query<{ startsAt: Date; endsAt: Date; seats: number }>(
      `SELECT r.starts_at AS "startsAt", r.ends_at AS "endsAt", r.seats
       FROM foundation_app.matching_reservation r
       JOIN foundation_app.matching_offer o ON (o.event_id, o.id) = (r.event_id, r.offer_id)
       WHERE r.event_id = $1 AND r.zone_id = $2 AND r.starts_at < $4 AND r.ends_at > $3
         AND (o.state = 'CONFIRMED' OR (o.state = 'OFFERED' AND o.deadline > $3))`,
      [eventId, zone.id, now, interval.endsAt],
    );
    if (hasCrewCapacity(interval, zone.capacity, reservations)) {
      zoneId = zone.id;
      break;
    }
  }
  if (!zoneId) return null;

  const { rows: crews } = await client.query<{ id: string }>(
    `SELECT c.id FROM foundation_app.crew c
     WHERE c.event_id = $1 AND c.locked AND NOT EXISTS (
       SELECT 1 FROM foundation_app.matching_offer o
       WHERE o.event_id = c.event_id AND o.crew_id = c.id
         AND (o.retry_after > $2 OR (o.state = 'CONFIRMED' AND o.crew_version = c.version))
     ) ORDER BY c.id`,
    [eventId, now],
  );
  for (const crew of crews) {
    const roster = await loadMatchingRoster(client, eventId, crew.id, now, interval.endsAt);
    if (!roster) continue;
    const held = await client.query(
      `SELECT 1 FROM foundation_app.matching_hold
       WHERE event_id = $1 AND attendance_id = ANY($2::uuid[]) LIMIT 1`,
      [eventId, roster.attendanceIds],
    );
    if (!held.rowCount) return { crewId: crew.id, roster, zoneId, interval };
  }
  return null;
}

export async function createMatchingOffer(database: Pool, eventId: string): Promise<string | null> {
  return transaction(database, async (client) => {
    const event = await loadEvent(client, eventId, true);
    const now = await databaseNow(client);
    await reconcileEventOffers(client, eventId, now);
    await client.query(
      `DELETE FROM foundation_app.matching_hold h USING foundation_app.matching_offer o, foundation_app.matching_reservation r
       WHERE (h.event_id, h.offer_id) = (o.event_id, o.id) AND (r.event_id, r.offer_id) = (o.event_id, o.id)
         AND o.event_id = $1 AND o.state = 'CONFIRMED' AND r.ends_at <= $2`, [eventId, now],
    );
    if (!checkInOpen(event, now)) return null;
    const candidate = await selectCandidate(client, eventId, now, event.ends_at);
    if (!candidate) return null;
    const { crewId, roster, zoneId, interval } = candidate;

    const id = randomUUID();
    await client.query(
      `INSERT INTO foundation_app.matching_offer
         (event_id, id, crew_id, crew_version, template_code, template_version, created_at, deadline)
       VALUES ($1, $2, $3, $4, 'conversation-starter', 1, $5, $6)`,
      [eventId, id, crewId, roster.version, now, interval.deadline],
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
