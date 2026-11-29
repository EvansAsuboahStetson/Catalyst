import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createMatchingOffer } from '../../apps/api/src/check-in/matching-offers.js';
import { guestOffer } from '../../apps/api/src/check-in/matching-responses.js';
import { demoOrganizationId, demoOrganizerId } from '../../packages/database/src/demo-fixtures.js';
import { openDemoDatabase } from '../helpers/demo-database.js';
import { readRuntimeConfig } from '../../packages/config/src/runtime.js';
import { assertDatabaseBinding, openDatabase } from '../../packages/database/src/connection.js';

test('AC-006-02: the database enforces one active hold per event guest', async () => {
  const config = readRuntimeConfig();
  assert.equal(config.environment, 'local');
  const db = openDatabase(config.databaseUrl);
  try {
    await assertDatabaseBinding(db, config, true);
    const { rows } = await db.query<{indisunique: boolean; columns: string[]}>(
      `SELECT i.indisunique, ARRAY(
          SELECT a.attname::text FROM unnest(i.indkey) WITH ORDINALITY AS k(attnum, position)
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
          ORDER BY k.position
        ) AS columns
        FROM pg_index i
        WHERE i.indrelid = 'foundation_app.matching_hold'::regclass AND i.indisprimary`,
    );
    assert.deepEqual(rows, [{ indisunique: true, columns: ['event_id', 'attendance_id'] }]);
  } finally {
    await db.end();
  }
});

test('AC-007-08: runtime can read and write nullable lifecycle fields after upgrading', async () => {
  const config = readRuntimeConfig();
  assert.equal(config.environment, 'local');
  const db = openDatabase(config.databaseUrl);
  try {
    await assertDatabaseBinding(db, config, true);
    await db.query(`UPDATE foundation_app.matching_offer SET
      confirmed_at = NULL, arrival_deadline = NULL, started_at = NULL, finish_deadline = NULL,
      terminal_at = NULL, group_code = NULL, assigned_zone_id = NULL
      WHERE false`);
    await db.query(`UPDATE foundation_app.matching_invitation SET arrived_at = NULL, completed_at = NULL
      WHERE false`);
    const { rows } = await db.query<{ column_name: string; is_nullable: string }>(
      `SELECT column_name, is_nullable FROM information_schema.columns
       WHERE table_schema = 'foundation_app' AND table_name = 'matching_offer'
         AND column_name IN ('confirmed_at', 'arrival_deadline', 'started_at', 'finish_deadline',
                            'terminal_at', 'group_code', 'assigned_zone_id')
       ORDER BY column_name`,
    );
    assert.equal(rows.length, 7);
    assert.ok(rows.every(({ is_nullable }) => is_nullable === 'YES'));
  } finally {
    await db.end();
  }
});

test('AC-007-08: upgrade preserves legacy offers and their original cleanup', async (t) => {
  const { owner, database, migrate, close } = await openDemoDatabase(3037, '20261128080000_meeting_point_matching');
  t.after(close);
  const eventId = randomUUID();
  const invitationId = randomUUID();
  const guestId = randomUUID();
  const attendanceId = randomUUID();
  const offerId = randomUUID();
  const zoneId = randomUUID();
  await owner.query(
    `INSERT INTO foundation_app.event (id, organization_id, title, category, time_zone, starts_at, ends_at, state, capacity)
     VALUES ($1, $2, 'Legacy activity', 'social', 'UTC', now() - interval '20 minutes', now() + interval '20 minutes', 'PAUSED', 2)`,
    [eventId, demoOrganizationId],
  );
  await owner.query(
    `INSERT INTO foundation_app.join_invitation (id, event_id, issued_by, token_digest, expires_at)
     VALUES ($1, $2, $3, $1::uuid::text, now() + interval '20 minutes')`,
    [invitationId, eventId, demoOrganizerId],
  );
  await owner.query(
    `INSERT INTO foundation_app.guest_session (id, event_id, invitation_id, token_digest, expires_at)
     VALUES ($1, $2, $3, $1::uuid::text, now() + interval '20 minutes')`, [guestId, eventId, invitationId],
  );
  await owner.query(
    `INSERT INTO foundation_app.attendance
      (id, event_id, guest_session_id, display_name, policy_version, adult_attested)
     VALUES ($1, $2, $3, 'Legacy guest', 'local-demo-v1', true)`, [attendanceId, eventId, guestId],
  );
  await owner.query(
    `INSERT INTO foundation_app.activity_zone
      (id, event_id, name, directions, accessibility, capacity, approved, starts_at, ends_at)
     VALUES ($1, $2, 'Legacy area', 'By the door', 'Step-free', 2, true, now() - interval '20 minutes', now() + interval '20 minutes')`,
    [zoneId, eventId],
  );
  await owner.query(
    `INSERT INTO foundation_app.matching_offer (event_id, id, crew_id, crew_version, template_code, template_version,
        state, created_at, deadline)
     SELECT $1, CASE WHEN state = 'CONFIRMED' THEN $2::uuid ELSE gen_random_uuid() END, gen_random_uuid(), 1,
       'conversation-starter', 1, state, now() - interval '3 minutes', now() - interval '90 seconds'
     FROM unnest(ARRAY['OFFERED', 'CONFIRMED', 'EXPIRED']) AS original(state)`,
    [eventId, offerId],
  );
  await owner.query(
    `INSERT INTO foundation_app.matching_invitation (event_id, offer_id, attendance_id, accepted_at)
     VALUES ($1, $2, $3, now() - interval '2 minutes')`, [eventId, offerId, attendanceId],
  );
  await owner.query('INSERT INTO foundation_app.matching_hold VALUES ($1, $2, $3)', [eventId, attendanceId, offerId]);
  await owner.query(
    `INSERT INTO foundation_app.matching_reservation
     VALUES ($1, $2, $3, now() - interval '3 minutes', now() + interval '5 minutes', 2)`, [eventId, offerId, zoneId],
  );
  await migrate();
  await migrate();
  const preserved = await owner.query(
    `SELECT state, confirmed_at, arrival_deadline, started_at, finish_deadline, terminal_at, group_code
     FROM foundation_app.matching_offer WHERE event_id = $1 ORDER BY state`, [eventId],
  );
  assert.deepEqual(preserved.rows, ['CONFIRMED', 'EXPIRED', 'OFFERED'].map((state) => ({
    state, confirmed_at: null, arrival_deadline: null, started_at: null,
    finish_deadline: null, terminal_at: null, group_code: null,
  })));
  const legacy = await guestOffer(database, eventId, attendanceId);
  assert.equal(legacy?.zone, 'Legacy area');
  assert.equal(legacy?.arrivalDeadline, null);
  assert.equal(legacy?.arrived, false);
  assert.equal(legacy?.done, false);
  await owner.query(
    "UPDATE foundation_app.matching_reservation SET ends_at = now() - interval '1 second' WHERE offer_id = $1", [offerId],
  );
  assert.equal(await createMatchingOffer(database, eventId), null);
  assert.equal(await guestOffer(database, eventId, attendanceId), null);
  const holds = await owner.query('SELECT 1 FROM foundation_app.matching_hold WHERE offer_id = $1', [offerId]);
  assert.equal(holds.rowCount, 0);
  assert.equal((await guestOffer(database, eventId, attendanceId, offerId))?.state, 'CONFIRMED');
});
