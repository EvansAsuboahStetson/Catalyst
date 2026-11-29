import type { PoolClient } from 'pg';
import { conflict, notFound, type Database } from './http.js';

type CompletedActivity = {
  id: string;
  name: string;
  feedback: boolean | null;
  peers: { id: string; displayName: string; chosen: boolean; mutual: boolean }[];
};

export async function completedActivities(database: Database, eventId: string, guestId: string) {
  const { rows } = await database.query<CompletedActivity>(
    `SELECT o.id, t.name, f.would_repeat AS feedback,
       COALESCE(peers.people, '[]'::jsonb) AS peers
     FROM foundation_app.matching_invitation own
     JOIN foundation_app.matching_offer o ON (o.event_id, o.id) = (own.event_id, own.offer_id)
     JOIN foundation_app.activity_template t ON (t.code, t.version) = (o.template_code, o.template_version)
     LEFT JOIN foundation_app.activity_feedback f
       ON (f.event_id, f.offer_id, f.attendance_id) = (own.event_id, own.offer_id, own.attendance_id)
     LEFT JOIN LATERAL (
       SELECT jsonb_agg(jsonb_build_object(
         'id', a.id, 'displayName', a.display_name, 'chosen', choice.chooser_id IS NOT NULL,
         'mutual', choice.chooser_id IS NOT NULL AND reciprocal.chooser_id IS NOT NULL
           AND a.state = 'CHECKED_IN' AND s.revoked_at IS NULL
           AND s.expires_at > statement_timestamp()
           AND NOT EXISTS (
             SELECT 1 FROM foundation_app.matching_block b
             WHERE b.event_id = a.event_id AND (b.blocker_id, b.blocked_id) IN (($2, a.id), (a.id, $2))
           )
       ) ORDER BY a.display_name, a.id) AS people
       FROM foundation_app.matching_invitation i
       JOIN foundation_app.attendance a ON (a.event_id, a.id) = (i.event_id, i.attendance_id)
       JOIN foundation_app.guest_session s ON (s.event_id, s.id) = (a.event_id, a.guest_session_id)
       LEFT JOIN foundation_app.reconnection_choice choice
         ON (choice.event_id, choice.chooser_id, choice.peer_id) = (a.event_id, $2, a.id)
       LEFT JOIN foundation_app.reconnection_choice reciprocal
         ON (reciprocal.event_id, reciprocal.chooser_id, reciprocal.peer_id) = (a.event_id, a.id, $2)
       WHERE (i.event_id, i.offer_id) = (own.event_id, own.offer_id)
         AND i.attendance_id <> $2 AND i.arrived_at IS NOT NULL AND i.completed_at IS NOT NULL
     ) peers ON true
     WHERE own.event_id = $1 AND own.attendance_id = $2 AND o.state = 'COMPLETED'
       AND own.arrived_at IS NOT NULL AND own.completed_at IS NOT NULL
     ORDER BY own.completed_at DESC, o.id`,
    [eventId, guestId],
  );
  return { activities: rows };
}

export async function saveReconnection(client: PoolClient, eventId: string, guestId: string, peerId: string, chosen: boolean) {
  if (chosen) {
    await client.query(
      'INSERT INTO foundation_app.reconnection_choice VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [eventId, guestId, peerId],
    );
  } else {
    await client.query(
      'DELETE FROM foundation_app.reconnection_choice WHERE (event_id, chooser_id, peer_id) = ($1, $2, $3)',
      [eventId, guestId, peerId],
    );
  }
}

export async function saveFeedback(client: PoolClient, eventId: string, offerId: string, guestId: string, answer: boolean) {
  const { rows: [prior] } = await client.query<{ would_repeat: boolean }>(
    'SELECT would_repeat FROM foundation_app.activity_feedback WHERE (event_id, offer_id, attendance_id) = ($1, $2, $3)',
    [eventId, offerId, guestId],
  );
  if (prior) {
    if (prior.would_repeat !== answer) conflict('FEEDBACK_ALREADY_SUBMITTED', 'Feedback has already been submitted.');
    return;
  }
  await client.query(
    'INSERT INTO foundation_app.activity_feedback (event_id, offer_id, attendance_id, would_repeat) VALUES ($1, $2, $3, $4)', [eventId, offerId, guestId, answer],
  );
}

export function requireCompletedActivity(view: Awaited<ReturnType<typeof completedActivities>>, offerId: string) {
  const activity = view.activities.find(({ id }) => id === offerId);
  if (!activity) notFound();
  return activity;
}
