SET search_path TO foundation_app;

ALTER TABLE attendance
  ADD COLUMN window_state text NOT NULL DEFAULT 'CLOSED',
  ADD COLUMN window_expires_at timestamptz,
  ADD COLUMN window_revision integer NOT NULL DEFAULT 0,
  ADD CHECK (window_state IN ('OPEN', 'PAUSED', 'CLOSED')),
  ADD CHECK ((window_state = 'OPEN') = (window_expires_at IS NOT NULL)),
  ADD CHECK (window_revision >= 0);

GRANT UPDATE (window_state, window_expires_at, window_revision) ON attendance TO catalyst_api;
