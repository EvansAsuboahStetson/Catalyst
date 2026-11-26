BEGIN;
SET LOCAL search_path = foundation_app, pg_catalog;

CREATE TABLE app_user (
  id uuid PRIMARY KEY,
  display_name text NOT NULL,
  organizer_eligible boolean NOT NULL DEFAULT false,
  disabled_at timestamptz
);

CREATE TABLE external_identity (
  issuer text NOT NULL,
  subject text NOT NULL,
  user_id uuid NOT NULL REFERENCES app_user(id),
  PRIMARY KEY (issuer, subject)
);

CREATE TABLE organization (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE organization_membership (
  organization_id uuid NOT NULL REFERENCES organization(id),
  user_id uuid NOT NULL REFERENCES app_user(id),
  role text NOT NULL CHECK (role IN ('owner', 'staff')),
  revoked_at timestamptz,
  PRIMARY KEY (organization_id, user_id)
);

CREATE INDEX organization_membership_user_idx ON organization_membership(user_id);

CREATE TABLE organizer_session (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_user(id),
  token_digest text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);

CREATE TABLE audit_entry (
  id uuid PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES app_user(id),
  organization_id uuid NOT NULL REFERENCES organization(id),
  event_id uuid,
  action text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE mutation_record (
  scope text NOT NULL,
  key uuid NOT NULL,
  fingerprint text NOT NULL,
  result jsonb NOT NULL,
  PRIMARY KEY (scope, key)
);

GRANT SELECT ON app_user, external_identity, organization, organization_membership, organizer_session, mutation_record TO catalyst_api;
GRANT INSERT ON organization, organization_membership, organizer_session, audit_entry, mutation_record TO catalyst_api;
GRANT UPDATE (revoked_at) ON organizer_session TO catalyst_api;

COMMIT;
