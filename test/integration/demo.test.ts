import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { createFoundationServer } from '../../dist/apps/api/src/server.js';
import { loadMatchingRoster, loadMatchingZones } from '../../apps/api/src/check-in/matching-eligibility.js';
import { startMatchingQueue } from '../../apps/api/src/check-in/matching-queue.js';
import { createMatchingOffer } from '../../apps/api/src/check-in/matching-offers.js';
import { guestStatus } from '../../apps/api/src/check-in/guest.js';
import { demoContext, digest, csrf } from '../../apps/api/src/check-in/http.js';
import { createOrganizerSession, eventPermissions } from '../../apps/api/src/check-in/identity.js';
import { assertDatabaseBinding } from '../../packages/database/src/connection.js';
import {
  demoOrganizationId, demoOrganizerId, demoSecondOrganizationId, demoSecondOwnerId, demoStaffId,
} from '../../packages/database/src/demo-fixtures.js';
import { openDemoDatabase } from '../helpers/demo-database.js';

type Access = { cookie: string; csrf: string };
type RequestOptions = {
  method?: string; body?: object; who?: Access; key?: string; headers?: Record<string, string>;
};
type Event = { id: string; revision: number; endsAt: string; state: string; checkedInCount: number; startsAt: string };

const minutes = (offset: number) => new Date(Date.now() + offset * 60_000).toISOString();
const zone = { name: 'Library lobby', directions: 'Inside the public entrance', accessibility: 'Step-free', capacity: 20, approved: true };
const consent = { displayName: 'Local guest', adultAttested: true, policyAccepted: true, policyVersion: 'local-demo-v1' };

function fromCookie(response: Response, proof: string): Access {
  const value = response.headers.get('set-cookie');
  assert.ok(value);
  assert.match(value, /HttpOnly/);
  assert.match(value, /SameSite=Lax/);
  assert.doesNotMatch(value, /Domain=/i);
  return { cookie: value.split(';')[0]!, csrf: proof };
}

async function result(response: Response, status: number, code?: string) {
  const payload = await response.json().catch(() => null);
  assert.equal(response.status, status, payload?.code ?? 'Unexpected HTTP response');
  if (code) assert.equal(payload?.code, code);
  return payload;
}

async function demoFixture(t: TestContext, port: number) {
  const fixture = await openDemoDatabase(port);
  const { origin, database, owner, worker } = fixture;
  const server = await createFoundationServer(fixture.config,
    () => assertDatabaseBinding(database, fixture.config, true), database).catch(async (error) => {
    await fixture.close();
    throw error;
  });
  t.after(async () => {
    try {
      await server.close();
    } finally {
      await fixture.close();
    }
  });
  await server.app.listen(fixture.config.port, '127.0.0.1');
  const context = demoContext(database, fixture.config);

  function request(path: string, options: RequestOptions = {}) {
    const { method = 'GET', body, who, key, headers = {} } = options;
    const mutation = method !== 'GET';
    return fetch(origin + '/v1' + path, {
      method,
      headers: {
        ...(mutation ? { Origin: origin, 'X-Catalyst-Request': 'app', 'Idempotency-Key': key ?? randomUUID() } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(who ? { Cookie: who.cookie, 'X-CSRF-Token': who.csrf } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  const signIn = () => request('/local/organizer-session', { method: 'POST', body: {} });
  const signedIn = await signIn();
  assert.equal(signedIn.headers.get('cache-control'), 'no-store');
  const demoOwner = fromCookie(signedIn, (await result(signedIn, 200)).csrf);

  async function actor(id: string) {
    const session = await createOrganizerSession(database, id);
    const access = { cookie: 'catalyst_organizer=' + session.credential, csrf: '' };
    access.csrf = (await result(await request('/session', { who: access }), 200)).csrf;
    return access;
  }

  function eventPayload(settings: Record<string, unknown>) {
    return {
      organizationId: demoOrganizationId, title: 'Synthetic meetup', category: 'Community', timeZone: 'America/New_York',
      startsAt: minutes(-10), endsAt: minutes(60), capacity: 20, zone, activityEnabled: true, ...settings,
    };
  }

  async function draft(settings: Record<string, unknown> = {}, who = demoOwner): Promise<Event> {
    return result(await request('/events', { method: 'POST', body: eventPayload(settings), who }), 201);
  }

  async function patch(event: Event, body: object): Promise<Event> {
    return result(await request('/events/' + event.id, {
      method: 'PATCH', body: { ...body, expectedRevision: event.revision }, who: demoOwner,
    }), 200);
  }

  function action(event: Event, path: string, body: object, who = demoOwner, key?: string) {
    return request('/events/' + event.id + path, {
      method: 'POST', body: { ...body, expectedRevision: event.revision }, who, key,
    });
  }

  async function live(settings: Record<string, unknown> = {}): Promise<Event> {
    const published = await result(await action(await draft(settings), '/publish', {}), 200);
    return result(await action(published, '/state', { action: 'open_check_in' }), 200);
  }

  async function issue(event: Event, entryCode?: string, key?: string) {
    return result(await action(event, '/join-invitation', {
      expiresAt: event.endsAt, ...(entryCode ? { entryCode } : {}),
    }, demoOwner, key), 201);
  }

  function inviteToken(link: string) {
    return new URL(link).hash.slice(1);
  }

  function preview(event: Event, link: string, who?: Access) {
    return request('/events/' + event.id + '/join-preview', { method: 'POST', body: { token: inviteToken(link) }, who });
  }

  async function pending(event: Event, link: string) {
    const response = await preview(event, link);
    const payload = await result(response, 200);
    assert.equal(payload.checkInOpen, true);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.ok(response.headers.get('set-cookie')?.includes('Path=/v1/events/' + event.id + ';'));
    return fromCookie(response, payload.csrf);
  }

  function join(event: Event, who: Access, body: object = consent, key?: string) {
    return request('/events/' + event.id + '/join', { method: 'POST', body, who, key });
  }

  const status = (event: Event, who: Access) => request('/events/' + event.id + '/me', { who });
  const detail = (event: Event, who = demoOwner) => request('/events/' + event.id, { who });
  const revokePath = (id: string) => '/attendance/' + id + '/revoke';

  async function counts(event: Event) {
    return (await owner.query<{ seats: number; checked_in: number; attendance: number }>(
      `SELECT e.checked_in_count AS seats,
       (SELECT count(*)::integer FROM foundation_app.attendance WHERE event_id = e.id AND state = 'CHECKED_IN') AS checked_in,
       (SELECT count(*)::integer FROM foundation_app.attendance WHERE event_id = e.id) AS attendance
       FROM foundation_app.event e WHERE id = $1`, [event.id],
    )).rows[0];
  }

  return { action, actor, context, counts, database, demoOwner, detail, draft, eventPayload, fixture, inviteToken, issue,
    join, live, origin, owner, patch, pending, preview, request, revokePath, signIn, status, worker };
}

test('AC-010-04 offers to ten ready crews within ten seconds', async (t) => {
  const { actor, database, demoOwner, issue, join, live, owner, pending, request } = await demoFixture(t, 3038);
  const event = await issue(await live({ useMeetingPoint: true, meetingPointSeatingConfirmed: true }));
  const path = '/events/' + event.id;
  const guests = await Promise.all(Array.from({ length: 20 }, async () => {
    const guest = await pending(event, event.link);
    const checkedIn = await result(await join(event, guest), 201);
    return { ...guest, csrf: checkedIn.guestCsrf as string };
  }));
  const write = async (suffix: string, who: Access, body: object, code = 200, method = 'POST') =>
    result(await request(path + suffix, { who, body, method }), code);
  for (let index = 0; index < guests.length; index += 2) {
    const first = guests[index]!;
    const second = guests[index + 1]!;
    const { crew: created } = await write('/crews', first, {}, 201);
    const { crew: joined } = await write('/crews/join', second, { code: created.code });
    await write('/crews/lock', second, {
      membershipId: joined.membershipId, membershipRevision: joined.membershipRevision,
    });
    for (const guest of [first, second]) {
      const { crew } = await write('/social-window', guest, {
        action: 'open', expectedRevision: 0, minutes: 30,
      }, 200, 'PUT');
      await write('/crews/consent', guest, {
        membershipId: crew.membershipId, membershipRevision: crew.membershipRevision,
        consentRevision: crew.consentRevision, consented: true,
      });
    }
  }
  const diagnosticsPath = path + '/matching-diagnostics';
  await result(await request(diagnosticsPath, { who: guests[0] }), 401);
  await result(await request(diagnosticsPath, { who: await actor(demoSecondOwnerId) }), 404);
  const readDiagnostics = async () => result(await request(diagnosticsPath, { who: demoOwner }), 200);
  assert.deepEqual(await readDiagnostics(), {
    state: 'live', ready: 10, shortWindow: 0, noArea: 0, noCapacity: 0,
  });
  await owner.query(
    "UPDATE foundation_app.attendance SET window_expires_at = clock_timestamp() + interval '5 minutes' WHERE event_id = $1",
    [event.id],
  );
  assert.equal((await readDiagnostics()).shortWindow, 10);
  await owner.query(
    "UPDATE foundation_app.attendance SET window_expires_at = clock_timestamp() + interval '25 minutes' WHERE event_id = $1",
    [event.id],
  );
  await owner.query('UPDATE foundation_app.activity_zone SET closed = true WHERE event_id = $1', [event.id]);
  assert.equal((await readDiagnostics()).noArea, 10);
  await owner.query('UPDATE foundation_app.activity_zone SET closed = false WHERE event_id = $1', [event.id]);
  const diagnosticOfferId = await createMatchingOffer(database, event.id);
  assert.ok(diagnosticOfferId);
  await owner.query('UPDATE foundation_app.activity_zone SET capacity = 2 WHERE event_id = $1', [event.id]);
  assert.equal((await readDiagnostics()).noCapacity, 9);
  await owner.query('UPDATE foundation_app.activity_zone SET capacity = 20 WHERE event_id = $1', [event.id]);

  // Removing the diagnostic offer also removes its reservation and outbox entries.
  await owner.query('DELETE FROM foundation_app.matching_offer WHERE event_id = $1 AND id = $2',
    [event.id, diagnosticOfferId]);
  const { rows: existingOffers } = await owner.query(
    'SELECT id FROM foundation_app.matching_offer WHERE event_id = $1', [event.id],
  );
  assert.equal(existingOffers.length, 0);

  let queueErrors = 0;
  const deadline = performance.now() + 10_000;
  const stopQueue = await startMatchingQueue(database, () => { queueErrors++; });
  try {
    let offered = 0;
    while (performance.now() < deadline) {
      const { rows: [metrics] } = await owner.query<{ offered: number }>(
        'SELECT count(*)::int AS offered FROM foundation_app.matching_offer WHERE event_id = $1',
        [event.id],
      );
      offered = metrics!.offered;
      if (offered === 10) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(offered, 10, 'All eligible crews should receive an offer within ten seconds');
    assert.equal(queueErrors, 0);
  } finally {
    await stopQueue();
  }
});

test('Specs 002 and 003 on a disposable PostgreSQL database', async (t) => {
  const { action, actor, context, counts, database, demoOwner, detail, draft, eventPayload, fixture, inviteToken, issue,
    join, live, origin, owner, patch, pending, preview, request, revokePath, signIn, status, worker }
    = await demoFixture(t, 3033);

  await t.test('AC-002-01 and AC-002-02 migrate, re-seed, restore, and revoke an organizer session', async () => {
    await fixture.migrate();
    await fixture.seed();
    assert.equal((await owner.query('SELECT count(*)::int AS n FROM foundation_app.app_user')).rows[0].n, 3);
    assert.equal((await owner.query('SELECT count(*)::int AS n FROM foundation_app.organization')).rows[0].n, 2);
    assert.equal((await owner.query('SELECT count(*)::int AS n FROM foundation_app.organization_membership')).rows[0].n, 3);
    await result(await request('/session', { who: demoOwner }), 200);
    const independent = await signIn();
    const later = fromCookie(independent, (await result(independent, 200)).csrf);
    assert.equal((await request('/session/logout', { method: 'POST', body: {}, who: later })).status, 204);
    await result(await request('/session', { who: later }), 401, 'UNAUTHENTICATED');
    assert.deepEqual(await result(await request('/organizations', { who: demoOwner }), 200),
      [{ id: demoOrganizationId, name: 'Demo Organization', role: 'owner' }]);
  });

  await t.test('AC-002-03 and AC-002-04 enforce origins, CSRF, input shape, idempotency, and atomic ownership', async () => {
    for (const headers of [{ Origin: 'http://127.0.0.1:4444' }, { Origin: '' }, { 'X-Catalyst-Request': '' }]) {
      assert.equal((await request('/local/organizer-session', { method: 'POST', body: {}, headers })).status, 403);
    }
    await result(await request('/local/organizer-session', { method: 'POST', body: { role: 'owner' } }), 422);
    const before = (await owner.query('SELECT count(*)::integer AS n FROM foundation_app.organization')).rows[0].n;
    for (const csrf of ['', 'incorrect']) {
      await result(await request('/organizations', {
        method: 'POST', body: { name: 'Rejected' }, who: { ...demoOwner, csrf },
      }), 403);
    }
    await result(await request('/organizations', {
      method: 'POST', body: { name: 'Rejected', actorId: demoSecondOwnerId }, who: demoOwner,
    }), 422);
    assert.equal((await owner.query('SELECT count(*)::integer AS n FROM foundation_app.organization')).rows[0].n, before);
    const key = randomUUID();
    const orgInput = { method: 'POST', body: { name: 'Local org' }, who: demoOwner, key };
    const organization = await result(await request('/organizations', orgInput), 201);
    assert.deepEqual(await result(await request('/organizations', orgInput), 201), organization);
    await result(await request('/organizations', { ...orgInput, body: { name: 'Changed input' } }), 409, 'IDEMPOTENCY_CONFLICT');
    assert.equal((await owner.query('SELECT count(*)::integer AS n FROM foundation_app.organization')).rows[0].n, before + 1);
    const membership = await owner.query(
      'SELECT role, revoked_at FROM foundation_app.organization_membership WHERE organization_id = $1 AND user_id = $2',
      [organization.id, demoOrganizerId],
    );
    assert.deepEqual(membership.rows, [{ role: 'owner', revoked_at: null }]);

    // Force the last insert to fail after both the organization and the membership are written.
    const ownersBefore = (await owner.query('SELECT count(*)::integer AS n FROM foundation_app.organization_membership')).rows[0].n;
    await owner.query("ALTER TABLE foundation_app.audit_entry ADD CONSTRAINT reject_test_write CHECK (action <> 'organization.created') NOT VALID");
    try {
      await result(await request('/organizations', {
        method: 'POST', body: { name: 'Rollback test' }, who: demoOwner,
      }), 500, 'INTERNAL_ERROR');
      assert.equal((await owner.query("SELECT 1 FROM foundation_app.organization WHERE name = 'Rollback test'")).rowCount, 0);
      assert.equal((await owner.query('SELECT count(*)::integer AS n FROM foundation_app.organization_membership')).rows[0].n, ownersBefore);
    } finally {
      await owner.query('ALTER TABLE foundation_app.audit_entry DROP CONSTRAINT reject_test_write');
    }
  });

  await t.test('AC-002-05, AC-002-06, and AC-003-08 scope organizations, event operations, and reconnect policy', async () => {
    const event = await live();
    const other = await actor(demoSecondOwnerId);
    const staff = await actor(demoStaffId);
    const otherEvent = await draft({ organizationId: demoSecondOrganizationId }, other);
    const unknown = await result(await detail({ ...event, id: randomUUID() }, other), 404, 'NOT_FOUND');
    assert.deepEqual(await result(await detail(event, other), 404), unknown);
    assert.deepEqual(await result(await detail(otherEvent), 404), unknown);
    await result(await request('/organizations/' + demoOrganizationId + '/events', { who: other }), 404);
    await result(await request('/organizations', { method: 'POST', body: { name: 'Staff org' }, who: staff }), 403);
    await result(await request('/events', { method: 'POST', body: eventPayload({}), who: staff }), 404);
    await result(await detail(event, staff), 404);
    const analytics = '/events/' + event.id + '/analytics';
    await result(await request(analytics, { who: staff }), 404);
    await result(await request(analytics, { who: other }), 404);
    await result(await action(event, '/state', { action: 'pause' }, other), 404);
    assert.deepEqual(await result(await request('/organizations/' + demoOrganizationId + '/events', { who: staff }), 200), []);
    await owner.query(
      `INSERT INTO foundation_app.event_staff_assignment (event_id, organization_id, user_id, operations)
       VALUES ($1, $2, $3, ARRAY['operate'])`, [event.id, demoOrganizationId, demoStaffId],
    );
    assert.deepEqual(await result(await request(analytics, { who: staff }), 200), {
      joinSessions: 0, uniqueCheckIns: 0, revokedCheckIns: 0, offered: 0, confirmed: 0, arrived: 0, completed: 0,
      feedbackResponses: 0, feedbackYes: 0, feedbackEligible: 0,
    });
    assert.deepEqual((await result(await detail(event, staff), 200)).permissions, ['read', 'operate']);
    assert.deepEqual((await result(await request('/organizations/' + demoOrganizationId + '/events', { who: staff }), 200))
      .map(({ id }: { id: string }) => id), [event.id]);
    await result(await action(event, '/join-invitation', { expiresAt: event.endsAt }, staff), 404);
    await result(await action(event, revokePath(randomUUID()), {}, staff), 404);
    assert.equal((await result(await action(event, '/state', { action: 'pause' }, staff), 200)).state, 'PAUSED');
    assert.ok((await eventPermissions(database, demoStaffId, event.id)).includes('read'));
    await owner.query('UPDATE foundation_app.event_staff_assignment SET revoked_at = clock_timestamp() WHERE event_id = $1', [event.id]);
    assert.deepEqual(await eventPermissions(database, demoStaffId, event.id), []);
    await result(await detail(event, staff), 404);
    await owner.query('UPDATE foundation_app.event_staff_assignment SET revoked_at = NULL WHERE event_id = $1', [event.id]);
    await owner.query('UPDATE foundation_app.organization_membership SET revoked_at = clock_timestamp() WHERE user_id = $1', [demoStaffId]);
    assert.deepEqual(await eventPermissions(database, demoStaffId, event.id), []);
    assert.deepEqual(await result(await request('/organizations', { who: staff }), 200), []);
    await result(await detail(event, staff), 404);
    assert.equal((await fetch(origin + '/socket.io/?EIO=4&transport=polling')).status, 200);
  });

  await t.test('AC-004-01–04 persists activity zones and publishes only a compatible selection', async () => {
    let event = await draft({ activityEnabled: false });
    const trivia = { code: 'table-trivia', version: 1 };
    const other = await actor(demoSecondOwnerId);
    await result(await action(event, '/activities', { ...trivia, action: 'enable' }, other), 404);
    await result(await action(event, '/activities', { ...trivia, code: 'unknown', action: 'enable' }), 422);
    event = await result(await action(event, '/activities', { ...trivia, action: 'enable' }), 200);
    const blocked = await result(await action(event, '/publish', {}), 422);
    assert.deepEqual((await result(await detail(event), 200)).readiness, {
      meetingPointError: null, activityError: null, areaError: blocked.message, areaNeedsDraftEdit: false, areaNeedsAreaEdit: true, matchingReady: false, matchingIssue: 'Use the check-in spot for activities or add an activity area.', matchingNeedsMeetingPoint: false,
    });
    await result(await action(event, '/activities', { code: 'conversation-starter', version: 1, action: 'suspend' }), 409);

    const setup = { ...zone, startsAt: minutes(-5), endsAt: minutes(15), resources: ['table'] };
    await result(await action(event, '/activity-zones', { ...setup, capacity: 0 }), 422);
    await result(await action(event, '/activity-zones', { ...setup, startsAt: minutes(-20) }), 422);
    event = await result(await action(event, '/activity-zones', { ...setup, name: 'Lobby', resources: [] }), 200);
    await result(await action(event, '/publish', {}), 422);
    event = await result(await action(event, '/activity-zones', { ...setup, name: 'Trivia table', accessibleRouteConfirmed: true }), 200);

    const saved = await result(await detail(event), 200);
    assert.equal(saved.readiness.areaError, null);
    assert.equal(saved.readiness.matchingReady, true);
    assert.equal(saved.activityZones.find((item: {name: string}) => item.name === 'Trivia table').accessibleRouteConfirmed, true);
    assert.equal(saved.activityZones.length, 2);
    const table = saved.activityZones.find((entry: { name: string }) => entry.name === 'Trivia table');
    assert.deepEqual(table.resources, ['table']);
    event = await result(await action(event, '/activity-zones', { ...setup, name: table.name, zoneId: table.id }), 200);
    assert.equal((await result(await detail(event), 200)).activityZones.find((item: {id: string}) =>
      item.id === table.id).accessibleRouteConfirmed, true);
    const lobby = saved.activityZones.find((entry: { name: string }) => entry.name === 'Lobby');
    event = await result(await action(event, '/activity-zones/' + lobby.id + '/close', {}), 200);
    await result(await action(event, '/activity-zones', { ...setup, zoneId: lobby.id }), 404);
    const originalStart = event.startsAt;
    const earlierStart = new Date(Date.parse(originalStart) - 3_600_000).toISOString();
    event = await patch(event, { startsAt: earlierStart });
    const extended = await result(await detail(event), 200);
    const unchanged = extended.activityZones.find((entry: { id: string }) => entry.id === table.id);
    assert.equal(unchanged.startsAt, table.startsAt);
    assert.equal(unchanged.endsAt, table.endsAt);
    event = await patch(event, { startsAt: originalStart });
    event = await result(await action(event, '/activity-zones', { ...setup, name: 'All-day area', wholeEvent: true }), 200);
    const allDay = event.activityZones.find((entry: { name: string }) => entry.name === 'All-day area');
    event = await result(await action(event, '/activity-zones', { ...setup, name: allDay.name, zoneId: allDay.id }), 200);
    const originalEnd = event.endsAt;
    event = await patch(event, { endsAt: minutes(120) });
    const whole = event.activityZones.find((entry: { name: string }) => entry.name === 'All-day area');
    assert.equal(whole.wholeEvent, true);
    assert.equal(whole.startsAt, event.startsAt);
    assert.equal(whole.endsAt, event.endsAt);
    assert.equal(event.activityZones.find((entry: { id: string }) => entry.id === table.id).endsAt, table.endsAt);
    event = await patch(event, { endsAt: originalEnd });
    const day = 86_400_000;
    const nextDay = (instant: string) => new Date(Date.parse(instant) + day).toISOString();
    const previousStart = event.startsAt;
    event = await patch(event, { startsAt: nextDay(event.startsAt), endsAt: nextDay(event.endsAt) });
    const moved = await result(await detail(event), 200);
    assert.equal(moved.startsAt, nextDay(previousStart));
    assert.equal(moved.activityZones.find((entry: { id: string }) => entry.id === table.id).startsAt, nextDay(table.startsAt));
    assert.equal(moved.activityZones.find((entry: { id: string }) => entry.id === lobby.id).startsAt, lobby.startsAt);
    event = await result(await action(event, '/activities', { ...trivia, action: 'disable' }), 200);
    event = await result(await action(event, '/activities', { ...trivia, action: 'enable' }), 200);

    const starter = { code: 'conversation-starter', version: 1 };
    event = await result(await action(event, '/activities', { ...starter, action: 'enable' }), 200);
    assert.equal(event.readiness.matchingReady, true); // The approved table opens after the event begins.
    const legacySuspended = await result(await action(event, '/activities', { ...starter, action: 'suspend' }), 200);
    assert.equal(legacySuspended.activityEnabled, false);
    event = await patch(legacySuspended, { title: 'Rescheduled activity setup', activityEnabled: false });
    const legacyResumed = await result(await action(event, '/activities', { ...starter, action: 'resume' }), 200);
    assert.equal(legacyResumed.activityEnabled, true);
    event = await result(await action(legacyResumed, '/activities', { ...starter, action: 'disable' }), 200);
    event = await result(await action(event, '/publish', {}), 200);
    assert.equal(event.state, 'PUBLISHED');
    await result(await action(event, '/activities', { ...trivia, action: 'disable' }), 409);
    const close = '/activity-zones/' + table.id + '/close';
    const suspend = { ...trivia, action: 'suspend' };
    await owner.query(
      'UPDATE foundation_app.organization_membership SET revoked_at = NULL WHERE organization_id = $1 AND user_id = $2',
      [demoOrganizationId, demoStaffId],
    );
    const staff = await actor(demoStaffId);
    await result(await action(event, close, {}, other), 404);
    await result(await action(event, close, {}, staff), 404);
    await owner.query(
      `INSERT INTO foundation_app.event_staff_assignment (event_id, organization_id, user_id, operations)
       VALUES ($1, $2, $3, ARRAY['operate'])`, [event.id, demoOrganizationId, demoStaffId],
    );
    event = await result(await action(event, close, {}, staff), 200);
    const closed = await result(await detail(event), 200);
    assert.equal(closed.activityZones.find((entry: { id: string }) => entry.id === table.id).closed, true);
    const suspended = await result(await action(event, '/activities', suspend, staff), 200);
    assert.equal(suspended.activities.find((entry: { code: string }) => entry.code === trivia.code).suspended, true);
    const resume = { ...trivia, action: 'resume' };
    const resumed = await result(await action(suspended, '/activities', resume, staff), 200);
    assert.equal(resumed.activities.find((entry: { code: string }) => entry.code === trivia.code).suspended, false);
    await owner.query('UPDATE foundation_app.event_staff_assignment SET revoked_at = clock_timestamp() WHERE event_id = $1', [event.id]);
    await result(await action(resumed, '/activities', suspend, staff), 404);
  });

  await t.test('AC-006-01 uses the opted-in meeting point as an eligible activity area', async () => {
    for (const settings of [
      { useMeetingPoint: true },
      { useMeetingPoint: true, meetingPointSeatingConfirmed: false },
      { useMeetingPoint: true, meetingPointSeatingConfirmed: true, zone: { ...zone, approved: false } },
    ]) {
      await result(await request('/events', { method: 'POST', body: eventPayload(settings), who: demoOwner }), 422);
    }
    let event = await draft({ useMeetingPoint: true, meetingPointSeatingConfirmed: true });
    let view = await result(await detail(event), 200);
    const [area] = view.activityZones;
    assert.equal(area.meetingPoint, true);
    assert.equal(area.accessibleRouteConfirmed, true);
    assert.equal(view.readiness.matchingReady, true);
    event = await patch(event, { zone: { ...zone, name: 'Updated check-in' }, endsAt: minutes(120) });
    view = await result(await detail(event), 200);
    assert.equal(view.activityZones[0].id, area.id);
    assert.equal(view.activityZones[0].name, 'Updated check-in');
    assert.equal(view.activityZones[0].endsAt, event.endsAt);
    event = await patch(event, { useMeetingPoint: false });
    view = await result(await detail(event), 200);
    assert.equal(view.activityZones[0].closed, true);
    assert.equal(view.readiness.matchingReady, false);
    const missing = await request('/events/' + event.id, {
      method: 'PATCH', body: { expectedRevision: event.revision, useMeetingPoint: true }, who: demoOwner,
    });
    await result(missing, 422);
    event = await patch(event, { useMeetingPoint: true, meetingPointSeatingConfirmed: true });
    view = await result(await detail(event), 200);
    assert.equal(view.activityZones.length, 1);
    assert.equal(view.activityZones[0].id, area.id);
    assert.equal(view.activityZones[0].closed, false);
    assert.equal(view.readiness.matchingReady, true);
  });

  await t.test('AC-006-01 route answers must satisfy both matching requirements', async () => {
    const event = await draft();
    const area = { ...zone, startsAt: event.startsAt, endsAt: event.endsAt, resources: [] };
    for (const answers of [{ travelTime: 'longer', stepFree: 'yes' }, { travelTime: 'one-minute', stepFree: 'no' }]) {
      const current = await result(await detail(event), 200);
      const saved = await result(await action(current, '/activity-zones', { ...area, ...answers }), 200);
      const candidate = saved.activityZones.find((entry: { travelTime: string }) => entry.travelTime === answers.travelTime);
      assert.equal(candidate.stepFree, answers.stepFree);
      assert.equal(candidate.accessibleRouteConfirmed, false);
      assert.equal(saved.readiness.matchingReady, false);
    }
  });

  await t.test('AC-004-02 describes actual capacity blockers and directs meeting point edits to the draft', async () => {
    let event = await draft({
      capacity: 1, zone: { ...zone, name: 'Foya', capacity: 1 },
      useMeetingPoint: true, meetingPointSeatingConfirmed: true,
    });
    event = await result(await action(event, '/activity-zones', {
      ...zone, name: 'Port', capacity: 1, startsAt: event.startsAt, endsAt: event.endsAt, resources: [],
    }), 200);
    const expected = 'Conversation starter needs room for 2. Foya has 1 space. Port has 1 space. The event allows 1 guest.';
    assert.equal(event.readiness.areaError, expected);
    assert.equal(event.readiness.areaNeedsDraftEdit, true);
    assert.equal(event.readiness.areaNeedsAreaEdit, true);
    assert.equal((await result(await action(event, '/publish', {}), 422)).message, expected);
    event = await patch(event, { capacity: 2 });
    assert.equal(event.readiness.areaNeedsDraftEdit, true);
    assert.doesNotMatch(event.readiness.areaError, /The event allows/);
    event = await patch(event, { zone: { ...zone, name: 'Foya', capacity: 2 } });
    assert.equal(event.readiness.areaError, null);
    assert.equal((await result(await action(event, '/publish', {}), 200)).state, 'PUBLISHED');
  });

  await t.test('AC-003-02 validates explicit times, draft settings, approved zone, and publishable activity', async () => {
    for (const bad of [{ startsAt: '2026-11-01T01:30' }, { endsAt: minutes(-11) }, { timeZone: 'America/Nowhere' }]) {
      await result(await request('/events', { method: 'POST', body: eventPayload(bad), who: demoOwner }), 422);
    }
    let event = await draft({ zone: null, activityEnabled: false, capacity: 1 });
    await result(await action(event, '/publish', {}), 422);
    event = await patch(event, { title: 'Revised event', zone: { ...zone, approved: false } });
    await result(await action(event, '/publish', {}), 422);
    event = await patch(event, { zone, activityEnabled: false });
    await result(await action(event, '/publish', {}), 422);
    event = await patch(event, { activityEnabled: true });
    await owner.query("UPDATE foundation_app.activity_template SET duration_minutes = 7, group_min = 3 WHERE code = 'conversation-starter'");
    try {
      const response = await result(await action(event, '/publish', {}), 422);
      assert.match(response.message, /Conversation starter needs room for 3/);
    } finally {
      await owner.query("UPDATE foundation_app.activity_template SET duration_minutes = 5, group_min = 2 WHERE code = 'conversation-starter'");
    }
    event = await patch(event, { capacity: 2, startsAt: '2026-11-01T01:30-04:00', endsAt: '2026-11-01T01:30-05:00' });
    const published = await result(await action(event, '/publish', {}), 200);
    assert.equal(published.state, 'PUBLISHED');
    assert.equal(published.startsAt, '2026-11-01T05:30:00.000Z');
    assert.equal(published.endsAt, '2026-11-01T06:30:00.000Z');
    await result(await request('/events/' + event.id, {
      method: 'PATCH', body: { title: 'Rejected', expectedRevision: published.revision }, who: demoOwner,
    }), 409, 'INVALID_TRANSITION');
  });

  await t.test('AC-003-03 schedules, pauses, resumes, ends, and cancels check-in with revision checks', async () => {
    const future = await result(await action(await draft({ startsAt: minutes(20) }), '/publish', {}), 200);
    const futureInvite = await issue(future);
    const beforeOpen = await preview(future, futureInvite.link);
    assert.equal((await result(beforeOpen, 200)).checkInOpen, false);
    assert.equal(beforeOpen.headers.get('set-cookie'), null);
    await result(await action(futureInvite, '/state', { action: 'open_check_in' }), 409, 'CHECK_IN_CLOSED');
    assert.equal((await result(await detail(futureInvite), 200)).revision, futureInvite.revision);

    let event = await result(await action(await draft(), '/publish', {}), 200);
    const link = await issue(event);
    await result(await action(event, '/state', { action: 'open_check_in' }), 409, 'STALE_REVISION');
    event = await result(await action(link, '/state', { action: 'open_check_in' }), 200);
    await result(await action(event, '/state', { action: 'resume' }), 409, 'INVALID_TRANSITION');
    const credential = await pending(event, link.link);
    event = await result(await action(event, '/state', { action: 'pause' }), 200);
    await result(await join(event, credential), 409, 'CHECK_IN_CLOSED');
    const duringPause = await result(await request('/events/' + event.id + '/join-preview', { who: credential }), 200);
    assert.equal(duringPause.checkInOpen, false);
    event = await result(await action(event, '/state', { action: 'resume' }), 200);
    assert.equal((await result(await request('/events/' + event.id + '/join-preview', { who: credential }), 200)).checkInOpen, true);
    event = await result(await action(event, '/state', { action: 'end' }), 200);
    await result(await join(event, credential), 409, 'CHECK_IN_CLOSED');
    await result(await action(event, '/state', { action: 'resume' }), 409, 'INVALID_TRANSITION');
    assert.deepEqual(await counts(event), { seats: 0, attendance: 0, checked_in: 0 });

    const expired = await issue(await live());
    const expiring = await pending(expired, expired.link);
    await owner.query('UPDATE foundation_app.event SET ends_at = clock_timestamp() WHERE id = $1', [expired.id]);
    await result(await join(expired, expiring), 409, 'CHECK_IN_CLOSED');
    const cancelled = await issue(await live());
    const awaiting = await pending(cancelled, cancelled.link);
    await result(await action(cancelled, '/state', { action: 'cancel' }), 200);
    await result(await join(cancelled, awaiting), 409, 'CHECK_IN_CLOSED');
  });

  await t.test('AC-003-04 and AC-003-05 enforce invitation lifetimes, entry codes, consent, and guest scope', async () => {
    const event = await live();
    const key = randomUUID();
    const first = await issue(event, '384729', key);
    assert.match(first.link, new RegExp('^' + origin + '/join/' + event.id + '#[A-Za-z0-9_-]{43}$'));
    const repeated = await issue(event, '384729', key);
    assert.deepEqual(repeated, Object.fromEntries(Object.entries(first).filter(([field]) => field !== 'link')));
    await result(await action(event, '/join-invitation', { expiresAt: event.endsAt, entryCode: '384728' }, demoOwner, key),
      409, 'IDEMPOTENCY_CONFLICT');
    const guest = await pending(first, first.link);
    const previewOnly = await result(await request('/events/' + event.id + '/join-preview', { who: guest }), 200);
    assert.equal(previewOnly.entryCodeRequired, true);
    assert.equal(previewOnly.policyVersion, 'local-demo-v1');
    assert.equal('checkedInCount' in previewOnly.event, false);
    assert.deepEqual(await counts(event), { seats: 0, attendance: 0, checked_in: 0 });
    await result(await status(event, guest), 404);
    for (const changes of [{ adultAttested: false }, { policyAccepted: false }, { policyVersion: 'stale' }]) {
      await result(await join(event, guest, { ...consent, ...changes, entryCode: '384729' }), 422);
    }
    await result(await join(event, guest, { ...consent, entryCode: '000000' }), 404, 'NOT_FOUND');
    const wrongEvent = await live();
    const swapped = { ...guest, csrf: csrf(context, 'guest:' + wrongEvent.id, guest.cookie.split('=')[1]!) };
    await result(await join(wrongEvent, swapped, { ...consent, entryCode: '384729' }), 404);
    assert.deepEqual(await counts(event), { seats: 0, attendance: 0, checked_in: 0 });
    const checkedIn = await result(await join(event, guest, { ...consent, entryCode: '384729' }), 201);
    assert.equal(checkedIn.availabilityOpen, false);
    assert.equal(checkedIn.event.id, event.id);
    assert.equal((await result(await status(event, guest), 200)).attendance.id, checkedIn.attendance.id);
    await result(await status(wrongEvent, guest), 404);
    await result(await detail(event, guest), 401);
    await result(await request('/organizations', { who: guest }), 401);
    await result(await action(first, '/state', { action: 'pause' }, guest), 401);

    const unused = await pending(first, first.link);
    const replacement = await issue(first);
    await result(await preview(event, first.link), 404);
    await result(await join(event, unused, { ...consent, entryCode: '384729' }), 404);
    assert.equal((await result(await status(event, guest), 200)).attendance.id, checkedIn.attendance.id);
    const newGuest = await pending(replacement, replacement.link);
    const newer = await result(await join(event, newGuest, { ...consent, displayName: 'Another guest' }), 201);
    assert.notEqual(newer.attendance.id, checkedIn.attendance.id);
    assert.deepEqual((await result(await status(event, guest), 200)).attendance, checkedIn.attendance);
    const revokeKey = randomUUID();
    const removal = {
      method: 'DELETE', who: demoOwner, key: revokeKey, headers: { 'If-Match': '"' + replacement.revision + '"' },
    };
    const removed = await result(await request('/events/' + event.id + '/join-invitation', removal), 200);
    assert.equal(removed.invitation, null);
    assert.equal(removed.revokedInvitation.id, replacement.invitation.id);
    assert.deepEqual(await result(await request('/events/' + event.id + '/join-invitation', removal), 200), removed);
    await result(await preview(event, replacement.link), 404);
    await result(await status(event, guest), 200);
    await result(await status(event, newGuest), 200);

    const relative = { expiresInMinutes: 10_080 };
    const relativeKey = randomUUID();
    await result(await action(removed, '/join-invitation', { ...relative, expiresAt: removed.endsAt }), 422);
    const next = await result(await action(removed, '/join-invitation', relative, demoOwner, relativeKey), 201);
    assert.equal(next.invitation.expiresAt, removed.endsAt);
    const replayed = await result(await action(removed, '/join-invitation', relative, demoOwner, relativeKey), 201);
    assert.deepEqual(replayed.invitation, next.invitation);
    assert.equal(replayed.revision, next.revision);
    assert.equal(replayed.link, undefined);
    const expires = await pending(next, next.link);
    await owner.query(
      "UPDATE foundation_app.join_invitation SET expires_at = clock_timestamp() - interval '1 second' WHERE id = $1",
      [next.invitation.id],
    );
    await result(await preview(event, next.link), 404);
    await result(await join(event, expires), 404);
    assert.deepEqual(await counts(event), { seats: 2, attendance: 2, checked_in: 2 });
  });

  await t.test('AC-003-05 prunes only expired previews and skips events serving a check-in', async () => {
    const event = await issue(await live());
    const waiting = await pending(event, event.link);
    const expired = await pending(event, event.link);
    const checkedIn = await pending(event, event.link);
    await result(await join(event, checkedIn), 201);
    const tokenDigest = (guest: Access) => digest(guest.cookie.split('=')[1]!);
    await owner.query('UPDATE foundation_app.guest_session SET expires_at = clock_timestamp() WHERE token_digest = ANY($1)',
      [[tokenDigest(expired), tokenDigest(checkedIn)]]);
    const sessionExists = async (guest: Access) => (await owner.query(
      'SELECT 1 FROM foundation_app.guest_session WHERE token_digest = $1', [tokenDigest(guest)],
    )).rowCount === 1;
    const prune = 'SELECT foundation_app.prune_expired_guest_previews()';
    await assert.rejects(database.query(prune), { code: '42501' });
    const lock = await owner.connect();
    try {
      await lock.query('BEGIN');
      await lock.query('SELECT id FROM foundation_app.event WHERE id = $1 FOR UPDATE', [event.id]);
      await worker.query(prune);
      assert.equal(await sessionExists(expired), true);
    } finally {
      await lock.query('ROLLBACK');
      lock.release();
    }
    await worker.query(prune);
    await worker.query(prune);
    assert.equal(await sessionExists(expired), false);
    assert.equal(await sessionExists(waiting), true);
    assert.equal(await sessionExists(checkedIn), true);
    assert.deepEqual(await counts(event), { seats: 1, attendance: 1, checked_in: 1 });
  });

  await t.test('AC-010-04 keeps database connections available during a same-event check-in burst', async () => {
    const event = await issue(await live({ capacity: 20 }));
    const lock = await owner.connect();
    let previews: Promise<Response>[] = [];
    try {
      await lock.query('BEGIN');
      await lock.query('SELECT id FROM foundation_app.event WHERE id = $1 FOR UPDATE', [event.id]);
      previews = Array.from({ length: 8 }, () => preview(event, event.link));
      await new Promise(resolve => setTimeout(resolve, 150));
      assert.equal(database.totalCount - database.idleCount, 1);
      assert.equal(database.waitingCount, 0);
    } finally {
      await lock.query('ROLLBACK');
      lock.release();
      await Promise.all(previews.map(async response => result(await response, 200)));
    }
  });

  await t.test('AC-003-06 serializes the last seat and concurrent pause or rotation', async () => {
    for (const settings of [{ capacity: 2 }, { capacity: 20, zone: { ...zone, capacity: 2 } }]) {
      const finalSeat = await issue(await live(settings));
      const first = await pending(finalSeat, finalSeat.link);
      await result(await join(finalSeat, first), 201);
      const left = await pending(finalSeat, finalSeat.link);
      const right = await pending(finalSeat, finalSeat.link);
      const outcomes = await Promise.all([join(finalSeat, left), join(finalSeat, right)]);
      assert.deepEqual(outcomes.map((response) => response.status).sort(), [201, 409]);
      await result(outcomes.find((response) => response.status === 409)!, 409, 'EVENT_FULL');
      await result(outcomes.find((response) => response.status === 201)!, 201);
      assert.deepEqual(await counts(finalSeat), { seats: 2, attendance: 2, checked_in: 2 });
    }

    const pausable = await issue(await live());
    const waiting = await pending(pausable, pausable.link);
    const [joining, pausing] = await Promise.all([
      join(pausable, waiting), action(pausable, '/state', { action: 'pause' }),
    ]);
    assert.equal((await result(pausing, 200)).state, 'PAUSED');
    if (joining.status === 201) await result(joining, 201);
    else await result(joining, 409, 'CHECK_IN_CLOSED');
    const pausedCount = joining.status === 201 ? 1 : 0;
    assert.deepEqual(await counts(pausable), { seats: pausedCount, attendance: pausedCount, checked_in: pausedCount });

    const rotatable = await issue(await live());
    const oldSession = await pending(rotatable, rotatable.link);
    const [activation, rotated] = await Promise.all([join(rotatable, oldSession), issue(rotatable)]);
    if (activation.status === 201) {
      await result(activation, 201);
      await result(await status(rotatable, oldSession), 200);
    } else {
      await result(activation, 404, 'NOT_FOUND');
      await result(await status(rotatable, oldSession), 404);
    }
    const rotationCount = activation.status === 201 ? 1 : 0;
    assert.deepEqual(await counts(rotatable), { seats: rotationCount, attendance: rotationCount, checked_in: rotationCount });
    await result(await preview(rotatable, rotatable.link), 404);
    await result(await preview(rotatable, rotated.link), 200);
  });

  await t.test('AC-002-07, AC-003-07, and AC-003-09 recover a lost response and revoke only the targeted guest', async () => {
    const event = await issue(await live());
    const key = randomUUID();
    const guest = await pending(event, event.link);
    const original = await join(event, guest, consent, key);
    assert.equal(original.status, 201);
    // Discard the success body and updated cookie, as a browser would on a dropped reply.
    await original.body?.cancel();
    const others = await counts(event);
    assert.deepEqual(others, { seats: 1, attendance: 1, checked_in: 1 });
    const replayed = await join(event, guest, consent, key);
    const restored = await result(replayed, 201);
    assert.equal(fromCookie(replayed, guest.csrf).cookie, guest.cookie);
    assert.equal(restored.attendance.id, (await owner.query(
      'SELECT id FROM foundation_app.attendance WHERE event_id = $1', [event.id],
    )).rows[0].id);
    await result(await join(event, guest, { ...consent, displayName: 'Changed' }, key), 409, 'IDEMPOTENCY_CONFLICT');
    assert.deepEqual(await counts(event), others);

    const secondGuest = await pending(event, event.link);
    await result(await join(event, secondGuest), 201);
    const differentEvent = await live();
    await result(await action(differentEvent, revokePath(restored.attendance.id), {}), 404);
    const revokeKey = randomUUID();
    const revoked = await result(await action(event, revokePath(restored.attendance.id), {}, demoOwner, revokeKey), 200);
    assert.equal(revoked.checkedInCount, 1);
    const summary = await result(await request('/events/' + event.id + '/analytics', { who: demoOwner }), 200);
    assert.equal(summary.uniqueCheckIns, 2);
    assert.equal(summary.revokedCheckIns, 1);
    assert.deepEqual(await result(await action(event, revokePath(restored.attendance.id), {}, demoOwner, revokeKey), 200), revoked);
    await result(await action(revoked, revokePath(restored.attendance.id), {}), 404);
    await result(await status(event, guest), 404);
    await result(await join(event, guest, consent, key), 404);
    await assert.rejects(guestStatus(context, event.id, guest.cookie.split('=')[1]!), { code: 'NOT_FOUND' });
    const audit = await owner.query("SELECT 1 FROM foundation_app.audit_entry WHERE event_id = $1 AND action = 'attendance.revoked'", [event.id]);
    assert.equal(audit.rowCount, 1);
    await result(await request('/session', { who: demoOwner }), 200);
    await result(await status(event, secondGuest), 200);
    assert.deepEqual(await counts(event), { seats: 1, attendance: 2, checked_in: 1 });

    const expiredPending = await pending(event, event.link);
    await owner.query('UPDATE foundation_app.guest_session SET expires_at = clock_timestamp() WHERE token_digest = $1',
      [digest(expiredPending.cookie.split('=')[1]!)]);
    await result(await request('/events/' + event.id + '/join-preview', { who: expiredPending }), 404);
    await result(await join(event, expiredPending), 404);
    await result(await action(revoked, '/state', { action: 'end' }), 200);
    await owner.query("UPDATE foundation_app.event SET terminal_at = clock_timestamp() - interval '23 hours 59 minutes' WHERE id = $1", [event.id]);
    await result(await status(event, secondGuest), 200);
    await owner.query("UPDATE foundation_app.event SET terminal_at = clock_timestamp() - interval '24 hours' WHERE id = $1", [event.id]);
    await result(await status(event, secondGuest), 404);
  });

  await t.test('AC-005-02 preserves individually paused windows and closes them on terminal event changes', async () => {
    for (const terminal of ['end', 'cancel']) {
      const invitation = await issue(await live());
      let event: Event = await result(await detail(invitation), 200);
      const guest = await pending(event, invitation.link);
      const checkedIn = await result(await join(event, guest), 201);
      const write = (action: string, expectedRevision: number, minutes?: number) => request(
        '/events/' + event.id + '/social-window', {
          method: 'PUT', who: { ...guest, csrf: checkedIn.guestCsrf },
          body: { action, expectedRevision, ...(minutes === undefined ? {} : { minutes }) },
        },
      );

      const opened = await result(await write('open', 0, 15), 200);
      const extended = await result(await write('extend', opened.socialWindow.revision, 15), 200);
      assert.equal(Date.parse(extended.socialWindow.expiresAt) - Date.parse(opened.socialWindow.expiresAt), 15 * 60_000);
      assert.equal(extended.socialWindow.version, opened.socialWindow.version);
      event = await result(await action(event, '/state', { action: 'pause' }), 200);
      const duringEventPause = await result(await status(event, guest), 200);
      assert.deepEqual(duringEventPause.socialWindow, extended.socialWindow);
      await result(await write('extend', extended.socialWindow.revision, 15), 409, 'WINDOW_UNAVAILABLE');
      const paused = await result(await write('pause', extended.socialWindow.revision), 200);
      assert.equal(paused.socialWindow.remainingMs, Date.parse(extended.socialWindow.expiresAt) - Date.parse(paused.serverNow));
      await result(await write('resume', paused.socialWindow.revision), 409, 'WINDOW_UNAVAILABLE');
      if (terminal === 'end') {
        event = await result(await action(event, '/state', { action: 'resume' }), 200);
        const resumed = await result(await write('resume', paused.socialWindow.revision), 200);
        assert.equal(Date.parse(resumed.socialWindow.expiresAt) - Date.parse(resumed.serverNow), paused.socialWindow.remainingMs);
        assert.equal(resumed.socialWindow.version, opened.socialWindow.version);
      } else {
        const closed = await result(await write('close', paused.socialWindow.revision), 200);
        assert.equal(closed.socialWindow.state, 'CLOSED');
        await result(await write('open', closed.socialWindow.revision, 30), 409, 'WINDOW_UNAVAILABLE');
        event = await result(await action(event, '/state', { action: 'resume' }), 200);
        const reopened = await result(await write('open', closed.socialWindow.revision, 30), 200);
        await result(await write('pause', reopened.socialWindow.revision), 200);
      }
      event = await result(await action(event, '/state', { action: terminal }), 200);
      const ended = await result(await status(event, guest), 200);
      assert.equal(ended.socialWindow.state, 'CLOSED');
      assert.equal(ended.socialWindow.expiresAt, null);
      assert.equal(ended.socialWindow.remainingMs, null);
      assert.equal(ended.attendance.id, checkedIn.attendance.id);
    }
  });

  await t.test('AC-005-03 through AC-005-05 scope crew membership, individual consent, and capacity', async (crewTest) => {
    const event = await issue(await live());
    async function checkedIn(invitation = event) {
      const guest = await pending(invitation, invitation.link);
      const view = await result(await join(invitation, guest), 201);
      return { ...guest, csrf: view.guestCsrf, attendanceId: view.attendance.id };
    }
    const [first, second, third, fourth, fifth] = await Promise.all(Array.from({ length: 5 }, () => checkedIn()));
    const otherEvent = await issue(await live());
    const otherGuest = await checkedIn(otherEvent);
    await pending(event, event.link);
    const path = '/events/' + event.id;
    const write = (suffix: string, body: object, who?: Access, key?: string) =>
      request(path + '/crews' + suffix, { method: 'POST', body, who, key });
    const view = async (who: Access) => result(await status(event, who), 200);
    const window = async (who: Access, action: string, expectedRevision: number, duration?: number) =>
      result(await request(path + '/social-window', {
        method: 'PUT', who, body: { action, expectedRevision, ...(duration ? { minutes: duration } : {}) },
      }), 200);

    await result(await write('', {}), 401);
    await result(await write('', {}, { ...first, csrf: '' }), 403);
    const createKey = randomUUID();
    const created = (await result(await write('', {}, first, createKey), 201)).crew;
    assert.equal(created.memberCount, 1);
    assert.equal(created.consented, false);
    assert.equal(created.available, false);
    assert.deepEqual((await result(await write('', {}, first, createKey), 201)).crew, created);
    assert.equal((await view(second)).crew, null);
    const joinAcrossEvents = () => request('/events/' + otherEvent.id + '/crews/join', {
      method: 'POST', who: otherGuest, body: { code: created.code },
    });
    for (let attempt = 0; attempt < 10; attempt++) {
      await result(await joinAcrossEvents(), 404);
    }
    const limited = await joinAcrossEvents();
    assert.match(limited.headers.get('Retry-After') ?? '', /^[1-9]\d*$/);
    await result(limited, 429, 'TOO_MANY_ATTEMPTS');
    const joined = (await result(await write('/join', { code: created.code.toLowerCase() }, second), 200)).crew;
    assert.equal(joined.memberCount, 2);
    assert.ok(joined.version > created.version);
    await result(await write('', {}, second), 409, 'ALREADY_IN_CREW');
    const consentChoice = (crew: { membershipId: string; membershipRevision: number; consentRevision: number }, consented: boolean) => ({
      membershipId: crew.membershipId, membershipRevision: crew.membershipRevision, consentRevision: crew.consentRevision, consented,
    });
    await result(await write('/consent', consentChoice(created, true), first), 409, 'STALE_REVISION');
    const roster = ({ membershipId, membershipRevision }: typeof created) => ({ membershipId, membershipRevision });
    await result(await write('/consent', consentChoice(joined, true), second), 409, 'CREW_FORMING');
    const forming = (await result(await write('/consent', consentChoice(joined, false), second), 200)).crew;
    await result(await write('/lock', roster(created), first), 409, 'STALE_REVISION');
    const locked = (await result(await write('/lock', roster(forming), second), 200)).crew;
    assert.equal(locked.locked, true);
    assert.equal(locked.code, null);
    await result(await write('/join', { code: created.code }, third), 409, 'CREW_LOCKED');
    await result(await write('/consent', consentChoice(joined, true), first), 409, 'STALE_REVISION');

    const firstWindow = await window(first, 'open', 0, 30);
    const secondWindow = await window(second, 'open', 0, 15);
    const consentKey = randomUUID();
    const firstChoice = consentChoice(firstWindow.crew, true);
    const firstConsent = (await result(await write('/consent', firstChoice, first, consentKey), 200)).crew;
    assert.equal(firstConsent.available, false);
    const ready = (await result(await write('/consent', consentChoice(locked, true), second), 200)).crew;
    assert.equal(ready.available, true);
    assert.equal(ready.availableUntil, secondWindow.socialWindow.expiresAt);
    const matchingNow = new Date(new Date(ready.availableUntil).getTime() - 570_000);
    const rosterAtBoundary = await loadMatchingRoster(database, event.id, ready.id, matchingNow, new Date(ready.availableUntil));
    assert.deepEqual(rosterAtBoundary, {
      version: ready.version,
      attendanceIds: [first.attendanceId, second.attendanceId],
    });
    assert.equal(await loadMatchingRoster(database, event.id, ready.id, matchingNow,
      new Date(new Date(ready.availableUntil).getTime() + 1)), null);

    await owner.query(
      'INSERT INTO foundation_app.matching_block (event_id, blocker_id, blocked_id) VALUES ($1, $2, $3)',
      [event.id, second.attendanceId, first.attendanceId],
    );
    assert.equal(await loadMatchingRoster(database, event.id, ready.id, matchingNow, new Date(ready.availableUntil)), null);
    await owner.query('DELETE FROM foundation_app.matching_block WHERE event_id = $1', [event.id]);

    assert.equal((await result(await write('/consent', firstChoice, first, consentKey), 200)).crew.version, ready.version);

    await crewTest.test('AC-006-01–05 and AC-007-01–07, 09 exercise matching and the activity lifecycle', async () => {
      const zoneId = randomUUID();
      await owner.query(
        `INSERT INTO foundation_app.activity_zone
           (id, event_id, name, directions, accessibility, approved, starts_at, ends_at, capacity)
         VALUES ($1, $2, 'Matching fixture', 'Lobby', 'Step-free', true, $3, $4, 2)`,
        [zoneId, event.id, new Date(Date.now() - 60_000), event.endsAt],
      );
      const zoneNow = new Date();
      const zoneFinish = new Date(zoneNow.getTime() + 570_000);
      assert.ok(!(await loadMatchingZones(database, event.id, zoneNow, zoneFinish, { code: 'conversation-starter', version: 1 })).some((option) => option.id === zoneId));
      const routePath = '/activity-zones/' + zoneId + '/confirm-route';
      const liveEvent = await result(await detail(event), 200);
      await result(await action(liveEvent, routePath, {}, await actor(demoSecondOwnerId)), 404);
      await result(await action({ ...liveEvent, revision: liveEvent.revision - 1 }, routePath, {}), 409, 'STALE_REVISION');
      const confirmedRoute = await result(await action(liveEvent, routePath, {}), 200);
      const confirmedArea = confirmedRoute.activityZones.find((zone: { id: string }) => zone.id === zoneId);
      assert.equal(confirmedArea.accessibleRouteConfirmed, true);
      assert.equal(confirmedArea.travelTime, 'three-minutes');
      assert.equal(confirmedArea.stepFree, 'yes');
      const zones = await loadMatchingZones(database, event.id, zoneNow, zoneFinish, { code: 'conversation-starter', version: 1 });
      assert.ok(zones.some((option) => option.id === zoneId && option.capacity === 2));
      // AC-006-06: trivia must not use a table-free zone or a short window, even with starter disabled.
      await owner.query('UPDATE foundation_app.event_activity SET enabled = false WHERE event_id = $1', [event.id]);
      await owner.query(
        `INSERT INTO foundation_app.event_activity_selection (event_id, template_code, template_version, enabled)
         VALUES ($1, 'table-trivia', 1, true)`, [event.id],
      );
      assert.equal(await createMatchingOffer(database, event.id), null);
      await owner.query("UPDATE foundation_app.activity_zone SET resources = ARRAY['table'] WHERE id = $1", [zoneId]);
      await owner.query(
        "UPDATE foundation_app.attendance SET window_expires_at = now() + interval '14 minutes' WHERE id = $1",
        [second.attendanceId],
      );
      assert.equal(await createMatchingOffer(database, event.id), null);
      await owner.query('UPDATE foundation_app.attendance SET window_expires_at = $2 WHERE id = $1',
        [second.attendanceId, ready.availableUntil]);
      await owner.query('UPDATE foundation_app.event_activity_selection SET enabled = false WHERE event_id = $1', [event.id]);
      await owner.query('UPDATE foundation_app.event_activity SET enabled = true WHERE event_id = $1', [event.id]);

      await owner.query('UPDATE foundation_app.activity_zone SET closed = true WHERE id = $1', [zoneId]);
      assert.ok(!(await loadMatchingZones(database, event.id, zoneNow, zoneFinish, { code: 'conversation-starter', version: 1 })).some((option) => option.id === zoneId));
      await owner.query('UPDATE foundation_app.activity_zone SET closed = false WHERE id = $1', [zoneId]);
      await owner.query('UPDATE foundation_app.activity_zone SET capacity = 1 WHERE id = $1', [zoneId]);
      assert.equal(await createMatchingOffer(database, event.id), null);
      await owner.query('UPDATE foundation_app.activity_zone SET capacity = 2 WHERE id = $1', [zoneId]);

      await owner.query(
        'INSERT INTO foundation_app.matching_block (event_id, blocker_id, blocked_id) VALUES ($1, $2, $3)',
        [event.id, first.attendanceId, second.attendanceId],
      );
      assert.equal(await createMatchingOffer(database, event.id), null);
      await owner.query('DELETE FROM foundation_app.matching_block WHERE event_id = $1', [event.id]);
      const busyEvent = await owner.connect();
      try {
        await busyEvent.query('BEGIN');
        await busyEvent.query('SELECT 1 FROM foundation_app.event WHERE id = $1 FOR UPDATE', [event.id]);
        assert.equal(await createMatchingOffer(database, event.id), null);
      } finally {
        await busyEvent.query('ROLLBACK');
        busyEvent.release();
      }
      const offers = await Promise.all(Array.from({ length: 2 }, () => createMatchingOffer(database, event.id)));
      const offerId = offers.find((offer) => offer !== null);
      assert.ok(offerId);
      assert.equal(offers.filter(Boolean).length, 1);
      const { rows } = await owner.query(
        `SELECT
          (SELECT count(*)::int FROM foundation_app.matching_hold WHERE event_id = $1 AND offer_id = $2) AS holds,
          (SELECT seats FROM foundation_app.matching_reservation WHERE event_id = $1 AND offer_id = $2) AS seats,
          (SELECT count(*)::int FROM foundation_app.matching_outbox WHERE event_id = $1 AND offer_id = $2) AS messages`,
        [event.id, offerId],
      );
      assert.deepEqual(rows, [{ holds: 2, seats: 2, messages: 1 }]);
      await owner.query(
        `UPDATE foundation_app.matching_offer
         SET created_at = clock_timestamp() - interval '100 seconds', deadline = clock_timestamp() - interval '10 seconds'
         WHERE event_id = $1 AND id = $2`,
        [event.id, offerId],
      );
      const response = (id: string, who: Access, action: string, key = randomUUID()) =>
        request(path + '/activity-offers/' + id + '/respond', {
          method: 'POST', who, key, body: { action, expectedRevision: 1 },
        });
      assert.equal((await view(first)).offer.state, 'EXPIRED');
      let queueErrors = 0;
      // Simulate restarting with an overdue offer and an unpublished outbox entry.
      const stopRecovery = await startMatchingQueue(database, () => { queueErrors++; });
      try {
        for (let attempt = 0; attempt < 50; attempt++) {
          const recovered = await owner.query(
            "SELECT 1 FROM foundation_app.matching_offer WHERE id = $1 AND state = 'EXPIRED'", [offerId],
          );
          if (recovered.rowCount) break;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      } finally {
        await stopRecovery();
      }
      await result(await response(offerId, first, 'accept'), 409, 'OFFER_EXPIRED');
      assert.equal(await createMatchingOffer(database, event.id), null);
      const cooldown = await owner.query(
        "SELECT retry_after = deadline + interval '2 minutes' AS exact FROM foundation_app.matching_offer WHERE id = $1", [offerId],
      );
      assert.deepEqual(cooldown.rows, [{ exact: true }]);
      await owner.query(
        "UPDATE foundation_app.matching_offer SET retry_after = clock_timestamp() - interval '1 second' WHERE id = $1", [offerId],
      );
      const replacementId = await createMatchingOffer(database, event.id);
      assert.ok(replacementId);
      assert.notEqual(replacementId, offerId);
      assert.equal(await createMatchingOffer(database, event.id), null);
      const expired = await owner.query(
        `SELECT o.state, o.revision,
           (SELECT count(*)::int FROM foundation_app.matching_hold h WHERE (h.event_id, h.offer_id) = (o.event_id, o.id)) AS holds,
           (SELECT count(*)::int FROM foundation_app.matching_reservation r WHERE (r.event_id, r.offer_id) = (o.event_id, o.id)) AS reservations,
           (SELECT count(*)::int FROM foundation_app.matching_outbox x WHERE (x.event_id, x.offer_id) = (o.event_id, o.id)) AS messages
         FROM foundation_app.matching_offer o WHERE (o.event_id, o.id) = ($1, $2)`,
        [event.id, offerId],
      );
      assert.deepEqual(expired.rows, [{ state: 'EXPIRED', revision: 2, holds: 0, reservations: 0, messages: 2 }]);
      assert.equal((await view(first)).offer.id, replacementId);
      assert.equal((await view(second)).offer.id, replacementId);
      assert.equal((await view(third)).offer, null);
      await result(await response(replacementId, third, 'accept'), 404);
      await result(await response(replacementId, { ...first, csrf: '' }, 'accept'), 403);
      const decline = await result(await response(replacementId, second, 'decline'), 200);
      assert.equal(decline.offer.state, 'CANCELLED');
      assert.equal(await createMatchingOffer(database, event.id), null);
      const released = await owner.query(
        `SELECT
          (SELECT count(*)::int FROM foundation_app.matching_hold WHERE offer_id = $1) AS holds,
          (SELECT count(*)::int FROM foundation_app.matching_reservation WHERE offer_id = $1) AS reservations`,
        [replacementId],
      );
      assert.deepEqual(released.rows, [{ holds: 0, reservations: 0 }]);
      await owner.query('UPDATE foundation_app.matching_offer SET retry_after = NULL WHERE event_id = $1', [event.id]);

      // Start the real consumer after committed outbox entries already exist.
      const stop = await startMatchingQueue(database, () => { queueErrors++; });
      let queuedOffer;
      try {
        for (let attempt = 0; attempt < 50; attempt++) {
          queuedOffer = (await view(first)).offer;
          if (queuedOffer?.state === 'OFFERED') break;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        assert.equal(queuedOffer?.state, 'OFFERED');
        const acceptKey = randomUUID();
        const accepted = await result(await response(queuedOffer.id, first, 'accept', acceptKey), 200);
        assert.equal(accepted.offer.state, 'OFFERED');
        assert.equal(accepted.offer.accepted, true);
        assert.equal((await view(second)).offer.accepted, false);
        const confirmed = await result(await response(queuedOffer.id, second, 'accept'), 200);
        assert.equal(confirmed.offer.state, 'CONFIRMED');
        const analyticsPath = path + '/analytics';
        const readAnalytics = async () => result(await request(analyticsPath, { who: demoOwner }), 200);
        const beforeArrival = await readAnalytics();
        assert.equal(beforeArrival.confirmed, 1);
        assert.equal(beforeArrival.arrived, 0);
        assert.equal(beforeArrival.feedbackResponses, 0);
        assert.equal(confirmed.offer.zone, 'Matching fixture');
        assert.deepEqual(await result(await response(queuedOffer.id, first, 'accept', acceptKey), 200), accepted);
        const progress = (who: Access, phase: string, expectedRevision: number, key = randomUUID()) =>
          request(path + '/activity-offers/' + queuedOffer.id + '/' + phase, {
            method: 'POST', who, key, body: { expectedRevision },
          });
        assert.ok(confirmed.offer.arrivalDeadline);
        assert.equal(confirmed.offer.groupCode, (await view(first)).offer.groupCode);
        const beforeActivityPause = await result(await detail(event), 200);
        const activityPause = await result(await action(beforeActivityPause, '/state', { action: 'pause' }), 200);
        const arrivalKey = randomUUID();
        const arrived = await result(await progress(first, 'arrive', 2, arrivalKey), 200);
        assert.equal(arrived.offer.arrived, true);
        assert.equal((await view(first)).offer.arrived, true);
        assert.equal((await view(second)).offer.arrived, false);
        const started = await result(await progress(second, 'arrive', 2), 200);
        assert.equal(started.offer.state, 'IN_PROGRESS');
        const beforeCompletion = await readAnalytics();
        assert.equal(beforeCompletion.arrived, 1);
        assert.equal(beforeCompletion.completed, 0);
        assert.ok(started.offer.prompt);
        assert.deepEqual(await result(await progress(first, 'arrive', 2, arrivalKey), 200), arrived);
        const historyPath = path + '/completed-activities';
        const history = async (who: Access) => result(await request(historyPath, { who }), 200);
        const choose = (who: Access, peerId: string, chosen: boolean, key = randomUUID()) =>
          request(historyPath + '/' + queuedOffer.id + '/peers/' + peerId, {
            method: 'PUT', who, key, body: { chosen },
          });
        const feedback = (who: Access, wouldRepeat: boolean) => request(historyPath + '/' + queuedOffer.id + '/feedback',
          { method: 'PUT', who, body: { wouldRepeat } });
        await result(await choose(first, second.attendanceId, true), 404);
        await result(await feedback(first, true), 404);
        const completions = await Promise.all([first, second].map((guest) => progress(guest, 'complete', 3)));
        const completed = await Promise.all(completions.map((reply) => result(reply, 200)));
        assert.deepEqual(completed.map(({ offer }) => offer.state).sort(), ['COMPLETED', 'IN_PROGRESS']);
        assert.equal((await view(first)).offer.done, true);
        assert.equal((await view(second)).offer.done, true);
        await result(await choose(third, first.attendanceId, true), 404);
        await result(await choose(first, third.attendanceId, true), 404);
        await result(await request(historyPath, { who: demoOwner }), 401);
        assert.deepEqual(await history(third), { activities: [] });
        const firstChoice = randomUUID();
        assert.deepEqual(await result(await choose(first, second.attendanceId, true, firstChoice), 200), { saved: true });
        assert.equal((await history(first)).activities[0].peers[0].chosen, true);
        assert.deepEqual((await history(second)).activities[0].peers[0], {
          id: first.attendanceId, displayName: (await view(first)).attendance.displayName, chosen: false, mutual: false,
        });
        await result(await choose(second, first.attendanceId, true), 200);
        assert.equal((await history(second)).activities[0].peers[0].mutual, true);
        assert.equal((await history(first)).activities[0].peers[0].mutual, true);
        assert.equal((await history(first)).activities[0].feedback, null);
        await result(await feedback(second, false), 200);
        await result(await feedback(second, false), 200);
        await result(await feedback(second, true), 409);
        await result(await request(analyticsPath, { who: first }), 401);
        const summary = await readAnalytics();
        assert.deepEqual(summary, {
          joinSessions: 6, uniqueCheckIns: 5, revokedCheckIns: 0, offered: 3, confirmed: 1, arrived: 1, completed: 1,
          feedbackResponses: 1, feedbackYes: 0, feedbackEligible: 2,
        });
        assert.equal((await history(second)).activities[0].feedback, false);
        await result(await choose(second, first.attendanceId, false), 200);
        assert.equal((await history(first)).activities[0].peers[0].mutual, false);
        const simultaneous = await Promise.all([
          choose(second, first.attendanceId, true),
          choose(first, second.attendanceId, true),
        ]);
        await Promise.all(simultaneous.map((reply) => result(reply, 200)));
        const activeChoices = await owner.query('SELECT 1 FROM foundation_app.reconnection_choice WHERE event_id = $1', [event.id]);
        assert.equal(activeChoices.rowCount, 2);
        const blockPath = path + '/safety/blocks/' + first.attendanceId;
        await result(await request(blockPath, { method: 'PUT', who: second, body: {} }), 200);
        for (const guest of [first, second]) {
          const [peer] = (await history(guest)).activities[0].peers;
          assert.equal(peer.chosen, false);
          assert.equal(peer.mutual, false);
        }
        assert.deepEqual(await result(await choose(first, second.attendanceId, true, firstChoice), 200), { saved: true });
        await result(await choose(first, second.attendanceId, true), 200);
        await result(await choose(second, first.attendanceId, true), 200);
        await result(await request(blockPath, { method: 'DELETE', who: second }), 200);
        for (const guest of [first, second]) {
          const [peer] = (await history(guest)).activities[0].peers;
          assert.equal(peer.chosen, false);
          assert.equal(peer.mutual, false);
        }
        await result(await choose(first, second.attendanceId, true, firstChoice), 200);
        assert.equal((await history(first)).activities[0].peers[0].chosen, false);
        await result(await choose(first, second.attendanceId, true), 200);
        await result(await request(blockPath, { method: 'DELETE', who: second }), 200);
        assert.equal((await history(first)).activities[0].peers[0].chosen, true);
        assert.equal((await history(first)).activities[0].peers[0].mutual, false);
        await result(await choose(second, first.attendanceId, true), 200);
        assert.equal((await history(first)).activities[0].peers[0].mutual, true);

        const peerDigest = digest(second.cookie.split('=')[1]!);
        const { rows: [peerSession] } = await owner.query(
          'SELECT expires_at FROM foundation_app.guest_session WHERE token_digest = $1', [peerDigest],
        );
        await owner.query('UPDATE foundation_app.guest_session SET expires_at = clock_timestamp() WHERE token_digest = $1', [peerDigest]);
        assert.equal((await history(first)).activities[0].peers[0].mutual, false);
        await result(await request(historyPath, { who: second }), 404);
        await database.query('SELECT foundation_app.prune_post_activity()');
        const choices = await owner.query('SELECT 1 FROM foundation_app.reconnection_choice WHERE event_id = $1', [event.id]);
        assert.equal(choices.rowCount, 0);
        await owner.query('UPDATE foundation_app.guest_session SET expires_at = $2 WHERE token_digest = $1',
          [peerDigest, peerSession.expires_at]);

        const retention = await owner.connect();
        try {
          await retention.query('BEGIN');
          await retention.query(
            `UPDATE foundation_app.event SET state = 'ENDED', terminal_at = clock_timestamp() - interval '31 days'
             WHERE id = $1`, [event.id],
          );
          await retention.query('UPDATE foundation_app.activity_feedback SET retention_hold = true WHERE offer_id = $1', [queuedOffer.id]);
          await retention.query('SELECT foundation_app.prune_post_activity()');
          const held = await retention.query('SELECT 1 FROM foundation_app.activity_feedback WHERE offer_id = $1', [queuedOffer.id]);
          assert.equal(held.rowCount, 1);
          await retention.query('UPDATE foundation_app.activity_feedback SET retention_hold = false WHERE offer_id = $1', [queuedOffer.id]);
          await retention.query('SELECT foundation_app.prune_post_activity()');
          const pruned = await retention.query('SELECT 1 FROM foundation_app.activity_feedback WHERE offer_id = $1', [queuedOffer.id]);
          assert.equal(pruned.rowCount, 0);
        } finally {
          await retention.query('ROLLBACK');
          retention.release();
        }

        const completionRecords = await owner.query(
          `SELECT
            (SELECT count(*)::int FROM foundation_app.matching_invitation WHERE offer_id = $1
              AND arrived_at IS NOT NULL AND completed_at IS NOT NULL) AS finished,
            (SELECT count(*)::int FROM foundation_app.matching_outbox WHERE offer_id = $1 AND revision = 4) AS transitions`,
          [queuedOffer.id],
        );
        assert.deepEqual(completionRecords.rows, [{ finished: 2, transitions: 1 }]);
        await owner.query(
          "UPDATE foundation_app.matching_outbox SET created_at = clock_timestamp() - interval '3 minutes' WHERE offer_id = $1 AND revision = 4",
          [queuedOffer.id],
        );
        assert.equal((await view(first)).offer, null);
        assert.equal((await history(first)).activities[0].id, queuedOffer.id);
        await result(await action(activityPause, '/state', { action: 'resume' }), 200);
        assert.equal(await createMatchingOffer(database, event.id), null);
        const remaining = await owner.query(
          `SELECT (SELECT count(*)::int FROM foundation_app.matching_hold WHERE offer_id = $1) AS holds,
                  (SELECT count(*)::int FROM foundation_app.matching_reservation WHERE offer_id = $1) AS reservations`,
          [queuedOffer.id],
        );
        assert.deepEqual(remaining.rows, [{ holds: 0, reservations: 0 }]);
        assert.equal(queueErrors, 0);
      } finally {
        await stop();
      }
      await owner.query('DELETE FROM foundation_app.matching_offer WHERE event_id = $1', [event.id]);

      const activityRequest = (id: string, phase: string, who: Access, expectedRevision = 2, key = randomUUID()) =>
        request(path + '/activity-offers/' + id + '/' + phase, { method: 'POST', who, key, body: { expectedRevision } });
      for (const firstArrives of [false, true]) {
        const noShow = await createMatchingOffer(database, event.id);
        assert.ok(noShow);
        await result(await response(noShow, first, 'accept'), 200);
        await result(await response(noShow, second, 'accept'), 200);
        const expireArrival = 'UPDATE foundation_app.matching_offer SET arrival_deadline = confirmed_at WHERE id = $1';
        if (firstArrives) {
          await result(await activityRequest(noShow, 'arrive', first), 200);
          const lock = await owner.connect();
          let lateRequest: Promise<Response> | undefined;
          try {
            await lock.query('BEGIN');
            await lock.query('SELECT id FROM foundation_app.event WHERE id = $1 FOR UPDATE', [event.id]);
            lateRequest = activityRequest(noShow, 'arrive', second);
            for (let attempt = 0; attempt < 30; attempt++) {
              const waiting = await owner.query(
                `SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
                 AND usename = 'catalyst_api' AND wait_event_type = 'Lock' AND query LIKE '%FOR UPDATE%'`,
              );
              if (waiting.rowCount) break;
              assert.ok(attempt < 29, 'Expected arrival to wait on the event lock');
              await new Promise((resolve) => setTimeout(resolve, 10));
            }
            await lock.query(expireArrival, [noShow]);
            await lock.query('COMMIT');
          } finally {
            await lock.query('ROLLBACK');
            lock.release();
          }
          await result(await lateRequest!, 409, 'ACTIVITY_UNAVAILABLE');
        } else {
          await owner.query(expireArrival, [noShow]);
        }
        assert.equal((await view(first)).offer.state, 'ABANDONED');
        assert.equal((await view(second)).offer.groupCode, null);
        await result(await request(path + '/completed-activities/' + noShow + '/peers/' + second.attendanceId, {
          method: 'PUT', who: first, body: { chosen: true },
        }), 404);
        assert.equal(await createMatchingOffer(database, event.id), null);
        await owner.query('DELETE FROM foundation_app.matching_offer WHERE id = $1', [noShow]);
      }

      const unfinished = await createMatchingOffer(database, event.id);
      assert.ok(unfinished);
      await result(await response(unfinished, first, 'accept'), 200);
      await result(await response(unfinished, second, 'accept'), 200);
      const arrivals = await Promise.all([first, second].map((guest) => activityRequest(unfinished, 'arrive', guest)));
      const progressViews = await Promise.all(arrivals.map((reply) => result(reply, 200)));
      assert.deepEqual(progressViews.map(({ offer }) => offer.state).sort(), ['CONFIRMED', 'IN_PROGRESS']);
      await result(await activityRequest(unfinished, 'complete', first, 3), 200);
      await owner.query(
        `UPDATE foundation_app.matching_offer
         SET confirmed_at = confirmed_at - interval '1 minute', started_at = started_at - interval '1 minute',
             finish_deadline = clock_timestamp() - interval '1 second' WHERE id = $1`, [unfinished],
      );
      const stopLifecycleRecovery = await startMatchingQueue(database, () => { queueErrors++; });
      try {
        for (let attempt = 0; attempt < 50; attempt++) {
          const recovered = await owner.query(
            "SELECT 1 FROM foundation_app.matching_offer WHERE id = $1 AND state = 'ABANDONED'", [unfinished],
          );
          if (recovered.rowCount) break;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      } finally {
        await stopLifecycleRecovery();
      }
      const recovered = await owner.query(
        `SELECT state, revision,
           (SELECT count(*)::int FROM foundation_app.matching_hold WHERE offer_id = $1) AS holds,
           (SELECT count(*)::int FROM foundation_app.matching_reservation WHERE offer_id = $1) AS reservations
         FROM foundation_app.matching_offer WHERE id = $1`, [unfinished],
      );
      assert.deepEqual(recovered.rows, [{ state: 'ABANDONED', revision: 4, holds: 0, reservations: 0 }]);
      const afterAbandonment = await result(await request(path + '/analytics', { who: demoOwner }), 200);
      assert.deepEqual(
        { confirmed: afterAbandonment.confirmed, arrived: afterAbandonment.arrived, completed: afterAbandonment.completed },
        { confirmed: 1, arrived: 1, completed: 0 },
      );
      assert.equal(queueErrors, 0);
      await owner.query('DELETE FROM foundation_app.matching_offer WHERE id = $1', [unfinished]);

      const cancelledId = await createMatchingOffer(database, event.id);
      assert.ok(cancelledId);
      await result(await response(cancelledId, first, 'accept'), 200);
      await result(await response(cancelledId, second, 'accept'), 200);
      await result(await activityRequest(cancelledId, 'cancel', await actor(demoSecondOwnerId)), 404);
      await result(await activityRequest(cancelledId, 'cancel', demoOwner, 1), 409, 'ACTIVITY_UNAVAILABLE');
      const cancelKey = randomUUID();
      const cancelled = await result(await activityRequest(cancelledId, 'cancel', demoOwner, 2, cancelKey), 200);
      assert.equal(cancelled.offer.state, 'CANCELLED');
      assert.deepEqual(await result(await activityRequest(cancelledId, 'cancel', demoOwner, 2, cancelKey), 200), cancelled);
      const auditEntries = await owner.query(
        "SELECT id FROM foundation_app.audit_entry WHERE event_id = $1 AND action = 'activity.cancelled'", [event.id],
      );
      assert.equal(auditEntries.rowCount, 1);
      await owner.query('DELETE FROM foundation_app.matching_offer WHERE id = $1', [cancelledId]);

      const withdrawalId = await createMatchingOffer(database, event.id);
      assert.ok(withdrawalId);
      await result(await response(withdrawalId, first, 'accept'), 200);
      await result(await response(withdrawalId, second, 'accept'), 200);
      const withdrawal = await result(await activityRequest(withdrawalId, 'withdraw', first), 200);
      assert.equal(withdrawal.offer.state, 'CANCELLED');
      assert.equal((await view(second)).offer.state, 'CANCELLED');
      await owner.query('DELETE FROM foundation_app.matching_offer WHERE id = $1', [withdrawalId]);

      const blockedId = await createMatchingOffer(database, event.id);
      assert.ok(blockedId);
      await result(await response(blockedId, first, 'accept'), 200);
      await result(await response(blockedId, second, 'accept'), 200);
      const reportKey = randomUUID();
      const reportPath = path + '/safety/reports';
      const report = { subjectId: second.attendanceId, category: 'conduct', description: 'Synthetic report' };
      const submitReport = () => request(reportPath, { method: 'POST', who: first, key: reportKey, body: report });
      const submitted = await result(await submitReport(), 201);
      assert.deepEqual(await result(await submitReport(), 201), submitted);
      await result(await request(reportPath, { who: second }), 401);
      await result(await request(reportPath, { who: await actor(demoSecondOwnerId) }), 404);
      const ownerReports = await result(await request(reportPath, { who: demoOwner }), 200);
      assert.equal(ownerReports.reports.length, 1);
      assert.equal(ownerReports.reports[0].id, submitted.id);
      assert.equal(ownerReports.reports[0].description, report.description);
      const staff = await actor(demoStaffId);
      await result(await request(reportPath, { who: staff }), 404);
      await owner.query(
        `INSERT INTO foundation_app.event_staff_assignment (event_id, organization_id, user_id, operations)
         SELECT id, organization_id, $2, ARRAY['moderate'] FROM foundation_app.event WHERE id = $1
         ON CONFLICT (event_id, user_id) DO UPDATE SET operations = EXCLUDED.operations`,
        [event.id, demoStaffId],
      );
      const staffReports = await result(await request(reportPath, { who: staff }), 200);
      assert.equal(staffReports.reports[0].id, submitted.id);
      await owner.query(
        `INSERT INTO foundation_app.safety_report (id, event_id, reporter_id, category)
         SELECT gen_random_uuid(), $1, $2, 'other' FROM generate_series(1, 51)`,
        [event.id, first.attendanceId],
      );
      const pageOne = await result(await request(reportPath, { who: staff }), 200);
      const pageTwo = await result(await request(reportPath + '?before=' + pageOne.next, { who: staff }), 200);
      assert.equal(pageOne.reports.length, 50);
      assert.equal(pageTwo.reports.length, 2);
      assert.equal(pageTwo.next, null);
      assert.equal(pageTwo.reports.at(-1).id, submitted.id);
      assert.equal(new Set([...pageOne.reports, ...pageTwo.reports].map(({ id }) => id)).size, 52);
      await owner.query('DELETE FROM foundation_app.safety_report WHERE event_id = $1 AND id <> $2', [event.id, submitted.id]);

      await owner.query(
        'DELETE FROM foundation_app.event_staff_assignment WHERE event_id = $1 AND user_id = $2',
        [event.id, demoStaffId],
      );

      const safety = (who: Access, targetId: string, method: 'PUT' | 'DELETE') =>
        request(path + '/safety/blocks/' + targetId, { method, who, body: method === 'PUT' ? {} : undefined });
      await result(await safety(first, second.attendanceId, 'PUT'), 200);
      const blocked = (await view(second)).offer;
      assert.equal(blocked.state, 'CANCELLED');
      assert.equal(blocked.groupCode, null);
      await result(await safety(second, first.attendanceId, 'PUT'), 200);
      await result(await safety(first, second.attendanceId, 'DELETE'), 200);
      await result(await safety(first, second.attendanceId, 'DELETE'), 200);
      assert.equal(await loadMatchingRoster(database, event.id, ready.id, new Date(), new Date()), null);
      await result(await safety(second, first.attendanceId, 'DELETE'), 200);
      assert.ok(await loadMatchingRoster(database, event.id, ready.id, new Date(), new Date()));
      assert.equal((await view(first)).offer.state, 'CANCELLED');
      assert.equal(await createMatchingOffer(database, event.id), null);
      const retained = await result(await request(reportPath, {
        method: 'POST', who: first, body: { category: 'other' },
      }), 201);
      const retention = await owner.connect();
      try {
        await retention.query('BEGIN');
        await retention.query('UPDATE foundation_app.safety_report SET retention_hold = true WHERE id = $1', [retained.id]);
        await retention.query(
          `UPDATE foundation_app.event SET starts_at = now() - interval '32 days', ends_at = now() - interval '31 days'
           WHERE id = $1`, [event.id],
        );
        await retention.query('SET LOCAL ROLE catalyst_api');
        await retention.query('SELECT foundation_app.prune_safety_reports()');
        const remainingReports = await retention.query(
          'SELECT id FROM foundation_app.safety_report WHERE event_id = $1', [event.id],
        );
        assert.deepEqual(remainingReports.rows, [{ id: retained.id }]);
      } finally {
        await retention.query('ROLLBACK');
        retention.release();
      }
      await owner.query('DELETE FROM foundation_app.matching_offer WHERE id = $1', [blockedId]);

      const pendingId = await createMatchingOffer(database, event.id);
      assert.ok(pendingId);
      await result(await response(pendingId, first, 'accept'), 200);
      const beforePause = await result(await detail(event), 200);
      const pause = await result(await action(beforePause, '/state', { action: 'pause' }), 200);
      assert.equal((await view(second)).offer.state, 'CANCELLED');
      await result(await response(pendingId, second, 'accept'), 409, 'STALE_REVISION');
      await result(await action(pause, '/state', { action: 'resume' }), 200);
      await owner.query('DELETE FROM foundation_app.matching_offer WHERE event_id = $1', [event.id]);

      async function assertReleased(id: string) {
        const { rows } = await owner.query(
          `SELECT state,
            (SELECT count(*)::int FROM foundation_app.matching_hold WHERE offer_id = $1) AS holds,
            (SELECT count(*)::int FROM foundation_app.matching_reservation WHERE offer_id = $1) AS reservations
           FROM foundation_app.matching_offer WHERE id = $1`, [id],
        );
        assert.deepEqual(rows, [{ state: 'CANCELLED', holds: 0, reservations: 0 }]);
      }

      const windowOffer = await createMatchingOffer(database, event.id);
      assert.ok(windowOffer);
      const eligibilityPause = await window(second, 'pause', (await view(second)).socialWindow.revision);
      await assertReleased(windowOffer);
      await window(second, 'resume', eligibilityPause.socialWindow.revision);

      const crewOffer = await createMatchingOffer(database, event.id);
      assert.ok(crewOffer);
      const consentBefore = (await view(second)).crew;
      const withdrawnCrew = (await result(await write('/consent', consentChoice(consentBefore, false), second), 200)).crew;
      await assertReleased(crewOffer);
      await result(await write('/consent', consentChoice(withdrawnCrew, true), second), 200);

      const closePath = '/activity-zones/' + zoneId + '/close';
      const racingOffer = await createMatchingOffer(database, event.id);
      assert.ok(racingOffer);
      await result(await response(racingOffer, first, 'accept'), 200);
      const beforeClose = await result(await detail(event), 200);
      const [finalAccept, closeZone] = await Promise.all([
        response(racingOffer, second, 'accept'),
        action(beforeClose, closePath, {}),
      ]);
      await result(closeZone, 200);
      if (finalAccept.ok) assert.equal((await result(finalAccept, 200)).offer.state, 'CONFIRMED');
      else await result(finalAccept, 409, 'STALE_REVISION');
      await assertReleased(racingOffer);
      assert.equal(await createMatchingOffer(database, event.id), null);
      await owner.query('UPDATE foundation_app.activity_zone SET closed = false WHERE id = $1', [zoneId]);
      if (finalAccept.ok) assert.equal(await createMatchingOffer(database, event.id), null);
      // Reset historical offers so subsequent cases can reuse the same fixture crew.
      await owner.query('DELETE FROM foundation_app.matching_offer WHERE id = $1', [racingOffer]);

      for (const confirmFirst of [false, true]) {
        const closingOffer = await createMatchingOffer(database, event.id);
        assert.ok(closingOffer);
        if (confirmFirst) {
          await result(await response(closingOffer, first, 'accept'), 200);
          assert.equal((await result(await response(closingOffer, second, 'accept'), 200)).offer.state, 'CONFIRMED');
        }
        await result(await action(await result(await detail(event), 200), closePath, {}), 200);
        await assertReleased(closingOffer);
        await owner.query('UPDATE foundation_app.activity_zone SET closed = false WHERE id = $1', [zoneId]);
      }
      const firstPaused = await window(first, 'pause', (await view(first)).socialWindow.revision);
      for (const confirmFirst of [false, true]) {
        const [left, right] = await Promise.all([checkedIn(), checkedIn()]);
        const formingCrew = (await result(await write('', {}, left), 201)).crew;
        const entered = (await result(await write('/join', { code: formingCrew.code }, right), 200)).crew;
        await result(await write('/lock', roster(entered), right), 200);
        for (const guest of [left, right]) {
          await window(guest, 'open', 0, 15);
          await result(await write('/consent', consentChoice((await view(guest)).crew, true), guest), 200);
        }
        const affectedOffer = await createMatchingOffer(database, event.id);
        assert.ok(affectedOffer);
        if (confirmFirst) {
          await result(await response(affectedOffer, left, 'accept'), 200);
          assert.equal((await result(await response(affectedOffer, right, 'accept'), 200)).offer.state, 'CONFIRMED');
        }
        await result(await action(await result(await detail(event), 200), revokePath(right.attendanceId), {}), 200);
        await result(await status(event, right), 404);
        assert.equal((await view(left)).offer.state, 'CANCELLED');
        await assertReleased(affectedOffer);
      }
      await window(first, 'resume', firstPaused.socialWindow.revision);
      await owner.query('DELETE FROM foundation_app.matching_offer WHERE event_id = $1', [event.id]);
    });

    const currentCrewVersion = (await view(first)).crew.version;
    const extended = await window(first, 'extend', (await view(first)).socialWindow.revision, 15);
    assert.equal(extended.crew.version, currentCrewVersion);
    const paused = await window(second, 'pause', (await view(second)).socialWindow.revision);
    assert.equal(paused.crew.available, false);
    const resumed = await window(second, 'resume', paused.socialWindow.revision);
    assert.equal(resumed.crew.available, true);
    assert.ok(resumed.crew.version > currentCrewVersion);
    const withdrawn = (await result(await write('/consent', consentChoice(resumed.crew, false), second), 200)).crew;
    assert.equal(withdrawn.available, false);
    assert.equal(withdrawn.memberCount, 2);
    assert.equal(await loadMatchingRoster(database, event.id, ready.id, matchingNow, new Date(ready.availableUntil)), null);

    assert.ok(withdrawn.version > resumed.crew.version);
    assert.equal((await view(first)).crew.consented, true);
    assert.equal((await view(second)).attendance.id, second.attendanceId);
    await result(await write('/consent', consentChoice(resumed.crew, true), second), 409, 'STALE_REVISION');
    await result(await write('/consent', consentChoice(withdrawn, true), second), 200);
    const closed = await window(second, 'close', resumed.socialWindow.revision);
    assert.equal(closed.crew.available, false);
    assert.ok(closed.crew.version > withdrawn.version);
    await window(second, 'open', closed.socialWindow.revision, 15);
    assert.equal((await view(first)).crew.available, true);
    // PostgreSQL preserves sub-millisecond expiry precision, while the API clock uses a JavaScript Date.
    await owner.query(
      `UPDATE foundation_app.attendance SET window_expires_at = clock_timestamp() - interval '1 second' WHERE id = $1`,
      [second.attendanceId],
    );
    assert.equal((await view(first)).crew.available, false);

    await result(await write('/unlock', roster(created), first), 409, 'STALE_REVISION');
    const beforeUnlock = (await view(first)).crew;
    const unlocked = (await result(await write('/unlock', roster(beforeUnlock), first), 200)).crew;
    assert.equal(unlocked.locked, false);
    assert.equal(unlocked.available, false);
    assert.equal(unlocked.consented, false);
    assert.equal((await view(second)).crew.consented, false);
    assert.equal((await view(second)).crew.needsReconsent, true);
    await result(await write('/join', { code: created.code }, third), 404);
    const relocked = (await result(await write('/lock', roster(unlocked), first), 200)).crew;
    await result(await write('/consent', {
      ...consentChoice(beforeUnlock, true), membershipRevision: relocked.membershipRevision,
    }, first), 409, 'STALE_REVISION');
    const reopened = (await result(await write('/unlock', roster(relocked), first), 200)).crew;
    const newCode = reopened.code;
    await result(await write('/join', { code: newCode }, third), 200);
    const races = await Promise.all([fourth, fifth].map((guest) => write('/join', { code: newCode }, guest)));
    assert.deepEqual(races.map((response) => response.status).sort(), [200, 409]);
    await result(races.find((response) => response.status === 409)!, 409, 'CREW_FULL');
    assert.equal((await view(first)).crew.memberCount, 4);
    const rejected = races[0]!.status === 409 ? fourth : fifth;
    const insertSlot = 'INSERT INTO foundation_app.crew_member (event_id, attendance_id, crew_id, slot, id) VALUES ($1, $2, $3, $4, gen_random_uuid())';
    await assert.rejects(database.query(insertSlot, [event.id, rejected.attendanceId, created.id, 5]), { code: '23514' });
    await assert.rejects(database.query(insertSlot, [event.id, rejected.attendanceId, created.id, 4]), { code: '23505' });
    const full = (await view(first)).crew;
    const lockedFull = (await result(await write('/lock', roster(full), first), 200)).crew;
    await result(await write('/consent', consentChoice(lockedFull, true), first), 200);
    const currentEvent: Event = await result(await detail(event), 200);
    const revoked = await result(await action(currentEvent, revokePath(second.attendanceId), {}), 200);
    await result(await status(event, second), 404);
    await result(await write('/leave', { membershipId: joined.membershipId }, second), 404);
    const afterRevocation = (await view(first)).crew;
    assert.equal(afterRevocation.memberCount, 3);
    assert.equal(afterRevocation.locked, true);
    assert.equal(afterRevocation.consented, true);
    const afterUnlock = (await result(await write('/unlock', roster(afterRevocation), first), 200)).crew;
    const firstMembership = { membershipId: created.membershipId };
    await result(await write('/leave', firstMembership, first), 200);
    assert.equal((await view(first)).crew, null);
    const rejoined = (await result(await write('/join', { code: afterUnlock.code }, first), 200)).crew;
    assert.equal(rejoined.consented, false);
    await result(await write('/leave', firstMembership, first), 409, 'STALE_REVISION');
    await result(await write('/leave', { membershipId: rejoined.membershipId }, first), 200);
    const accepted = (await result(await write('/join', { code: afterUnlock.code }, rejected), 200)).crew;
    assert.equal(accepted.memberCount, 3);
    const lockedAgain = (await result(await write('/lock', roster(accepted), rejected), 200)).crew;
    await result(await write('/consent', consentChoice(lockedAgain, true), rejected), 200);
    const thirdMembership = (await view(third)).crew;
    await result(await write('/leave', { membershipId: thirdMembership.membershipId }, third), 200);
    const remaining = (await view(rejected)).crew;
    assert.equal(remaining.memberCount, 2);
    assert.equal(remaining.locked, true);
    assert.equal(remaining.consented, true);
    await owner.query('UPDATE foundation_app.guest_session SET expires_at = clock_timestamp() WHERE token_digest = $1',
      [digest(third.cookie.split('=')[1]!)]);
    await result(await write('', {}, third), 404);
    await result(await action(revoked, '/state', { action: 'end' }), 200);
    assert.equal((await view(rejected)).crew, null);
    await result(await write('/leave', { membershipId: accepted.membershipId }, rejected), 409, 'CREW_UNAVAILABLE');
  });

  await t.test('AC-003-10 throttles failed entry codes, prunes spent limits, and omits sensitive values from logs', async (check) => {
    const logs = check.mock.method(console, 'error', () => {});
    const entryCode = '592048';
    const name = 'Synthetic sensitive attendee';
    const event = await issue(await live(), entryCode);
    const guest = await pending(event, event.link);
    for (let attempt = 0; attempt < 5; attempt++) {
      await result(await join(event, guest, { ...consent, displayName: name, entryCode: '000000' }), 404, 'NOT_FOUND');
    }
    const otherPending = await pending(event, event.link);
    const limited = await request('/events/' + event.id + '/join', {
      method: 'POST', who: otherPending, body: { ...consent, displayName: name, entryCode },
      headers: { 'X-Forwarded-For': '192.0.2.25' },
    });
    assert.equal(limited.headers.get('retry-after'), '300');
    await result(limited, 429, 'TOO_MANY_ATTEMPTS');
    assert.deepEqual(await counts(event), { seats: 0, attendance: 0, checked_in: 0 });
    await owner.query(
      `UPDATE foundation_app.join_rate_limit SET failure_times[1] = clock_timestamp() - interval '5 minutes'
       WHERE event_id = $1`, [event.id],
    );
    const prune = 'SELECT foundation_app.prune_expired_guest_previews()';
    await worker.query(prune);
    await result(await join(event, guest, { ...consent, displayName: name, entryCode: '000000' }), 404, 'NOT_FOUND');
    await result(await join(event, otherPending, { ...consent, displayName: name, entryCode }), 429);
    await owner.query(
      `UPDATE foundation_app.join_rate_limit SET failure_times = ARRAY[clock_timestamp() - interval '5 minutes']
       WHERE event_id = $1`, [event.id],
    );
    await owner.query(
      `INSERT INTO foundation_app.join_rate_limit (event_id, bucket, failure_times)
       VALUES ($1, $2, ARRAY[clock_timestamp() - interval '6 minutes'])`, [event.id, 'session:' + randomUUID()],
    );
    await worker.query(prune);
    assert.equal((await owner.query('SELECT bucket FROM foundation_app.join_rate_limit WHERE event_id = $1', [event.id])).rowCount, 0);
    await owner.query("ALTER TABLE foundation_app.attendance ADD CONSTRAINT reject_log_probe CHECK (display_name <> 'Synthetic sensitive attendee')");
    try {
      const failure = await join(event, guest, { ...consent, displayName: name, entryCode });
      await result(failure, 500, 'INTERNAL_ERROR');
      const log = logs.mock.calls.map((call) => call.arguments.join(' ')).join('\n');
      assert.match(log, /demo-request-failed/);
      const requestId = failure.headers.get('x-request-id');
      assert.ok(requestId && log.includes(requestId));
      for (const sensitive of [entryCode, name, inviteToken(event.link), guest.cookie.split('=')[1]]) {
        assert.equal(log.includes(sensitive!), false);
      }
    } finally {
      await owner.query('ALTER TABLE foundation_app.attendance DROP CONSTRAINT reject_log_probe');
    }
    await result(await join(event, guest, { ...consent, displayName: name, entryCode }), 201);
    const stored = await owner.query(
      `SELECT i.token_digest AS invite, i.entry_code_digest AS code, s.token_digest AS guest
       FROM foundation_app.join_invitation i JOIN foundation_app.guest_session s ON i.id = s.invitation_id
       WHERE s.token_digest = $1`, [digest(guest.cookie.split('=')[1]!)],
    );
    assert.equal(stored.rows[0].invite, digest(inviteToken(event.link)));
    assert.match(stored.rows[0].code, /^[a-f0-9]{64}$/);
    assert.equal(stored.rows[0].guest, digest(guest.cookie.split('=')[1]!));

    let limitedPreview = false;
    for (let attempt = 0; attempt < 61; attempt++) {
      const response = await request('/events/' + event.id + '/join-preview', {
        method: 'POST', body: { token: 'a'.repeat(43) },
      });
      if (response.status === 429) {
        await result(response, 429, 'TOO_MANY_ATTEMPTS');
        limitedPreview = true;
        break;
      }
      await result(response, 404, 'NOT_FOUND');
    }
    assert.equal(limitedPreview, true);
  });
});
