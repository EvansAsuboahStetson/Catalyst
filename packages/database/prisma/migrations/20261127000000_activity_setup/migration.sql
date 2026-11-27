CREATE TABLE activity_zone (
  id uuid PRIMARY KEY,
  event_id uuid NOT NULL REFERENCES event(id),
  name text NOT NULL,
  directions text NOT NULL,
  accessibility text NOT NULL,
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 200),
  approved boolean NOT NULL,
  closed boolean NOT NULL DEFAULT false,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  resources text[] NOT NULL DEFAULT '{}'
);
CREATE INDEX activity_zone_event_id_idx ON activity_zone (event_id);
GRANT SELECT, INSERT, UPDATE ON activity_zone TO catalyst_api;

ALTER TABLE activity_template ADD COLUMN required_resources text[] NOT NULL DEFAULT '{}';
INSERT INTO activity_template
  (code, version, name, duration_minutes, group_min, group_max, accessibility, required_resources)
VALUES ('table-trivia', 1, 'Table trivia', 10, 2, 6, 'Seated play with questions read aloud', ARRAY['table']);

ALTER TABLE event_activity ADD COLUMN suspended boolean NOT NULL DEFAULT false;
CREATE TABLE event_activity_selection (
  event_id uuid NOT NULL REFERENCES event(id),
  template_code text NOT NULL,
  template_version integer NOT NULL,
  enabled boolean NOT NULL,
  suspended boolean NOT NULL DEFAULT false,
  PRIMARY KEY (event_id, template_code, template_version),
  FOREIGN KEY (template_code, template_version) REFERENCES activity_template(code, version),
  CHECK ((template_code, template_version) <> ('conversation-starter', 1))
);
GRANT SELECT, INSERT, UPDATE ON event_activity_selection TO catalyst_api;
