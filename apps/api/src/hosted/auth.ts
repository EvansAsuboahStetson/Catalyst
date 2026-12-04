import express, { type NextFunction, type Request, type Response } from 'express';
import type { IncomingMessage } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import * as oidc from 'openid-client';
import { logEvent } from '../../../../packages/config/src/log.js';
import type { RuntimeConfig } from '../../../../packages/config/src/runtime.js';
import { transaction } from '../../../../packages/database/src/transaction.js';
import {
  authorizeMutation, clientAddress, cookie, cookieOptions, csrf, digest, equalSecret, fields, HttpError, setCredential,
  stagingTesterCookie, token, validToken, verifyCsrf, type CheckInContext,
} from '../check-in/http.js';
import { startOrganizerSession } from '../check-in/identity.js';
import { cookieValue } from '../cookies.js';
import type { HostedCheckInConfig } from './config.js';
import { createSignInStartLimiter } from './sign-in-limit.js';

type Purpose = 'organizer' | 'staging';
type Attempt = { state_digest: string; nonce: string; code_verifier: string };
export type TesterSession = { credential: string; tokenDigest: string; expiresAt: Date };
const attemptLifetimeSeconds = 300;
const testerLifetimeHours = 8;
const testerScope = 'staging-tester';
const signInDeniedMessage = 'Catalyst could not verify sign-in. Start a new sign-in from Catalyst.';
const rejectedOidcResponses = new Set([
  'OAUTH_INVALID_RESPONSE', 'OAUTH_JWT_CLAIM_COMPARISON_FAILED', 'OAUTH_JWT_TIMESTAMP_CHECK_FAILED',
  'OAUTH_KEY_SELECTION_FAILED', 'OAUTH_PARSE_ERROR',
]);

export const stagingSignIn = '/auth/staging/start';
export const stagingCallback = '/auth/staging/callback';
const callbackPath = (purpose: Purpose) => '/auth/' + purpose + '/callback';
const attemptCookie = (purpose: Purpose) => '__Host-catalyst_' + purpose + '_attempt';

export function stagingGuestReturnPath(value: unknown): string | undefined {
  return typeof value === 'string'
    && /^\/join\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/?$/.test(value)
    ? value.replace(/\/$/, '') : undefined;
}

function readAttemptCredential(request: Request, purpose: Purpose) {
  if (purpose === 'organizer') return cookie(request, attemptCookie(purpose));
  const value = cookieValue(request.headers.cookie, attemptCookie(purpose));
  if (!value) return;
  const [credential, invitation, ...extra] = value.split('.');
  if (validToken(credential) && extra.length === 0
      && (invitation === undefined || stagingGuestReturnPath('/join/' + invitation) === '/join/' + invitation)) {
    return value;
  }
}

function denySignIn(): never {
  throw new HttpError(401, 'SIGN_IN_DENIED', signInDeniedMessage);
}

function isSignInDenied(error: unknown): boolean {
  if (error instanceof HttpError) return error.status === 401;
  if (error instanceof oidc.AuthorizationResponseError) {
    return error.error !== 'server_error' && error.error !== 'temporarily_unavailable';
  }
  if (error instanceof oidc.ResponseBodyError) return error.status === 400 && error.error === 'invalid_grant';
  return error instanceof oidc.ClientError && rejectedOidcResponses.has(error.code ?? '');
}

function isTransientDiscoveryError(error: unknown): boolean {
  if (error instanceof oidc.ClientError) {
    return error.code === 'OAUTH_TIMEOUT' || (error.cause instanceof Response && error.cause.status >= 500);
  }
  return error instanceof TypeError && error.cause instanceof Error;
}

async function discoverWithRetry(runtime: RuntimeConfig, config: HostedCheckInConfig, providerFetch?: oidc.CustomFetch) {
  const issuer = new URL(runtime.auth.issuer);
  const discover = () => oidc.discovery(
    issuer, runtime.auth.audience, { id_token_signed_response_alg: 'RS256' },
    oidc.ClientSecretPost(config.clientSecret), { timeout: 5, [oidc.customFetch]: providerFetch },
  );
  for (const backoff of [250, 500]) {
    try {
      return await discover();
    } catch (error) {
      if (!isTransientDiscoveryError(error)) throw error;
      await delay(backoff);
    }
  }
  return discover();
}

export async function createHostedAuth(
  context: CheckInContext, runtime: RuntimeConfig, config: HostedCheckInConfig,
  disconnect: (tokenDigest: string) => void, providerFetch?: oidc.CustomFetch,
) {
  const provider = await discoverWithRetry(runtime, config, providerFetch);
  oidc.enableNonRepudiationChecks(provider);
  const metadata = provider.serverMetadata();
  if (metadata.issuer !== runtime.auth.issuer
      || !metadata.code_challenge_methods_supported?.includes('S256')
      || [metadata.authorization_endpoint, metadata.token_endpoint, metadata.jwks_uri]
        .some((value) => !value || new URL(value).protocol !== 'https:')) {
    throw new Error('Invalid OIDC provider metadata');
  }

  const { database } = context;
  const router = express.Router({ caseSensitive: true, strict: true });
  const retryAfterForStart = createSignInStartLimiter();

  async function testerSession(request: IncomingMessage): Promise<TesterSession | undefined> {
    const credential = cookie(request, stagingTesterCookie);
    if (!credential) return;
    const tokenDigest = digest(credential);
    const { rows: [tester] } = await database.query<{ subject: string; expires_at: Date }>(
      `SELECT subject, expires_at FROM foundation_app.staging_tester_session
       WHERE token_digest = $1 AND issuer = $2 AND revoked_at IS NULL AND expires_at > clock_timestamp()`,
      [tokenDigest, runtime.auth.issuer],
    );
    if (tester && config.testerSubjects.has(tester.subject)) return { credential, tokenDigest, expiresAt: tester.expires_at };
  }

  function requireTester(request: IncomingMessage) {
    return testerSession(request).then((tester) => {
      if (!tester) throw new HttpError(401, 'TESTER_REQUIRED', 'Sign in as a staging tester.');
      return tester;
    });
  }

  async function replaceTester(request: Request, response: Response, subject: string) {
    if (!config.testerSubjects.has(subject)) throw new HttpError(401, 'TESTER_DENIED', 'Tester sign-in denied.');
    const credential = token();
    const previous = cookie(request, stagingTesterCookie);
    const expiresAt = await transaction(database, async (client) => {
      await client.query('DELETE FROM foundation_app.staging_tester_session WHERE expires_at <= clock_timestamp()');
      if (previous) await revokeTester(client, digest(previous));
      const { rows: [session] } = await client.query<{ expires_at: Date }>(
        `INSERT INTO foundation_app.staging_tester_session (token_digest, issuer, subject, expires_at)
         VALUES ($1, $2, $3, clock_timestamp() + ($4 * interval '1 hour')) RETURNING expires_at`,
        [digest(credential), runtime.auth.issuer, subject, testerLifetimeHours],
      );
      return session!.expires_at;
    });
    if (previous) disconnect(digest(previous));
    setCredential(response, context, stagingTesterCookie, '/', credential, expiresAt);
  }

  async function revokeTester(client: Pick<typeof database, 'query'>, tokenDigest: string) {
    await client.query(
      `UPDATE foundation_app.staging_tester_session SET revoked_at = clock_timestamp()
       WHERE token_digest = $1 AND revoked_at IS NULL`, [tokenDigest],
    );
  }

  function addLogin(purpose: Purpose, needsTester: boolean) {
    router.get('/auth/' + purpose + '/start', async (request, response) => {
      const retryAfter = retryAfterForStart(clientAddress(request));
      if (retryAfter !== undefined) {
        response.set('Retry-After', String(retryAfter));
        throw new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Try signing in again in a minute.');
      }
      const tester = needsTester ? await requireTester(request) : undefined;
      const returnPath = purpose === 'staging' ? stagingGuestReturnPath(request.query.returnTo) : undefined;
      // The attempt row hashes the full cookie, binding the join destination to this sign-in.
      const credential = token() + (returnPath ? '.' + returnPath.slice('/join/'.length) : '');
      const previous = readAttemptCredential(request, purpose);
      const state = oidc.randomState();
      const nonce = oidc.randomNonce();
      const codeVerifier = oidc.randomPKCECodeVerifier();
      const authorization = oidc.buildAuthorizationUrl(provider, {
        redirect_uri: context.origin + callbackPath(purpose),
        response_type: 'code',
        scope: config.oidcScope,
        code_challenge: await oidc.calculatePKCECodeChallenge(codeVerifier),
        code_challenge_method: 'S256',
        state, nonce,
        prompt: 'login',
        max_age: String(attemptLifetimeSeconds),
      });
      const expiresAt = await transaction(database, async (client) => {
        await client.query(
          'DELETE FROM foundation_app.managed_auth_attempt WHERE expires_at <= clock_timestamp() OR token_digest = $1',
          [previous ? digest(previous) : null],
        );
        const { rows: [attempt] } = await client.query<{ expires_at: Date }>(
          `INSERT INTO foundation_app.managed_auth_attempt
             (token_digest, purpose, tester_digest, state_digest, nonce, code_verifier, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, clock_timestamp() + ($7 * interval '1 second')) RETURNING expires_at`,
          [digest(credential), purpose, tester?.tokenDigest ?? null, digest(state), nonce, codeVerifier, attemptLifetimeSeconds],
        );
        return attempt!.expires_at;
      });
      setCredential(response, context, attemptCookie(purpose), '/', credential, expiresAt);
      response.set('Referrer-Policy', 'no-referrer').redirect(303, authorization.href);
    });

    router.get(callbackPath(purpose), async (request, response) => {
      try {
        const credential = readAttemptCredential(request, purpose);
        response.clearCookie(attemptCookie(purpose), cookieOptions(context, '/'));
        if (!credential) denySignIn();
        const tester = needsTester ? await requireTester(request) : undefined;
        const { rows: [attempt] } = await database.query<Attempt>(
          `DELETE FROM foundation_app.managed_auth_attempt
           WHERE token_digest = $1 AND purpose = $2 AND tester_digest IS NOT DISTINCT FROM $3
             AND expires_at > clock_timestamp() RETURNING state_digest, nonce, code_verifier`,
          [digest(credential), purpose, tester?.tokenDigest ?? null],
        );
        const callback = new URL(context.origin + callbackPath(purpose));
        const queryStart = request.originalUrl.indexOf('?');
        if (queryStart !== -1) callback.search = request.originalUrl.slice(queryStart);
        const state = callback.searchParams.get('state');
        if (!attempt || !state || !equalSecret(attempt.state_digest, digest(state))) denySignIn();
        const tokens = await oidc.authorizationCodeGrant(provider, callback, {
          pkceCodeVerifier: attempt.code_verifier,
          expectedState: state,
          expectedNonce: attempt.nonce,
          maxAge: attemptLifetimeSeconds,
        });
        const claims = tokens.claims();
        const audiences = typeof claims?.aud === 'string' ? [claims.aud] : claims?.aud;
        const assurance = claims?.[config.mfaClaim];
        const verifiedMfa = config.mfaClaim === 'amr'
          ? Array.isArray(assurance) && assurance.includes('mfa') : assurance === true;
        if (!claims || claims.iss !== runtime.auth.issuer || audiences?.length !== 1
            || audiences[0] !== runtime.auth.audience || (claims.azp && claims.azp !== runtime.auth.audience)
            || !/^[!-~]{1,255}$/.test(claims.sub) || !verifiedMfa
            || claims.auth_time === undefined || claims.auth_time > Date.now() / 1000 + 5) {
          denySignIn();
        }
        if (purpose === 'staging') {
          await replaceTester(request, response, claims.sub);
          const invitation = credential.split('.')[1];
          response.redirect(303, invitation ? '/join/' + invitation : '/');
        } else {
          if (needsTester) await requireTester(request);
          await startOrganizerSession(context, request, response, claims.sub);
          response.redirect(303, '/organizer');
        }
      } catch (error) {
        const denied = isSignInDenied(error);
        logEvent('api', denied ? 'managed-sign-in-denied' : 'managed-sign-in-unavailable', 'error', { environment: config.mode });
        response.status(denied ? 401 : 503).type('text/plain').send(denied
          ? signInDeniedMessage
          : 'Catalyst sign-in is temporarily unavailable. Start a new sign-in from Catalyst in a moment.');
      }
    });
  }

  addLogin('organizer', config.mode === 'staging');
  if (config.mode === 'staging') addLogin('staging', false);

  if (config.mode === 'staging') {
    const path = '/v1/staging/tester-session';
    router.get(path, async (request, response) => {
      const tester = await requireTester(request);
      response.json({ csrf: csrf(context, testerScope, tester.credential) });
    });
    router.post(path + '/logout', express.json({ limit: '1kb' }), async (request, response) => {
      authorizeMutation(context, request);
      const tester = await requireTester(request);
      verifyCsrf(context, request, testerScope, tester.credential);
      fields(request.body, []);
      await revokeTester(database, tester.tokenDigest);
      disconnect(tester.tokenDigest);
      response.clearCookie(stagingTesterCookie, cookieOptions(context, '/'));
      response.sendStatus(204);
    });
  }

  router.use((error: unknown, _request: Request, response: Response, next: NextFunction) => {
    if (response.headersSent) return next(error);
    if (error instanceof HttpError) {
      response.status(error.status).json({ code: error.code, message: error.message });
    } else {
      logEvent('api', 'managed-session-request-failed', 'error', { environment: config.mode });
      response.status(503).json({ code: 'SIGN_IN_UNAVAILABLE', message: 'Catalyst sign-in is unavailable. Try again.' });
    }
  });
  return { router, testerSession };
}
