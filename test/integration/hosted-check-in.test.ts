import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { clearStagingInvitation, readStagingInvitation } from '../../apps/web/src/staging-invitation.js';
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import type { CustomFetch } from 'openid-client';
import { io, type Socket } from 'socket.io-client';
import { readHostedCheckInConfig } from '../../dist/apps/api/src/hosted/config.js';
import { assertCheckInSchema, createFoundationServer } from '../../dist/apps/api/src/server.js';
import { digest } from '../../apps/api/src/check-in/http.js';
import { readRuntimeConfig } from '../../packages/config/src/runtime.js';
import { assertDatabaseBinding } from '../../packages/database/src/connection.js';
import { demoOrganizationId, demoOrganizerId, demoSecondOwnerId, demoStaffId } from '../../packages/database/src/demo-fixtures.js';
import { localEnv } from '../helpers/config.js';
import { openDemoDatabase } from '../helpers/demo-database.js';

const issuer = 'https://identity.catalyst.invalid/';
const audience = 'catalyst-check-in-staging';
const origin = 'https://staging.catalyst.invalid';
const policyVersion = 'synthetic-rehearsal-v2';
const policyNotice = 'Use synthetic names for this rehearsal. Catalyst records your check-in and consent.';
const clientSecret = randomBytes(32).toString('hex');
const organizerSubject = 'synthetic-organizer';
const guestSubject = 'synthetic-guest-tester';
const secondOwnerSubject = 'synthetic-other-owner';
const staffSubject = 'synthetic-staff';
const testerName = '__Host-catalyst_tester';
const organizerName = '__Host-catalyst_organizer';
const polling = '/socket.io/?EIO=4&transport=polling';
const minutes = (offset: number) => new Date(Date.now() + offset * 60_000).toISOString();

const hostedEnv = {
  ...localEnv,
  CATALYST_ENV: 'staging',
  CATALYST_EXPECTED_ENV: 'staging',
  CATALYST_ORIGIN: origin,
  CATALYST_AUTH_ISSUER: issuer,
  CATALYST_EXPECTED_AUTH_ISSUER: issuer,
  CATALYST_AUTH_AUDIENCE: audience,
  CATALYST_EXPECTED_AUTH_AUDIENCE: audience,
  CATALYST_HOSTED_CHECK_IN: '1',
  CATALYST_SESSION_SECRET: randomBytes(32).toString('hex'),
  CATALYST_OIDC_CLIENT_SECRET: clientSecret,
  CATALYST_AUTH_MFA_CLAIM: 'amr',
  CATALYST_STAGING_TESTER_SUBJECTS: [organizerSubject, guestSubject].join(','),
  CATALYST_POLICY_VERSION: policyVersion,
  CATALYST_POLICY_NOTICE: policyNotice,
};

test('HCI-01 rejects incomplete or mixed hosted configuration', () => {
  for (const key of ['CATALYST_OIDC_CLIENT_SECRET', 'CATALYST_SESSION_SECRET', 'CATALYST_AUTH_MFA_CLAIM',
    'CATALYST_STAGING_TESTER_SUBJECTS', 'CATALYST_POLICY_VERSION', 'CATALYST_POLICY_NOTICE']) {
    const env = { ...hostedEnv, [key]: undefined };
    assert.throws(() => readHostedCheckInConfig(readRuntimeConfig(env), env), new RegExp(key));
  }
  for (const override of [
    { CATALYST_LOCAL_TESTER_GATE: '1' },
    { CATALYST_LOCAL_DEMO: '1' },
    { CATALYST_ORIGIN: 'http://staging.catalyst.invalid' },
    { CATALYST_ORIGIN: 'https://127.0.0.1' },
    { CATALYST_EXPECTED_ENV: 'production' },
    { CATALYST_EXPECTED_AUTH_AUDIENCE: 'other-client' },
    { CATALYST_EXPECTED_AUTH_ISSUER: 'https://other.catalyst.invalid/' },
    { CATALYST_TRUSTED_PROXY_ADDRESSES: 'anywhere' },
  ]) {
    const env = { ...hostedEnv, ...override };
    assert.throws(() => readHostedCheckInConfig(readRuntimeConfig(env), env));
  }
  const production = { ...hostedEnv, CATALYST_ENV: 'production', CATALYST_EXPECTED_ENV: 'production' };
  assert.throws(() => readHostedCheckInConfig(readRuntimeConfig(production), production), /Staging tester policy/);
});

test('HCI-02 and HCI-03 request Descope custom claims only for staging with namespaced MFA', () => {
  const descopeIssuer = 'https://api.descope.com/synthetic-project';
  const descope = {
    ...hostedEnv,
    CATALYST_AUTH_ISSUER: descopeIssuer,
    CATALYST_EXPECTED_AUTH_ISSUER: descopeIssuer,
  };
  const namespacedMfa = origin + '/claims/mfa';
  const staging = { ...descope, CATALYST_AUTH_MFA_CLAIM: namespacedMfa };
  const production = {
    ...staging, CATALYST_ENV: 'production', CATALYST_EXPECTED_ENV: 'production',
    CATALYST_STAGING_TESTER_SUBJECTS: undefined,
  };
  assert.equal(readHostedCheckInConfig(readRuntimeConfig(staging), staging)?.oidcScope, 'openid descope.custom_claims');
  for (const env of [descope, production, { ...hostedEnv, CATALYST_AUTH_MFA_CLAIM: namespacedMfa }]) {
    assert.equal(readHostedCheckInConfig(readRuntimeConfig(env), env)?.oidcScope, 'openid');
  }
});

async function syntheticProvider() {
  const key = await generateKeyPair('RS256');
  const wrongKey = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(key.publicKey), kid: 'fixture', alg: 'RS256', use: 'sig' };
  const codes = new Map<string, { authorization: URL; idToken: string }>();
  let exchangeFailure: Response | undefined;
  const fetch: CustomFetch = async (url, options) => {
    if (url === issuer + '.well-known/openid-configuration') {
      return Response.json({
        issuer, authorization_endpoint: issuer + 'authorize', token_endpoint: issuer + 'token',
        jwks_uri: issuer + 'keys', code_challenge_methods_supported: ['S256'],
      });
    }
    if (url === issuer + 'keys') return Response.json({ keys: [jwk] });
    assert.equal(url, issuer + 'token');
    assert.equal(options.method, 'POST');
    const params = new URLSearchParams(String(options.body));
    const code = params.get('code')!;
    const exchange = codes.get(code);
    codes.delete(code);
    assert.ok(exchange, 'Expected a single exchange with a fixture authorization code');
    assert.equal(params.get('client_id'), audience);
    assert.equal(params.get('client_secret'), clientSecret);
    assert.equal(params.get('redirect_uri'), exchange.authorization.searchParams.get('redirect_uri'));
    assert.equal(createHash('sha256').update(params.get('code_verifier')!).digest('base64url'),
      exchange.authorization.searchParams.get('code_challenge'));
    const failure = exchangeFailure;
    exchangeFailure = undefined;
    return failure ?? Response.json({ access_token: 'synthetic-access', token_type: 'Bearer', id_token: exchange.idToken });
  };
  async function issue(authorization: URL, subject: string, claims: JWTPayload = {}, invalidSignature = false) {
    const code = randomUUID();
    const idToken = await new SignJWT({
      iss: issuer, aud: audience, sub: subject, nonce: authorization.searchParams.get('nonce'),
      auth_time: Math.floor(Date.now() / 1000), amr: ['pwd', 'mfa'], ...claims,
    }).setIssuedAt().setExpirationTime('1m').setProtectedHeader({ alg: 'RS256', kid: 'fixture' })
      .sign(invalidSignature ? wrongKey.privateKey : key.privateKey);
    codes.set(code, { authorization, idToken });
    return code;
  }
  return {
    fetch, issue,
    failNextExchange(response: Response) { exchangeFailure = response; },
  };
}

function secureCookie(response: Response, name: string): string {
  const value = response.headers.getSetCookie().find((item) => item.startsWith(name + '='));
  assert.ok(value, name);
  assert.match(value, /; HttpOnly; Secure; SameSite=Lax/);
  assert.doesNotMatch(value, /; Domain=/i);
  return value.split(';')[0]!;
}

async function expectStatus(response: Response, status: number) {
  assert.equal(response.status, status, await response.clone().text());
  return response;
}

type BrowserRequest = { cookies?: string[]; body?: object; csrf?: string; key?: string; method?: string; headers?: Record<string, string> };
type Event = { id: string; startsAt: string; endsAt: string; state: string; revision: number; checkedInCount: number; link?: string };

test('Hosted check-in verifies OIDC, staging access, organizer scope, and the guest lifecycle', { timeout: 60_000 }, async (t) => {
  const fixture = await openDemoDatabase(3034, '20261125020000_local_events');
  const { database, owner } = fixture;
  const env = { ...hostedEnv, DATABASE_URL: fixture.config.databaseUrl, CATALYST_TRUSTED_PROXY_ADDRESSES: '127.0.0.1' };
  const runtime = readRuntimeConfig(env);
  const hosted = readHostedCheckInConfig(runtime, env)!;
  const provider = await syntheticProvider();
  const ready = async () => {
    await assertDatabaseBinding(database, runtime, true);
    await assertCheckInSchema(database, true);
  };
  const server = await startStaging().catch(async (error) => {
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
  async function startStaging() {
    await assert.rejects(assertCheckInSchema(database, true), { code: '42P01' });
    await fixture.migrate();
    await fixture.migrate();
    assert.equal((await database.query('SELECT id FROM foundation_app.organization WHERE id = $1', [demoOrganizationId])).rowCount, 1);
    await assert.rejects(createFoundationServer(runtime, ready, database), /managed tester login/);
    await assert.rejects(createFoundationServer(runtime, ready, database, hosted, provider.fetch), /Database identity mismatch/);
    await owner.query("UPDATE foundation_control.environment_identity SET environment = 'staging' WHERE singleton");
    await owner.query(
      `INSERT INTO foundation_app.external_identity (issuer, subject, user_id)
       VALUES ($1, $2, $3), ($1, $4, $5), ($1, $6, $7)`,
      [issuer, organizerSubject, demoOrganizerId, secondOwnerSubject, demoSecondOwnerId, staffSubject, demoStaffId],
    );
    return createFoundationServer(runtime, ready, database, hosted, provider.fetch);
  }
  await server.app.listen(0, '127.0.0.1');
  const address = server.app.getHttpServer().address();
  const transport = 'http://127.0.0.1:' + address.port;
  const host = new URL(origin).host;

  function request(path: string, { cookies, body, csrf, key, method, headers }: BrowserRequest = {}) {
    return new Promise<Response>((resolve, reject) => {
      const req = httpRequest(transport + path, {
        method: method ?? (body ? 'POST' : 'GET'),
        headers: {
          Host: host, ...(cookies && { Cookie: cookies.join('; ') }),
          ...(body && { 'Content-Type': 'application/json', Origin: origin, 'X-Catalyst-Request': 'app', 'Idempotency-Key': key ?? randomUUID() }),
          ...(csrf && { 'X-CSRF-Token': csrf }), ...headers,
        },
      }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('error', reject);
        res.on('end', () => {
          const headers = new Headers();
          for (let index = 0; index < res.rawHeaders.length; index += 2) {
            headers.append(res.rawHeaders[index]!, res.rawHeaders[index + 1]!);
          }
          resolve(new Response(chunks.length ? Buffer.concat(chunks) : null, { status: res.statusCode, headers }));
        });
      });
      req.on('error', reject);
      req.end(body ? JSON.stringify(body) : undefined);
    });
  }

  async function begin(purpose: 'staging' | 'organizer', cookies: string[] = [], returnTo?: string) {
    const query = returnTo ? '?' + new URLSearchParams({ returnTo }) : '';
    const response = await expectStatus(await request('/auth/' + purpose + '/start' + query, { cookies }), 303);
    const authorization = new URL(response.headers.get('location')!);
    assert.equal(authorization.origin, new URL(issuer).origin);
    assert.equal(authorization.searchParams.get('redirect_uri'), origin + '/auth/' + purpose + '/callback');
    assert.equal(authorization.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(authorization.searchParams.get('prompt'), 'login');
    assert.equal(authorization.searchParams.get('scope'), 'openid');
    const attempt = secureCookie(response, '__Host-catalyst_' + purpose + '_attempt');
    return {
      attempt, authorization,
      async callback(subject: string, claims: JWTPayload = {}, options: { state?: string; wrongKey?: boolean } = {}) {
        const code = await provider.issue(authorization, subject, claims, options.wrongKey);
        return '/auth/' + purpose + '/callback?' + new URLSearchParams({
          code, state: options.state ?? authorization.searchParams.get('state')!,
        });
      },
    };
  }

  async function login(purpose: 'staging' | 'organizer', subject: string, cookies: string[] = []) {
    const flow = await begin(purpose, cookies);
    const response = await expectStatus(await request(await flow.callback(subject), { cookies: [...cookies, flow.attempt] }), 303);
    assert.equal(response.headers.get('location'), purpose === 'staging' ? '/' : '/organizer');
    return secureCookie(response, purpose === 'staging' ? testerName : organizerName);
  }

  function socketClient(cookie?: string) {
    return io(transport, {
      reconnection: false, forceNew: true, timeout: 2_000, transports: ['websocket'],
      extraHeaders: { Host: host, Origin: origin, ...(cookie && { Cookie: cookie }) },
    });
  }

  function connected(client: Socket) {
    return new Promise<boolean>((resolve) => {
      client.once('connect', () => resolve(true));
      client.once('connect_error', () => resolve(false));
    });
  }

  await t.test('AC-HCI-01 retries transient discovery failures within a bounded startup window', async () => {
    let discoveries = 0;
    const restarted = await createFoundationServer(runtime, ready, database, hosted, async (url, options) => {
      discoveries += 1;
      if (discoveries === 1) return new Response(null, { status: 503 });
      if (discoveries === 2) throw new TypeError('fetch failed', { cause: new Error('Fixture network interruption') });
      return provider.fetch(url, options);
    });
    await restarted.close();
    assert.equal(discoveries, 3);

    let unavailable = 0;
    await assert.rejects(createFoundationServer(runtime, ready, database, hosted, async () => {
      unavailable += 1;
      return new Response(null, { status: 503 });
    }), /unexpected HTTP response status code/);
    assert.equal(unavailable, 3);

    let invalid = 0;
    await assert.rejects(createFoundationServer(runtime, ready, database, hosted, async () => {
      invalid += 1;
      return Response.json({ issuer: 'https://unexpected.catalyst.invalid/' });
    }), /issuer does not match/);
    assert.equal(invalid, 1);
  });

  await t.test('HCI-03 gates the app, assets, API, and both socket transports', async () => {
    const entry = await expectStatus(await request('/', { headers: { Accept: 'text/html' } }), 401);
    assert.equal(entry.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.match(await entry.text(), /Sign in as a staging tester/);
    for (const path of ['/runtime-config.json', '/assets/placeholder.js', '/v1/session', '/auth/organizer/start']) {
      await expectStatus(await request(path), 401);
    }
    await expectStatus(await request('/health/live', { headers: { Host: 'internal' } }), 200);
    await expectStatus(await request('/health/ready'), 200);
    await expectStatus(await request('/auth/staging/start', { headers: { Host: 'other.catalyst.invalid' } }), 403);
    assert.equal((await request(polling)).ok, false);
    const socket = socketClient();
    try {
      assert.equal(await connected(socket), false);
    } finally {
      socket.close();
    }
  });

  await t.test('AC-HCI-03/04 returns signed-in staging guests to the original join page', async () => {
    const join = '/join/12345678-1234-1234-1234-123456789abc';
    const entry = await expectStatus(await request(join, { headers: { Accept: 'text/html' } }), 401);
    assert.match(await entry.text(), /href="\/auth\/staging\/start\?returnTo=%2Fjoin%2F12345678-1234-1234-1234-123456789abc"/);

    for (const [target, expected] of [
      [join, join],
      ['//example.com/join/12345678-1234-1234-1234-123456789abc', '/'],
      ['/organizer', '/'],
    ]) {
      const flow = await begin('staging', [], target);
      assert.equal(flow.authorization.href.includes(join.slice(6)), false);
      const result = await expectStatus(await request(await flow.callback(guestSubject), { cookies: [flow.attempt] }), 303);
      assert.equal(result.headers.get('location'), expected);
    }
  });

  await t.test('AC-HCI-02/03 distinguishes dependency outages from rejected sign-ins', async (check) => {
    const logger = check.mock.method(console, 'error', () => {});
    async function verifyCallback(status: number, failure: Response) {
      const flow = await begin('staging');
      const callback = await flow.callback(guestSubject);
      provider.failNextExchange(failure);
      const result = await expectStatus(await request(callback, { cookies: [flow.attempt] }), status);
      assert.equal(result.headers.get('cache-control'), 'no-store');
      assert.equal(result.headers.getSetCookie().some((value) => value.startsWith(testerName + '=')), false);
      assert.doesNotMatch(await result.text(), /synthetic|invalid_grant|code=/);
    }

    const flow = await begin('staging');
    const callback = await flow.callback(guestSubject);
    await owner.query('REVOKE DELETE ON foundation_app.managed_auth_attempt FROM catalyst_api');
    try {
      const result = await expectStatus(await request(callback, { cookies: [flow.attempt] }), 503);
      assert.doesNotMatch(await result.text(), /managed_auth_attempt|synthetic|code=/);
      assert.equal(result.headers.getSetCookie().some((value) => value.startsWith(testerName + '=')), false);
    } finally {
      await owner.query('GRANT DELETE ON foundation_app.managed_auth_attempt TO catalyst_api');
    }
    await verifyCallback(503, new Response(null, { status: 503 }));
    await verifyCallback(401, Response.json({ error: 'invalid_grant' }, { status: 400 }));
    assert.deepEqual(logger.mock.calls.map(({ arguments: [record] }) => JSON.parse(record).event), [
      'managed-sign-in-unavailable', 'managed-sign-in-unavailable', 'managed-sign-in-denied',
    ]);
  });

  await t.test('HCI-02/03 rejects bad state, issuer, audience, signature, nonce, unauthenticated MFA, and allowlist bypass', async () => {
    for (const invalid of [
      { subject: 'unapproved-tester' },
      { claims: { amr: ['pwd'], role: 'owner' } },
      { claims: { amr: 'mfa' } },
      { claims: { iss: 'https://other.catalyst.invalid/' } },
      { claims: { aud: 'other-client' } },
      { claims: { nonce: 'wrong-nonce' } },
      { claims: { auth_time: Math.floor(Date.now() / 1000) - 600 } },
      { wrongKey: true },
      { state: 'wrong-state' },
    ]) {
      const flow = await begin('staging');
      const path = await flow.callback(invalid.subject ?? guestSubject, invalid.claims, invalid);
      const failure = await expectStatus(await request(path, { cookies: [flow.attempt] }), 401);
      assert.doesNotMatch(await failure.text(), /synthetic|wrong-state|code=/);
      assert.equal(failure.headers.get('referrer-policy'), 'no-referrer');
      assert.equal(failure.headers.getSetCookie().some((value) => value.startsWith(testerName + '=')), false);
      await expectStatus(await request(path, { cookies: [flow.attempt] }), 401);
    }
    const flow = await begin('staging');
    const callback = await flow.callback(guestSubject);
    await expectStatus(await request(callback), 401);
    const concurrent = await Promise.all([1, 2].map(() => request(callback, { cookies: [flow.attempt] })));
    assert.deepEqual(concurrent.map((response) => response.status).sort(), [303, 401]);
  });

  const stageOrganizer = await login('staging', organizerSubject);
  const stageGuest = await login('staging', guestSubject);
  const ownerCookie = await login('organizer', organizerSubject, [stageOrganizer]);
  const organizerCookies = [stageOrganizer, ownerCookie];
  const session = await (await expectStatus(await request('/v1/session', { cookies: organizerCookies }), 200)).json();
  const organizers = { cookies: organizerCookies, csrf: session.csrf };

  await t.test('HCI-02 requires current organizer enrollment, membership and separate tester binding', async () => {
    const config = await (await expectStatus(await request('/runtime-config.json', { cookies: [stageGuest] }), 200)).json();
    assert.deepEqual(config, { socketPath: '/socket.io', demoEnabled: false, hostedCheckInEnabled: true, staging: true });
    await expectStatus(await request('/v1/local/organizer-session', { ...organizers, body: {} }), 404);
    await expectStatus(await request('/v1/session', { cookies: [stageGuest, ownerCookie] }), 401);
    await expectStatus(await request('/v1/session', { cookies: [ownerCookie] }), 401);
    const flow = await begin('organizer', [stageOrganizer]);
    const path = await flow.callback(organizerSubject);
    await expectStatus(await request(path, { cookies: [stageGuest, flow.attempt] }), 401);
    for (const subject of [guestSubject, secondOwnerSubject]) {
      if (subject === secondOwnerSubject) {
        await owner.query('UPDATE foundation_app.app_user SET disabled_at = clock_timestamp() WHERE id = $1', [demoSecondOwnerId]);
      }
      const attempt = await begin('organizer', [stageOrganizer]);
      await expectStatus(await request(await attempt.callback(subject, { role: 'owner' }), {
        cookies: [stageOrganizer, attempt.attempt],
      }), 401);
    }
    await owner.query('UPDATE foundation_app.app_user SET disabled_at = NULL WHERE id = $1', [demoSecondOwnerId]);
    await owner.query('UPDATE foundation_app.organization_membership SET revoked_at = clock_timestamp() WHERE user_id = $1', [demoOrganizerId]);
    await expectStatus(await request('/v1/session', organizers), 401);
    await owner.query('UPDATE foundation_app.organization_membership SET revoked_at = NULL WHERE user_id = $1', [demoOrganizerId]);

    const staff = await begin('organizer', [stageGuest]);
    const callback = await staff.callback(staffSubject, { roles: ['owner'] });
    const staffCookie = secureCookie(await expectStatus(await request(callback, { cookies: [stageGuest, staff.attempt] }), 303), organizerName);
    const staffCookies = [stageGuest, staffCookie];
    const orgs = await (await expectStatus(await request('/v1/organizations', { cookies: staffCookies }), 200)).json();
    assert.equal(orgs[0]?.role, 'staff');
  });

  await t.test('AC-008-11 and HCI-04/05/06 check in, search by name, and revoke attendance', async () => {
    const create = async (): Promise<Event> => (await expectStatus(await request('/v1/events', {
      ...organizers, body: {
        organizationId: demoOrganizationId, title: 'Synthetic hosted meetup', category: 'Community', timeZone: 'America/New_York',
        startsAt: minutes(-10), endsAt: minutes(60), capacity: 20, activityEnabled: true,
        zone: { name: 'Library lobby', directions: 'Meet inside', accessibility: 'Step-free', capacity: 20, approved: true },
      },
    }), 201)).json();
    let event = await create();
    const path = '/v1/events/' + event.id;
    const change = async (suffix: string, body: object = {}, status = 200): Promise<Event> =>
      (await expectStatus(await request(path + suffix, {
        ...organizers, body: { ...body, expectedRevision: event.revision },
      }), status)).json();
    event = await change('/publish');
    event = await change('/state', { action: 'open_check_in' });
    const entryCode = '384729';
    event = await change('/join-invitation', { expiresInMinutes: 10, entryCode }, 201);
    const invitation = new URL(event.link!);
    assert.equal(invitation.origin, origin);
    assert.equal(invitation.pathname, '/join/' + event.id);
    assert.notEqual(invitation.hash, '');
    const gate = await expectStatus(await request(invitation.pathname, { headers: { Accept: 'text/html' } }), 401);
    const html = await gate.text();
    assert.ok(!html.includes(invitation.hash.slice(1)));
    const script = html.match(/<script>(.*?)<\/script>/)?.[1];
    assert.ok(script);
    const storage = new Map<string, string>();
    const sessionStorage = {
      setItem: (key: string, value: string) => storage.set(key, value),
      getItem: (key: string) => storage.get(key) ?? null,
      removeItem: (key: string) => storage.delete(key),
    };
    runInNewContext(script, { location: invitation, sessionStorage });
    const flow = await begin('staging', [], invitation.pathname);
    assert.ok(!flow.authorization.href.includes(invitation.hash.slice(1)));
    const signedIn = await expectStatus(await request(await flow.callback(guestSubject), { cookies: [flow.attempt] }), 303);
    assert.equal(signedIn.headers.get('location'), invitation.pathname);
    const freshGuest = secureCookie(signedIn, testerName);
    await expectStatus(await request(invitation.pathname, { cookies: [freshGuest] }), 200);
    const invitationToken = readStagingInvitation(sessionStorage, event.id);
    assert.equal(invitationToken, invitation.hash.slice(1));
    assert.equal(readStagingInvitation(sessionStorage, event.id), invitationToken);
    const preview = await expectStatus(await request(path + '/join-preview', {
      cookies: [freshGuest], body: { token: invitationToken },
    }), 200);
    clearStagingInvitation(sessionStorage, event.id);
    assert.equal(readStagingInvitation(sessionStorage, event.id), undefined);
    const guest = secureCookie(preview, 'catalyst_guest');
    assert.ok(preview.headers.getSetCookie().some((value) => value.includes('Path=' + path + ';')));
    const consent = await preview.json();
    assert.equal(consent.policyVersion, policyVersion);
    assert.equal(consent.policyNotice, policyNotice);
    const guestRequest = { cookies: [freshGuest, guest], csrf: consent.csrf };
    const body = { displayName: 'Synthetic attendee', adultAttested: true, policyAccepted: true, policyVersion, entryCode };
    await expectStatus(await request(path + '/join', { ...guestRequest, body: { ...body, policyVersion: 'stale-v1' } }), 422);
    event = await change('/state', { action: 'pause' });
    await expectStatus(await request(path + '/join', { ...guestRequest, body }), 409);
    event = await change('/state', { action: 'resume' });
    const otherPreview = await expectStatus(await request(path + '/join-preview', {
      cookies: [freshGuest], body: { token: invitation.hash.slice(1) },
    }), 200);
    const otherGuest = {
      cookies: [freshGuest, secureCookie(otherPreview, 'catalyst_guest')], csrf: (await otherPreview.json()).csrf,
    };
    const firstClient = { 'X-Forwarded-For': '192.0.2.25' };
    const secondClient = { 'X-Forwarded-For': '192.0.2.26' };
    for (let attempt = 0; attempt < 5; attempt++) {
      await expectStatus(await request(path + '/join', {
        ...otherGuest, body: { ...body, entryCode: '000000' }, headers: firstClient,
      }), 404);
    }
    await expectStatus(await request(path + '/join', { ...otherGuest, body, headers: secondClient }), 429);
    await expectStatus(await request(path + '/join', { ...guestRequest, body, headers: firstClient }), 429);
    const key = randomUUID();
    const checkedIn = await (await expectStatus(await request(path + '/join', {
      ...guestRequest, body, key, headers: secondClient,
    }), 201)).json();
    const retry = await (await expectStatus(await request(path + '/join', { ...guestRequest, body, key }), 201)).json();
    assert.equal(checkedIn.availabilityOpen, false);
    assert.equal(checkedIn.attendance.id, retry.attendance.id);
    assert.equal(Date.parse(checkedIn.expiresAt), Date.parse(event.endsAt) + 24 * 60 * 60_000);
    assert.equal((await (await expectStatus(await request(path + '/me', guestRequest), 200)).json()).attendance.id, retry.attendance.id);
    event = await (await expectStatus(await request(path, organizers), 200)).json();
    assert.equal(event.checkedInCount, 1);
    const second = await create();
    await expectStatus(await request('/v1/events/' + second.id + '/me', guestRequest), 404);

    const windowPath = path + '/social-window';
    const windowWrite = {
      ...guestRequest, method: 'PUT' as const, csrf: checkedIn.guestCsrf, key: randomUUID(),
      body: { action: 'open', minutes: 15, expectedRevision: 0 },
    };
    await expectStatus(await request(windowPath, { ...windowWrite, csrf: undefined }), 403);
    await expectStatus(await request('/v1/events/' + second.id + '/social-window', windowWrite), 403);
    const opened = await (await expectStatus(await request(windowPath, windowWrite), 200)).json();
    assert.equal(opened.socialWindow.state, 'OPEN');
    assert.equal(Date.parse(opened.socialWindow.expiresAt) - Date.parse(opened.serverNow), 15 * 60_000);
    const reread = await (await expectStatus(await request(path + '/me', guestRequest), 200)).json();
    assert.deepEqual(reread.socialWindow, opened.socialWindow);
    const repeated = await (await expectStatus(await request(windowPath, windowWrite), 200)).json();
    assert.deepEqual(repeated.socialWindow, opened.socialWindow);
    await expectStatus(await request(windowPath, { ...windowWrite, key: randomUUID() }), 409);

    const revokePath = '/attendance/' + retry.attendance.id + '/revoke';
    await expectStatus(await request(path + revokePath, { ...guestRequest, body: { expectedRevision: event.revision } }), 401);
    const otherOwner = await login('organizer', secondOwnerSubject, [freshGuest]);
    const otherCookies = [freshGuest, otherOwner];
    const otherSession = await (await expectStatus(await request('/v1/session', { cookies: otherCookies }), 200)).json();
    await expectStatus(await request(path + revokePath, {
      cookies: otherCookies, csrf: otherSession.csrf, body: { expectedRevision: event.revision },
    }), 404);
    const lookup = path + '/attendance/search';
    const search = { ...organizers, body: { query: retry.attendance.displayName.toLowerCase() } };
    await expectStatus(await request(lookup, { ...guestRequest, body: search.body }), 401);
    await expectStatus(await request(lookup, { ...search, cookies: otherCookies, csrf: otherSession.csrf }), 404);
    await expectStatus(await request(lookup, { ...search, csrf: undefined }), 403);
    const results = async (url: string, input = search) =>
      (await expectStatus(await request(url, input), 200)).json();
    assert.deepEqual(await results(lookup), { guests: [retry.attendance], truncated: false });
    const codeSearch = { ...search, body: { query: retry.attendance.id.toUpperCase() } };
    assert.deepEqual(await results(lookup, codeSearch), { guests: [retry.attendance], truncated: false });
    assert.deepEqual(await results('/v1/events/' + second.id + '/attendance/search', codeSearch), {
      guests: [], truncated: false,
    });
    assert.deepEqual(await results(lookup, { ...search, body: { query: '%' } }), { guests: [], truncated: false });

    assert.deepEqual(await results('/v1/events/' + second.id + '/attendance/search'), { guests: [], truncated: false });
    const staffCookies = [freshGuest, await login('organizer', staffSubject, [freshGuest])];
    const staffSession = await (await expectStatus(await request('/v1/session', { cookies: staffCookies }), 200)).json();
    const staffSearch = { ...search, cookies: staffCookies, csrf: staffSession.csrf };
    await owner.query(
      `INSERT INTO foundation_app.event_staff_assignment (event_id, organization_id, user_id, operations)
       VALUES ($1, $2, $3, ARRAY['moderate'])`, [event.id, demoOrganizationId, demoStaffId],
    );
    await expectStatus(await request(lookup, staffSearch), 404);
    await owner.query(
      `UPDATE foundation_app.event_staff_assignment SET operations = ARRAY['revoke_attendance']
       WHERE event_id = $1 AND user_id = $2`, [event.id, demoStaffId],
    );
    assert.deepEqual(await results(lookup, staffSearch), { guests: [retry.attendance], truncated: false });

    const revoke = {
      ...organizers, key: randomUUID(), body: { expectedRevision: event.revision },
    };
    const revoked = await (await expectStatus(await request(path + revokePath, revoke), 200)).json();
    const replay = await (await expectStatus(await request(path + revokePath, revoke), 200)).json();
    assert.equal(revoked.checkedInCount, 0);
    assert.deepEqual(await results(lookup), { guests: [], truncated: false });
    await expectStatus(await request(windowPath, windowWrite), 404);
    assert.equal(replay.revision, revoked.revision);
    await expectStatus(await request(path + '/me', guestRequest), 404);
    event = revoked;
    assert.equal((await change('/state', { action: 'end' })).state, 'ENDED');
  });

  await t.test('HCI-03 rejects revoked and expired tester cookies including socket reconnects', async () => {
    const handshake = await expectStatus(await request(polling, { cookies: [stageGuest] }), 200);
    assert.match(await handshake.text(), /^0\{"sid":/);
    assert.equal(handshake.headers.get('cache-control'), 'no-store');
    const socket = socketClient(stageGuest);
    try {
      assert.equal(await connected(socket), true);
      const disconnected = new Promise<void>((resolve) => socket.once('disconnect', resolve));
      const status = await (await expectStatus(await request('/v1/staging/tester-session', { cookies: [stageGuest] }), 200)).json();
      await expectStatus(await request('/v1/staging/tester-session/logout', { cookies: [stageGuest], body: {} }), 403);
      await expectStatus(await request('/v1/staging/tester-session/logout', { cookies: [stageGuest], csrf: status.csrf, body: {} }), 204);
      await disconnected;
    } finally {
      socket.close();
    }
    const expired = await login('staging', guestSubject);
    await owner.query(
      "UPDATE foundation_app.staging_tester_session SET expires_at = clock_timestamp() - interval '1 second' WHERE token_digest = $1",
      [digest(expired.slice(expired.indexOf('=') + 1))],
    );
    for (const cookie of [stageGuest, expired]) {
      await expectStatus(await request('/runtime-config.json', { cookies: [cookie] }), 401);
      assert.equal((await request(polling, { cookies: [cookie] })).ok, false);
      const socket = socketClient(cookie);
      try {
        assert.equal(await connected(socket), false);
      } finally {
        socket.close();
      }
    }
    await expectStatus(await request('/v1/session/logout', { ...organizers, body: {} }), 204);
    await expectStatus(await request('/v1/session', organizers), 401);
  });
});
