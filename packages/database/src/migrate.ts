import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { readRuntimeConfig } from '../../config/src/runtime.js';
import { logEvent } from '../../config/src/log.js';
import { assertDatabaseBinding, openDatabase } from './connection.js';

async function migrate(): Promise<void> {
  const startedAt = Date.now();
  const config = readRuntimeConfig(process.env, 'migration');
  const database = openDatabase(config.databaseUrl, 1);
  try {
    await assertDatabaseBinding(database, config);
  } finally {
    await database.end();
  }
  const result = spawnSync(resolve('node_modules/.bin/prisma'), [
    'migrate', 'deploy', '--config', 'packages/database/prisma.config.ts',
  ], {
    env: { ...process.env, MIGRATION_DATABASE_URL: config.databaseUrl },
    timeout: 25 * 60 * 1000,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    const errorCode = result.stderr?.match(/\bP\d{4}\b/)?.[0];
    logEvent('migration', errorCode ? 'migration-' + errorCode : 'migration-error', 'error');
    process.exitCode = 1;
    return;
  }
  logEvent('migration', 'migration-applied', 'ok', {
    environment: config.environment,
    durationMs: Date.now() - startedAt,
  });
}

migrate().catch(() => {
  logEvent('migration', 'preflight-rejected', 'error');
  process.exitCode = 1;
});
