import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { readRuntimeConfig, readSourceCommit } from '../../../packages/config/src/runtime.js';
import { logEvent } from '../../../packages/config/src/log.js';
import { assertDatabaseBinding, openDatabase, pruneHeartbeats, writeHeartbeat } from '../../../packages/database/src/connection.js';

const heartbeatIntervalMs = 15_000;

async function runWorker(): Promise<void> {
  const config = readRuntimeConfig();
  const sourceCommit = readSourceCommit(config.environment);
  const context = { environment: config.environment, sourceCommit };
  const database = openDatabase(config.databaseUrl, 2);
  database.on('error', () => logEvent('worker', 'database-connection-interrupted', 'error', context));
  const shutdown = new AbortController();
  process.once('SIGTERM', () => shutdown.abort());
  process.once('SIGINT', () => shutdown.abort());
  const instanceId = randomUUID();

  try {
    await assertDatabaseBinding(database, config, true);
    await pruneHeartbeats(database);
    await writeHeartbeat(database, config, instanceId, sourceCommit);
    logEvent('worker', 'ready', 'ok', context);
    let cleanupUnavailable = false;
    while (!shutdown.signal.aborted) {
      try {
        await delay(heartbeatIntervalMs, undefined, { signal: shutdown.signal });
      } catch (error) {
        if (shutdown.signal.aborted) break;
        throw error;
      }
      try {
        await writeHeartbeat(database, config, instanceId, sourceCommit);
      } catch {
        logEvent('worker', 'heartbeat-unavailable', 'error', context);
      }
      try {
        await database.query('SELECT foundation_app.prune_expired_guest_previews()');
        cleanupUnavailable = false;
      } catch {
        if (!cleanupUnavailable) logEvent('worker', 'guest-preview-cleanup-unavailable', 'error', context);
        cleanupUnavailable = true;
      }
    }
  } finally {
    await database.end();
  }
}

runWorker().catch(() => {
  logEvent('worker', 'startup-rejected', 'error');
  process.exitCode = 1;
});
