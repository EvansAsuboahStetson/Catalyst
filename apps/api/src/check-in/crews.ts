import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { checkInOpen, type EventRow } from './events.js';
import { conflict, digest, fields, integer, invalid, notFound, proof, uuid, type CheckInContext, type Database } from './http.js';

const capacity = 4;
export type CrewAction = 'create' | 'join' | 'consent' | 'leave';

type CrewChange =
  | { action: 'create' }
  | { action: 'join'; code: string }
  | { action: 'leave'; membershipId: string }
  | { action: 'consent'; membershipId: string; membershipRevision: number; consentRevision: number; consented: boolean };

export function parseCrewChange(action: CrewAction, body: unknown): CrewChange {
  if (action === 'create') {
    fields(body, []);
    return { action };
  }
  if (action === 'join') {
    const { code } = fields(body, ['code']);
    if (typeof code !== 'string' || code.length > 32) invalid('Enter a valid crew code.');
    const normalized = code.trim().toUpperCase();
    if (!/^[A-F0-9]{20}$/.test(normalized)) invalid('Enter a 20-character crew code.');
    return { action, code: normalized };
  }
  const input = fields(body, action === 'leave' ? ['membershipId'] : ['membershipId', 'membershipRevision', 'consentRevision', 'consented']);
  if (!uuid(input.membershipId)) invalid('Choose your current crew membership.');
  if (action === 'leave') return { action, membershipId: input.membershipId };
  if (typeof input.consented !== 'boolean') invalid('Choose whether to consent to crew activities.');
  const membershipRevision = integer(input.membershipRevision, 'Crew membership revision', 1, 2_147_483_647);
  const consentRevision = integer(input.consentRevision, 'Crew consent revision', 0, 2_147_483_647);
  return { action, membershipId: input.membershipId, membershipRevision, consentRevision, consented: input.consented };
}

function crewCode(context: CheckInContext, eventId: string, crewId: string) {
  return proof(context, 'crew-code', eventId, crewId).slice(0, 20).toUpperCase();
}

export function crewVisible(event: EventRow, now: Date) {
  return (event.state === 'LIVE' || event.state === 'PAUSED') && now < event.ends_at;
}

export async function crewView(context: CheckInContext, database: Database, event: EventRow, attendanceId: string, now: Date) {
  if (!crewVisible(event, now)) return null;
  const { rows: [crew] } = await database.query<{
    id: string; version: number; membership_id: string; membership_revision: number; consent_revision: number;
    consented: boolean; member_count: number; available_until: Date | null;
  }>(
    `SELECT c.id, c.version, c.membership_revision, own.id AS membership_id, own.consented, own.consent_revision,
       members.member_count, members.available_until
     FROM foundation_app.crew_member own
     JOIN foundation_app.crew c ON (c.event_id, c.id) = (own.event_id, own.crew_id)
     CROSS JOIN LATERAL (
       SELECT count(*)::integer AS member_count,
         CASE WHEN bool_and(m.consented AND a.state = 'CHECKED_IN' AND s.revoked_at IS NULL
           AND s.expires_at > $3 AND a.window_state = 'OPEN' AND a.window_expires_at > $3)
         THEN min(least(a.window_expires_at, s.expires_at)) END AS available_until
       FROM foundation_app.crew_member m
       JOIN foundation_app.attendance a ON (a.event_id, a.id) = (m.event_id, m.attendance_id)
       JOIN foundation_app.guest_session s ON (s.event_id, s.id) = (a.event_id, a.guest_session_id)
       WHERE (m.event_id, m.crew_id) = (c.event_id, c.id)
     ) members
     WHERE (own.event_id, own.attendance_id) = ($1, $2)`,
    [event.id, attendanceId, now],
  );
  if (!crew) return null;
  const availableUntil = checkInOpen(event, now) && crew.available_until
    ? new Date(Math.min(crew.available_until.getTime(), event.ends_at.getTime())).toISOString() : null;
  return {
    id: crew.id, code: crewCode(context, event.id, crew.id), memberCount: crew.member_count, capacity,
    version: crew.version, membershipId: crew.membership_id, membershipRevision: crew.membership_revision,
    consentRevision: crew.consent_revision,
    consented: crew.consented, available: availableUntil !== null, availableUntil,
  };
}

export async function invalidateCrew(client: PoolClient, eventId: string, attendanceId: string, membershipChanged = false) {
  await client.query(
    `UPDATE foundation_app.crew c SET version = c.version + 1, membership_revision = c.membership_revision + $3
     FROM foundation_app.crew_member m
     WHERE (m.event_id, m.attendance_id) = ($1, $2) AND (c.event_id, c.id) = (m.event_id, m.crew_id)`,
    [eventId, attendanceId, membershipChanged ? 1 : 0],
  );
}

export async function removeCrewMember(client: PoolClient, eventId: string, attendanceId: string) {
  await invalidateCrew(client, eventId, attendanceId, true);
  const { rows: [removed] } = await client.query<{ crew_id: string }>(
    'DELETE FROM foundation_app.crew_member WHERE (event_id, attendance_id) = ($1, $2) RETURNING crew_id',
    [eventId, attendanceId],
  );
  if (removed) await client.query(
    `DELETE FROM foundation_app.crew c WHERE (c.event_id, c.id) = ($1, $2)
     AND NOT EXISTS (SELECT 1 FROM foundation_app.crew_member m WHERE (m.event_id, m.crew_id) = (c.event_id, c.id))`,
    [eventId, removed.crew_id],
  );
}

export async function applyCrewChange(
  context: CheckInContext, client: PoolClient, event: EventRow, attendanceId: string, now: Date, change: CrewChange,
) {
  const eventId = event.id;
  const { rows: [member] } = await client.query<{
    id: string; membership_revision: number; consented: boolean; consent_revision: number;
  }>(
    `SELECT m.id, c.membership_revision, m.consented, m.consent_revision FROM foundation_app.crew_member m
     JOIN foundation_app.crew c ON (c.event_id, c.id) = (m.event_id, m.crew_id)
     WHERE (m.event_id, m.attendance_id) = ($1, $2)`, [eventId, attendanceId],
  );
  const addsParticipation = change.action === 'create' || change.action === 'join' ||
    (change.action === 'consent' && change.consented);
  if (!crewVisible(event, now) || (addsParticipation && !checkInOpen(event, now))) {
    conflict('CREW_UNAVAILABLE', 'This crew action is unavailable while the event is closed or paused.');
  }
  if (change.action === 'leave' || change.action === 'consent') {
    if (!member || member.id !== change.membershipId) conflict('STALE_REVISION', 'Refresh to see your current crew.');
    if (change.action === 'leave') {
      await removeCrewMember(client, eventId, attendanceId);
      return;
    }
    if (change.consented && change.membershipRevision !== member.membership_revision) {
      conflict('STALE_REVISION', 'The crew changed. Review the current crew before giving consent.');
    }
    if (change.consented && change.consentRevision !== member.consent_revision) {
      conflict('STALE_REVISION', 'Your consent changed. Review your current choice before giving consent.');
    }
    // A fresh withdrawal supersedes an outstanding grant even if consent is already off.
    if (!change.consented || !member.consented) {
      await client.query(`UPDATE foundation_app.crew_member SET consented = $3, consent_revision = consent_revision + 1
        WHERE (event_id, attendance_id) = ($1, $2)`,
        [eventId, attendanceId, change.consented]);
    }
    if (member.consented !== change.consented) await invalidateCrew(client, eventId, attendanceId);
    return;
  }
  if (member) conflict('ALREADY_IN_CREW', 'Leave your current crew before joining another.');
  let crewId: string;
  let slot = 1;
  if (change.action === 'create') {
    crewId = randomUUID();
    await client.query('INSERT INTO foundation_app.crew (event_id, id, code_digest) VALUES ($1, $2, $3)',
      [eventId, crewId, digest(crewCode(context, eventId, crewId))]);
  } else {
    const { rows: [crew] } = await client.query<{ id: string; free_slot: number | null }>(
      `SELECT c.id, (
         SELECT min(slot) FROM generate_series(1, $3) AS slots(slot)
         WHERE NOT EXISTS (SELECT 1 FROM foundation_app.crew_member m
           WHERE (m.event_id, m.crew_id, m.slot) = (c.event_id, c.id, slots.slot))
       ) AS free_slot
       FROM foundation_app.crew c WHERE (c.event_id, c.code_digest) = ($1, $2)
       AND EXISTS (SELECT 1 FROM foundation_app.crew_member m WHERE (m.event_id, m.crew_id) = (c.event_id, c.id))`,
      [eventId, digest(change.code), capacity],
    );
    if (!crew) notFound();
    if (crew.free_slot === null) conflict('CREW_FULL', 'This crew already has four members.');
    crewId = crew.id;
    slot = crew.free_slot;
  }
  await client.query('INSERT INTO foundation_app.crew_member (id, event_id, attendance_id, crew_id, slot) VALUES ($1, $2, $3, $4, $5)',
    [randomUUID(), eventId, attendanceId, crewId, slot]);
  if (change.action === 'join') await invalidateCrew(client, eventId, attendanceId, true);
}
