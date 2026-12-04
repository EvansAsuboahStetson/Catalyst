import type { Pool } from 'pg';
import { PgBoss } from 'pg-boss';
import { transaction } from '../../../../packages/database/src/transaction.js';
import { createMatchingOffer } from './matching-offers.js';

const queueName = 'matching-events';
const sweepMs = 4000;
// Covers the ten-crew pilot burst while bounding how much work one event job can do.
const maxOffersPerJob = 16;

export async function startMatchingQueue(database: Pool, reportError: () => void) {
  const boss = new PgBoss({
    schema: 'pgboss', migrate: false, createSchema: false, schedule: false, supervise: false,
    db: { executeSql: (sql, values) => database.query(sql, values) },
  });
  boss.on('error', reportError);
  let stopping = false;
  let timer: ReturnType<typeof setTimeout>;
  let sweep: Promise<void>;

  async function enqueueEvents() {
    const { rows: overdue } = await database.query<{ id: string; retryCount: number }>(
      `SELECT id, retry_count AS "retryCount" FROM pgboss.job
       WHERE name = $1 AND state = 'active' AND started_on + expire_seconds * interval '1 second' <= clock_timestamp()
       LIMIT 50`, [queueName],
    );
    if (overdue.length) await boss.fail(queueName, overdue);
    await database.query(
      `DELETE FROM pgboss.job WHERE name = $1 AND state IN ('completed', 'cancelled', 'failed')
       AND completed_on < clock_timestamp() - interval '7 days'`, [queueName],
    );
    await transaction(database, async (client) => {
      const { rows: events } = await client.query<{ id: string }>(
        `WITH sweep AS (SELECT statement_timestamp() AS now)
         SELECT e.id FROM foundation_app.event e CROSS JOIN sweep
         WHERE (e.state = 'LIVE' AND sweep.now >= e.starts_at AND sweep.now < e.ends_at
           AND EXISTS (SELECT 1 FROM foundation_app.activity_zone z WHERE z.event_id = e.id
             AND z.approved AND z.accessible_route_confirmed AND NOT z.closed AND z.capacity >= 2)
           AND EXISTS (
             SELECT 1 FROM foundation_app.crew c
             JOIN foundation_app.crew_member m ON (m.event_id, m.crew_id) = (c.event_id, c.id)
             WHERE c.event_id = e.id AND c.locked
               AND NOT EXISTS (
                 SELECT 1 FROM foundation_app.matching_offer o WHERE (o.event_id, o.crew_id) = (c.event_id, c.id)
                 AND (o.retry_after > sweep.now OR ((o.state = 'CONFIRMED' OR o.confirmed_at IS NOT NULL) AND o.crew_version = c.version))
               )
               AND NOT EXISTS (
                 SELECT 1 FROM foundation_app.matching_hold h
                 WHERE (h.event_id, h.attendance_id) = (m.event_id, m.attendance_id)
               )
             GROUP BY c.id HAVING count(*) = 2 AND bool_and(m.consented)
           ))
           OR EXISTS (SELECT 1 FROM foundation_app.matching_offer o
             WHERE o.event_id = e.id AND (
               (o.state = 'OFFERED' AND o.deadline <= sweep.now)
               OR (o.state = 'CONFIRMED' AND o.arrival_deadline <= sweep.now)
               OR (o.state = 'IN_PROGRESS' AND o.finish_deadline <= sweep.now)
             ))
           OR EXISTS (
             SELECT 1 FROM foundation_app.matching_hold h
             JOIN foundation_app.matching_offer o ON (o.event_id, o.id) = (h.event_id, h.offer_id)
             JOIN foundation_app.matching_reservation r ON (r.event_id, r.offer_id) = (h.event_id, h.offer_id)
             WHERE h.event_id = e.id AND o.state = 'CONFIRMED' AND o.confirmed_at IS NULL AND r.ends_at <= sweep.now
           )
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
        // Each offer commits separately so other event operations can acquire the lock between offers.
        for (let count = 0; count < maxOffersPerJob && !stopping; count++) {
          // A busy event lock also returns null. The next sweep retries eligible crews.
          if (!await createMatchingOffer(database, job.data.eventId)) break;
        }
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
