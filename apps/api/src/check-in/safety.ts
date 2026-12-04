import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { transaction } from '../../../../packages/database/src/transaction.js';
import { eventPermissions, type Organizer } from './identity.js';
import { fields, invalid, label, notFound, uuid, type Database } from './http.js';
import { reconcileEventOffers } from './matching-responses.js';

export async function safetyPeople(database: Database, eventId: string, guestId: string) {
  const { rows } = await database.query<{ id: string; displayName: string; blocked: boolean }>(
    `WITH peers(attendance_id) AS (
       SELECT right_id FROM foundation_app.safety_crew_peer WHERE event_id = $1 AND left_id = $2
       UNION
       SELECT left_id FROM foundation_app.safety_crew_peer WHERE event_id = $1 AND right_id = $2
       UNION
       SELECT peer.attendance_id FROM foundation_app.matching_invitation own
       JOIN foundation_app.matching_invitation peer ON (peer.event_id, peer.offer_id) = (own.event_id, own.offer_id)
       WHERE own.event_id = $1 AND own.attendance_id = $2
       UNION
       SELECT blocked_id FROM foundation_app.matching_block WHERE event_id = $1 AND blocker_id = $2
     )
     SELECT a.id, a.display_name AS "displayName", b.blocked_id IS NOT NULL AS blocked
     FROM peers p JOIN foundation_app.attendance a ON a.event_id = $1 AND a.id = p.attendance_id
     LEFT JOIN foundation_app.matching_block b ON (b.event_id, b.blocker_id, b.blocked_id) = ($1, $2, a.id)
     WHERE a.id <> $2 ORDER BY a.display_name, a.id`, [eventId, guestId],
  );
  return rows;
}

export async function changeSafetyBlock(client: PoolClient, eventId: string, guestId: string,
  targetId: string, blocked: boolean, now: Date,
) {
  if (blocked && !(await safetyPeople(client, eventId, guestId)).some(({ id }) => id === targetId)) notFound();
  const { rowCount } = await client.query(blocked
    ? 'INSERT INTO foundation_app.matching_block (event_id, blocker_id, blocked_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING'
    : 'DELETE FROM foundation_app.matching_block WHERE (event_id, blocker_id, blocked_id) = ($1, $2, $3)',
  [eventId, guestId, targetId]);
  if (rowCount) {
    // Clear choices on both transitions, including choices made while the pair was blocked.
    await client.query(
      `DELETE FROM foundation_app.reconnection_choice
       WHERE event_id = $1 AND (chooser_id, peer_id) IN (($2, $3), ($3, $2))`,
      [eventId, guestId, targetId],
    );
  }
  if (blocked) await reconcileEventOffers(client, eventId, now);
  return { blocked };
}

export function reportInput(body: unknown) {
  const { subjectId, category, description } = fields(body, ['subjectId', 'category', 'description']);
  if (category !== 'conduct' && category !== 'accessibility' && category !== 'other') invalid('Choose a report category.');
  if (subjectId != null && !uuid(subjectId)) invalid('Choose a guest from this event.');
  return {
    subjectId: subjectId ?? null,
    category,
    description: description == null || description === '' ? null : label(description, 'Description', 500),
  };
}

export async function addSafetyReport(client: PoolClient, eventId: string, guestId: string, report: ReturnType<typeof reportInput>) {
  if (report.subjectId && !(await safetyPeople(client, eventId, guestId)).some(({ id }) => id === report.subjectId)) notFound();
  const id = randomUUID();
  await client.query(
    `INSERT INTO foundation_app.safety_report (id, event_id, reporter_id, subject_id, category, description)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, eventId, guestId, report.subjectId, report.category, report.description],
  );
  return { id };
}

export async function safetyReports(database: Pool, actor: Organizer, eventId: string, before: string | null) {
  return transaction(database, async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    if (!(await eventPermissions(client, actor.id, eventId)).includes('moderate')) notFound();
    const { rows } = await client.query<{ id: string }>(
      `SELECT r.id, r.category, r.description, r.created_at AS "createdAt",
         reporter.display_name AS "reporterName", subject.display_name AS "subjectName",
         r.subject_id AS "subjectId", subject.state AS "subjectState"
       FROM foundation_app.safety_report r
       JOIN foundation_app.event e ON e.id = r.event_id
       JOIN foundation_app.attendance reporter ON (reporter.event_id, reporter.id) = (r.event_id, r.reporter_id)
       LEFT JOIN foundation_app.attendance subject ON (subject.event_id, subject.id) = (r.event_id, r.subject_id)
       WHERE r.event_id = $1 AND (r.retention_hold OR
         LEAST(e.ends_at, e.terminal_at) + interval '30 days' > statement_timestamp())
         AND ($2::uuid IS NULL OR (r.created_at, r.id) < (
           SELECT cursor.created_at, cursor.id FROM foundation_app.safety_report cursor
           WHERE cursor.event_id = $1 AND cursor.id = $2
         ))
       ORDER BY r.created_at DESC, r.id DESC LIMIT 51`, [eventId, before],
    );
    const reports = rows.slice(0, 50);
    return { reports, next: rows.length > 50 ? reports.at(-1)!.id : null };
  });
}
