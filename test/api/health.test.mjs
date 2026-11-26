import { afterAll, beforeAll, expect, test } from '@jest/globals';
import { createFoundationServer } from '../../dist/apps/api/src/server.js';

let server;
let url;
let databaseAvailable = true;

beforeAll(async () => {
  server = await createFoundationServer({
    environment: 'local',
    origin: 'http://127.0.0.1',
    localTesterGate: false,
  }, async () => {
    if (!databaseAvailable) throw new Error('internal fixture detail');
  });
  await server.app.listen(0, '127.0.0.1');
  url = await server.app.getUrl();
});

afterAll(async () => {
  await server?.close();
});

test('both probes serve status and no-store with a healthy database', async () => {
  for (const [route, status] of [['live', 'live'], ['ready', 'ready']]) {
    const response = await fetch(url + '/health/' + route);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ status });
  }
});

test('readiness redacts dependency errors while liveness remains available', async () => {
  databaseAvailable = false;
  const response = await fetch(url + '/health/ready');
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ status: 'unavailable' });
  expect((await fetch(url + '/health/live')).status).toBe(200);
});
