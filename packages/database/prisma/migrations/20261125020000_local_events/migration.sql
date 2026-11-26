BEGIN;
SET LOCAL search_path = foundation_app, pg_catalog;

CREATE TABLE event (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organization(id),
  title text NOT NULL,
  category text NOT NULL,
  time_zone text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'DRAFT' CHECK (state IN ('DRAFT', 'PUBLISHED', 'LIVE', 'PAUSED', 'ENDED', 'CANCELLED')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 200),
  checked_in_count integer NOT NULL DEFAULT 0,
  terminal_at timestamptz,
  CHECK (starts_at < ends_at),
  CHECK (checked_in_count BETWEEN 0 AND capacity),
  CHECK ((state IN ('ENDED', 'CANCELLED')) = (terminal_at IS NOT NULL)),
  UNIQUE (id, organization_id)
);

CREATE INDEX event_organization_idx ON event(organization_id);

CREATE TABLE event_staff_assignment (
  event_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  operations text[] NOT NULL CHECK (operations <@ ARRAY['operate', 'invite', 'revoke_attendance']::text[]),
  revoked_at timestamptz,
  PRIMARY KEY (event_id, user_id),
  FOREIGN KEY (event_id, organization_id) REFERENCES event(id, organization_id),
  FOREIGN KEY (organization_id, user_id) REFERENCES organization_membership(organization_id, user_id)
);

CREATE TABLE zone (
  event_id uuid PRIMARY KEY REFERENCES event(id),
  name text NOT NULL,
  directions text NOT NULL,
  accessibility text NOT NULL,
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 200),
  approved boolean NOT NULL
);

CREATE TABLE activity_template (
  code text NOT NULL,
  version integer NOT NULL,
  name text NOT NULL,
  duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
  group_min integer NOT NULL CHECK (group_min >= 2),
  group_max integer NOT NULL CHECK (group_max >= group_min),
  accessibility text NOT NULL,
  PRIMARY KEY (code, version)
);

INSERT INTO activity_template VALUES
  ('conversation-starter', 1, 'Conversation starter', 5, 2, 4, 'A seated conversation with no equipment required');

CREATE TABLE event_activity (
  event_id uuid PRIMARY KEY REFERENCES event(id),
  template_code text NOT NULL,
  template_version integer NOT NULL,
  enabled boolean NOT NULL,
  FOREIGN KEY (template_code, template_version) REFERENCES activity_template(code, version)
);

CREATE TABLE join_invitation (
  id uuid PRIMARY KEY,
  event_id uuid NOT NULL REFERENCES event(id),
  issued_by uuid NOT NULL REFERENCES app_user(id),
  token_digest text NOT NULL UNIQUE,
  entry_code_digest text,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  UNIQUE (event_id, id)
);

CREATE UNIQUE INDEX join_invitation_current_idx ON join_invitation(event_id) WHERE revoked_at IS NULL;

CREATE TABLE guest_session (
  id uuid PRIMARY KEY,
  event_id uuid NOT NULL REFERENCES event(id),
  invitation_id uuid NOT NULL,
  token_digest text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  UNIQUE (event_id, id),
  FOREIGN KEY (event_id, invitation_id) REFERENCES join_invitation(event_id, id)
);

CREATE TABLE attendance (
  id uuid PRIMARY KEY,
  event_id uuid NOT NULL REFERENCES event(id),
  guest_session_id uuid NOT NULL,
  display_name text NOT NULL,
  policy_version text NOT NULL,
  adult_attested boolean NOT NULL CHECK (adult_attested),
  checked_in_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  state text NOT NULL DEFAULT 'CHECKED_IN' CHECK (state IN ('CHECKED_IN', 'REVOKED')),
  UNIQUE (event_id, guest_session_id),
  FOREIGN KEY (event_id, guest_session_id) REFERENCES guest_session(event_id, id)
);

CREATE TABLE join_rate_limit (
  event_id uuid NOT NULL REFERENCES event(id),
  bucket text NOT NULL,
  failure_times timestamptz[] NOT NULL CHECK (cardinality(failure_times) BETWEEN 1 AND 5),
  PRIMARY KEY (event_id, bucket)
);

ALTER TABLE audit_entry ADD FOREIGN KEY (event_id, organization_id) REFERENCES event(id, organization_id);

CREATE FUNCTION maintain_check_in_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $$
DECLARE
  target_id uuid;
  change integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    target_id := OLD.event_id;
    change := -CASE WHEN OLD.state = 'CHECKED_IN' THEN 1 ELSE 0 END;
  ELSIF TG_OP = 'INSERT' THEN
    target_id := NEW.event_id;
    change := CASE WHEN NEW.state = 'CHECKED_IN' THEN 1 ELSE 0 END;
  ELSE
    target_id := NEW.event_id;
    change := (CASE WHEN NEW.state = 'CHECKED_IN' THEN 1 ELSE 0 END)
              - (CASE WHEN OLD.state = 'CHECKED_IN' THEN 1 ELSE 0 END);
  END IF;
  IF change <> 0 THEN
    UPDATE foundation_app.event SET checked_in_count = checked_in_count + change WHERE id = target_id;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION maintain_check_in_count() FROM PUBLIC;
CREATE TRIGGER attendance_updates_count
  AFTER INSERT OR UPDATE OF state OR DELETE ON attendance
  FOR EACH ROW EXECUTE FUNCTION maintain_check_in_count();

GRANT SELECT ON event, event_staff_assignment, zone, activity_template, event_activity, join_invitation,
  guest_session, attendance, join_rate_limit TO catalyst_api;
GRANT INSERT (id, organization_id, title, category, time_zone, starts_at, ends_at, capacity) ON event TO catalyst_api;
GRANT UPDATE (title, category, time_zone, starts_at, ends_at, state, revision, capacity, terminal_at) ON event TO catalyst_api;
GRANT INSERT, UPDATE ON zone, event_activity, join_rate_limit TO catalyst_api;
GRANT DELETE ON zone TO catalyst_api;
GRANT INSERT ON join_invitation, guest_session, attendance TO catalyst_api;
GRANT UPDATE (revoked_at) ON join_invitation TO catalyst_api;
GRANT UPDATE (revoked_at, expires_at) ON guest_session TO catalyst_api;
GRANT UPDATE (state) ON attendance TO catalyst_api;

COMMIT;
