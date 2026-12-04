BEGIN;
SET LOCAL search_path = foundation_app, pg_catalog;

CREATE TABLE managed_auth_attempt (
  token_digest text PRIMARY KEY,
  purpose text NOT NULL CHECK (purpose IN ('organizer', 'staging')),
  tester_digest text,
  state_digest text NOT NULL,
  nonce text NOT NULL,
  code_verifier text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX managed_auth_attempt_expiry_idx ON managed_auth_attempt(expires_at);

CREATE TABLE staging_tester_session (
  token_digest text PRIMARY KEY,
  issuer text NOT NULL,
  subject text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX staging_tester_session_expiry_idx ON staging_tester_session(expires_at);

GRANT SELECT, INSERT, DELETE ON managed_auth_attempt, staging_tester_session TO catalyst_api;
GRANT UPDATE (revoked_at) ON staging_tester_session TO catalyst_api;

COMMIT;
