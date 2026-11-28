SET search_path TO foundation_app;

ALTER TABLE activity_zone ADD UNIQUE (event_id, id);

CREATE TABLE matching_offer (
  event_id uuid NOT NULL REFERENCES event(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  crew_id uuid NOT NULL,
  crew_version integer NOT NULL CHECK (crew_version > 0),
  template_code text NOT NULL,
  template_version integer NOT NULL,
  state text NOT NULL DEFAULT 'OFFERED'
    CHECK (state IN ('OFFERED', 'CONFIRMED', 'CANCELLED', 'EXPIRED')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL,
  deadline timestamptz NOT NULL CHECK (deadline > created_at),
  retry_after timestamptz,
  PRIMARY KEY (event_id, id),
  FOREIGN KEY (template_code, template_version) REFERENCES activity_template(code, version)
);
CREATE INDEX matching_offer_pending_deadline_idx ON matching_offer (deadline, event_id)
  WHERE state = 'OFFERED';

CREATE TABLE matching_invitation (
  event_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  attendance_id uuid NOT NULL,
  accepted_at timestamptz,
  PRIMARY KEY (event_id, offer_id, attendance_id),
  FOREIGN KEY (event_id, offer_id) REFERENCES matching_offer(event_id, id) ON DELETE CASCADE,
  FOREIGN KEY (event_id, attendance_id) REFERENCES attendance(event_id, id) ON DELETE CASCADE
);

CREATE TABLE matching_hold (
  event_id uuid NOT NULL,
  attendance_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  PRIMARY KEY (event_id, attendance_id),
  FOREIGN KEY (event_id, offer_id, attendance_id)
    REFERENCES matching_invitation(event_id, offer_id, attendance_id) ON DELETE CASCADE
);

CREATE TABLE matching_reservation (
  event_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  zone_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  seats integer NOT NULL CHECK (seats BETWEEN 1 AND 200),
  PRIMARY KEY (event_id, offer_id),
  FOREIGN KEY (event_id, offer_id) REFERENCES matching_offer(event_id, id) ON DELETE CASCADE,
  FOREIGN KEY (event_id, zone_id) REFERENCES activity_zone(event_id, id)
);
CREATE INDEX matching_reservation_zone_time_idx
  ON matching_reservation (event_id, zone_id, starts_at, ends_at);

GRANT SELECT, INSERT ON matching_offer, matching_invitation TO catalyst_api;
GRANT UPDATE (state, revision, retry_after) ON matching_offer TO catalyst_api;
GRANT UPDATE (accepted_at) ON matching_invitation TO catalyst_api;
GRANT SELECT, INSERT, DELETE ON matching_hold, matching_reservation TO catalyst_api;
