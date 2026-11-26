import { readFileSync } from 'node:fs';

export type Environment = 'local' | 'staging' | 'production';

export interface RuntimeConfig {
  environment: Environment;
  databaseBinding: string;
  databaseUrl: string;
  origin: string;
  auth: { issuer: string; audience: string };
  localTesterGate: boolean;
  demo?: { secret: Buffer };
  port: number;
}

function required(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key];
  if (!value || value !== value.trim()) {
    throw new Error('Missing or invalid ' + key);
  }
  return value;
}

function url(value: string, key: string): URL {
  try {
    return new URL(value);
  } catch {
    throw new Error('Invalid URL in ' + key);
  }
}

export function readRuntimeConfig(
  env: NodeJS.ProcessEnv = process.env,
  entrypoint: 'runtime' | 'migration' = 'runtime',
): RuntimeConfig {
  const environment = required(env, 'CATALYST_ENV');
  if (environment !== 'local' && environment !== 'staging' && environment !== 'production') {
    throw new Error('Invalid CATALYST_ENV');
  }
  if (environment !== required(env, 'CATALYST_EXPECTED_ENV')) {
    throw new Error('Environment identity mismatch');
  }
  if (environment === 'local' && env.RENDER === 'true') {
    throw new Error('Render services require a hosted environment');
  }

  const databaseBinding = required(env, 'CATALYST_DATABASE_BINDING').toLowerCase();
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(databaseBinding)) {
    throw new Error('Invalid database binding ID');
  }
  const databaseKey = entrypoint === 'migration' ? 'MIGRATION_DATABASE_URL' : 'DATABASE_URL';
  const databaseUrl = required(env, databaseKey);
  if (!['postgres:', 'postgresql:'].includes(url(databaseUrl, databaseKey).protocol)) {
    throw new Error('Unsupported database URL protocol');
  }

  const origin = required(env, 'CATALYST_ORIGIN');
  const webUrl = url(origin, 'CATALYST_ORIGIN');
  const secure = environment !== 'local';
  if (webUrl.origin !== origin || !(webUrl.protocol === 'https:' || (!secure && webUrl.protocol === 'http:'))) {
    throw new Error('Invalid web origin');
  }

  const issuer = required(env, 'CATALYST_AUTH_ISSUER');
  const issuerUrl = url(issuer, 'CATALYST_AUTH_ISSUER');
  const audience = required(env, 'CATALYST_AUTH_AUDIENCE');
  if (issuer !== required(env, 'CATALYST_EXPECTED_AUTH_ISSUER')
      || audience !== required(env, 'CATALYST_EXPECTED_AUTH_AUDIENCE')) {
    throw new Error('Authentication trust mismatch');
  }
  if (issuerUrl.protocol !== 'https:' || issuerUrl.username || issuerUrl.password || issuerUrl.search || issuerUrl.hash) {
    throw new Error('Invalid authentication issuer');
  }
  const localTesterGate = env.CATALYST_LOCAL_TESTER_GATE === '1';
  const fixtureConfigured = localTesterGate || env.CATALYST_TESTER_PUBLIC_JWK !== undefined
    || env.CATALYST_TESTER_SUBJECTS !== undefined;
  const localIssuer = issuerUrl.hostname === 'localhost'
    || issuerUrl.hostname === '127.0.0.1'
    || issuerUrl.hostname === '[::1]'
    || issuerUrl.hostname.endsWith('.test');
  if (secure && (fixtureConfigured || localIssuer)) {
    throw new Error('Local tester configuration is unavailable in a hosted environment');
  }

  let demo: RuntimeConfig['demo'];
  if (env.CATALYST_LOCAL_DEMO === '1') {
    if (environment !== 'local' || webUrl.hostname !== '127.0.0.1' || webUrl.protocol !== 'http:') {
      throw new Error('The local demo requires an HTTP loopback origin');
    }
    const secret = required(env, 'CATALYST_DEMO_SECRET');
    if (!/^[a-f0-9]{64}$/.test(secret)) throw new Error('Invalid CATALYST_DEMO_SECRET');
    demo = { secret: Buffer.from(secret, 'hex') };
  }

  const port = Number(env.PORT ?? '3000');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid PORT');
  }
  return { environment, databaseBinding, databaseUrl, origin, auth: { issuer, audience }, localTesterGate, demo, port };
}

export function readSourceCommit(environment: Environment): string {
  try {
    const commit = readFileSync('source-commit', 'utf8').trim();
    if (/^[a-f0-9]{40}$/.test(commit)) return commit;
  } catch {
    // A source checkout does not have build metadata.
  }
  if (environment === 'local') return 'local';
  throw new Error('Hosted images require embedded source commit metadata');
}
