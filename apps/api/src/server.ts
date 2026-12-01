import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import type { CustomFetch } from 'openid-client';
import type { Pool } from 'pg';
import { Server as SocketServer } from 'socket.io';
import { logEvent } from '../../../packages/config/src/log.js';
import type { RuntimeConfig } from '../../../packages/config/src/runtime.js';
import { assertDatabaseBinding, databaseFailureContext } from '../../../packages/database/src/connection.js';
import { demoContext, type CheckInContext } from './check-in/http.js';
import { createCheckInRouter } from './check-in/routes.js';
import { CHECK_READINESS, HealthController } from './health.controller.js';
import { createHostedAuth, stagingCallback, stagingGuestReturnPath, stagingSignIn, type TesterSession } from './hosted/auth.js';
import type { HostedCheckInConfig } from './hosted/config.js';
import { createLocalTesterCheck } from './identity.js';

@Module({})
class FoundationModule {}

const socketPath = '/socket.io';
const publicProbes = new Set(['/health/live', '/health/ready']);
const checkInPages = /^\/(?:organizer|join\/[0-9a-f-]{36})\/?$/;
const testerRoom = (digest: string) => 'staging-tester:' + digest;

export async function assertCheckInSchema(database: Pool, staging: boolean) {
  await database.query('SELECT 1 FROM foundation_app.event LIMIT 0');
  await database.query('SELECT 1 FROM foundation_app.managed_auth_attempt LIMIT 0');
  if (staging) await database.query('SELECT 1 FROM foundation_app.staging_tester_session LIMIT 0');
  await database.query('SELECT window_remaining_ms, window_version FROM foundation_app.attendance LIMIT 0');
  await database.query('SELECT 1 FROM foundation_app.crew_member LIMIT 0');
  await database.query('SELECT 1 FROM foundation_app.safety_report LIMIT 0');
  await database.query('SELECT 1 FROM foundation_app.reconnection_choice, foundation_app.activity_feedback LIMIT 0');
}

export async function createFoundationServer(
  config: RuntimeConfig, checkReadiness: () => Promise<void>, database?: Pool,
  hosted?: HostedCheckInConfig, providerFetch?: CustomFetch,
) {
  const staging = config.environment === 'staging';
  if (config.environment !== 'local' && !hosted) {
    throw new Error(staging
      ? 'Staging requires the approved managed tester login' : 'Production requires managed organizer sign-in');
  }
  if (hosted && (!database || hosted.mode !== config.environment || config.demo || config.localTesterGate)) {
    throw new Error('Hosted check-in is unavailable');
  }
  if (config.demo && (!database || config.environment !== 'local')) throw new Error('Local demo is unavailable');
  let checkIn: CheckInContext | undefined;
  if (database && hosted) {
    await assertDatabaseBinding(database, config, true);
    await assertCheckInSchema(database, staging);
    checkIn = {
      database, origin: config.origin, issuer: config.auth.issuer, secret: hosted.secret,
      mode: hosted.mode, policyVersion: hosted.policyVersion, policyNotice: hosted.policyNotice,
    };
  } else if (database && config.demo) {
    checkIn = demoContext(database, config);
  }
  const checkLocalTester = config.environment === 'local' ? await createLocalTesterCheck(config) : undefined;
  const expectedHost = new URL(config.origin).host;
  function matchesOrigin(request: IncomingMessage) {
    return request.headers.host === expectedHost
      && (!request.headers.origin || request.headers.origin === config.origin);
  }

  // Finish identity discovery before creating the HTTP server.
  const auth = hosted && checkIn && await createHostedAuth(checkIn, config, hosted,
    (tokenDigest) => sockets.in(testerRoom(tokenDigest)).disconnectSockets(true), providerFetch);
  const app = await NestFactory.create({
    module: FoundationModule,
    controllers: [HealthController],
    providers: [{ provide: CHECK_READINESS, useValue: checkReadiness }],
  }, { logger: false, abortOnError: false, bodyParser: false });
  const http: Express = app.getHttpAdapter().getInstance();
  http.disable('x-powered-by');
  if (hosted?.trustedProxyAddresses.length) http.set('trust proxy', hosted.trustedProxyAddresses);
  http.use(async (request: Request, response: Response, next: NextFunction) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    if (staging) response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (staging || request.path.startsWith('/v1/') || request.path.startsWith('/auth/')) {
      response.setHeader('Cache-Control', 'no-store');
    }
    if (request.method === 'GET' && publicProbes.has(request.path)) return next();
    if (!matchesOrigin(request)) {
      response.sendStatus(403);
      return;
    }
    if (staging && request.method === 'GET' && [stagingSignIn, stagingCallback].includes(request.path)) return next();
    const startedAt = performance.now();
    try {
      const allowed = staging ? await auth?.testerSession(request)
        : !checkLocalTester || await checkLocalTester(request.headers.cookie);
      if (allowed) return next();
      response.status(401).set('Cache-Control', 'no-store');
      if (staging && request.method === 'GET' && (request.path === '/' || checkInPages.test(request.path))
          && request.accepts('html')) {
        const returnPath = stagingGuestReturnPath(request.path);
        const signIn = returnPath ? stagingSignIn + '?returnTo=' + encodeURIComponent(returnPath) : stagingSignIn;
        const rememberInvitation = returnPath
          ? '<script>try{const token=location.hash.slice(1);if(/^[A-Za-z0-9_-]{43}$/.test(token))'
            + 'sessionStorage.setItem(' + JSON.stringify('catalyst:staging-invitation:' + returnPath.slice(6))
            + ',token)}catch{}</script>'
          : '';
        response.set('Referrer-Policy', 'no-referrer').type('html').send(
          '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
          + '<title>Catalyst staging</title><main><h1>Catalyst staging</h1>'
          + '<p><a href="' + signIn + '">Sign in as a staging tester</a></p></main>'
          + rememberInvitation + '</html>',
        );
      } else {
        response.json({ status: 'unauthorized' });
      }
    } catch (error) {
      const requestId = randomUUID();
      logEvent('api', 'tester-session-unavailable', 'error', {
        environment: config.environment, requestId, ...databaseFailureContext(database, error, startedAt),
      });
      response.set('X-Request-Id', requestId);
      response.sendStatus(503);
    }
  });
  http.get('/runtime-config.json', (_request: Request, response: Response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.json({
      socketPath, demoEnabled: Boolean(config.demo),
      ...(hosted && { hostedCheckInEnabled: true, staging }),
    });
  });
  if (auth) http.use(auth.router);
  if (checkIn) http.use('/v1', createCheckInRouter(checkIn));
  const webRoot = resolve('apps/web/dist');
  http.use(express.static(webRoot, { redirect: false, cacheControl: !staging }));
  if (checkIn) {
    http.get(checkInPages, (_request: Request, response: Response) => {
      response.set('Cache-Control', 'no-store').sendFile('index.html', { root: webRoot });
    });
  }

  const sockets = new SocketServer(app.getHttpServer(), { path: socketPath, serveClient: false });
  const handshakes = new WeakMap<IncomingMessage, TesterSession>();
  sockets.engine.use(async (request: IncomingMessage, response: ServerResponse, next: (error?: Error) => void) => {
    if (staging) {
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    if (!matchesOrigin(request)) return next(new Error('Origin denied'));
    try {
      const tester = staging ? await auth?.testerSession(request) : undefined;
      if (tester) handshakes.set(request, tester);
      const allowed = staging ? tester : !checkLocalTester || await checkLocalTester(request.headers.cookie);
      next(allowed ? undefined : new Error('Tester access denied'));
    } catch {
      next(new Error('Tester access denied'));
    }
  });
  sockets.on('connection', (socket) => {
    if (!staging) return;
    const tester = handshakes.get(socket.request);
    if (!tester) {
      socket.disconnect(true);
      return;
    }
    socket.join(testerRoom(tester.tokenDigest));
    const timeout = setTimeout(() => socket.disconnect(true), Math.max(0, tester.expiresAt.getTime() - Date.now()));
    socket.once('disconnect', () => clearTimeout(timeout));
  });
  return {
    app,
    async close() {
      sockets.disconnectSockets(true);
      sockets.engine.close();
      await app.close();
    },
  };
}
