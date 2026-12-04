import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { demoOrganizerSubject } from '../../../../packages/database/src/demo-fixtures.js';
import { transaction } from '../../../../packages/database/src/transaction.js';
import {
  cookie, cookieOptions, csrf, databaseNow, digest, fields, forbidden, HttpError, label, lockScope, mutationKey,
  notFound, proof, recordMutation, replay, setCredential, stagingTesterCookie, token, verifyCsrf, type Database,
  type CheckInContext,
} from './http.js';

const organizerLifetimeHours = 12;
const organizerCookie = (demo: CheckInContext) => demo.mode === 'demo' ? 'catalyst_organizer' : '__Host-catalyst_organizer';

type Actor = { id: string; display_name: string; organizer_eligible: boolean };
export type Organizer = Actor & { session_id: string; credential: string };
type Role = 'owner' | 'staff';
type Organization = { id: string; name: string; role: Role };
export type EventOperation = 'read' | 'edit' | 'operate' | 'invite' | 'revoke_attendance' | 'moderate';

function unauthenticated(demo: CheckInContext): never {
  throw new HttpError(401, 'UNAUTHENTICATED',
    demo.mode === 'demo' ? 'Sign in as the demo organizer.' : 'Sign in as an enrolled organizer.');
}

function sessionDigest(demo: CheckInContext, request: Request, credential: string): string {
  if (demo.mode === 'demo') return digest(credential);
  const tester = demo.mode === 'staging' ? cookie(request, stagingTesterCookie) : null;
  if (demo.mode === 'staging' && !tester) unauthenticated(demo);
  return proof(demo, 'organizer-session', demo.mode, demo.issuer, tester, credential);
}

export async function createOrganizerSession(database: Database, userId: string, digestCredential = digest) {
  const credential = token();
  const { rows: [session] } = await database.query<{ expires_at: Date }>(
    `INSERT INTO foundation_app.organizer_session (id, user_id, token_digest, expires_at)
     VALUES ($1, $2, $3, clock_timestamp() + ($4 * interval '1 hour')) RETURNING expires_at`,
    [randomUUID(), userId, digestCredential(credential), organizerLifetimeHours],
  );
  return { credential, expiresAt: session!.expires_at };
}

async function organizerView(demo: CheckInContext, displayName: string, credential: string) {
  const { rows: [catalog] } = await demo.database.query<{ minimum: number | null }>(
    'SELECT min(group_min) AS minimum FROM foundation_app.activity_template',
  );
  return { displayName, csrf: csrf(demo, 'organizer', credential), serverNow: await databaseNow(demo.database),
    minimumActivityGroupSize: catalog?.minimum ?? null };
}

export async function signIn(demo: CheckInContext, request: Request, response: Response) {
  fields(request.body, []);
  return startOrganizerSession(demo, request, response, demoOrganizerSubject);
}

export async function startOrganizerSession(
  demo: CheckInContext, request: Request, response: Response, subject: string,
) {
  const { rows: [actor] } = await demo.database.query<Actor>(
    `SELECT u.id, u.display_name, u.organizer_eligible FROM foundation_app.external_identity i
       JOIN foundation_app.app_user u ON u.id = i.user_id
       WHERE i.issuer = $1 AND i.subject = $2 AND u.disabled_at IS NULL
         AND ($3::boolean OR EXISTS (
           SELECT 1 FROM foundation_app.organization_membership m WHERE m.user_id = u.id AND m.revoked_at IS NULL
         ))`, [demo.issuer, subject, demo.mode === 'demo'],
  );
  if (!actor) unauthenticated(demo);
  const name = organizerCookie(demo);
  const previous = cookie(request, name);
  const digestCredential = (credential: string) => sessionDigest(demo, request, credential);
  const session = await transaction(demo.database, async (client) => {
    if (previous) await revokeOrganizer(client, digestCredential(previous));
    return createOrganizerSession(client, actor.id, digestCredential);
  });
  setCredential(response, demo, name, '/', session.credential, session.expiresAt);
  if (demo.mode === 'demo') return organizerView(demo, actor.display_name, session.credential);
}

async function revokeOrganizer(database: Database, tokenDigest: string) {
  await database.query(
    `UPDATE foundation_app.organizer_session SET revoked_at = clock_timestamp()
     WHERE token_digest = $1 AND revoked_at IS NULL`, [tokenDigest],
  );
}

export async function organizer(demo: CheckInContext, request: Request, mutate = false): Promise<Organizer> {
  const credential = cookie(request, organizerCookie(demo));
  if (!credential) unauthenticated(demo);
  const { rows: [actor] } = await demo.database.query<Actor & { session_id: string }>(
    `SELECT u.id, u.display_name, u.organizer_eligible, s.id AS session_id
     FROM foundation_app.organizer_session s JOIN foundation_app.app_user u ON u.id = s.user_id
     WHERE s.token_digest = $1 AND s.expires_at > clock_timestamp()
       AND s.revoked_at IS NULL AND u.disabled_at IS NULL
       AND ($2::boolean OR EXISTS (
         SELECT 1 FROM foundation_app.organization_membership m WHERE m.user_id = u.id AND m.revoked_at IS NULL
       ))`, [sessionDigest(demo, request, credential), demo.mode === 'demo'],
  );
  if (!actor) unauthenticated(demo);
  if (mutate) verifyCsrf(demo, request, 'organizer', credential);
  return { ...actor, credential };
}

export async function getSession(demo: CheckInContext, request: Request) {
  const actor = await organizer(demo, request);
  return organizerView(demo, actor.display_name, actor.credential);
}

export async function signOut(demo: CheckInContext, request: Request, response: Response) {
  fields(request.body, []);
  const actor = await organizer(demo, request, true);
  await revokeOrganizer(demo.database, sessionDigest(demo, request, actor.credential));
  response.clearCookie(organizerCookie(demo), cookieOptions(demo, '/'));
}

export async function listOrganizations(database: Database, userId: string) {
  const { rows } = await database.query<Organization>(
    `SELECT o.id, o.name, m.role FROM foundation_app.organization o
     JOIN foundation_app.organization_membership m ON m.organization_id = o.id
     WHERE m.user_id = $1 AND m.revoked_at IS NULL ORDER BY o.created_at, o.id`, [userId],
  );
  return rows;
}

export async function createOrganization(demo: CheckInContext, request: Request, actor: Organizer) {
  if (!actor.organizer_eligible) forbidden();
  const name = label(fields(request.body, ['name']).name, 'Organization name', 100);
  const key = mutationKey(request);
  const scope = 'user:' + actor.id + ':create-organization';
  const fingerprint = proof(demo, 'mutation', name);
  return transaction(demo.database, async (client) => {
    await lockScope(client, scope);
    const previous = await replay<Organization>(client, scope, key, fingerprint);
    if (previous) return previous;
    const id = randomUUID();
    await client.query('INSERT INTO foundation_app.organization (id, name) VALUES ($1, $2)', [id, name]);
    await client.query(
      "INSERT INTO foundation_app.organization_membership (organization_id, user_id, role) VALUES ($1, $2, 'owner')",
      [id, actor.id],
    );
    await audit(client, actor.id, id, null, 'organization.created');
    const result = { id, name, role: 'owner' as const };
    await recordMutation(client, scope, key, fingerprint, result);
    return result;
  });
}

export async function membershipRole(database: Database, userId: string, organizationId: string): Promise<Role> {
  const { rows: [member] } = await database.query<{ role: Role }>(
    `SELECT m.role FROM foundation_app.organization_membership m
     JOIN foundation_app.app_user u ON u.id = m.user_id AND u.disabled_at IS NULL
     WHERE m.organization_id = $1 AND m.user_id = $2 AND m.revoked_at IS NULL`, [organizationId, userId],
  );
  if (!member) notFound();
  return member.role;
}

export async function eventPermissions(database: Database, userId: string, eventId: string): Promise<EventOperation[]> {
  const { rows: [member] } = await database.query<{ role: Role; operations: EventOperation[] | null }>(
    `SELECT m.role, s.operations FROM foundation_app.event e
     JOIN foundation_app.organization_membership m ON m.organization_id = e.organization_id
     JOIN foundation_app.app_user u ON u.id = m.user_id AND u.disabled_at IS NULL
     LEFT JOIN foundation_app.event_staff_assignment s ON s.event_id = e.id
       AND s.organization_id = e.organization_id AND s.user_id = m.user_id AND s.revoked_at IS NULL
     WHERE e.id = $1 AND m.user_id = $2 AND m.revoked_at IS NULL`, [eventId, userId],
  );
  if (member?.role === 'owner') return ['read', 'edit', 'operate', 'invite', 'revoke_attendance', 'moderate'];
  if (member?.operations?.length) return ['read', ...member.operations];
  return [];
}

export async function audit(
  database: Database, userId: string, organizationId: string, eventId: string | null, action: string,
) {
  await database.query(
    'INSERT INTO foundation_app.audit_entry (id, actor_id, organization_id, event_id, action) VALUES ($1, $2, $3, $4, $5)',
    [randomUUID(), userId, organizationId, eventId, action],
  );
}
