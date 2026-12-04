import { supportsAutomaticMatching } from '../../../../packages/contracts/src/matching-activities.js';
import type { Database } from './http.js';

interface MatchingRoster {
  version: number;
  attendanceIds: [string, string];
}

export async function loadMatchingRoster(
  database: Database, eventId: string, crewId: string, now: Date, latestFinish: Date, allowPaused = false,
): Promise<MatchingRoster | null> {
  const roster = await findMatchingCrew(database, eventId, now, latestFinish, crewId, allowPaused);
  return roster && { version: roster.version, attendanceIds: roster.attendanceIds };
}

export async function findMatchingCrew(
  database: Database, eventId: string, now: Date, latestFinish: Date, crewId: string | null = null, allowPaused = false,
) {
  const [roster] = await matchingCrews(database, eventId, now, latestFinish, crewId, allowPaused, 1);
  return roster ?? null;
}

export async function matchingCrews(
  database: Database, eventId: string, now: Date, latestFinish: Date,
  crewId: string | null = null, allowPaused = false, limit: number | null = null,
) {
  const { rows } = await database.query<MatchingRoster & { id: string; availableUntil: Date }>(
    `SELECT c.id, c.version, array_agg(a.id ORDER BY m.slot) AS "attendanceIds",
       min(LEAST(a.window_expires_at, s.expires_at)) AS "availableUntil"
     FROM foundation_app.crew c
     JOIN foundation_app.event e ON e.id = c.event_id
     JOIN foundation_app.crew_member m ON (m.event_id, m.crew_id) = (c.event_id, c.id)
     JOIN foundation_app.attendance a ON (a.event_id, a.id) = (m.event_id, m.attendance_id)
     JOIN foundation_app.guest_session s ON (s.event_id, s.id) = (a.event_id, a.guest_session_id)
     WHERE c.event_id = $1 AND ($2::uuid IS NULL OR c.id = $2) AND c.locked
       AND (e.state = 'LIVE' OR ($5 AND e.state = 'PAUSED')) AND e.starts_at <= $3 AND e.ends_at > $3 AND e.ends_at >= $4
       AND NOT EXISTS (
         SELECT 1 FROM foundation_app.matching_block b
         JOIN foundation_app.crew_member blocker ON (blocker.event_id, blocker.attendance_id) = (b.event_id, b.blocker_id)
         JOIN foundation_app.crew_member blocked ON (blocked.event_id, blocked.attendance_id) = (b.event_id, b.blocked_id)
         WHERE b.event_id = c.event_id AND blocker.crew_id = c.id AND blocked.crew_id = c.id
       )
     AND ($2::uuid IS NOT NULL OR (
       NOT EXISTS (
         SELECT 1 FROM foundation_app.matching_offer o
         WHERE (o.event_id, o.crew_id) = (c.event_id, c.id)
           AND (o.retry_after > $3 OR ((o.state = 'CONFIRMED' OR o.confirmed_at IS NOT NULL) AND o.crew_version = c.version))
       ) AND NOT EXISTS (
         SELECT 1 FROM foundation_app.crew_member member
         JOIN foundation_app.matching_hold h ON (h.event_id, h.attendance_id) = (member.event_id, member.attendance_id)
         WHERE (member.event_id, member.crew_id) = (c.event_id, c.id)
       )
     ))
     GROUP BY c.id, c.version
     HAVING count(*) = 2 AND bool_and(
       m.consented AND a.state = 'CHECKED_IN' AND s.revoked_at IS NULL
       AND s.expires_at > $3 AND s.expires_at >= $4
       AND a.window_state = 'OPEN' AND a.window_expires_at IS NOT NULL
       AND a.window_expires_at > $3 AND a.window_expires_at >= $4
     ) ORDER BY c.id LIMIT $6`,
    [eventId, crewId, now, latestFinish, allowPaused, limit],
  );
  return rows;
}

export interface MatchingTemplate {
  code: string;
  version: number;
  durationMinutes: number;
}

const eventActivitySelections = `
  SELECT template_code, template_version, enabled, suspended
    FROM foundation_app.event_activity WHERE event_id = $1
  UNION ALL
  SELECT template_code, template_version, enabled, suspended
    FROM foundation_app.event_activity_selection WHERE event_id = $1`;

export async function loadMatchingTemplates(database: Database, eventId: string) {
  const { rows } = await database.query<MatchingTemplate>(
    `SELECT t.code, t.version, t.duration_minutes AS "durationMinutes"
     FROM (${eventActivitySelections}) a
     JOIN foundation_app.activity_template t ON (t.code, t.version) = (a.template_code, a.template_version)
     WHERE a.enabled AND NOT a.suspended AND t.group_min <= 2 AND t.group_max >= 2
     ORDER BY t.duration_minutes, t.code, t.version`, [eventId],
  );
  return rows.filter(supportsAutomaticMatching);
}

export interface MatchingZone {
  id: string;
  capacity: number;
}

export async function loadMatchingZones(
  database: Database,
  eventId: string,
  now: Date,
  latestFinish: Date,
  template: Pick<MatchingTemplate, 'code' | 'version'>,
  { eventEnd, continuing = false }: { eventEnd?: Date; continuing?: boolean } = {},
): Promise<MatchingZone[]> {
  const { rows } = await database.query<MatchingZone>(
    `SELECT z.id, z.capacity
     FROM foundation_app.activity_zone z
     JOIN (${eventActivitySelections}) a ON (a.template_code, a.template_version) = ($6, $7)
     JOIN foundation_app.activity_template t ON (t.code, t.version) = (a.template_code, a.template_version)
     WHERE z.event_id = $1 AND z.approved AND z.accessible_route_confirmed AND NOT z.closed AND z.capacity >= 2
       AND CASE WHEN $4::timestamptz IS NULL THEN z.starts_at <= $2 AND z.ends_at >= $3
         ELSE GREATEST(z.starts_at, $2) + ($3::timestamptz - $2::timestamptz) <= LEAST(z.ends_at, $4) END
       AND ($5 OR (a.enabled AND NOT a.suspended))
       AND t.group_min <= 2 AND t.group_max >= 2
       AND z.resources @> t.required_resources
     ORDER BY z.id`,
    [eventId, now, latestFinish, eventEnd ?? null, continuing, template.code, template.version],
  );
  return rows;
}
