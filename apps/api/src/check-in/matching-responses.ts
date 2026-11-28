import type { PoolClient } from 'pg';
import { conflict, notFound, type Database } from './http.js';
import { loadMatchingRoster, loadMatchingZones } from './matching-eligibility.js';

const retryCooldownMs = 120_000;

interface Offer {
  id: string;
  revision: number;
  state: 'OFFERED' | 'CONFIRMED' | 'EXPIRED' | 'CANCELLED';
  deadline: Date;
  accepted: boolean;
  activity: string;
  zone: string | null;
  directions: string | null;
}

export async function guestOffer(database: Database, eventId: string, attendanceId: string, offerId?: string) {
  const { rows: [offer] } = await database.query<Offer>(
    `WITH latest AS (
       SELECT o.id, o.revision, CASE
         WHEN $3::uuid IS NULL AND o.state = 'OFFERED' AND o.deadline <= statement_timestamp() THEN 'EXPIRED'
         ELSE o.state END AS state,
         o.deadline, i.accepted_at IS NOT NULL AS accepted, t.name AS activity, z.name AS zone, z.directions,
         r.ends_at, x.created_at AS changed_at, o.state AS stored_state
       FROM foundation_app.matching_invitation i
       JOIN foundation_app.matching_offer o ON (o.event_id, o.id) = (i.event_id, i.offer_id)
       JOIN foundation_app.activity_template t ON (t.code, t.version) = (o.template_code, o.template_version)
       LEFT JOIN foundation_app.matching_reservation r ON (r.event_id, r.offer_id) = (o.event_id, o.id)
       LEFT JOIN foundation_app.activity_zone z ON (z.event_id, z.id) = (r.event_id, r.zone_id)
       LEFT JOIN foundation_app.matching_outbox x ON (x.event_id, x.offer_id, x.revision) = (o.event_id, o.id, o.revision)
       WHERE i.event_id = $1 AND i.attendance_id = $2 AND ($3::uuid IS NULL OR o.id = $3)
       ORDER BY o.created_at DESC, o.id DESC LIMIT 1
     )
     SELECT id, revision, state, deadline, accepted, activity, zone, directions FROM latest
     WHERE $3::uuid IS NOT NULL OR CASE stored_state
       WHEN 'CONFIRMED' THEN ends_at > statement_timestamp()
       WHEN 'OFFERED' THEN deadline > statement_timestamp() - interval '2 minutes'
       ELSE changed_at > statement_timestamp() - interval '2 minutes'
     END`,
    [eventId, attendanceId, offerId ?? null],
  );
  return offer ?? null;
}

async function transitionOffer(client: PoolClient, eventId: string, offerId: string,
  state: 'CONFIRMED' | 'EXPIRED' | 'CANCELLED', retryAfter: Date | null = null,
) {
  await client.query(
    `WITH changed AS (
       UPDATE foundation_app.matching_offer SET state = $3, revision = revision + 1,
         retry_after = CASE WHEN $3 = 'EXPIRED' THEN deadline + $5 * interval '1 millisecond' ELSE $4 END
       WHERE (event_id, id) = ($1, $2) AND state = 'OFFERED' RETURNING event_id, id, revision
     )
     INSERT INTO foundation_app.matching_outbox (event_id, offer_id, revision)
     SELECT event_id, id, revision FROM changed`,
    [eventId, offerId, state, retryAfter, retryCooldownMs],
  );
  if (state !== 'CONFIRMED') await releaseOffer(client, eventId, offerId);
}

async function releaseOffer(client: PoolClient, eventId: string, offerId: string) {
  await client.query('DELETE FROM foundation_app.matching_hold WHERE (event_id, offer_id) = ($1, $2)', [eventId, offerId]);
  await client.query('DELETE FROM foundation_app.matching_reservation WHERE (event_id, offer_id) = ($1, $2)', [eventId, offerId]);
}

export async function reconcileEventOffers(client: PoolClient, eventId: string, now: Date) {
  const { rows: cancelled } = await client.query<{ id: string }>(
    `WITH changed AS (
       UPDATE foundation_app.matching_offer o SET state = 'CANCELLED', revision = o.revision + 1
       FROM foundation_app.event e, foundation_app.matching_reservation r, foundation_app.activity_zone z
       WHERE o.event_id = $1 AND o.state = 'CONFIRMED' AND e.id = o.event_id
         AND (r.event_id, r.offer_id) = (o.event_id, o.id) AND (z.event_id, z.id) = (r.event_id, r.zone_id)
         AND r.ends_at > $2 AND (e.state IN ('ENDED', 'CANCELLED') OR z.closed OR EXISTS (
           SELECT 1 FROM foundation_app.matching_invitation i
           JOIN foundation_app.attendance a ON (a.event_id, a.id) = (i.event_id, i.attendance_id)
           WHERE (i.event_id, i.offer_id) = (o.event_id, o.id) AND a.state = 'REVOKED'
         )) RETURNING o.event_id, o.id, o.revision
     )
     INSERT INTO foundation_app.matching_outbox (event_id, offer_id, revision)
     SELECT event_id, id, revision FROM changed RETURNING offer_id AS id`, [eventId, now],
  );
  for (const offer of cancelled) await releaseOffer(client, eventId, offer.id);
  const { rows } = await client.query<{
    id: string; deadline: Date; crew_id: string; crew_version: number; zone_id: string | null; ends_at: Date | null;
  }>(
    `SELECT o.id, o.deadline, o.crew_id, o.crew_version, r.zone_id, r.ends_at
     FROM foundation_app.matching_offer o
     LEFT JOIN foundation_app.matching_reservation r ON (r.event_id, r.offer_id) = (o.event_id, o.id)
     WHERE o.event_id = $1 AND o.state = 'OFFERED' ORDER BY o.id`, [eventId],
  );
  for (const offer of rows) {
    if (offer.deadline <= now) {
      await transitionOffer(client, eventId, offer.id, 'EXPIRED');
      continue;
    }
    const roster = offer.ends_at && await loadMatchingRoster(client, eventId, offer.crew_id, now, offer.ends_at);
    if (!offer.ends_at || !roster || roster.version !== offer.crew_version ||
      !(await loadMatchingZones(client, eventId, now, offer.ends_at)).some((zone) => zone.id === offer.zone_id)) {
      await transitionOffer(client, eventId, offer.id, 'CANCELLED');
    }
  }
}

export async function applyOfferResponse(client: PoolClient, eventId: string, attendanceId: string,
  offerId: string, expectedRevision: number, action: 'accept' | 'decline', now: Date,
) {
  const offer = await guestOffer(client, eventId, attendanceId, offerId);
  if (!offer) notFound();
  if (offer.state === 'EXPIRED' && action === 'accept') return offer;
  if (offer.state !== 'OFFERED' || offer.revision !== expectedRevision) {
    conflict('STALE_REVISION', 'Refresh the activity offer before responding.');
  }
  await reconcileEventOffers(client, eventId, now);
  const current = await guestOffer(client, eventId, attendanceId, offerId);
  if (current?.state !== 'OFFERED') return current;
  if (action === 'decline') {
    await transitionOffer(client, eventId, offerId, 'CANCELLED', new Date(now.getTime() + retryCooldownMs));
  } else {
    await client.query(
      `UPDATE foundation_app.matching_invitation SET accepted_at = $4
       WHERE (event_id, offer_id, attendance_id) = ($1, $2, $3) AND accepted_at IS NULL`,
      [eventId, offerId, attendanceId, now],
    );
    const pending = await client.query(
      `SELECT 1 FROM foundation_app.matching_invitation
       WHERE (event_id, offer_id) = ($1, $2) AND accepted_at IS NULL LIMIT 1`,
      [eventId, offerId],
    );
    if (!pending.rowCount) await transitionOffer(client, eventId, offerId, 'CONFIRMED');
  }
  return guestOffer(client, eventId, attendanceId, offerId);
}
