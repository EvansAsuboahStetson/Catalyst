ALTER TABLE foundation_app.activity_zone
  ADD COLUMN meeting_point boolean NOT NULL DEFAULT false,
  ADD COLUMN travel_time text CHECK (travel_time IN ('same-space', 'one-minute', 'three-minutes', 'longer', 'unknown')),
  ADD COLUMN step_free text CHECK (step_free IN ('yes', 'no', 'unknown'));

CREATE UNIQUE INDEX activity_zone_meeting_point_idx
  ON foundation_app.activity_zone (event_id) WHERE meeting_point;
