import { expect, test } from '@playwright/test';

test('staged probe, authorized browser, and socket reconnect', async ({ page, request }) => {
  expect((await request.get('/health/ready')).status()).toBe(200);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Catalyst Foundation' })).toBeVisible();
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
});
