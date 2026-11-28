SET search_path TO foundation_app;

ALTER TABLE activity_zone ADD COLUMN accessible_route_confirmed boolean NOT NULL DEFAULT false;

CREATE TABLE matching_block (
  event_id uuid NOT NULL,
  blocker_id uuid NOT NULL,
  blocked_id uuid NOT NULL,
  PRIMARY KEY (event_id, blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id),
  FOREIGN KEY (event_id, blocker_id) REFERENCES attendance(event_id, id) ON DELETE CASCADE,
  FOREIGN KEY (event_id, blocked_id) REFERENCES attendance(event_id, id) ON DELETE CASCADE
);

GRANT SELECT ON matching_block TO catalyst_api;
