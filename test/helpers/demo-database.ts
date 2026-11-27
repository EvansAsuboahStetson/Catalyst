import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { copyFile, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import pg from 'pg';
import { readRuntimeConfig } from '../../packages/config/src/runtime.js';
import { assertDatabaseBinding, openDatabase } from '../../packages/database/src/connection.js';
import { seedDemo } from '../../packages/database/src/demo-fixtures.js';
import { localEnv } from './config.js';

const run = promisify(execFile);

export async function openDemoDatabase(port: number, throughMigration?: string) {
  const name = 'demo_test_' + randomUUID().replaceAll('-', '');
  function connection(key: string, databaseName: string) {
    const address = new URL(localEnv[key]!);
    if (address.hostname !== '127.0.0.1' || address.pathname !== '/catalyst') {
      throw new Error('Demo acceptance requires the local Compose database');
    }
    address.pathname = '/' + databaseName;
    return address.toString();
  }
  const origin = 'http://127.0.0.1:' + port;
  const env = {
    ...localEnv, PORT: String(port), CATALYST_ORIGIN: origin,
    CATALYST_LOCAL_DEMO: '1', CATALYST_DEMO_SECRET: randomBytes(32).toString('hex'),
    DATABASE_URL: connection('DATABASE_URL', name),
    MIGRATION_DATABASE_URL: connection('MIGRATION_DATABASE_URL', name),
  };
  const config = readRuntimeConfig(env);
  const migrationConfig = readRuntimeConfig(env, 'migration');
  // Database cloning and cleanup can outlast the application's query deadline on CI.
  const admin = new pg.Pool({
    connectionString: connection('CATALYST_TEST_OWNER_DATABASE_URL', 'catalyst'),
    max: 1,
    connectionTimeoutMillis: 700,
    query_timeout: 30_000,
  });
  const owner = openDatabase(connection('CATALYST_TEST_OWNER_DATABASE_URL', name), 2);
  const database = openDatabase(config.databaseUrl);
  const migrator = openDatabase(migrationConfig.databaseUrl, 1);
  const worker = openDatabase(connection('CATALYST_TEST_WORKER_DATABASE_URL', name), 1);
  let created = false;

  async function close() {
    try {
      await Promise.all([database.end(), owner.end(), migrator.end(), worker.end()]);
      if (created) await admin.query('DROP DATABASE ' + name);
    } finally {
      await admin.end();
    }
  }
  const migrate = () => run(process.execPath, ['dist/packages/database/src/migrate.js'], {
    env: { ...process.env, ...env }, timeout: 60_000,
  });
  const seed = () => seedDemo(migrator, migrationConfig);

  async function migrateThrough(last: string) {
    await assertDatabaseBinding(migrator, migrationConfig);
    const source = 'packages/database/prisma/migrations';
    const names = await readdir(source);
    if (!names.includes(last)) throw new Error('Unknown migration fixture boundary');
    const directory = await mkdtemp(join(tmpdir(), 'catalyst-migration-'));
    try {
      const migrations = join(directory, 'migrations');
      const configPath = join(directory, 'prisma.config.mjs');
      await mkdir(migrations);
      await copyFile(join(source, 'migration_lock.toml'), join(migrations, 'migration_lock.toml'));
      await Promise.all(names.filter((name) => /^\d{14}_/.test(name) && name <= last)
        .map((name) => cp(join(source, name), join(migrations, name), { recursive: true })));
      await writeFile(configPath, 'export default {\n'
        + 'schema: ' + JSON.stringify(resolve('packages/database/prisma/schema.prisma')) + ',\n'
        + 'migrations: { path: ' + JSON.stringify(migrations) + ' },\n'
        + 'datasource: { url: process.env.MIGRATION_DATABASE_URL }\n};\n');
      await run(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy', '--config', configPath], {
        env: { ...process.env, ...env }, timeout: 60_000,
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  try {
    await assertDatabaseBinding(admin, config);
    await admin.query('CREATE DATABASE ' + name);
    created = true;
    const bootstrap = await readFile('packages/database/bootstrap/local.sql', 'utf8');
    await owner.query(bootstrap.replace(/^CREATE ROLE [^\n]+\n/gm, ''));
    if (throughMigration) await migrateThrough(throughMigration);
    else await migrate();
    await seed();
    return { config, origin, database, owner, worker, seed, migrate, close };
  } catch (error) {
    await close();
    throw error;
  }
}
