import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createFoundationServer } from '../../dist/apps/api/src/server.js';
import { readRuntimeConfig } from '../../packages/config/src/runtime.js';
import { assertDatabaseBinding, openDatabase, writeHeartbeat } from '../../packages/database/src/connection.js';

test('checks the local binding, isolates DDL roles, and upserts a single heartbeat', async () => {
  const config = readRuntimeConfig();
  assert.equal(config.environment, 'local');
  const runtime = openDatabase(config.databaseUrl);
  const worker = openDatabase(process.env.CATALYST_TEST_WORKER_DATABASE_URL!);
  const instanceId = randomUUID();
  try {
    await assertDatabaseBinding(runtime, config, true);
    await assertDatabaseBinding(worker, config, true);
    await assert.rejects(assertDatabaseBinding(runtime, {
      environment: 'local', databaseBinding: randomUUID(),
    }), /Database identity mismatch/);
    await assert.rejects(runtime.query('CREATE TABLE foundation_app.runtime_test (id int)'), { code: '42501' });

    await writeHeartbeat(worker, config, instanceId, 'local');
    await writeHeartbeat(worker, config, instanceId, 'local');
    const heartbeat = await worker.query(
      'SELECT started_at, observed_at FROM foundation_app.worker_heartbeat WHERE instance_id = $1',
      [instanceId],
    );
    assert.equal(heartbeat.rowCount, 1);
    assert.ok(heartbeat.rows[0].observed_at >= heartbeat.rows[0].started_at);
    await assert.rejects(writeHeartbeat(worker, { ...config, databaseBinding: randomUUID() }, randomUUID(), 'local'));
  } finally {
    await worker.query('DELETE FROM foundation_app.worker_heartbeat WHERE instance_id = $1', [instanceId]);
    await Promise.all([runtime.end(), worker.end()]);
  }
});

test('refuses hosted startup without managed sign-in', async () => {
  const config = readRuntimeConfig();
  await assert.rejects(createFoundationServer({ ...config, environment: 'staging' }, async () => {}), /managed tester login/);
  await assert.rejects(createFoundationServer({ ...config, environment: 'production' }, async () => {}), /managed organizer sign-in/);
});

test('the real database probe degrades within two seconds and recovers', async () => {
  const config = readRuntimeConfig();
  assert.equal(config.environment, 'local');
  const runtime = openDatabase(config.databaseUrl);
  const owner = openDatabase(process.env.CATALYST_TEST_OWNER_DATABASE_URL!);
  await assertDatabaseBinding(owner, config);
  const server = await createFoundationServer(config, () => assertDatabaseBinding(runtime, config, true));
  const locker = await owner.connect();
  try {
    await server.app.listen(0, '127.0.0.1');
    const url = await server.app.getUrl();
    assert.equal((await fetch(url + '/health/ready')).status, 200);
    await locker.query('BEGIN');
    await locker.query('LOCK TABLE foundation_control.environment_identity IN ACCESS EXCLUSIVE MODE');
    const started = performance.now();
    const response = await fetch(url + '/health/ready');
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { status: 'unavailable' });
    assert.ok(performance.now() - started < 2000);
    assert.equal((await fetch(url + '/health/live')).status, 200);
    await locker.query('ROLLBACK');
    assert.equal((await fetch(url + '/health/ready')).status, 200);
  } finally {
    await locker.query('ROLLBACK');
    locker.release();
    await server.close();
    await Promise.all([runtime.end(), owner.end()]);
  }
});
