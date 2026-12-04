import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { conflict, notFound, type Database } from './http.js';
import { loadMatchingRoster, loadMatchingZones } from './matching-eligibility.js';

import { activityArrivalDeadline, activityFinishDeadline } from './matching-timing.js';

const retryCooldownMs = 120_000;
const triviaPrompt = [
  'Take turns reading each question aloud. Guess before checking the answer.',
  '1. Which planet is known as the Red Planet?',
  '2. How many sides does a hexagon have?',
  '3. What is the largest ocean on Earth?',
  'Answers: 1. Mars · 2. Six · 3. Pacific Ocean',
].join('\n');

interface Offer {
  id: string;
  revision: number;
  state: 'OFFERED' | 'CONFIRMED' | 'EXPIRED' | 'CANCELLED' | 'IN_PROGRESS' | 'COMPLETED' | 'ABANDONED';
  arrivalDeadline: Date | null;
  finishDeadline: Date | null;
  groupCode: string | null;
  arrived: boolean;
  done: boolean;
  prompt: string | null;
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
         o.deadline, i.accepted_at IS NOT NULL AS accepted, t.name AS activity,
         CASE WHEN o.state IN ('CONFIRMED', 'IN_PROGRESS') THEN z.name END AS zone,
         CASE WHEN o.state IN ('CONFIRMED', 'IN_PROGRESS') THEN z.directions END AS directions,
         CASE WHEN o.state = 'CONFIRMED' THEN o.arrival_deadline END AS "arrivalDeadline",
         CASE WHEN o.state = 'IN_PROGRESS' THEN o.finish_deadline END AS "finishDeadline",
         CASE WHEN o.state IN ('CONFIRMED', 'IN_PROGRESS') THEN o.group_code END AS "groupCode",
         i.arrived_at IS NOT NULL AS arrived, i.completed_at IS NOT NULL AS done,
         CASE WHEN o.state = 'IN_PROGRESS' THEN CASE
           WHEN (t.code, t.version) = ('table-trivia', 1) THEN $4
           ELSE 'What brought you here today?' END END AS prompt,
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
     SELECT id, revision, state, deadline, accepted, activity, zone, directions,
       "arrivalDeadline", "finishDeadline", "groupCode", arrived, done, prompt FROM latest
     WHERE $3::uuid IS NOT NULL OR CASE stored_state
       WHEN 'CONFIRMED' THEN "arrivalDeadline" IS NOT NULL OR ends_at > statement_timestamp()
       WHEN 'IN_PROGRESS' THEN true
       WHEN 'OFFERED' THEN deadline > statement_timestamp() - interval '2 minutes'
       ELSE changed_at > statement_timestamp() - interval '2 minutes'
     END`,
    [eventId, attendanceId, offerId ?? null, triviaPrompt],
  );
  return offer ?? null;
}

async function transitionOffer(client: PoolClient, eventId: string, offerId: string,
  state: 'EXPIRED' | 'CANCELLED', retryAfter: Date | null = null,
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
  await releaseOffer(client, eventId, offerId);
}

async function releaseOffer(client: PoolClient, eventId: string, offerId: string) {
  await client.query('DELETE FROM foundation_app.matching_hold WHERE (event_id, offer_id) = ($1, $2)', [eventId, offerId]);
  await client.query('DELETE FROM foundation_app.matching_reservation WHERE (event_id, offer_id) = ($1, $2)', [eventId, offerId]);
}

async function activityTransition(client: PoolClient, eventId: string, offerId: string,
  state: 'IN_PROGRESS' | 'COMPLETED' | 'ABANDONED' | 'CANCELLED', now: Date, finishDeadline: Date | null = null,
) {
  const changed = await client.query(
    `WITH changed AS (
       UPDATE foundation_app.matching_offer SET state = $3, revision = revision + 1,
         started_at = CASE WHEN $3 = 'IN_PROGRESS' THEN $4 ELSE started_at END,
         finish_deadline = CASE WHEN $3 = 'IN_PROGRESS' THEN $5 ELSE finish_deadline END,
         terminal_at = CASE WHEN $3 = 'IN_PROGRESS' THEN NULL ELSE $4 END
       WHERE (event_id, id) = ($1, $2) AND state IN ('CONFIRMED', 'IN_PROGRESS')
       RETURNING event_id, id, revision
     )
     INSERT INTO foundation_app.matching_outbox (event_id, offer_id, revision)
     SELECT event_id, id, revision FROM changed`,
    [eventId, offerId, state, now, finishDeadline],
  );
  if (changed.rowCount && state !== 'IN_PROGRESS') await releaseOffer(client, eventId, offerId);
}

export async function reconcileActivities(client: PoolClient, eventId: string, now: Date, offerId: string | null = null) {
  const { rows } = await client.query<{
    id: string; crew_id: string; crew_version: number; zone_id: string | null; code: string; version: number;
    ends_at: Date | null; due: Date; seats: number | null; holds: number; event_state: string;
  }>(
    `SELECT o.id, o.crew_id, o.crew_version, o.template_code AS code, o.template_version AS version, r.zone_id, r.ends_at, r.seats, e.state AS event_state,
       CASE WHEN o.state = 'CONFIRMED' THEN o.arrival_deadline ELSE o.finish_deadline END AS due,
       (SELECT count(*)::int FROM foundation_app.matching_hold h
         WHERE (h.event_id, h.offer_id) = (o.event_id, o.id)) AS holds
     FROM foundation_app.matching_offer o
     JOIN foundation_app.event e ON e.id = o.event_id
     LEFT JOIN foundation_app.matching_reservation r ON (r.event_id, r.offer_id) = (o.event_id, o.id)
     WHERE o.event_id = $1 AND ($2::uuid IS NULL OR o.id = $2)
       AND o.confirmed_at IS NOT NULL AND o.state IN ('CONFIRMED', 'IN_PROGRESS')
     ORDER BY o.id`, [eventId, offerId],
  );
  for (const activity of rows) {
    if (activity.event_state === 'ENDED' || activity.event_state === 'CANCELLED' ||
      !activity.ends_at || activity.seats !== 2 || activity.holds !== 2) {
      await activityTransition(client, eventId, activity.id, 'CANCELLED', now);
      continue;
    }
    // At expiry, distinguish a missed deadline from a separate eligibility loss.
    const eligibilityAt = new Date(Math.min(now.getTime(), activity.due.getTime() - 1));
    const roster = await loadMatchingRoster(client, eventId, activity.crew_id, eligibilityAt, activity.ends_at, true);
    const zones = await loadMatchingZones(client, eventId, eligibilityAt, activity.ends_at, activity, { continuing: true });
    if (!roster || roster.version !== activity.crew_version || !zones.some(({ id }) => id === activity.zone_id)) {
      await activityTransition(client, eventId, activity.id, 'CANCELLED', now);
    } else if (now >= activity.due) {
      await activityTransition(client, eventId, activity.id, 'ABANDONED', now);
    }
  }
}

export async function reconcileEventOffers(client: PoolClient, eventId: string, now: Date) {
  await reconcileActivities(client, eventId, now);
  const { rows: cancelled } = await client.query<{ id: string }>(
    `WITH changed AS (
       UPDATE foundation_app.matching_offer o SET state = 'CANCELLED', revision = o.revision + 1
       FROM foundation_app.event e, foundation_app.matching_reservation r, foundation_app.activity_zone z
       WHERE o.event_id = $1 AND o.state = 'CONFIRMED' AND o.confirmed_at IS NULL AND e.id = o.event_id
         AND (r.event_id, r.offer_id) = (o.event_id, o.id) AND (z.event_id, z.id) = (r.event_id, r.zone_id)
         AND r.ends_at > $2 AND (e.state IN ('ENDED', 'CANCELLED') OR z.closed OR EXISTS (
           SELECT 1 FROM foundation_app.matching_invitation i
           JOIN foundation_app.attendance a ON (a.event_id, a.id) = (i.event_id, i.attendance_id)
           WHERE (i.event_id, i.offer_id) = (o.event_id, o.id) AND a.state = 'REVOKED'
         ) OR EXISTS (
           SELECT 1 FROM foundation_app.matching_block b
           JOIN foundation_app.matching_invitation left_guest
             ON (left_guest.event_id, left_guest.attendance_id) = (b.event_id, b.blocker_id)
           JOIN foundation_app.matching_invitation right_guest
             ON (right_guest.event_id, right_guest.offer_id, right_guest.attendance_id) =
                (left_guest.event_id, left_guest.offer_id, b.blocked_id)
           WHERE (left_guest.event_id, left_guest.offer_id) = (o.event_id, o.id)
         )) RETURNING o.event_id, o.id, o.revision
     )
     INSERT INTO foundation_app.matching_outbox (event_id, offer_id, revision)
     SELECT event_id, id, revision FROM changed RETURNING offer_id AS id`, [eventId, now],
  );
  for (const offer of cancelled) await releaseOffer(client, eventId, offer.id);
  const { rows } = await client.query<{
    id: string; deadline: Date; crew_id: string; crew_version: number; zone_id: string | null; ends_at: Date | null;
    code: string; version: number;
  }>(
    `SELECT o.id, o.deadline, o.crew_id, o.crew_version, o.template_code AS code, o.template_version AS version, r.zone_id, r.ends_at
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
      !(await loadMatchingZones(client, eventId, now, offer.ends_at, offer)).some((zone) => zone.id === offer.zone_id)) {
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
    if (!pending.rowCount) {
      const { rows: [reservation] } = await client.query<{ ends_at: Date; duration_minutes: number; zone_id: string }>(
        `SELECT r.ends_at, r.zone_id, t.duration_minutes
         FROM foundation_app.matching_reservation r
         JOIN foundation_app.matching_offer o ON (o.event_id, o.id) = (r.event_id, r.offer_id)
         JOIN foundation_app.activity_template t ON (t.code, t.version) = (o.template_code, o.template_version)
         WHERE (r.event_id, r.offer_id) = ($1, $2)`, [eventId, offerId],
      );
      if (!reservation) conflict('ACTIVITY_UNAVAILABLE', 'The activity reservation is no longer available.');
      const deadline = activityArrivalDeadline(now, reservation.duration_minutes, reservation.ends_at);
      await client.query(
        `WITH changed AS (
           UPDATE foundation_app.matching_offer SET state = 'CONFIRMED', revision = revision + 1,
             confirmed_at = $3, arrival_deadline = $4, assigned_zone_id = $5, group_code = $6
           WHERE (event_id, id) = ($1, $2) RETURNING event_id, id, revision
         )
         INSERT INTO foundation_app.matching_outbox (event_id, offer_id, revision)
         SELECT event_id, id, revision FROM changed`,
        [eventId, offerId, now, deadline, reservation.zone_id, randomBytes(6).toString('hex').toUpperCase()],
      );
    }
  }
  return guestOffer(client, eventId, attendanceId, offerId);
}

export type ActivityAction = 'arrive' | 'complete' | 'withdraw';

export async function applyActivityAction(client: PoolClient, eventId: string, attendanceId: string,
  offerId: string, expectedRevision: number, action: ActivityAction, now: Date,
) {
  const before = await guestOffer(client, eventId, attendanceId, offerId);
  if (!before) notFound();
  await reconcileActivities(client, eventId, now, offerId);
  const offer = await guestOffer(client, eventId, attendanceId, offerId);
  if (!offer || offer.revision !== expectedRevision ||
    !(offer.arrivalDeadline || offer.finishDeadline)) return null;
  if (action === 'withdraw') {
    await activityTransition(client, eventId, offerId, 'CANCELLED', now);
  } else {
    const arriving = action === 'arrive';
    if (offer.state !== (arriving ? 'CONFIRMED' : 'IN_PROGRESS')) return null;
    const column = arriving ? 'arrived_at' : 'completed_at';
    await client.query(
      `UPDATE foundation_app.matching_invitation SET ${column} = $4
       WHERE (event_id, offer_id, attendance_id) = ($1, $2, $3) AND ${column} IS NULL`,
      [eventId, offerId, attendanceId, now],
    );
    const { rows: [progress] } = await client.query<{ quorum: boolean; ends_at: Date; duration_minutes: number }>(
      `SELECT count(*) = 2 AND count(i.${column}) = 2 AS quorum, r.ends_at, t.duration_minutes
       FROM foundation_app.matching_invitation i
       JOIN foundation_app.matching_offer o ON (o.event_id, o.id) = (i.event_id, i.offer_id)
       JOIN foundation_app.matching_reservation r ON (r.event_id, r.offer_id) = (o.event_id, o.id)
       JOIN foundation_app.activity_template t ON (t.code, t.version) = (o.template_code, o.template_version)
       WHERE (i.event_id, i.offer_id) = ($1, $2) GROUP BY r.ends_at, t.duration_minutes`, [eventId, offerId],
    );
    if (progress?.quorum) {
      await activityTransition(client, eventId, offerId, arriving ? 'IN_PROGRESS' : 'COMPLETED', now,
        arriving ? activityFinishDeadline(now, progress.duration_minutes, progress.ends_at) : null);
    }
  }
  return guestOffer(client, eventId, attendanceId, offerId);
}

export async function cancelActivityOffer(client: PoolClient, eventId: string, offerId: string,
  expectedRevision: number, now: Date,
) {
  const { rows: [offer] } = await client.query<Pick<Offer, 'state' | 'revision'>>(
    'SELECT state, revision FROM foundation_app.matching_offer WHERE (event_id, id) = ($1, $2)', [eventId, offerId],
  );
  if (!offer) notFound();
  if (offer.revision !== expectedRevision) return null;
  await reconcileEventOffers(client, eventId, now);
  const { rows: [current] } = await client.query<Pick<Offer, 'state' | 'revision'>>(
    'SELECT state, revision FROM foundation_app.matching_offer WHERE (event_id, id) = ($1, $2)', [eventId, offerId],
  );
  if (!current || current.revision !== expectedRevision) return null;
  if (current.state === 'OFFERED') {
    await transitionOffer(client, eventId, offerId, 'CANCELLED');
  } else if (current.state === 'CONFIRMED' || current.state === 'IN_PROGRESS') {
    await activityTransition(client, eventId, offerId, 'CANCELLED', now);
  } else {
    return null;
  }
  return { id: offerId, state: 'CANCELLED' as const, revision: current.revision + 1 };
}
