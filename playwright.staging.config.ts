import { defineConfig } from '@playwright/test';

const baseURL = process.env.CATALYST_STAGING_URL;
const storageState = process.env.CATALYST_STAGING_STORAGE_STATE;
if (!baseURL?.startsWith('https://') || !storageState) {
  throw new Error('Set CATALYST_STAGING_URL and CATALYST_STAGING_STORAGE_STATE for the staging smoke test');
}

export default defineConfig({
  testDir: 'test/e2e',
  testMatch: 'staging.spec.ts',
  use: { baseURL, storageState },
});
