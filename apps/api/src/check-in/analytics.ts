import type { Pool } from 'pg';
import { transaction } from '../../../../packages/database/src/transaction.js';
import { notFound } from './http.js';
import { eventPermissions } from './identity.js';

export function eventAnalytics(database: Pool, userId: string, eventId: string) {
  return transaction(database, async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    if (!(await eventPermissions(client, userId, eventId)).includes('read')) notFound();
    const { rows: [summary] } = await client.query(
      `SELECT
         (SELECT count(*)::int FROM foundation_app.guest_session WHERE event_id = $1) AS "joinSessions",
         check_ins.*,
         offers.*, feedback.*,
         (SELECT count(*)::int FROM foundation_app.matching_invitation i
           JOIN foundation_app.matching_offer o ON (o.event_id, o.id) = (i.event_id, i.offer_id)
           WHERE i.event_id = $1 AND o.state = 'COMPLETED'
             AND i.arrived_at IS NOT NULL AND i.completed_at IS NOT NULL) AS "feedbackEligible"
       FROM (
         SELECT count(*)::int AS "uniqueCheckIns",
           (count(*) FILTER (WHERE state = 'REVOKED'))::int AS "revokedCheckIns"
         FROM foundation_app.attendance WHERE event_id = $1
       ) check_ins CROSS JOIN (
         SELECT count(*)::int AS offered,
           (count(*) FILTER (WHERE confirmed_at IS NOT NULL))::int AS confirmed,
           (count(*) FILTER (WHERE started_at IS NOT NULL))::int AS arrived,
           (count(*) FILTER (WHERE state = 'COMPLETED'))::int AS completed
         FROM foundation_app.matching_offer WHERE event_id = $1
       ) offers CROSS JOIN (
         SELECT count(*)::int AS "feedbackResponses",
           (count(*) FILTER (WHERE would_repeat))::int AS "feedbackYes"
         FROM foundation_app.activity_feedback WHERE event_id = $1
       ) feedback`, [eventId],
    );
    return summary;
  });
}
