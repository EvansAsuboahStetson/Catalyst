import { logEvent } from '../../config/src/log.js';
import { readRuntimeConfig } from '../../config/src/runtime.js';
import { openDatabase } from './connection.js';
import { seedDemo } from './demo-fixtures.js';

async function run() {
  const config = readRuntimeConfig(process.env, 'migration');
  const database = openDatabase(config.databaseUrl, 1);
  try {
    await seedDemo(database, config);
    logEvent('demo-seed', 'fixtures-ready', 'ok', { environment: config.environment });
  } finally {
    await database.end();
  }
}

run().catch(() => {
  logEvent('demo-seed', 'fixtures-rejected', 'error');
  process.exitCode = 1;
});
