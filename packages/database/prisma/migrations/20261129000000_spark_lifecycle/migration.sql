BEGIN;
SET LOCAL search_path TO foundation_app;

ALTER TABLE matching_offer
  DROP CONSTRAINT matching_offer_state_check,
  ADD CONSTRAINT matching_offer_state_check CHECK (
    state IN ('OFFERED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'ABANDONED', 'CANCELLED', 'EXPIRED')
  ),
  ADD COLUMN confirmed_at timestamptz,
  ADD COLUMN arrival_deadline timestamptz,
  ADD COLUMN started_at timestamptz,
  ADD COLUMN finish_deadline timestamptz,
  ADD COLUMN terminal_at timestamptz,
  ADD COLUMN group_code text,
  ADD COLUMN assigned_zone_id uuid,
  ADD FOREIGN KEY (event_id, assigned_zone_id) REFERENCES activity_zone(event_id, id),
  ADD CONSTRAINT matching_offer_lifecycle_fields_check CHECK (
    (confirmed_at IS NULL AND state IN ('OFFERED', 'CONFIRMED', 'CANCELLED', 'EXPIRED')
      AND arrival_deadline IS NULL AND group_code IS NULL AND assigned_zone_id IS NULL
      AND started_at IS NULL AND finish_deadline IS NULL)
    OR
    (confirmed_at IS NOT NULL AND state IN ('CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'ABANDONED', 'CANCELLED')
      AND arrival_deadline IS NOT NULL AND group_code IS NOT NULL AND assigned_zone_id IS NOT NULL
      AND (started_at IS NULL) = (finish_deadline IS NULL)
      AND (state <> 'CONFIRMED' OR started_at IS NULL)
      AND (state NOT IN ('IN_PROGRESS', 'COMPLETED') OR started_at IS NOT NULL)
      AND (state IN ('COMPLETED', 'ABANDONED', 'CANCELLED')) = (terminal_at IS NOT NULL))
  ),
  ADD CHECK (arrival_deadline >= confirmed_at),
  ADD CHECK (started_at >= confirmed_at AND started_at < arrival_deadline),
  ADD CHECK (finish_deadline > started_at),
  ADD CHECK (terminal_at >= COALESCE(started_at, confirmed_at, created_at));

ALTER TABLE matching_invitation
  ADD COLUMN arrived_at timestamptz,
  ADD COLUMN completed_at timestamptz,
  ADD CHECK (arrived_at IS NULL OR (accepted_at IS NOT NULL AND arrived_at >= accepted_at)),
  ADD CHECK (completed_at IS NULL OR (arrived_at IS NOT NULL AND completed_at >= arrived_at));

CREATE INDEX matching_offer_arrival_due_idx ON matching_offer (arrival_deadline, event_id)
  WHERE state = 'CONFIRMED' AND arrival_deadline IS NOT NULL;
CREATE INDEX matching_offer_finish_due_idx ON matching_offer (finish_deadline, event_id)
  WHERE state = 'IN_PROGRESS';
CREATE UNIQUE INDEX matching_offer_event_group_code_idx ON matching_offer (event_id, group_code)
  WHERE group_code IS NOT NULL;

GRANT UPDATE (confirmed_at, arrival_deadline, started_at, finish_deadline, terminal_at, group_code, assigned_zone_id)
  ON matching_offer TO catalyst_api;
GRANT UPDATE (arrived_at, completed_at) ON matching_invitation TO catalyst_api;
COMMIT;
