BEGIN;
SET LOCAL search_path = foundation_app, pg_catalog;

CREATE INDEX guest_session_expiry_idx ON guest_session (expires_at, id);

CREATE FUNCTION prune_expired_guest_previews() RETURNS integer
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
    -- Use the same event lock as check-in and leave busy events for the next batch.
    FOR UPDATE OF e, s SKIP LOCKED
  ), removed AS (
    DELETE FROM foundation_app.guest_session s
    USING expired
    WHERE s.id = expired.id
    RETURNING s.id
  )
  SELECT count(*)::integer FROM removed;
$$;

REVOKE ALL ON FUNCTION prune_expired_guest_previews() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION prune_expired_guest_previews() TO catalyst_worker;

COMMIT;
