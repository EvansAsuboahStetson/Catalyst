BEGIN;
SET LOCAL search_path TO foundation_app;

GRANT INSERT, DELETE ON matching_block TO catalyst_api;

ALTER TABLE event_staff_assignment DROP CONSTRAINT event_staff_assignment_operations_check;
ALTER TABLE event_staff_assignment ADD CHECK (
  operations <@ ARRAY['operate', 'invite', 'revoke_attendance', 'moderate']::text[]
);

CREATE TABLE safety_crew_peer (
  event_id uuid NOT NULL,
  left_id uuid NOT NULL,
  right_id uuid NOT NULL,
  PRIMARY KEY (event_id, left_id, right_id),
  CHECK (left_id < right_id),
  FOREIGN KEY (event_id, left_id) REFERENCES attendance(event_id, id) ON DELETE CASCADE,
  FOREIGN KEY (event_id, right_id) REFERENCES attendance(event_id, id) ON DELETE CASCADE
);
CREATE INDEX safety_crew_peer_right_idx ON safety_crew_peer(event_id, right_id);
GRANT SELECT ON safety_crew_peer TO catalyst_api;

INSERT INTO safety_crew_peer (event_id, left_id, right_id)
SELECT own.event_id, own.attendance_id, peer.attendance_id
FROM crew_member own
JOIN crew_member peer ON (peer.event_id, peer.crew_id) = (own.event_id, own.crew_id)
WHERE own.attendance_id < peer.attendance_id ON CONFLICT DO NOTHING;

CREATE FUNCTION foundation_app.remember_safety_crew_peers() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  INSERT INTO foundation_app.safety_crew_peer (event_id, left_id, right_id)
  SELECT NEW.event_id, LEAST(NEW.attendance_id, peer.attendance_id), GREATEST(NEW.attendance_id, peer.attendance_id)
  FROM foundation_app.crew_member peer
  WHERE (peer.event_id, peer.crew_id) = (NEW.event_id, NEW.crew_id)
    AND peer.attendance_id <> NEW.attendance_id
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION foundation_app.remember_safety_crew_peers() FROM PUBLIC;
CREATE TRIGGER crew_member_remember_safety_peers AFTER INSERT ON crew_member
FOR EACH ROW EXECUTE FUNCTION foundation_app.remember_safety_crew_peers();

CREATE TABLE safety_report (
  id uuid PRIMARY KEY,
  event_id uuid NOT NULL REFERENCES event(id),
  reporter_id uuid NOT NULL,
  subject_id uuid,
  category text NOT NULL CHECK (category IN ('conduct', 'accessibility', 'other')),
  description text CHECK (length(description) <= 500),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  retention_hold boolean NOT NULL DEFAULT false,
  FOREIGN KEY (event_id, reporter_id) REFERENCES attendance(event_id, id),
  FOREIGN KEY (event_id, subject_id) REFERENCES attendance(event_id, id),
  CHECK (reporter_id <> subject_id)
);

CREATE INDEX safety_report_event_idx ON safety_report(event_id, created_at DESC, id DESC);
GRANT SELECT, INSERT (id, event_id, reporter_id, subject_id, category, description) ON safety_report TO catalyst_api;
CREATE FUNCTION foundation_app.prune_safety_reports() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
  DELETE FROM foundation_app.safety_report r
  USING foundation_app.event e
  WHERE r.event_id = e.id AND NOT r.retention_hold
    AND LEAST(e.ends_at, e.terminal_at) + interval '30 days' <= statement_timestamp();
  DELETE FROM foundation_app.safety_crew_peer p
  USING foundation_app.event e
  WHERE p.event_id = e.id AND LEAST(e.ends_at, e.terminal_at) + interval '30 days' <= statement_timestamp()
$$;
REVOKE ALL ON FUNCTION foundation_app.prune_safety_reports() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION foundation_app.prune_safety_reports() TO catalyst_api;
COMMIT;
