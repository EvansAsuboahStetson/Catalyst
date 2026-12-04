import { completedActivities, requireCompletedActivity, saveFeedback, saveReconnection } from './post-activity.js';
import { addSafetyReport, changeSafetyBlock, reportInput, safetyPeople } from './safety.js';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import { transaction } from '../../../../packages/database/src/transaction.js';
import { applyCrewChange, crewView, crewVisible, invalidateCrew, parseCrewChange, removeCrewMember, type CrewAction } from './crews.js';
import {
  clientAddress, cookie, conflict, csrf, databaseNow, digest, equalSecret, fields, HttpError, integer, invalid, label, notFound, proof,
  recordMutation, replay, setCredential, token, validToken, verifyCsrf, type Database, type CheckInContext,
} from './http.js';
import { changeEvent, checkInOpen, explicitInstant, guestSummary, loadEvent, revision, type EventRow } from './events.js';
import { eventPermissions, type Organizer } from './identity.js';
import { applyWindowAction, effectiveWindow, type SocialWindow } from './social-window.js';
import { applyActivityAction, applyOfferResponse, guestOffer, reconcileActivities, reconcileEventOffers, type ActivityAction } from './matching-responses.js';

const guestCookie = 'catalyst_guest';
const pendingLifetimeMs = 15 * 60_000;
const activeLifetimeMs = 24 * 60 * 60_000;
const codeWindowSeconds = 5 * 60;
const maxWrongCodes = 5;

const eventTransactions = new WeakMap<CheckInContext['database'], Map<string, { tail: Promise<void>; pending: number }>>();
const maxPendingEventTransactions = 64;

async function eventTransaction<T>(
  database: CheckInContext['database'], eventId: string, work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  let events = eventTransactions.get(database);
  if (!events) {
    events = new Map();
    eventTransactions.set(database, events);
  }
  const queue = events.get(eventId) ?? { tail: Promise.resolve(), pending: 0 };
  if (queue.pending >= maxPendingEventTransactions) {
    throw new HttpError(503, 'TRY_AGAIN', 'This event is busy. Try again.');
  }
  const previous = queue.tail;
  let release!: () => void;
  queue.tail = new Promise<void>(resolve => { release = resolve; });
  queue.pending++;
  events.set(eventId, queue);
  try {
    // PostgreSQL still serializes against organizer actions, workers and other API instances.
    // Wait behind same-instance guest requests before borrowing a connection.
    await previous;
    return await transaction(database, work);
  } finally {
    release();
    if (--queue.pending === 0) events.delete(eventId);
  }
}

type Invitation = { id: string; entry_code_digest: string | null; expires_at: Date };
type Credential = {
  id: string; invitation_id: string; expires_at: Date; attendance_id: string | null;
  window_state: SocialWindow['state'] | null; window_expires_at: Date | null; window_revision: number | null;
  window_remaining_ms: string | null; window_version: number | null;
  display_name: string | null; checked_in_at: Date | null; attendance_state: 'CHECKED_IN' | 'REVOKED' | null;
};

const guestPath = (id: string) => '/v1/events/' + id;
const guestPurpose = (id: string) => 'guest:' + id;

function codeDigest(demo: CheckInContext, invitationId: string, entryCode: string) {
  return proof(demo, 'entry-code', invitationId, entryCode);
}

export function issueInvitation(demo: CheckInContext, actor: Organizer, id: string, body: unknown, key: string) {
  const input = fields(body, ['expectedRevision', 'expiresAt', 'expiresInMinutes', 'entryCode']);
  if (input.expiresAt !== undefined && input.expiresInMinutes !== undefined) invalid('Choose one invitation expiry option.');
  const expiresAt = input.expiresAt === undefined ? undefined : explicitInstant(input.expiresAt, 'Invitation expiry');
  const expiresInMinutes = input.expiresInMinutes === undefined ? undefined
    : integer(input.expiresInMinutes, 'Invitation duration', 1, 10_080);
  const code = input.entryCode === undefined ? null : input.entryCode;
  if (code !== null && (typeof code !== 'string' || !/^\d{6}$/.test(code))) invalid('Use a six-digit entry code.');
  return changeEvent(demo, actor, id, {
    operation: 'invite', action: 'invitation.issued', expectedRevision: revision(input.expectedRevision),
    key, values: [expiresAt ?? expiresInMinutes ?? null, code],
  }, async (client, event, now) => {
    if (!['PUBLISHED', 'LIVE', 'PAUSED'].includes(event.state) || now >= event.ends_at) {
      conflict('CHECK_IN_CLOSED', 'Issue links for a published event before its scheduled end.');
    }
    const relativeExpiry = expiresInMinutes === undefined ? event.ends_at.getTime() : now.getTime() + expiresInMinutes * 60_000;
    const expiry = expiresAt === undefined ? new Date(Math.min(relativeExpiry, event.ends_at.getTime())) : new Date(expiresAt);
    if (expiry <= now || expiry > event.ends_at) invalid('Invitation expiry must be in the future and within the event schedule.');
    await client.query(
      'UPDATE foundation_app.join_invitation SET revoked_at = $2 WHERE event_id = $1 AND revoked_at IS NULL', [id, now],
    );
    const invitationId = randomUUID();
    const credential = token();
    await client.query(
      `INSERT INTO foundation_app.join_invitation (id, event_id, issued_by, token_digest, entry_code_digest, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [invitationId, id, actor.id, digest(credential), code === null ? null : codeDigest(demo, invitationId, code), expiry],
    );
    return { link: demo.origin + '/join/' + id + '#' + credential };
  });
}

export function revokeInvitation(demo: CheckInContext, actor: Organizer, id: string, expectedRevision: unknown, key: string) {
  return changeEvent(demo, actor, id, {
    operation: 'invite', action: 'invitation.revoked', expectedRevision: revision(expectedRevision), key, values: null,
  }, async (client, _event, now) => {
    const { rows: [revoked] } = await client.query<Invitation>(
      `UPDATE foundation_app.join_invitation SET revoked_at = $2 WHERE event_id = $1 AND revoked_at IS NULL
       RETURNING id, expires_at, entry_code_digest`, [id, now],
    );
    if (!revoked) notFound();
    return { revokedInvitation: {
      id: revoked.id, expiresAt: revoked.expires_at.toISOString(), hasEntryCode: revoked.entry_code_digest !== null,
    } };
  });
}

export function guestCutoff(event: Pick<EventRow, 'terminal_at' | 'ends_at'>): Date {
  return new Date(Math.min(event.ends_at.getTime(), event.terminal_at?.getTime() ?? Infinity) + activeLifetimeMs);
}

async function findCredential(database: Database, eventId: string, raw: string) {
  const { rows: [session] } = await database.query<Credential>(
    `SELECT s.id, s.invitation_id, s.expires_at, a.id AS attendance_id, a.display_name, a.checked_in_at,
       a.state AS attendance_state, a.window_state, a.window_expires_at, a.window_revision,
       a.window_remaining_ms, a.window_version FROM foundation_app.guest_session s
     LEFT JOIN foundation_app.attendance a ON (a.event_id, a.guest_session_id) = (s.event_id, s.id)
     WHERE s.event_id = $1 AND s.token_digest = $2 AND s.revoked_at IS NULL AND s.expires_at > clock_timestamp()`,
    [eventId, digest(raw)],
  );
  return session;
}

function activeAttendance(event: EventRow, session: Credential | undefined, now: Date) {
  if (!session?.attendance_id || session.attendance_state !== 'CHECKED_IN' || now >= guestCutoff(event)) return;
  return { id: session.attendance_id, displayName: session.display_name!, checkedInAt: session.checked_in_at!.toISOString() };
}

const closedWindow: SocialWindow = { state: 'CLOSED', expiresAt: null, remainingMs: null, revision: 0, version: 0 };

function windowFrom(session: Credential): SocialWindow {
  return {
    state: session.window_state!, expiresAt: session.window_expires_at,
    remainingMs: session.window_remaining_ms === null ? null : Number(session.window_remaining_ms),
    revision: session.window_revision!, version: session.window_version!,
  };
}

function guestView(
  event: EventRow, attendance: NonNullable<ReturnType<typeof activeAttendance>>,
  window = closedWindow, guestCsrf?: string, now?: Date,
  crew: Awaited<ReturnType<typeof crewView>> = null,
) {
  return {
    event: guestSummary(event), attendance, expiresAt: guestCutoff(event).toISOString(),
    availabilityOpen: window.state === 'OPEN',
    socialWindow: { ...window, expiresAt: window.expiresAt?.toISOString() ?? null },
    guestCsrf, serverNow: now?.toISOString(),
    crew, crewEnabled: now !== undefined && crewVisible(event, now),
  };
}

export async function guestStatus(
  context: CheckInContext, eventId: string, raw: string,
) {
  async function loadStatus(database: Database, lock = false) {
    const event = await loadEvent(database, eventId, lock);
    const now = await databaseNow(database);
    const session = await findCredential(database, eventId, raw);
    const attendance = activeAttendance(event, session, now);
    if (!attendance || !session) notFound();
    return { event, now, session, attendance };
  }

  async function view(database: Database, status: Awaited<ReturnType<typeof loadStatus>>, offer: Awaited<ReturnType<typeof guestOffer>>) {
    const { event, now, session, attendance } = status;
    return {
      ...guestView(event, attendance, effectiveWindow(windowFrom(session), now, event.ends_at),
        csrf(context, guestPurpose(eventId), raw), now, await crewView(context, database, event, attendance.id, now)),
      offer,
    };
  }

  const { database } = context;
  const status = await loadStatus(database);
  const offer = await guestOffer(database, eventId, status.attendance.id);
  if (!offer?.arrivalDeadline && !offer?.finishDeadline) return view(database, status, offer);
  return eventTransaction(database, eventId, async (client) => {
    const current = await loadStatus(client, true);
    await reconcileActivities(client, eventId, current.now, offer.id);
    return view(client, current, await guestOffer(client, eventId, current.attendance.id));
  });
}

export async function changeCrew(demo: CheckInContext, request: Request, eventId: string, key: string, action: CrewAction,
  checkJoinAttempt: (attendanceId: string) => void,
) {
  const raw = requestCredential(request);
  const guestCsrf = csrf(demo, guestPurpose(eventId), raw);
  verifyCsrf(demo, request, guestPurpose(eventId), raw);
  const change = parseCrewChange(action, request.body);
  return eventTransaction(demo.database, eventId, async (client) => {
    const event = await loadEvent(client, eventId, true);
    const now = await databaseNow(client);
    const session = await findCredential(client, eventId, raw);
    const attendance = activeAttendance(event, session, now);
    if (!attendance || !session) notFound();
    const scope = 'crew:' + attendance.id;
    const fingerprint = proof(demo, scope, change);
    if (!await replay<{ applied: true }>(client, scope, key, fingerprint)) {
      if (action === 'join') checkJoinAttempt(attendance.id);
      await applyCrewChange(demo, client, event, attendance.id, now, change);
      await reconcileEventOffers(client, eventId, now);
      await recordMutation(client, scope, key, fingerprint, { applied: true });
    }
    return guestView(event, attendance, effectiveWindow(windowFrom(session), now, event.ends_at), guestCsrf,
      now, await crewView(demo, client, event, attendance.id, now));
  });
}

export async function changeSocialWindow(demo: CheckInContext, request: Request, eventId: string, key: string) {
  const raw = requestCredential(request);
  verifyCsrf(demo, request, guestPurpose(eventId), raw);
  const { action, minutes, expectedRevision } = fields(request.body, ['action', 'minutes', 'expectedRevision']);
  const expected = integer(expectedRevision, 'Social Window revision', 0, 2_147_483_647);
  return eventTransaction(demo.database, eventId, async (client) => {
    const event = await loadEvent(client, eventId, true);
    const now = await databaseNow(client);
    const session = await findCredential(client, eventId, raw);
    const attendance = activeAttendance(event, session, now);
    if (!attendance || !session) notFound();
    const scope = 'social-window:' + attendance.id;
    const fingerprint = proof(demo, scope, action, minutes, expected);
    const previous = await replay<{ applied: true }>(client, scope, key, fingerprint);
    let window = windowFrom(session);
    if (!previous) {
      if (window.revision !== expected) conflict('STALE_REVISION', 'Refresh the Social Window before changing it.');
      if (event.state !== 'LIVE' && !(event.state === 'PAUSED' && (action === 'close' || action === 'pause'))) {
        conflict('WINDOW_UNAVAILABLE', 'This Social Window action is unavailable.');
      }
      const updated = applyWindowAction(window, action, minutes, now, event.ends_at);
      if (updated.revision !== window.revision) {
        await client.query(
          `UPDATE foundation_app.attendance
           SET window_state = $2, window_expires_at = $3, window_revision = $4,
               window_remaining_ms = $5, window_version = $6 WHERE id = $1`,
          [attendance.id, updated.state, updated.expiresAt, updated.revision, updated.remainingMs, updated.version],
        );
        if (action === 'pause' || action === 'close' || updated.version !== window.version) {
          await invalidateCrew(client, eventId, attendance.id);
        }
      }
      window = updated;
      await reconcileEventOffers(client, eventId, now);
      await recordMutation(client, scope, key, fingerprint, { applied: true });
    }
    return guestView(event, attendance, effectiveWindow(window, now, event.ends_at),
      csrf(demo, guestPurpose(eventId), raw), now, await crewView(demo, client, event, attendance.id, now));
  });
}

export async function changeActivityProgress(demo: CheckInContext, request: Request, eventId: string,
  offerId: string, key: string, action: ActivityAction,
) {
  const raw = requestCredential(request);
  verifyCsrf(demo, request, guestPurpose(eventId), raw);
  const { expectedRevision } = fields(request.body, ['expectedRevision']);
  const expected = integer(expectedRevision, 'Activity revision', 1, 2_147_483_647);
  const result = await eventTransaction(demo.database, eventId, async (client) => {
    const event = await loadEvent(client, eventId, true);
    const now = await databaseNow(client);
    const attendance = activeAttendance(event, await findCredential(client, eventId, raw), now);
    if (!attendance) notFound();
    const scope = 'activity-progress:' + attendance.id;
    const fingerprint = proof(demo, scope, offerId, expected, action);
    const previous = await replay<{ offer: NonNullable<Awaited<ReturnType<typeof guestOffer>>> }>(client, scope, key, fingerprint);
    if (previous) return previous;
    const offer = await applyActivityAction(client, eventId, attendance.id, offerId, expected, action, now);
    if (!offer) return null;
    const response = { offer };
    await recordMutation(client, scope, key, fingerprint, response);
    return response;
  });
  if (!result) conflict('ACTIVITY_UNAVAILABLE', 'Refresh the activity to see its current status.');
  return result;
}

export async function respondToOffer(demo: CheckInContext, request: Request, eventId: string, offerId: string, key: string) {
  const raw = requestCredential(request);
  verifyCsrf(demo, request, guestPurpose(eventId), raw);
  const { action, expectedRevision } = fields(request.body, ['action', 'expectedRevision']);
  if (action !== 'accept' && action !== 'decline') invalid('Choose whether to accept or decline.');
  const expected = integer(expectedRevision, 'Offer revision', 1, 2_147_483_647);
  const result = await eventTransaction(demo.database, eventId, async (client) => {
    const event = await loadEvent(client, eventId, true);
    const now = await databaseNow(client);
    const attendance = activeAttendance(event, await findCredential(client, eventId, raw), now);
    if (!attendance) notFound();
    const scope = 'matching-offer:' + attendance.id;
    const fingerprint = proof(demo, scope, offerId, expected, action);
    const previous = await replay<{ offer: Awaited<ReturnType<typeof guestOffer>> }>(client, scope, key, fingerprint);
    if (previous) return previous;
    const offer = await applyOfferResponse(client, eventId, attendance.id, offerId, expected, action, now);
    const result = { offer };
    await recordMutation(client, scope, key, fingerprint, result);
    return result;
  });
  if (action === 'accept' && result.offer?.state === 'EXPIRED') {
    conflict('OFFER_EXPIRED', 'This activity offer is no longer available.');
  }
  return result;
}

async function findInvitation(database: Database, eventId: string, now: Date, lookup: { digest: string } | { id: string }) {
  const value = 'digest' in lookup ? lookup.digest : lookup.id;
  const column = 'digest' in lookup ? 'token_digest' : 'id';
  const { rows: [invitation] } = await database.query<Invitation>(
    'SELECT id, entry_code_digest, expires_at FROM foundation_app.join_invitation '
      + 'WHERE event_id = $1 AND revoked_at IS NULL AND expires_at > $2 AND ' + column + ' = $3',
    [eventId, now, value],
  );
  if (!invitation) notFound();
  return invitation;
}

function preview(demo: CheckInContext, event: EventRow, invitation: Invitation, now: Date, raw?: string) {
  return {
    event: guestSummary(event), checkInOpen: checkInOpen(event, now), entryCodeRequired: invitation.entry_code_digest !== null,
    policyVersion: demo.policyVersion, policyNotice: demo.policyNotice,
    csrf: raw ? csrf(demo, guestPurpose(event.id), raw) : undefined,
  };
}

export async function startPreview(demo: CheckInContext, request: Request, response: Response, eventId: string) {
  const { token: invitationToken } = fields(request.body, ['token']);
  if (!validToken(invitationToken)) notFound();
  const previous = cookie(request, guestCookie);
  const result = await eventTransaction(demo.database, eventId, async (client) => {
    const event = await loadEvent(client, eventId, true);
    const now = await databaseNow(client);
    const invitation = await findInvitation(client, eventId, now, { digest: digest(invitationToken) });
    const session = previous ? await findCredential(client, eventId, previous) : undefined;
    if (!checkInOpen(event, now) || session?.attendance_id) return { view: preview(demo, event, invitation, now) };
    if (session?.invitation_id === invitation.id && previous) {
      return { view: preview(demo, event, invitation, now, previous) };
    }
    const raw = token();
    const expiresAt = new Date(Math.min(now.getTime() + pendingLifetimeMs, invitation.expires_at.getTime(), event.ends_at.getTime()));
    await client.query(
      `INSERT INTO foundation_app.guest_session (id, event_id, invitation_id, token_digest, expires_at)
       VALUES ($1, $2, $3, $4, $5)`, [randomUUID(), eventId, invitation.id, digest(raw), expiresAt],
    );
    return { view: preview(demo, event, invitation, now, raw), credential: { raw, expiresAt } };
  });
  if (result.credential) {
    setCredential(response, demo, guestCookie, guestPath(eventId), result.credential.raw, result.credential.expiresAt);
  }
  return result.view;
}

function requestCredential(request: Request): string {
  const raw = cookie(request, guestCookie);
  if (!raw) throw new HttpError(401, 'UNAUTHENTICATED', 'Open the guest link to start check-in.');
  return raw;
}

export async function resumePreview(demo: CheckInContext, request: Request, eventId: string) {
  const raw = requestCredential(request);
  const event = await loadEvent(demo.database, eventId);
  const now = await databaseNow(demo.database);
  const session = await findCredential(demo.database, eventId, raw);
  if (!session || session.attendance_id) notFound();
  const invitation = await findInvitation(demo.database, eventId, now, { id: session.invitation_id });
  return preview(demo, event, invitation, now, raw);
}

export function getGuest(demo: CheckInContext, request: Request, eventId: string) {
  return guestStatus(demo, eventId, requestCredential(request));
}

async function codeBlocked(client: PoolClient, eventId: string, buckets: string[], now: Date): Promise<boolean> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM foundation_app.join_rate_limit WHERE event_id = $1 AND bucket = ANY($2::text[])
       AND (SELECT count(*) FROM unnest(failure_times) AS failures(attempt)
         WHERE attempt > $3::timestamptz - ($4::integer * interval '1 second')) >= $5
       LIMIT 1`,
    [eventId, buckets, now, codeWindowSeconds, maxWrongCodes],
  );
  return rowCount === 1;
}

async function recordWrongCode(client: PoolClient, eventId: string, buckets: string[], now: Date) {
  await client.query(
    `INSERT INTO foundation_app.join_rate_limit AS r (event_id, bucket, failure_times)
       SELECT $1::uuid, unnest($2::text[]), ARRAY[$3::timestamptz]
       ON CONFLICT (event_id, bucket) DO UPDATE SET failure_times =
         ARRAY(SELECT attempt FROM unnest(r.failure_times) AS failures(attempt)
           WHERE attempt > $3::timestamptz - ($4::integer * interval '1 second')) || $3::timestamptz`,
    [eventId, buckets, now, codeWindowSeconds],
  );
}

export async function joinEvent(demo: CheckInContext, request: Request, response: Response, eventId: string, key: string) {
  const raw = requestCredential(request);
  verifyCsrf(demo, request, guestPurpose(eventId), raw);
  const input = fields(request.body, ['displayName', 'adultAttested', 'policyVersion', 'policyAccepted', 'entryCode']);
  const name = label(input.displayName, 'Display name', 80);
  if (input.adultAttested !== true) invalid('Confirm you are 18 or older.');
  const { policyVersion } = demo;
  if (input.policyAccepted !== true || input.policyVersion !== policyVersion) invalid('Accept the current policy.');
  const code = input.entryCode ?? '';
  if (typeof code !== 'string' || code.length > 32) invalid('Enter a valid entry code.');
  const entryCode = code.trim();
  const fingerprint = proof(demo, 'join', name, policyVersion, entryCode);
  const outcome = await eventTransaction(demo.database, eventId, async (client) => {
    const event = await loadEvent(client, eventId, true);
    const now = await databaseNow(client);
    const session = await findCredential(client, eventId, raw);
    if (!session) notFound();
    const scope = 'guest:' + session.id + ':join';
    if (session.attendance_id) {
      const attendance = activeAttendance(event, session, now);
      if (!attendance) notFound();
      const previous = await replay<{ attendanceId: string }>(client, scope, key, fingerprint);
      if (previous?.attendanceId !== attendance.id) conflict('ALREADY_CHECKED_IN', 'This guest is already checked in.');
      return { view: guestView(event, attendance, effectiveWindow(windowFrom(session), now, event.ends_at),
        csrf(demo, guestPurpose(eventId), raw), now, await crewView(demo, client, event, attendance.id, now)) };
    }
    const invitation = await findInvitation(client, eventId, now, { id: session.invitation_id });
    if (!checkInOpen(event, now)) conflict('CHECK_IN_CLOSED', 'Check-in is closed. Check the event status and try again.');
    if (invitation.entry_code_digest !== null) {
      const buckets = ['session:' + session.id, 'client:' + proof(demo, 'client', clientAddress(request))];
      if (await codeBlocked(client, eventId, buckets, now)) return { denial: 'rate' } as const;
      if (!equalSecret(invitation.entry_code_digest, codeDigest(demo, invitation.id, entryCode))) {
        await recordWrongCode(client, eventId, buckets, now);
        return { denial: 'code' } as const;
      }
    }
    const { rows: [zone] } = await client.query<{ capacity: number }>(
      'SELECT capacity FROM foundation_app.zone WHERE event_id = $1 AND approved', [eventId],
    );
    if (!zone) conflict('CHECK_IN_CLOSED', 'Check-in requires an approved meeting point.');
    if (event.checked_in_count >= Math.min(event.capacity, zone.capacity)) conflict('EVENT_FULL', 'This event is full.');
    const attendanceId = randomUUID();
    await client.query(
      `INSERT INTO foundation_app.attendance (id, event_id, guest_session_id, display_name, policy_version, adult_attested, checked_in_at)
       VALUES ($1, $2, $3, $4, $5, true, $6)`,
      [attendanceId, eventId, session.id, name, policyVersion, now],
    );
    await client.query('UPDATE foundation_app.guest_session SET expires_at = $2 WHERE id = $1',
      [session.id, guestCutoff(event)]);
    await recordMutation(client, scope, key, fingerprint, { attendanceId });
    return { view: guestView(event, { id: attendanceId, displayName: name, checkedInAt: now.toISOString() }, closedWindow, csrf(demo, guestPurpose(eventId), raw), now) };
  });
  if (outcome.denial === 'rate') {
    response.set('Retry-After', String(codeWindowSeconds));
    throw new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Too many entry code attempts. Try again in five minutes.');
  }
  if (outcome.denial === 'code') notFound();
  setCredential(response, demo, guestCookie, guestPath(eventId), raw, outcome.view.expiresAt);
  return outcome.view;
}

export function searchAttendance(demo: CheckInContext, actor: Organizer, eventId: string, body: unknown) {
  return transaction(demo.database, async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    if (!(await eventPermissions(client, actor.id, eventId)).includes('revoke_attendance')) notFound();
    const query = label(fields(body, ['query']).query, 'Guest name or check-in code', 80);
    const { rows } = await client.query(
      `SELECT id, display_name AS "displayName", checked_in_at AS "checkedInAt"
       FROM foundation_app.attendance
       WHERE event_id = $1 AND state = 'CHECKED_IN'
         AND (strpos(lower(display_name), lower($2)) > 0 OR id::text = lower($2))
       ORDER BY lower(display_name), checked_in_at, id LIMIT 51`,
      [eventId, query],
    );
    return { guests: rows.slice(0, 50), truncated: rows.length > 50 };
  });
}

export function revokeAttendance(demo: CheckInContext, actor: Organizer, eventId: string, attendanceId: string, body: unknown, key: string) {
  const { expectedRevision } = fields(body, ['expectedRevision']);
  return changeEvent(demo, actor, eventId, {
    operation: 'revoke_attendance', action: 'attendance.revoked', expectedRevision: revision(expectedRevision),
    key, values: attendanceId,
  }, async (client, _event, now) => {
    const { rows: [revoked] } = await client.query<{ guest_session_id: string }>(
      `UPDATE foundation_app.attendance SET state = 'REVOKED',
         window_state = 'CLOSED', window_expires_at = NULL, window_remaining_ms = NULL,
         window_revision = window_revision + 1
       WHERE event_id = $1 AND id = $2 AND state = 'CHECKED_IN' RETURNING guest_session_id`,
      [eventId, attendanceId],
    );
    if (!revoked) notFound();
    await client.query('UPDATE foundation_app.guest_session SET revoked_at = $2 WHERE id = $1',
      [revoked.guest_session_id, now]);
    await removeCrewMember(client, eventId, attendanceId);
  });
}

export async function guestSafety(demo: CheckInContext, request: Request, eventId: string) {
  const raw = requestCredential(request);
  const event = await loadEvent(demo.database, eventId);
  const attendance = activeAttendance(event, await findCredential(demo.database, eventId, raw), await databaseNow(demo.database));
  if (!attendance) notFound();
  return { people: await safetyPeople(demo.database, eventId, attendance.id) };
}

async function changeGuestSafety<T extends object>(demo: CheckInContext, request: Request, eventId: string, key: string,
  operation: string, input: unknown, apply: (client: PoolClient, guestId: string, now: Date) => Promise<T>,
) {
  const raw = requestCredential(request);
  verifyCsrf(demo, request, guestPurpose(eventId), raw);
  return eventTransaction(demo.database, eventId, async (client) => {
    const event = await loadEvent(client, eventId, true);
    const now = await databaseNow(client);
    const attendance = activeAttendance(event, await findCredential(client, eventId, raw), now);
    if (!attendance) notFound();
    const scope = 'guest-safety:' + attendance.id;
    const fingerprint = proof(demo, scope, operation, input);
    const prior = await replay<T>(client, scope, key, fingerprint);
    if (prior) return prior;
    const result = await apply(client, attendance.id, now);
    await recordMutation(client, scope, key, fingerprint, result);
    return result;
  });
}

export function updateGuestBlock(demo: CheckInContext, request: Request, eventId: string, key: string,
  targetId: string, blocked: boolean,
) {
  return changeGuestSafety(demo, request, eventId, key, 'block', { targetId, blocked },
    (client, guestId, now) => changeSafetyBlock(client, eventId, guestId, targetId, blocked, now));
}

export function reportGuestSafety(demo: CheckInContext, request: Request, eventId: string, key: string) {
  const report = reportInput(request.body);
  return changeGuestSafety(demo, request, eventId, key, 'report', report,
    (client, guestId) => addSafetyReport(client, eventId, guestId, report));
}

export function guestPostActivity(demo: CheckInContext, request: Request, eventId: string) {
  const raw = requestCredential(request);
  return transaction(demo.database, async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const event = await loadEvent(client, eventId);
    const now = await databaseNow(client);
    const attendance = activeAttendance(event, await findCredential(client, eventId, raw), now);
    if (!attendance) notFound();
    return completedActivities(client, eventId, attendance.id);
  });
}

export function changeGuestReconnection(demo: CheckInContext, request: Request, eventId: string,
  offerId: string, peerId: string, key: string,
) {
  const { chosen } = fields(request.body, ['chosen']);
  if (typeof chosen !== 'boolean') invalid('Choose whether to reconnect.');
  return changeGuestSafety(demo, request, eventId, key, 'reconnect', { offerId, peerId, chosen },
    async (client, guestId) => {
      const activity = requireCompletedActivity(await completedActivities(client, eventId, guestId), offerId);
      if (!activity.peers.some(({ id }) => id === peerId)) notFound();
      await saveReconnection(client, eventId, guestId, peerId, chosen);
      return { saved: true };
    });
}

export function submitGuestFeedback(demo: CheckInContext, request: Request, eventId: string, offerId: string, key: string) {
  const { wouldRepeat } = fields(request.body, ['wouldRepeat']);
  if (typeof wouldRepeat !== 'boolean') invalid('Choose Yes or No.');
  return changeGuestSafety(demo, request, eventId, key, 'feedback', { offerId, wouldRepeat },
    async (client, guestId) => {
      requireCompletedActivity(await completedActivities(client, eventId, guestId), offerId);
      await saveFeedback(client, eventId, offerId, guestId, wouldRepeat);
      return { saved: true };
    });
}
