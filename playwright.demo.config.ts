import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:3032';

export default defineConfig({
  testDir: 'test/e2e',
  testMatch: 'demo.spec.ts',
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.CATALYST_PLAYWRIGHT_EXECUTABLE },
  },
  webServer: {
    command: 'node --import tsx test/helpers/demo-server.ts',
    url: baseURL + '/health/ready',
    timeout: 60_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
  },
});
