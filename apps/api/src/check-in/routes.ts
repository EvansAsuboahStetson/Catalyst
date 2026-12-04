import { matchingDiagnostics } from './matching-diagnostics.js';
import { eventAnalytics } from './analytics.js';
import { safetyReports } from './safety.js';
import { randomUUID } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { logEvent } from '../../../../packages/config/src/log.js';
import { databaseFailureContext } from '../../../../packages/database/src/connection.js';
import { cancelActivity, closeActivityZone, confirmActivityZoneRoute, createEvent, editEvent, getEvent, listEvents, publishEvent, saveActivityZone, setActivity, transitionEvent } from './events.js';
import { changeActivityProgress, changeCrew, changeGuestReconnection, changeSocialWindow, getGuest, guestPostActivity, guestSafety, issueInvitation, joinEvent, reportGuestSafety, resumePreview, respondToOffer, revokeAttendance, revokeInvitation, searchAttendance, startPreview, submitGuestFeedback, updateGuestBlock } from './guest.js';
import { authorizeMutation, clientAddress, cookie, digest, fields, HttpError, mutationKey, routeId, stagingTesterCookie, type CheckInContext } from './http.js';
import { createOrganization, getSession, listOrganizations, organizer, signIn, signOut } from './identity.js';

export function createCheckInRouter(demo: CheckInContext) {
  const { database } = demo;
  const router = express.Router();
  const previewAttempts = new Map<string, number>();
  let previewWindowEnd = 0;
  const crewJoinAttempts = new Map<string, number>();
  let crewJoinWindowEnd = 0;
  router.use((request, response, next) => {
    response.set('Cache-Control', 'no-store');
    if (request.method !== 'GET' && request.method !== 'HEAD') authorizeMutation(demo, request);
    next();
  });
  router.use(express.json({ limit: '16kb' }));

  if (demo.mode === 'demo') {
    router.post('/local/organizer-session', async (request, response) => {
      response.json(await signIn(demo, request, response));
    });
  }
  router.get('/session', async (request, response) => {
    response.json(await getSession(demo, request));
  });
  router.post('/session/logout', async (request, response) => {
    await signOut(demo, request, response);
    response.sendStatus(204);
  });
  router.get('/organizations', async (request, response) => {
    const actor = await organizer(demo, request);
    response.json(await listOrganizations(database, actor.id));
  });
  router.post('/organizations', async (request, response) => {
    const actor = await organizer(demo, request, true);
    response.status(201).json(await createOrganization(demo, request, actor));
  });
  router.get('/organizations/:organizationId/events', async (request, response) => {
    const actor = await organizer(demo, request);
    response.json(await listEvents(database, actor.id, routeId(request.params.organizationId)));
  });
  router.post('/events', async (request, response) => {
    const actor = await organizer(demo, request, true);
    response.status(201).json(await createEvent(demo, actor, request.body, mutationKey(request)));
  });
  router.get('/events/:id', async (request, response) => {
    const actor = await organizer(demo, request);
    response.json(await getEvent(database, actor.id, routeId(request.params.id)));
  });
  router.get('/events/:id/analytics', async (request, response) => {
    const actor = await organizer(demo, request);
    response.json(await eventAnalytics(database, actor.id, routeId(request.params.id)));
  });
  router.get('/events/:id/matching-diagnostics', async (request, response) => {
    const actor = await organizer(demo, request);
    response.json(await matchingDiagnostics(database, actor.id, routeId(request.params.id)));
  });
  router.patch('/events/:id', async (request, response) => {
    const actor = await organizer(demo, request, true);
    response.json(await editEvent(demo, actor, routeId(request.params.id), request.body, mutationKey(request)));
  });
  router.post('/events/:id/activity-zones', async (request, response) => {
    const actor = await organizer(demo, request, true);
    response.json(await saveActivityZone(demo, actor, routeId(request.params.id), request.body, mutationKey(request)));
  });
  router.post('/events/:id/activity-zones/:zoneId/confirm-route', async (request, response) => {
    const actor = await organizer(demo, request, true);
    response.json(await confirmActivityZoneRoute(
      demo, actor, routeId(request.params.id), routeId(request.params.zoneId), request.body, mutationKey(request),
    ));
  });
  router.post('/events/:id/activity-zones/:zoneId/close', async (request, response) => {
    const actor = await organizer(demo, request, true);
    response.json(await closeActivityZone(
      demo, actor, routeId(request.params.id), routeId(request.params.zoneId), request.body, mutationKey(request),
    ));
  });
  router.post('/events/:id/activities', async (request, response) => {
    const actor = await organizer(demo, request, true);
    response.json(await setActivity(demo, actor, routeId(request.params.id), request.body, mutationKey(request)));
  });
  router.post('/events/:id/publish', async (request, response) => {
    const actor = await organizer(demo, request, true);
    response.json(await publishEvent(demo, actor, routeId(request.params.id), request.body, mutationKey(request)));
  });
  router.post('/events/:id/state', async (request, response) => {
    const actor = await organizer(demo, request, true);
    response.json(await transitionEvent(demo, actor, routeId(request.params.id), request.body, mutationKey(request)));
  });
  router.post('/events/:id/join-invitation', async (request, response) => {
    const actor = await organizer(demo, request, true);
    response.status(201).json(await issueInvitation(demo, actor, routeId(request.params.id), request.body, mutationKey(request)));
  });
  router.delete('/events/:id/join-invitation', async (request, response) => {
    const actor = await organizer(demo, request, true);
    const match = /^(?:"(\d+)"|(\d+))$/.exec(request.get('If-Match') ?? '');
    response.json(await revokeInvitation(demo, actor, routeId(request.params.id), Number(match?.[1] ?? match?.[2]), mutationKey(request)));
  });
  router.post('/events/:id/join-preview', async (request, response) => {
    const now = Date.now();
    if (now >= previewWindowEnd) {
      previewWindowEnd = now + 60_000;
      previewAttempts.clear();
    }
    const client = demo.mode === 'staging'
      ? digest(cookie(request, stagingTesterCookie) ?? '') : clientAddress(request);
    const attempts = previewAttempts.get(client) ?? 0;
    if (attempts >= 60) {
      response.set('Retry-After', String(Math.ceil((previewWindowEnd - now) / 1000)));
      throw new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Too many guest link attempts. Try again in a minute.');
    }
    previewAttempts.set(client, attempts + 1);
    response.json(await startPreview(demo, request, response, routeId(request.params.id)));
  });
  router.get('/events/:id/join-preview', async (request, response) => {
    response.json(await resumePreview(demo, request, routeId(request.params.id)));
  });
  router.post('/events/:id/join', async (request, response) => {
    response.status(201).json(await joinEvent(demo, request, response, routeId(request.params.id), mutationKey(request)));
  });
  router.get('/events/:id/me', async (request, response) => {
    response.json(await getGuest(demo, request, routeId(request.params.id)));
  });
  router.post('/events/:id/activity-offers/:offerId/respond', async (request, response) => {
    response.json(await respondToOffer(
      demo, request, routeId(request.params.id), routeId(request.params.offerId), mutationKey(request),
    ));
  });
  router.post('/events/:id/activity-offers/:offerId/cancel', async (request, response) => {
    const actor = await organizer(demo, request, true);
    response.json(await cancelActivity(
      demo, actor, routeId(request.params.id), routeId(request.params.offerId), request.body, mutationKey(request),
    ));
  });
  for (const action of ['arrive', 'complete', 'withdraw'] as const) {
    router.post('/events/:id/activity-offers/:offerId/' + action, async (request, response) => {
      response.json(await changeActivityProgress(
        demo, request, routeId(request.params.id), routeId(request.params.offerId), mutationKey(request), action,
      ));
    });
  }
  router.put('/events/:id/social-window', async (request, response) => {
    response.json(await changeSocialWindow(demo, request, routeId(request.params.id), mutationKey(request)));
  });
  for (const [suffix, action, status] of [
    ['', 'create', 201], ['/join', 'join', 200], ['/consent', 'consent', 200], ['/leave', 'leave', 200],
    ['/lock', 'lock', 200], ['/unlock', 'unlock', 200],
  ] as const) {
    router.post('/events/:id/crews' + suffix, async (request, response) => {
      response.status(status).json(await changeCrew(
        demo, request, routeId(request.params.id), mutationKey(request), action, (attendanceId) => {
          const now = Date.now();
          if (now >= crewJoinWindowEnd) {
            crewJoinWindowEnd = now + 60_000;
            crewJoinAttempts.clear();
          }
          const attempts = crewJoinAttempts.get(attendanceId) ?? 0;
          if (attempts >= 10) {
            response.set('Retry-After', String(Math.ceil((crewJoinWindowEnd - now) / 1000)));
            throw new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Too many crew code attempts. Try again in a minute.');
          }
          crewJoinAttempts.set(attendanceId, attempts + 1);
        },
      ));
    });
  }
  router.get('/events/:id/completed-activities', async (request, response) => {
    response.json(await guestPostActivity(demo, request, routeId(request.params.id)));
  });
  router.put('/events/:id/completed-activities/:offerId/peers/:peerId', async (request, response) => {
    response.json(await changeGuestReconnection(demo, request, routeId(request.params.id),
      routeId(request.params.offerId), routeId(request.params.peerId), mutationKey(request)));
  });
  router.put('/events/:id/completed-activities/:offerId/feedback', async (request, response) => {
    response.json(await submitGuestFeedback(demo, request, routeId(request.params.id),
      routeId(request.params.offerId), mutationKey(request)));
  });

  router.get('/events/:id/safety', async (request, response) => {
    response.json(await guestSafety(demo, request, routeId(request.params.id)));
  });
  router.put('/events/:id/safety/blocks/:targetId', async (request, response) => {
    fields(request.body, []);
    response.json(await updateGuestBlock(
      demo, request, routeId(request.params.id), mutationKey(request), routeId(request.params.targetId), true,
    ));
  });
  router.delete('/events/:id/safety/blocks/:targetId', async (request, response) => {
    response.json(await updateGuestBlock(
      demo, request, routeId(request.params.id), mutationKey(request), routeId(request.params.targetId), false,
    ));
  });
  router.post('/events/:id/safety/reports', async (request, response) => {
    response.status(201).json(await reportGuestSafety(demo, request, routeId(request.params.id), mutationKey(request)));
  });
  router.get('/events/:id/safety/reports', async (request, response) => {
    const actor = await organizer(demo, request);
    const before = request.query.before === undefined ? null : routeId(request.query.before);
    response.json(await safetyReports(database, actor, routeId(request.params.id), before));
  });

  router.post('/events/:id/attendance/search', async (request, response) => {
    const actor = await organizer(demo, request, true);
    response.json(await searchAttendance(demo, actor, routeId(request.params.id), request.body));
  });

  router.post('/events/:id/attendance/:attendanceId/revoke', async (request, response) => {
    const actor = await organizer(demo, request, true);
    response.json(await revokeAttendance(
      demo, actor, routeId(request.params.id), routeId(request.params.attendanceId), request.body, mutationKey(request),
    ));
  });

  router.use((error: unknown, _request: Request, response: Response, next: NextFunction) => {
    if (response.headersSent) return next(error);
    if (error instanceof HttpError) {
      response.status(error.status).json({ code: error.code, message: error.message });
      return;
    }
    if (error && typeof error === 'object' && 'status' in error && [400, 413, 415].includes(Number(error.status))) {
      response.status(422).json({ code: 'INVALID_INPUT', message: 'Send a valid JSON object under 16 KB.' });
      return;
    }
    const requestId = randomUUID();
    response.set('X-Request-Id', requestId);
    if (error && typeof error === 'object' && 'code' in error && error.code === '55P03') {
      logEvent('api', 'check-in-lock-timeout', 'error', { requestId, ...databaseFailureContext(error, database) });
      response.status(503).json({ code: 'TRY_AGAIN', message: 'This event is busy. Try again.' });
      return;
    }
    logEvent('api', demo.mode === 'demo' ? 'demo-request-failed' : 'check-in-request-failed', 'error', {
      requestId, ...databaseFailureContext(error, database),
    });
    response.status(500).json({ code: 'INTERNAL_ERROR', message: 'Catalyst could not complete the request. Try again.' });
  });
  return router;
}
