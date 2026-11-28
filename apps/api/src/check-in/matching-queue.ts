import type { Pool } from 'pg';
import { PgBoss } from 'pg-boss';
import { transaction } from '../../../../packages/database/src/transaction.js';
import { createMatchingOffer } from './matching-offers.js';

const queueName = 'matching-events';
const sweepMs = 4000;

export async function startMatchingQueue(database: Pool, reportError: () => void) {
  const boss = new PgBoss({
    schema: 'foundation_app', migrate: false, createSchema: false, schedule: false, supervise: false,
    db: { executeSql: (sql, values) => database.query(sql, values) },
  });
  boss.on('error', reportError);
  let stopping = false;
  let timer: ReturnType<typeof setTimeout>;
  let sweep: Promise<void>;

  async function enqueueEvents() {
    const { rows: overdue } = await database.query<{ id: string; retryCount: number }>(
      `SELECT id, retry_count AS "retryCount" FROM foundation_app.job
       WHERE name = $1 AND state = 'active' AND started_on + expire_seconds * interval '1 second' <= clock_timestamp()
       LIMIT 50`, [queueName],
    );
    if (overdue.length) await boss.fail(queueName, overdue);
    await database.query(
      `DELETE FROM foundation_app.job WHERE name = $1 AND state IN ('completed', 'cancelled', 'failed')
       AND completed_on < clock_timestamp() - interval '7 days'`, [queueName],
    );
    await transaction(database, async (client) => {
      const { rows: events } = await client.query<{ id: string }>(
        `SELECT id FROM foundation_app.event e
         WHERE (e.state = 'LIVE' AND clock_timestamp() >= e.starts_at AND clock_timestamp() < e.ends_at
           AND EXISTS (SELECT 1 FROM foundation_app.crew c WHERE c.event_id = e.id AND c.locked))
           OR EXISTS (SELECT 1 FROM foundation_app.matching_hold h WHERE h.event_id = e.id)
           OR EXISTS (SELECT 1 FROM foundation_app.matching_outbox o WHERE o.event_id = e.id AND o.published_at IS NULL)
         ORDER BY id`,
      );
      for (const { id } of events) {
        const job = await boss.send(queueName, { eventId: id }, {
          singletonKey: id, db: { executeSql: (sql, values) => client.query(sql, values) },
        });
        if (job) await client.query(
          `UPDATE foundation_app.matching_outbox SET published_at = clock_timestamp()
           WHERE event_id = $1 AND published_at IS NULL`, [id],
        );
      }
    });
  }

  function tick() {
    sweep = enqueueEvents().catch(reportError).finally(() => {
      if (!stopping) timer = setTimeout(tick, sweepMs);
    });
  }

  try {
    await boss.start();
    await boss.work<{ eventId: string }>(queueName, { pollingIntervalSeconds: 1 }, async ([job]) => {
      if (!job) return;
      try {
        await createMatchingOffer(database, job.data.eventId);
      } catch (error) {
        reportError();
        throw error;
      }
    });
    tick();
  } catch (error) {
    await boss.stop();
    throw error;
  }
  return async () => {
    stopping = true;
    clearTimeout(timer);
    await sweep;
    await boss.stop({ graceful: true });
  };
}
