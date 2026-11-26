import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import type { Pool } from 'pg';
import { Server as SocketServer } from 'socket.io';
import type { RuntimeConfig } from '../../../packages/config/src/runtime.js';
import { createDemoRouter } from './demo/routes.js';
import { CHECK_READINESS, HealthController } from './health.controller.js';
import { createLocalTesterCheck } from './identity.js';

@Module({})
class FoundationModule {}

const socketPath = '/socket.io';
const publicProbes = new Set(['/health/live', '/health/ready']);

export async function createFoundationServer(config: RuntimeConfig, checkReadiness: () => Promise<void>, database?: Pool) {
  if (config.environment !== 'local') {
    throw new Error(config.environment === 'staging'
      ? 'Staging requires the approved managed tester login' : 'Production requires managed organizer sign-in');
  }
  if (config.demo && (!database || config.environment !== 'local')) throw new Error('Local demo is unavailable');
  const canRead = await createLocalTesterCheck(config);
  const expectedHost = new URL(config.origin).host;
  function matchesOrigin(request: IncomingMessage) {
    return request.headers.host === expectedHost
      && (!request.headers.origin || request.headers.origin === config.origin);
  }

  const app = await NestFactory.create({
    module: FoundationModule,
    controllers: [HealthController],
    providers: [{ provide: CHECK_READINESS, useValue: checkReadiness }],
  }, { logger: false, abortOnError: false, bodyParser: false });
  const http: Express = app.getHttpAdapter().getInstance();
  http.disable('x-powered-by');
  http.use((request: Request, response: Response, next: NextFunction) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    if (request.path.startsWith('/v1/')) response.setHeader('Cache-Control', 'no-store');
    if (request.method === 'GET' && publicProbes.has(request.path)) return next();
    if (!matchesOrigin(request)) {
      response.sendStatus(403);
      return;
    }
    void canRead(request.headers.cookie).then((allowed) => {
      if (allowed) next();
      else response.status(401).set('Cache-Control', 'no-store').json({ status: 'unauthorized' });
    }).catch(next);
  });
  http.get('/runtime-config.json', (_request: Request, response: Response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.json({ socketPath, demoEnabled: Boolean(config.demo) });
  });
  if (database && config.demo) http.use('/v1', createDemoRouter(database, config));
  const webRoot = resolve('apps/web/dist');
  http.use(express.static(webRoot, { redirect: false }));
  if (config.demo) {
    http.get(/^\/(?:organizer|join\/[0-9a-f-]{36})\/?$/, (_request: Request, response: Response) => {
      response.set('Cache-Control', 'no-store').sendFile('index.html', { root: webRoot });
    });
  }

  const sockets = new SocketServer(app.getHttpServer(), { path: socketPath, serveClient: false });
  sockets.engine.use((request: IncomingMessage, _response: ServerResponse, next: (error?: Error) => void) => {
    if (!matchesOrigin(request)) return next(new Error('Origin denied'));
    void canRead(request.headers.cookie).then((allowed) => {
      next(allowed ? undefined : new Error('Tester access denied'));
    }).catch(() => next(new Error('Tester access denied')));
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
