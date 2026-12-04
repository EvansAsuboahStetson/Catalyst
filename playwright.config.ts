import { defineConfig } from '@playwright/test';
import { createIdentityFixture } from './test/helpers/identity.js';
import { localEnv } from './test/helpers/config.js';

const baseURL = 'http://127.0.0.1:3031';
if (!process.env.CATALYST_E2E_AUTH_FIXTURE) {
  const { jwk, sign } = await createIdentityFixture();
  process.env.CATALYST_E2E_AUTH_FIXTURE = JSON.stringify({
    jwk,
    allowed: await sign(),
    expired: await sign({ expiresIn: -60 }),
  });
}
const fixture = JSON.parse(process.env.CATALYST_E2E_AUTH_FIXTURE);

export default defineConfig({
  testDir: 'test/e2e',
  testMatch: 'foundation.spec.ts',
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.CATALYST_PLAYWRIGHT_EXECUTABLE },
  },
  webServer: {
    command: 'node dist/apps/api/src/main.js',
    url: baseURL + '/health/ready',
    env: {
      ...localEnv,
      ...process.env,
      PORT: '3031',
      CATALYST_ORIGIN: baseURL,
      CATALYST_LOCAL_TESTER_GATE: '1',
      CATALYST_TESTER_PUBLIC_JWK: JSON.stringify(fixture.jwk),
      CATALYST_TESTER_SUBJECTS: 'synthetic-tester',
    },
  },
});
