BEGIN;

CREATE OR REPLACE FUNCTION foundation_app.prune_expired_guest_previews() RETURNS integer
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog
AS $$
  WITH expired AS MATERIALIZED (
    SELECT s.id
    FROM foundation_app.event e
    JOIN foundation_app.guest_session s ON s.event_id = e.id
    WHERE s.expires_at <= statement_timestamp()
      AND NOT EXISTS (
        SELECT 1 FROM foundation_app.attendance a
        WHERE a.event_id = s.event_id AND a.guest_session_id = s.id
      )
    ORDER BY s.expires_at, s.id
    LIMIT 1000
    FOR UPDATE OF e, s SKIP LOCKED
  ), removed AS (
    DELETE FROM foundation_app.guest_session s
    USING expired
    WHERE s.id = expired.id
    RETURNING s.id
  ), spent_limits AS MATERIALIZED (
    SELECT r.event_id, r.bucket
    FROM foundation_app.event e
    JOIN foundation_app.join_rate_limit r ON r.event_id = e.id
    -- Keep every bucket that can still count toward the five-minute entry-code limit.
    WHERE NOT EXISTS (
      SELECT 1 FROM unnest(r.failure_times) AS failures(attempt)
      WHERE attempt > statement_timestamp() - interval '5 minutes'
    )
    ORDER BY r.event_id, r.bucket
    LIMIT 1000
    -- Use the event lock shared by check-in and preview cleanup.
    FOR UPDATE OF e, r SKIP LOCKED
  ), removed_limits AS (
    DELETE FROM foundation_app.join_rate_limit r
    USING spent_limits
    WHERE r.event_id = spent_limits.event_id AND r.bucket = spent_limits.bucket
  )
  SELECT count(*)::integer FROM removed;
$$;

COMMIT;
