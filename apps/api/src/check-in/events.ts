import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { supportsAutomaticMatching } from '../../../../packages/contracts/src/matching-activities.js';
import { transaction } from '../../../../packages/database/src/transaction.js';
import { fitsActivity } from '../../../../packages/contracts/src/activity-eligibility.js';
import {
  conflict, databaseNow, fields, integer, invalid, label, lockScope, notFound, proof, recordMutation, replay, uuid,
  type Database, type CheckInContext, type Input,
} from './http.js';
import { audit, eventPermissions, membershipRole, type EventOperation, type Organizer } from './identity.js';
import { loadMatchingZones } from './matching-eligibility.js';
import { matchingInterval } from './matching-timing.js';
import { cancelActivityOffer, reconcileEventOffers } from './matching-responses.js';

export type EventState = 'DRAFT' | 'PUBLISHED' | 'LIVE' | 'PAUSED' | 'ENDED' | 'CANCELLED';
export type EventRow = {
  id: string;
  organization_id: string;
  title: string;
  category: string;
  time_zone: string;
  starts_at: Date;
  ends_at: Date;
  capacity: number;
  checked_in_count: number;
  state: EventState;
  revision: number;
  terminal_at: Date | null;
};
type Zone = { name: string; directions: string; accessibility: string; capacity: number; approved: boolean };
type Draft = {
  title: string; category: string; timeZone: string; startsAt: string; endsAt: string; capacity: number;
  zone: Zone | null; activityEnabled: boolean; useMeetingPoint?: boolean; meetingPointSeatingConfirmed?: boolean;
};
export type InvitationSummary = { id: string; expiresAt: string; hasEntryCode: boolean };
type EventView = Draft & ReturnType<typeof summary> & {
  activityZones: ActivityZone[]; activities: ActivityOption[];
  invitation: InvitationSummary | null; permissions: EventOperation[]; serverNow: string;
  readiness?: ReturnType<typeof publishReadiness> & { matchingReady: boolean; matchingIssue: string | null; matchingNeedsMeetingPoint: boolean };
};

type ActivityZone = Zone & { id: string; closed: boolean; startsAt: Date; endsAt: Date; resources: string[]; accessibleRouteConfirmed: boolean; wholeEvent: boolean; meetingPoint: boolean; travelTime: string | null; stepFree: string | null };
type ActivityOption = {
  code: string; version: number; name: string; durationMinutes: number; groupMin: number; groupMax: number;
  accessibility: string; requiredResources: string[]; enabled: boolean; suspended: boolean;
};

const draftFields = ['title', 'category', 'timeZone', 'startsAt', 'endsAt', 'capacity', 'zone', 'activityEnabled', 'useMeetingPoint', 'meetingPointSeatingConfirmed'];

export function explicitInstant(value: unknown, name: string): string {
  if (typeof value !== 'string') invalid(name + ' must include a time zone offset.');
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d)(?::(\d\d)(?:\.(\d{1,3}))?)?(Z|[+-]\d\d:\d\d)$/.exec(value);
  if (!match || value.startsWith('0000')) invalid(name + ' must include a valid date, time and offset.');
  const wall = match[1] + ':' + (match[2] ?? '00') + '.' + (match[3] ?? '').padEnd(3, '0');
  const calendar = new Date(wall + 'Z');
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime()) || !Number.isFinite(calendar.getTime())
      || calendar.toISOString() !== wall + 'Z' || !/^\d{4}-/.test(instant.toISOString())
      || instant.toISOString().startsWith('0000')) {
    invalid(name + ' is not a valid date and time.');
  }
  return instant.toISOString();
}

function validateZone(value: unknown): Zone | null {
  if (value === null) return null;
  const zone = fields(value, ['name', 'directions', 'accessibility', 'capacity', 'approved']);
  if (typeof zone.approved !== 'boolean') invalid('Choose whether to approve the public meeting point.');
  return {
    name: label(zone.name, 'Meeting point name', 120),
    directions: label(zone.directions, 'Meeting point directions', 300),
    accessibility: label(zone.accessibility, 'Accessibility information', 300),
    capacity: integer(zone.capacity, 'Meeting point capacity', 1, 200),
    approved: zone.approved,
  };
}

function draftSettings(value: Input, previous?: Draft): Draft {
  const input = { ...previous, ...value };
  const timeZone = label(input.timeZone, 'IANA time zone', 100);
  if (!/^[a-zA-Z][a-zA-Z0-9_+-]*(?:\/[a-zA-Z0-9_+-]+)*$/.test(timeZone)) invalid('Enter an IANA time zone.');
  try {
    new Intl.DateTimeFormat('en', { timeZone });
  } catch {
    invalid('Enter an IANA time zone.');
  }
  const startsAt = explicitInstant(input.startsAt, 'Start time');
  const endsAt = explicitInstant(input.endsAt, 'End time');
  if (endsAt <= startsAt) invalid('End time must be later than start time.');
  const activityEnabled = input.activityEnabled ?? false;
  if (typeof activityEnabled !== 'boolean') invalid('Choose whether to enable the conversation starter.');
  const zone = validateZone(input.zone ?? null);
  const useMeetingPoint = input.useMeetingPoint;
  if (useMeetingPoint !== undefined && typeof useMeetingPoint !== 'boolean') invalid('Choose whether to use check-in for activities.');
  if (useMeetingPoint && !zone?.approved) invalid('Save an approved meeting point before using it for activities.');
  if (useMeetingPoint && input.meetingPointSeatingConfirmed !== true) {
    invalid('Confirm accessible seating and room for two at the meeting point.');
  }
  return {
    title: label(input.title, 'Event title', 120),
    category: label(input.category, 'Category', 80),
    timeZone, startsAt, endsAt,
    capacity: integer(input.capacity, 'Event capacity', 1, 200),
    zone, useMeetingPoint,
    activityEnabled,
  };
}

export function revision(value: unknown): number {
  return integer(value, 'Expected revision', 1, 2147483647);
}

export function checkInOpen(event: Pick<EventRow, 'state' | 'starts_at' | 'ends_at'>, now: Date): boolean {
  return event.state === 'LIVE' && now >= event.starts_at && now < event.ends_at;
}

export function guestSummary(event: EventRow) {
  return {
    id: event.id, title: event.title, category: event.category, timeZone: event.time_zone,
    startsAt: event.starts_at.toISOString(), endsAt: event.ends_at.toISOString(), state: event.state,
  };
}

function summary(event: EventRow) {
  return {
    ...guestSummary(event), organizationId: event.organization_id, revision: event.revision,
    capacity: event.capacity, checkedInCount: event.checked_in_count,
  };
}

export async function loadEvent(database: Database, id: string, lock = false): Promise<EventRow> {
  const { rows: [event] } = await database.query<EventRow>(
    'SELECT * FROM foundation_app.event WHERE id = $1' + (lock ? ' FOR UPDATE' : ''), [id],
  );
  if (!event) notFound();
  return event;
}

async function setup(database: Database, id: string) {
  const { rows: [zone] } = await database.query<Zone>(
    'SELECT name, directions, accessibility, capacity, approved FROM foundation_app.zone WHERE event_id = $1', [id],
  );
  const { rows: [activity] } = await database.query<{ enabled: boolean }>(
    `SELECT a.enabled AND NOT a.suspended AS enabled FROM foundation_app.event_activity a
       WHERE a.event_id = $1 AND a.template_code = 'conversation-starter' AND a.template_version = 1`, [id],
  );
  return { zone: zone ?? null, activity };
}

async function activitySetup(database: Database, id: string) {
  const { rows: activityZones } = await database.query<ActivityZone>(
    `SELECT id, name, directions, accessibility, capacity, approved, closed, resources,
       accessible_route_confirmed AS "accessibleRouteConfirmed", whole_event AS "wholeEvent", meeting_point AS "meetingPoint",
       travel_time AS "travelTime", step_free AS "stepFree",
       starts_at AS "startsAt", ends_at AS "endsAt" FROM foundation_app.activity_zone
       WHERE event_id = $1 ORDER BY name, id`, [id],
  );
  const { rows: activities } = await database.query<ActivityOption>(
    `SELECT t.code, t.version, t.name, t.accessibility, t.duration_minutes AS "durationMinutes",
       t.group_min AS "groupMin", t.group_max AS "groupMax", t.required_resources AS "requiredResources",
       COALESCE(a.enabled, false) AS enabled, COALESCE(a.suspended, false) AS suspended
       FROM foundation_app.activity_template t LEFT JOIN (
         SELECT template_code, template_version, enabled, suspended
           FROM foundation_app.event_activity WHERE event_id = $1
         UNION ALL
         SELECT template_code, template_version, enabled, suspended
           FROM foundation_app.event_activity_selection WHERE event_id = $1
       ) a ON (a.template_code, a.template_version) = (t.code, t.version)
       ORDER BY t.name, t.version`, [id],
  );
  return { activityZones, activities };
}

function publishReadiness(event: EventRow, zone: Zone | null, { activityZones, activities }: Awaited<ReturnType<typeof activitySetup>>) {
  const schedule = { startsAt: event.starts_at, endsAt: event.ends_at };
  const enabled = activities.filter((activity) => activity.enabled && !activity.suspended);
  // The public meeting point can host the Conversation starter for publishing purposes.
  const meetingPoint = zone && { ...zone, ...schedule, meetingPoint: true, closed: false, resources: new Array<string>() };
  const places = meetingPoint ? [meetingPoint, ...activityZones] : activityZones;
  const fits = enabled.some((activity) => places.some((place) => fitsActivity({ ...schedule, capacity: event.capacity }, place, activity)));
  const activity = enabled.reduce<ActivityOption | undefined>((smallest, candidate) =>
    !smallest || candidate.groupMin < smallest.groupMin ? candidate : smallest, undefined);
  const approvedPlaces = places.filter((place) => place.approved && !place.closed);
  const undersizedAreas = approvedPlaces.filter((place) => place.capacity < (activity?.groupMin ?? 0));
  const eventTooSmall = !!activity && event.capacity < activity.groupMin;
  const blockedByCapacity = !!activity && (eventTooSmall
    || (approvedPlaces.length > 0 && undersizedAreas.length === approvedPlaces.length));
  let areaError: string | null = null;
  if (!fits && activity) {
    if (blockedByCapacity) {
      const capacities = new Map(undersizedAreas.map((place) => [place.name, place.capacity]));
      const limits = [...capacities].map(([name, capacity]) => `${name} has ${capacity} ${capacity === 1 ? 'space' : 'spaces'}.`);
      if (eventTooSmall) limits.push(`The event allows ${event.capacity} ${event.capacity === 1 ? 'guest' : 'guests'}.`);
      areaError = [`${activity.name} needs room for ${activity.groupMin}.`, ...limits].join(' ');
    } else {
      const area = approvedPlaces.find((place) => place.capacity >= activity.groupMin);
      if (!area) {
        areaError = `Approve an area that can host ${activity.name}.`;
      } else {
        const overlap = Math.min(+event.ends_at, +area.endsAt) - Math.max(+event.starts_at, +area.startsAt);
        const missing = activity.requiredResources.filter((resource) => !area.resources.includes(resource));
        const issues: string[] = [];
        if (overlap < activity.durationMinutes * 60_000) {
          issues.push(`${activity.name} needs ${activity.durationMinutes} minutes during the event at ${area.name}.`);
        }
        if (missing.length) issues.push(`${activity.name} needs ${missing.join(', ')} at ${area.name}.`);
        areaError = issues.join(' ') || `Review the setup for ${activity.name} at ${area.name}.`;
      }
    }
  }
  const linkedCapacityTooSmall = undersizedAreas.some((place) => place.meetingPoint);
  return {
    meetingPointError: zone?.approved ? null : 'Approve a public meeting point before publishing.',
    activityError: enabled.length ? null : 'Enable an activity before publishing.',
    areaError,
    areaNeedsDraftEdit: !!areaError && blockedByCapacity && (eventTooSmall || linkedCapacityTooSmall),
    areaNeedsAreaEdit: !!areaError && (!blockedByCapacity || undersizedAreas.some((place) => !place.meetingPoint)),
  };
}

async function eventView(database: Database, event: EventRow, permissions: EventOperation[]): Promise<EventView> {
  const { zone, activity } = await setup(database, event.id);
  const { rows: [current] } = await database.query<{ id: string; expires_at: Date; has_code: boolean }>(
    `SELECT id, expires_at, entry_code_digest IS NOT NULL AS has_code FROM foundation_app.join_invitation
     WHERE event_id = $1 AND revoked_at IS NULL AND expires_at > clock_timestamp()`, [event.id],
  );
  const configured = await activitySetup(database, event.id);
  const now = await databaseNow(database);
  let readiness: EventView['readiness'];
  if (event.state === 'DRAFT') {
    const start = new Date(Math.max(+event.starts_at, +now));
    const canCheckInTwo = zone?.approved && Math.min(zone.capacity, event.capacity) >= 2;
    const templates = configured.activities.filter((template) => template.enabled && !template.suspended &&
      template.groupMin <= 2 && template.groupMax >= 2 && supportsAutomaticMatching(template));
    const openAreas = configured.activityZones.filter((area) => area.approved && !area.closed);
    const matchingZones = canCheckInTwo ? await Promise.all(templates.map(async (template) => {
      const interval = matchingInterval(start, template.durationMinutes, [event.ends_at]);
      return interval ? loadMatchingZones(database, event.id, start, interval.endsAt, template, { eventEnd: event.ends_at }) : [];
    })) : [];
    const matchingReady = matchingZones.some((zones) => zones.length > 0);
    const matchingIssue = matchingReady ? null
      : !canCheckInTwo ? 'Approve a check-in spot with room for two.'
      : templates.length === 0 ? 'Enable Conversation starter or Table trivia in Activity settings.'
      : openAreas.length === 0 ? 'Use the check-in spot for activities or add an activity area.'
      : !openAreas.some((area) => area.accessibleRouteConfirmed) ? 'Confirm a step-free route within three minutes for an activity area.'
      : templates.every((template) => !openAreas.some((area) => template.requiredResources.every((resource) => area.resources.includes(resource))))
        ? 'Add an activity area with the required resources. Table trivia needs a table.'
        : 'An eligible area needs two spaces and enough time left for the offer and activity.';
    readiness = { ...publishReadiness(event, zone, configured), matchingReady, matchingIssue, matchingNeedsMeetingPoint: !canCheckInTwo };
  }
  return {
    ...summary(event), ...configured, readiness, zone, activityEnabled: activity?.enabled ?? false, permissions,
    invitation: current ? { id: current.id, expiresAt: current.expires_at.toISOString(), hasEntryCode: current.has_code } : null,
    serverNow: now.toISOString(),
  };
}

export async function listEvents(database: Database, userId: string, organizationId: string) {
  const role = await membershipRole(database, userId, organizationId);
  const { rows } = await database.query<EventRow>(
    `SELECT e.* FROM foundation_app.event e WHERE e.organization_id = $1
       AND ($2 = 'owner' OR EXISTS (
         SELECT 1 FROM foundation_app.event_staff_assignment s
           WHERE s.event_id = e.id AND s.user_id = $3 AND s.revoked_at IS NULL AND cardinality(s.operations) > 0
       )) ORDER BY e.starts_at DESC, e.id`, [organizationId, role, userId],
  );
  const serverNow = (await databaseNow(database)).toISOString();
  return rows.map((row) => ({ ...summary(row), serverNow }));
}

export async function getEvent(database: Database, userId: string, id: string) {
  const permissions = await eventPermissions(database, userId, id);
  if (!permissions.includes('read')) notFound();
  return eventView(database, await loadEvent(database, id), permissions);
}

async function saveSetup(client: PoolClient, id: string, draft: Draft) {
  const zone = draft.zone;
  if (zone) {
    await client.query(
      `INSERT INTO foundation_app.zone (event_id, name, directions, accessibility, capacity, approved)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (event_id) DO UPDATE SET name = EXCLUDED.name, directions = EXCLUDED.directions,
       accessibility = EXCLUDED.accessibility, capacity = EXCLUDED.capacity, approved = EXCLUDED.approved`,
      [id, zone.name, zone.directions, zone.accessibility, zone.capacity, zone.approved],
    );
  } else {
    await client.query('DELETE FROM foundation_app.zone WHERE event_id = $1', [id]);
  }
  // Only a confirmed opt-in creates or reopens the linked area. Its open state records that choice.
  if (zone?.approved && draft.useMeetingPoint !== false) {
    if (draft.useMeetingPoint) {
      await client.query(
        `INSERT INTO foundation_app.activity_zone
         (id, event_id, name, directions, accessibility, capacity, approved, starts_at, ends_at,
          whole_event, meeting_point, accessible_route_confirmed)
         VALUES ($1,$2,$3,$4,$5,$6,true,$7,$8,true,true,true)
         ON CONFLICT (event_id) WHERE meeting_point DO UPDATE
         SET name = EXCLUDED.name, directions = EXCLUDED.directions, accessibility = EXCLUDED.accessibility,
             capacity = EXCLUDED.capacity, starts_at = EXCLUDED.starts_at, ends_at = EXCLUDED.ends_at, closed = false`,
        [randomUUID(), id, zone.name, zone.directions, zone.accessibility, Math.min(zone.capacity, draft.capacity), draft.startsAt, draft.endsAt],
      );
    } else {
      await client.query(
        `UPDATE foundation_app.activity_zone SET name = $2, directions = $3, accessibility = $4, capacity = $5
         WHERE event_id = $1 AND meeting_point AND NOT closed`,
        [id, zone.name, zone.directions, zone.accessibility, Math.min(zone.capacity, draft.capacity)],
      );
    }
  } else {
    await client.query('UPDATE foundation_app.activity_zone SET closed = true WHERE event_id = $1 AND meeting_point AND NOT closed', [id]);
  }
  await client.query(
    `INSERT INTO foundation_app.event_activity (event_id, template_code, template_version, enabled)
     VALUES ($1, 'conversation-starter', 1, $2)
     ON CONFLICT (event_id) DO UPDATE SET enabled = EXCLUDED.enabled WHERE NOT event_activity.suspended`, [id, draft.activityEnabled],
  );
}

export async function createEvent(demo: CheckInContext, actor: Organizer, body: unknown, key: string) {
  const { organizationId, ...input } = fields(body, ['organizationId', ...draftFields]);
  if (!uuid(organizationId)) invalid('Choose an organization.');
  const draft = draftSettings(input);
  const scope = 'user:' + actor.id + ':organization:' + organizationId + ':create-event';
  const fingerprint = proof(demo, 'mutation', draft);
  return transaction(demo.database, async (client) => {
    if (await membershipRole(client, actor.id, organizationId) !== 'owner') notFound();
    await lockScope(client, scope);
    const previous = await replay<EventView>(client, scope, key, fingerprint);
    if (previous) return previous;
    const id = randomUUID();
    await client.query(
      `INSERT INTO foundation_app.event (id, organization_id, title, category, time_zone, starts_at, ends_at, capacity)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, organizationId, draft.title, draft.category, draft.timeZone, draft.startsAt, draft.endsAt, draft.capacity],
    );
    await saveSetup(client, id, draft);
    await audit(client, actor.id, organizationId, id, 'event.created');
    const result = await getEvent(client, actor.id, id);
    await recordMutation(client, scope, key, fingerprint, result);
    return result;
  });
}

type EventChange = {
  operation: EventOperation; action: string; auditAction?: string; expectedRevision: number; key: string; values: unknown;
};
type EventChangeEffect = { link?: string; revokedInvitation?: InvitationSummary };

// A protected transition and a guest join use the same row lock. Replays are checked
// before the revision so a lost response can be recovered after a later transition.
export async function changeEvent(
  demo: CheckInContext, actor: Organizer, id: string, change: EventChange,
  mutate: (client: PoolClient, event: EventRow, now: Date) => Promise<EventChangeEffect | void>,
) {
  const scope = 'user:' + actor.id + ':event:' + id + ':' + change.action;
  const fingerprint = proof(demo, 'mutation', change.expectedRevision, change.values);
  return transaction(demo.database, async (client) => {
    const event = await loadEvent(client, id, true);
    const permissions = await eventPermissions(client, actor.id, id);
    if (!permissions.includes(change.operation)) notFound();
    const previous = await replay<EventView & EventChangeEffect>(client, scope, change.key, fingerprint);
    if (previous) return previous;
    if (event.revision !== change.expectedRevision) {
      conflict('STALE_REVISION', 'The event changed. Refresh it and try again.');
    }
    const now = await databaseNow(client);
    const effect = await mutate(client, event, now);
    await reconcileEventOffers(client, id, now);
    await client.query('UPDATE foundation_app.event SET revision = revision + 1 WHERE id = $1', [id]);
    await audit(client, actor.id, event.organization_id, id, change.auditAction ?? change.action);
    const view = await eventView(client, await loadEvent(client, id), permissions);
    const result = effect?.revokedInvitation ? { ...view, revokedInvitation: effect.revokedInvitation } : view;
    await recordMutation(client, scope, change.key, fingerprint, result);
    return effect?.link ? { ...result, link: effect.link } : result;
  });
}

function requireDraft(event: EventRow): void {
  if (event.state !== 'DRAFT') conflict('INVALID_TRANSITION', 'Only a draft can be edited or published.');
}

export function editEvent(demo: CheckInContext, actor: Organizer, id: string, body: unknown, key: string) {
  const { expectedRevision, ...input } = fields(body, ['expectedRevision', ...draftFields]);
  const values = Object.fromEntries(draftFields.filter((field) => Object.hasOwn(input, field)).map((field) => [field, input[field]]));
  return changeEvent(demo, actor, id, {
    operation: 'edit', action: 'event.edited', expectedRevision: revision(expectedRevision), key, values,
  }, async (client, event) => {
    requireDraft(event);
    const { zone, activity } = await setup(client, id);
    const draft = draftSettings(input, { ...summary(event), zone, activityEnabled: activity?.enabled ?? false });
    await client.query(
      `UPDATE foundation_app.event SET title = $2, category = $3, time_zone = $4, starts_at = $5,
       ends_at = $6, capacity = $7 WHERE id = $1`,
      [id, draft.title, draft.category, draft.timeZone, draft.startsAt, draft.endsAt, draft.capacity],
    );
    const shiftMilliseconds = Date.parse(draft.startsAt) - event.starts_at.getTime();
    const endShiftMilliseconds = Date.parse(draft.endsAt) - event.ends_at.getTime();
    if (shiftMilliseconds !== 0 || endShiftMilliseconds !== 0) {
      await client.query(
        'UPDATE foundation_app.activity_zone SET starts_at = $2, ends_at = $3 WHERE event_id = $1 AND whole_event AND NOT closed',
        [id, draft.startsAt, draft.endsAt],
      );
    }
    if (shiftMilliseconds !== 0 && shiftMilliseconds === endShiftMilliseconds) {
      await client.query(
        `UPDATE foundation_app.activity_zone
         SET starts_at = starts_at + ($2::double precision * interval '1 millisecond'),
             ends_at = ends_at + ($2::double precision * interval '1 millisecond')
         WHERE event_id = $1 AND NOT closed AND NOT whole_event`,
        [id, shiftMilliseconds],
      );
    }
    const { rowCount } = await client.query(
      'SELECT 1 FROM foundation_app.activity_zone WHERE event_id = $1 AND NOT closed AND (starts_at < $2 OR ends_at > $3) LIMIT 1',
      [id, draft.startsAt, draft.endsAt],
    );
    if (rowCount) invalid('Adjust zone operating hours before changing the event schedule.');
    await saveSetup(client, id, draft);
  });
}

export function publishEvent(demo: CheckInContext, actor: Organizer, id: string, body: unknown, key: string) {
  const { expectedRevision } = fields(body, ['expectedRevision']);
  return changeEvent(demo, actor, id, {
    operation: 'edit', action: 'event.published', expectedRevision: revision(expectedRevision), key, values: null,
  }, async (client, event) => {
    requireDraft(event);
    const { zone } = await setup(client, id);
    const { meetingPointError, activityError, areaError } = publishReadiness(event, zone, await activitySetup(client, id));
    if (meetingPointError) invalid(meetingPointError);
    if (activityError) invalid(activityError);
    if (areaError) invalid(areaError);
    await client.query("UPDATE foundation_app.event SET state = 'PUBLISHED' WHERE id = $1", [id]);
  });
}

export function saveActivityZone(demo: CheckInContext, actor: Organizer, id: string, body: unknown, key: string) {
  const { expectedRevision, zoneId, ...input } = fields(body, [
    'expectedRevision', 'zoneId', 'name', 'directions', 'accessibility', 'capacity', 'approved', 'startsAt', 'endsAt', 'resources', 'accessibleRouteConfirmed', 'wholeEvent', 'travelTime', 'stepFree',
  ]);
  if (zoneId !== undefined && !uuid(zoneId)) invalid('Choose a valid zone.');
  const { startsAt: start, endsAt: end, resources: tags, accessibleRouteConfirmed, wholeEvent, travelTime, stepFree, ...zoneInput } = input;
  if (accessibleRouteConfirmed !== undefined && typeof accessibleRouteConfirmed !== 'boolean') {
    invalid('Confirm whether the zone has an accessible route.');
  }
  const hasRouteAnswers = travelTime !== undefined || stepFree !== undefined;
  const travelTimes = ['same-space', 'one-minute', 'three-minutes', 'longer', 'unknown'];
  if (hasRouteAnswers && (typeof travelTime !== 'string' || !travelTimes.includes(travelTime)
      || typeof stepFree !== 'string' || !['yes', 'no', 'unknown'].includes(stepFree))) {
    invalid('Choose the travel time and whether the route is step-free.');
  }
  const confirmedRoute = hasRouteAnswers
    ? stepFree === 'yes' && ['same-space', 'one-minute', 'three-minutes'].includes(String(travelTime))
    : accessibleRouteConfirmed;
  if (wholeEvent !== undefined && typeof wholeEvent !== 'boolean') invalid('Choose whether the area is open for the whole event.');
  const zone = validateZone(zoneInput);
  if (!zone) invalid('Enter the zone settings.');
  const startsAt = new Date(explicitInstant(start, 'Zone opening time'));
  const endsAt = new Date(explicitInstant(end, 'Zone closing time'));
  if (!Array.isArray(tags) || tags.length > 20 || tags.some((tag) =>
    typeof tag !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tag) || tag.length > 32)) {
    invalid('Enter up to 20 lowercase resource tags, using hyphens between words.');
  }
  const resources = [...new Set<string>(tags)].sort();
  return changeEvent(demo, actor, id, {
    operation: 'edit', action: 'event.activity-zone-saved', expectedRevision: revision(expectedRevision),
    key, values: { zoneId, zone, startsAt, endsAt, resources, accessibleRouteConfirmed, wholeEvent, travelTime, stepFree },
  }, async (client, event) => {
    requireDraft(event);
    const opening = wholeEvent ? event.starts_at : startsAt;
    const closing = wholeEvent ? event.ends_at : endsAt;
    if (opening < event.starts_at || closing > event.ends_at || opening >= closing) {
      invalid('Zone operating hours must fall within the event schedule.');
    }
    const values = [zoneId ?? randomUUID(), id, zone.name, zone.directions, zone.accessibility,
      zone.capacity, zone.approved, opening, closing, resources, confirmedRoute ?? null, wholeEvent ?? null, travelTime ?? null, stepFree ?? null];
    if (zoneId) {
      const updated = await client.query(
        `UPDATE foundation_app.activity_zone AS area SET name = $3, directions = $4, accessibility = $5,
         capacity = $6, approved = $7,
         starts_at = CASE WHEN COALESCE($12, area.whole_event) THEN event.starts_at ELSE $8 END,
         ends_at = CASE WHEN COALESCE($12, area.whole_event) THEN event.ends_at ELSE $9 END,
         resources = $10, accessible_route_confirmed = COALESCE($11, area.accessible_route_confirmed),
         whole_event = COALESCE($12, area.whole_event),
         travel_time = CASE WHEN $11::boolean IS NULL THEN area.travel_time ELSE $13 END,
         step_free = CASE WHEN $11::boolean IS NULL THEN area.step_free ELSE $14 END
         FROM foundation_app.event AS event
         WHERE area.id = $1 AND area.event_id = $2 AND event.id = area.event_id AND NOT area.closed AND NOT area.meeting_point`, values,
      );
      if (!updated.rowCount) notFound();
      return;
    }
    await client.query(
      `INSERT INTO foundation_app.activity_zone
       (id, event_id, name, directions, accessibility, capacity, approved, starts_at, ends_at, resources, accessible_route_confirmed, whole_event, travel_time, step_free)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11, false),COALESCE($12, false),$13,$14)`, values,
    );
  });
}

export function confirmActivityZoneRoute(demo: CheckInContext, actor: Organizer, id: string, zoneId: string, body: unknown, key: string) {
  const { expectedRevision } = fields(body, ['expectedRevision']);
  return changeEvent(demo, actor, id, {
    operation: 'edit', action: 'event.activity-zone-route-confirmed', expectedRevision: revision(expectedRevision), key, values: zoneId,
  }, async (client, event) => {
    if (event.state === 'ENDED' || event.state === 'CANCELLED') {
      conflict('INVALID_TRANSITION', 'This event has ended.');
    }
    const updated = await client.query(
      `UPDATE foundation_app.activity_zone SET accessible_route_confirmed = true, travel_time = 'three-minutes', step_free = 'yes'
       WHERE id = $1 AND event_id = $2 AND approved AND NOT closed`, [zoneId, id],
    );
    if (!updated.rowCount) notFound();
  });
}

export function closeActivityZone(demo: CheckInContext, actor: Organizer, id: string, zoneId: string, body: unknown, key: string) {
  const { expectedRevision } = fields(body, ['expectedRevision']);
  return changeEvent(demo, actor, id, {
    operation: 'operate', action: 'event.activity-zone-closed', expectedRevision: revision(expectedRevision), key, values: zoneId,
  }, async (client) => {
    const updated = await client.query(
      'UPDATE foundation_app.activity_zone SET closed = true WHERE id = $1 AND event_id = $2', [zoneId, id],
    );
    if (!updated.rowCount) notFound();
  });
}

export function setActivity(demo: CheckInContext, actor: Organizer, id: string, body: unknown, key: string) {
  const { expectedRevision, code, version, action } = fields(body, ['expectedRevision', 'code', 'version', 'action']);
  const template = label(code, 'Activity code', 80);
  const templateVersion = integer(version, 'Activity version', 1, 2147483647);
  if (action !== 'enable' && action !== 'disable' && action !== 'suspend' && action !== 'resume') invalid('Choose an activity action.');
  const operating = action === 'suspend' || action === 'resume';
  return changeEvent(demo, actor, id, {
    operation: operating ? 'operate' : 'edit', action: 'event.activity-' + action,
    expectedRevision: revision(expectedRevision), key, values: { template, templateVersion },
  }, async (client, event) => {
    const legacy = template === 'conversation-starter' && templateVersion === 1;
    const table = legacy ? 'event_activity' : 'event_activity_selection';
    if (operating) {
      if (event.state === 'ENDED' || event.state === 'CANCELLED') {
        conflict('INVALID_TRANSITION', 'This event has ended.');
      }
      const updated = await client.query(
        `UPDATE foundation_app.${table} SET suspended = $4
         WHERE event_id = $1 AND template_code = $2 AND template_version = $3
           AND enabled AND suspended <> $4`,
        [id, template, templateVersion, action === 'suspend'],
      );
      if (!updated.rowCount) conflict('INVALID_TRANSITION', 'Only enabled activities can be suspended or resumed.');
      return;
    }
    requireDraft(event);
    const conflictColumns = legacy ? 'event_id' : 'event_id, template_code, template_version';
    const updated = await client.query(
      `INSERT INTO foundation_app.${table} (event_id, template_code, template_version, enabled)
       SELECT $1, code, version, $4 FROM foundation_app.activity_template WHERE code = $2 AND version = $3
       ON CONFLICT (${conflictColumns}) DO UPDATE SET enabled = EXCLUDED.enabled WHERE NOT ${table}.suspended`,
      [id, template, templateVersion, action === 'enable'],
    );
    if (!updated.rowCount) invalid('Choose an activity from the curated library and resume it before changing its selection.');
  });
}

const transitions = {
  open_check_in: { from: ['PUBLISHED'], to: 'LIVE' },
  pause: { from: ['LIVE'], to: 'PAUSED' },
  resume: { from: ['PAUSED'], to: 'LIVE' },
  end: { from: ['LIVE', 'PAUSED'], to: 'ENDED' },
  cancel: { from: ['DRAFT', 'PUBLISHED', 'LIVE', 'PAUSED'], to: 'CANCELLED' },
} satisfies Record<string, { from: EventState[]; to: EventState }>;

export function transitionEvent(demo: CheckInContext, actor: Organizer, id: string, body: unknown, key: string) {
  const { expectedRevision, action } = fields(body, ['expectedRevision', 'action']);
  if (typeof action !== 'string' || !Object.hasOwn(transitions, action)) invalid('Choose an event action.');
  const transition: { from: EventState[]; to: EventState } = transitions[action as keyof typeof transitions];
  return changeEvent(demo, actor, id, {
    operation: 'operate', action: 'event.state', auditAction: 'event.state.' + action,
    expectedRevision: revision(expectedRevision), key, values: action,
  }, async (client, event, now) => {
    if (!transition.from.includes(event.state)) conflict('INVALID_TRANSITION', 'This action is unavailable in the current state.');
    if (transition.to === 'LIVE' && (now < event.starts_at || now >= event.ends_at)) {
      conflict('CHECK_IN_CLOSED', 'Check-in can open only during the scheduled event.');
    }
    const terminal = transition.to === 'ENDED' || transition.to === 'CANCELLED';
    await client.query('UPDATE foundation_app.event SET state = $2, terminal_at = $3 WHERE id = $1',
      [id, transition.to, terminal ? now : null]);
    if (terminal) {
      await client.query(
        `UPDATE foundation_app.attendance
         SET window_state = 'CLOSED', window_expires_at = NULL, window_remaining_ms = NULL,
             window_revision = window_revision + 1
         WHERE event_id = $1 AND window_state <> 'CLOSED'`, [id],
      );
    }
  });
}

export async function cancelActivity(demo: CheckInContext, actor: Organizer, id: string, offerId: string, body: unknown, key: string) {
  const { expectedRevision } = fields(body, ['expectedRevision']);
  const expected = integer(expectedRevision, 'Activity revision', 1, 2_147_483_647);
  const scope = 'user:' + actor.id + ':event:' + id + ':activity-cancel';
  const fingerprint = proof(demo, scope, offerId, expected);
  const result = await transaction(demo.database, async (client) => {
    const event = await loadEvent(client, id, true);
    if (!(await eventPermissions(client, actor.id, id)).includes('operate')) notFound();
    const previous = await replay<{ offer: NonNullable<Awaited<ReturnType<typeof cancelActivityOffer>>> }>(client, scope, key, fingerprint);
    if (previous) return previous;
    const offer = await cancelActivityOffer(client, id, offerId, expected, await databaseNow(client));
    if (!offer) return null;
    await audit(client, actor.id, event.organization_id, id, 'activity.cancelled');
    const response = { offer };
    await recordMutation(client, scope, key, fingerprint, response);
    return response;
  });
  if (!result) conflict('ACTIVITY_UNAVAILABLE', 'Refresh the activity to see its current status.');
  return result;
}
