import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { PrismaPg } from '@prisma/adapter-pg';
import { fromPrisma, PgBoss } from 'pg-boss';
import { PrismaClient } from '../../packages/database/generated/client.js';
import { readRuntimeConfig } from '../../packages/config/src/runtime.js';
import { assertDatabaseBinding, openDatabase } from '../../packages/database/src/connection.js';

test('Prisma commit, rollback, interrupted relay, and idempotent effect on PostgreSQL', async () => {
  const config = readRuntimeConfig();
  assert.equal(config.environment, 'local');
  const connectionString = process.env.CATALYST_TEST_OWNER_DATABASE_URL!;
  const database = openDatabase(connectionString);
  const schema = 'proof_' + randomUUID().replaceAll('-', '');
  const queueSchema = schema + '_queue';
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  let boss: PgBoss | undefined;
  let initialized = false;
  const newQueue = () => new PgBoss({ connectionString, schema: queueSchema, schedule: false, supervise: false });

  async function persist(tx: Pick<PrismaClient, '$executeRawUnsafe'>, id: string) {
    await tx.$executeRawUnsafe('INSERT INTO ' + schema + '.fixture (id) VALUES ($1)', id);
    await tx.$executeRawUnsafe('INSERT INTO ' + schema + '.outbox (id) VALUES ($1)', id);
  }

  try {
    await assertDatabaseBinding(database, config);
    await database.query('CREATE SCHEMA ' + schema);
    initialized = true;
    await database.query('CREATE TABLE ' + schema + '.fixture (id text PRIMARY KEY)');
    await database.query('CREATE TABLE ' + schema + '.outbox (id text PRIMARY KEY, dispatched boolean NOT NULL DEFAULT false)');
    await database.query('CREATE TABLE ' + schema + '.effect (id text PRIMARY KEY)');

    const first = newQueue();
    boss = first;
    await first.start();
    await first.createQueue('reconcile');
    await assert.rejects(prisma.$transaction(async (tx) => {
      await persist(tx, 'rollback');
      await first.send('reconcile', { id: 'rollback' }, { db: fromPrisma(tx) });
      throw new Error('synthetic rollback');
    }), /synthetic rollback/);
    assert.equal((await database.query('SELECT id FROM ' + schema + '.fixture')).rowCount, 0);
    assert.equal((await database.query('SELECT id FROM ' + schema + '.outbox')).rowCount, 0);
    assert.deepEqual(await first.fetch('reconcile'), []);

    await prisma.$transaction((tx) => persist(tx, 'committed'));
    assert.deepEqual(await first.fetch('reconcile'), []);
    const pending = await database.query<{ id: string }>('SELECT id FROM ' + schema + '.outbox WHERE NOT dispatched');
    assert.deepEqual(pending.rows, [{ id: 'committed' }]);
    await first.send('reconcile', pending.rows[0]);
    await first.stop();

    const restarted = newQueue();
    boss = restarted;
    await restarted.start();
    const retry = await database.query<{ id: string }>('SELECT id FROM ' + schema + '.outbox WHERE NOT dispatched');
    for (const row of retry.rows) {
      await restarted.send('reconcile', row);
      await database.query('UPDATE ' + schema + '.outbox SET dispatched = true WHERE id = $1', [row.id]);
    }

    const jobs = await restarted.fetch<{ id: string }>('reconcile', { batchSize: 10 });
    assert.equal(jobs.length, 2);
    for (const job of jobs) {
      await database.query('INSERT INTO ' + schema + '.effect (id) VALUES ($1) ON CONFLICT DO NOTHING', [job.data.id]);
      await restarted.complete('reconcile', job.id);
    }
    assert.deepEqual((await database.query('SELECT id FROM ' + schema + '.effect')).rows, [{ id: 'committed' }]);
  } finally {
    await boss?.stop();
    await prisma.$disconnect();
    if (initialized) {
      await database.query('DROP SCHEMA IF EXISTS ' + queueSchema + ' CASCADE');
      await database.query('DROP SCHEMA ' + schema + ' CASCADE');
    }
    await database.end();
  }
});
