ALTER TABLE foundation_app.activity_zone
  ADD COLUMN whole_event boolean NOT NULL DEFAULT false;

UPDATE foundation_app.activity_zone AS zone
SET whole_event = true
FROM foundation_app.event AS event
WHERE zone.event_id = event.id
  AND NOT zone.closed
  AND zone.starts_at = event.starts_at
  AND zone.ends_at = event.ends_at;
