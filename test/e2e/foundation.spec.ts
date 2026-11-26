import { expect, test } from '@playwright/test';

const fixture: { allowed: string; expired: string } = JSON.parse(process.env.CATALYST_E2E_AUTH_FIXTURE!);
const handshake = '/socket.io/?EIO=4&transport=polling';

test('same-origin app, browser readiness, and an authorized socket reconnect', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'catalyst_tester', value: fixture.allowed, httpOnly: true, url: baseURL! }]);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Catalyst Foundation' })).toBeVisible();
  await expect(page.getByText('Ready', { exact: true })).toBeVisible();
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Organizer' })).toHaveCount(0);
  expect((await page.request.get('/organizer')).status()).toBe(404);
  expect((await page.request.post('/v1/local/organizer-session', {
    headers: { Origin: baseURL!, 'X-Catalyst-Request': 'app' }, data: {},
  })).status()).toBe(404);
  await page.reload();
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();

  await context.addCookies([{ name: 'catalyst_tester', value: fixture.expired, httpOnly: true, url: baseURL! }]);
  expect((await page.request.get(handshake)).ok()).toBe(false);
  const accepted = await page.evaluate(async () => new Promise<boolean>((resolve) => {
    const socket = new WebSocket(location.origin.replace(/^http/, 'ws') + '/socket.io/?EIO=4&transport=websocket');
    socket.onopen = () => { socket.close(); resolve(true); };
    socket.onerror = () => resolve(false);
  }));
  expect(accepted).toBe(false);
});

test('unauthenticated app and socket deny access while status probes stay public', async ({ request }) => {
  expect((await request.get('/')).status()).toBe(401);
  expect((await request.get('/runtime-config.json')).status()).toBe(401);
  expect((await request.get(handshake)).ok()).toBe(false);
  expect((await request.get('/health/live')).status()).toBe(200);
});
