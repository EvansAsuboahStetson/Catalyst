import { describe, expect, it } from 'vitest';
import { readRuntimeConfig } from '../../packages/config/src/runtime.js';
import { localEnv } from '../helpers/config.js';

describe('FND-02 runtime identity', () => {
  it('loads explicit local configuration and uses the migration credential only for the migration runner', () => {
    expect(readRuntimeConfig(localEnv).environment).toBe('local');
    expect(readRuntimeConfig(localEnv, 'migration').databaseUrl).toBe(localEnv.MIGRATION_DATABASE_URL);
    expect(readRuntimeConfig(localEnv).databaseUrl).toBe(localEnv.DATABASE_URL);
  });

  it.each([
    ['environment mismatch', { CATALYST_EXPECTED_ENV: 'staging' }],
    ['database identity missing', { CATALYST_DATABASE_BINDING: undefined }],
    ['issuer mismatch', { CATALYST_AUTH_ISSUER: 'https://other.catalyst.test/' }],
    ['audience mismatch', { CATALYST_AUTH_AUDIENCE: 'different-client' }],
  ])('rejects a %s', (_name, changes) => {
    expect(() => readRuntimeConfig({ ...localEnv, ...changes })).toThrow();
  });

  it('rejects the test issuer and tester switches when hosted', () => {
    expect(() => readRuntimeConfig({ ...localEnv, RENDER: 'true' })).toThrow('Render services require a hosted environment');
    const hosted = { ...localEnv, CATALYST_ENV: 'production', CATALYST_EXPECTED_ENV: 'production',
      CATALYST_ORIGIN: 'https://catalyst.example' };
    expect(() => readRuntimeConfig(hosted)).toThrow('Local tester configuration');
    expect(() => readRuntimeConfig({
      ...hosted,
      CATALYST_AUTH_ISSUER: 'https://issuer.example/',
      CATALYST_EXPECTED_AUTH_ISSUER: 'https://issuer.example/',
      CATALYST_LOCAL_TESTER_GATE: '1',
    })).toThrow('Local tester configuration');
  });

  it('makes demo sign-in opt-in and rejects non-loopback and hosted demo configuration', () => {
    const enabled = { ...localEnv, CATALYST_LOCAL_DEMO: '1', CATALYST_DEMO_SECRET: 'a5'.repeat(32) };
    expect(readRuntimeConfig(localEnv).demo).toBeUndefined();
    expect(readRuntimeConfig(enabled).demo?.secret.length).toBe(32);
    expect(() => readRuntimeConfig({ ...enabled, CATALYST_DEMO_SECRET: undefined })).toThrow('CATALYST_DEMO_SECRET');
    expect(() => readRuntimeConfig({ ...enabled, CATALYST_ORIGIN: 'http://192.0.2.1:3000' })).toThrow('loopback');
    expect(() => readRuntimeConfig({ ...enabled, RENDER: 'true' })).toThrow('hosted environment');
    for (const environment of ['staging', 'production']) {
      expect(() => readRuntimeConfig({
        ...enabled, CATALYST_ENV: environment, CATALYST_EXPECTED_ENV: environment, CATALYST_ORIGIN: 'https://catalyst.example',
        CATALYST_AUTH_ISSUER: 'https://issuer.example/', CATALYST_EXPECTED_AUTH_ISSUER: 'https://issuer.example/',
      })).toThrow('loopback');
    }
  });
});
