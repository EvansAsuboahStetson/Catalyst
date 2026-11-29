import { existsSync } from 'node:fs';
import { readRuntimeConfig, readSourceCommit } from '../../../packages/config/src/runtime.js';
import { logEvent } from '../../../packages/config/src/log.js';
import { assertDatabaseBinding, openDatabase } from '../../../packages/database/src/connection.js';
import { startMatchingQueue } from './check-in/matching-queue.js';
import { readHostedCheckInConfig } from './hosted/config.js';
import { assertCheckInSchema, createFoundationServer } from './server.js';

async function start(): Promise<void> {
  const config = readRuntimeConfig();
  const hosted = readHostedCheckInConfig(config);
  const context = { environment: config.environment, sourceCommit: readSourceCommit(config.environment) };
  const database = openDatabase(config.databaseUrl);
  database.on('error', () => logEvent('api', 'database-connection-interrupted', 'error', context));
  const checkReadiness = async () => {
    await assertDatabaseBinding(database, config, true);
    if (hosted) await assertCheckInSchema(database, hosted.mode === 'staging');
    else if (config.demo) await database.query('SELECT 1 FROM foundation_app.event LIMIT 0');
  };
  let server: Awaited<ReturnType<typeof createFoundationServer>> | undefined;
  let retentionTimer: ReturnType<typeof setInterval> | undefined;
  let stopMatching: (() => Promise<void>) | undefined;
  try {
    await checkReadiness();
    server = await createFoundationServer(config, checkReadiness, database, hosted);
    const containerBind = process.env.CATALYST_COMPOSE_LOOPBACK === '1' && existsSync('/.dockerenv');
    await server.app.listen(config.port, config.demo && !containerBind ? '127.0.0.1' : '0.0.0.0');
    const matchingSetting = process.env.CATALYST_STAGING_MATCHING;
    if (matchingSetting !== undefined && matchingSetting !== '0' && matchingSetting !== '1') {
      throw new Error('Invalid CATALYST_STAGING_MATCHING');
    }
    if ((config.demo || hosted?.mode === 'staging') && matchingSetting !== '0') {
      stopMatching = await startMatchingQueue(database, () => logEvent('api', 'matching-queue-error', 'error', context));
    }
    if (hosted || config.demo) {
      const pruneGuestData = () => {
        void database.query('SELECT foundation_app.prune_safety_reports()')
          .catch(() => logEvent('api', 'safety-report-retention-error', 'error', context));
        void database.query('SELECT foundation_app.prune_post_activity()')
          .catch(() => logEvent('api', 'post-activity-retention-error', 'error', context));
      };
      pruneGuestData();
      retentionTimer = setInterval(pruneGuestData, 60 * 60_000);
    }
    logEvent('api', stopMatching ? 'matching-queue-enabled' : 'matching-queue-disabled', 'ok', context);
  } catch (error) {
    await server?.close();
    await database.end();
    throw error;
  }
  logEvent('api', 'listening', 'ok', context);

  const shutdown = () => {
    clearInterval(retentionTimer);
    process.removeListener('SIGINT', shutdown);
    process.removeListener('SIGTERM', shutdown);
    void Promise.all([server.close(), stopMatching?.()]).finally(() => database.end()).catch(() => {
      logEvent('api', 'shutdown-failed', 'error', context);
      process.exitCode = 1;
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

start().catch(() => {
  logEvent('api', 'startup-rejected', 'error');
  process.exitCode = 1;
});
