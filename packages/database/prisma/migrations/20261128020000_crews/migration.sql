SET search_path TO foundation_app;

ALTER TABLE attendance ADD UNIQUE (event_id, id);

CREATE TABLE crew (
  id uuid PRIMARY KEY,
  event_id uuid NOT NULL REFERENCES event(id) ON DELETE CASCADE,
  code_digest text NOT NULL,
  code_revision integer NOT NULL DEFAULT 0 CHECK (code_revision >= 0),
  locked boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  membership_revision integer NOT NULL DEFAULT 1 CHECK (membership_revision > 0),
  UNIQUE (event_id, id),
  UNIQUE (event_id, code_digest)
);

CREATE TABLE crew_member (
  id uuid NOT NULL UNIQUE,
  event_id uuid NOT NULL,
  attendance_id uuid NOT NULL,
  crew_id uuid NOT NULL,
  slot integer NOT NULL CHECK (slot BETWEEN 1 AND 4),
  consented boolean NOT NULL DEFAULT false,
  needs_reconsent boolean NOT NULL DEFAULT false,
  consent_revision integer NOT NULL DEFAULT 0 CHECK (consent_revision >= 0),
  PRIMARY KEY (event_id, attendance_id),
  UNIQUE (event_id, crew_id, slot),
  FOREIGN KEY (event_id, attendance_id) REFERENCES attendance(event_id, id) ON DELETE CASCADE,
  FOREIGN KEY (event_id, crew_id) REFERENCES crew(event_id, id) ON DELETE CASCADE
);

GRANT SELECT, INSERT, DELETE ON crew, crew_member TO catalyst_api;
GRANT UPDATE (version, membership_revision, locked, code_revision, code_digest) ON crew TO catalyst_api;
GRANT UPDATE (consented, consent_revision, needs_reconsent) ON crew_member TO catalyst_api;
