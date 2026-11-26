BEGIN;

CREATE TABLE foundation_app.worker_heartbeat (
  instance_id uuid PRIMARY KEY,
  source_commit text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  observed_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX worker_heartbeat_observed_at_idx
  ON foundation_app.worker_heartbeat (observed_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON foundation_app.worker_heartbeat TO catalyst_worker;

COMMIT;
