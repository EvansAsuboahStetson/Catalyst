BEGIN;
SET LOCAL search_path TO foundation_app;

CREATE TABLE reconnection_choice (
  event_id uuid NOT NULL,
  chooser_id uuid NOT NULL,
  peer_id uuid NOT NULL,
  PRIMARY KEY (event_id, chooser_id, peer_id),
  FOREIGN KEY (event_id, chooser_id) REFERENCES attendance(event_id, id) ON DELETE CASCADE,
  FOREIGN KEY (event_id, peer_id) REFERENCES attendance(event_id, id) ON DELETE CASCADE,
  CHECK (chooser_id <> peer_id)
);

CREATE TABLE activity_feedback (
  event_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  attendance_id uuid NOT NULL,
  would_repeat boolean NOT NULL,
  retention_hold boolean NOT NULL DEFAULT false,
  PRIMARY KEY (event_id, offer_id, attendance_id),
  FOREIGN KEY (event_id, offer_id, attendance_id)
    REFERENCES matching_invitation(event_id, offer_id, attendance_id) ON DELETE CASCADE
);

GRANT SELECT, INSERT, DELETE ON reconnection_choice TO catalyst_api;
GRANT SELECT, INSERT (event_id, offer_id, attendance_id, would_repeat) ON activity_feedback TO catalyst_api;

CREATE FUNCTION foundation_app.prune_post_activity() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
  DELETE FROM foundation_app.reconnection_choice c
  USING foundation_app.event e
  WHERE e.id = c.event_id AND (
    LEAST(e.ends_at, e.terminal_at) + interval '24 hours' <= statement_timestamp()
    OR EXISTS (
      SELECT 1 FROM foundation_app.attendance a
      JOIN foundation_app.guest_session s ON (s.event_id, s.id) = (a.event_id, a.guest_session_id)
      WHERE a.event_id = c.event_id AND a.id IN (c.chooser_id, c.peer_id)
        AND (a.state <> 'CHECKED_IN' OR s.revoked_at IS NOT NULL OR s.expires_at <= statement_timestamp())
    )
  );
  DELETE FROM foundation_app.activity_feedback f
  USING foundation_app.event e
  WHERE e.id = f.event_id AND NOT f.retention_hold AND LEAST(e.ends_at, e.terminal_at) + interval '30 days' <= statement_timestamp()
$$;
REVOKE ALL ON FUNCTION foundation_app.prune_post_activity() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION foundation_app.prune_post_activity() TO catalyst_api;
COMMIT;
