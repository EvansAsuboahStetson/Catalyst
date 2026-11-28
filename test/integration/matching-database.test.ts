import assert from 'node:assert/strict';
import { test } from 'node:test';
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
