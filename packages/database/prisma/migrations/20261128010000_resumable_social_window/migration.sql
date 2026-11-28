SET search_path TO foundation_app;

ALTER TABLE attendance
  ADD COLUMN window_remaining_ms bigint,
  ADD COLUMN window_version integer NOT NULL DEFAULT 0 CHECK (window_version >= 0);

-- Legacy pauses have no recoverable duration.
UPDATE attendance
SET window_state = CASE WHEN window_state = 'PAUSED' THEN 'CLOSED' ELSE window_state END,
    window_version = 1
WHERE window_revision > 0;

ALTER TABLE attendance
  ADD CHECK (
    (window_state = 'PAUSED' AND window_remaining_ms IS NOT NULL AND window_remaining_ms > 0)
    OR (window_state <> 'PAUSED' AND window_remaining_ms IS NULL)
  );

GRANT UPDATE (window_remaining_ms, window_version) ON attendance TO catalyst_api;
