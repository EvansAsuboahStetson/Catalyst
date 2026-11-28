SET search_path TO foundation_app;

CREATE TABLE matching_outbox (
  event_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  published_at timestamptz,
  PRIMARY KEY (event_id, offer_id, revision),
  FOREIGN KEY (event_id, offer_id) REFERENCES matching_offer(event_id, id) ON DELETE CASCADE
);

CREATE INDEX matching_outbox_pending_idx ON matching_outbox (created_at, event_id, offer_id, revision)
  WHERE published_at IS NULL;
GRANT SELECT, INSERT ON matching_outbox TO catalyst_api;
