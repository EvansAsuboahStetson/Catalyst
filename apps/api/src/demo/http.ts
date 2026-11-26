import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';
import type { Request, Response } from 'express';
import type { Pool, PoolClient } from 'pg';
import type { RuntimeConfig } from '../../../../packages/config/src/runtime.js';
import { cookieValue } from '../cookies.js';

export type Database = Pool | PoolClient;
export type Input = Record<string, unknown>;
export type CheckInContext = {
  database: Pool;
  origin: string;
  issuer: string;
  secret: Buffer;
  mode: 'demo' | 'staging' | 'production';
  policyVersion: string;
  policyNotice?: string;
};
export const stagingTesterCookie = '__Host-catalyst_tester';

export function demoContext(database: Pool, config: RuntimeConfig): CheckInContext {
  if (!config.demo) throw new Error('Demo configuration missing');
  return {
    database, origin: config.origin, issuer: config.auth.issuer, secret: config.demo.secret,
    mode: 'demo', policyVersion: 'local-demo-v1',
  };
}

export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export function notFound(): never {
  throw new HttpError(404, 'NOT_FOUND', 'This resource is unavailable.');
}

export function forbidden(): never {
  throw new HttpError(403, 'FORBIDDEN', 'This request is not permitted.');
}

export function invalid(message: string): never {
  throw new HttpError(422, 'INVALID_INPUT', message);
}

export function conflict(code: string, message: string): never {
  throw new HttpError(409, code, message);
}

export function fields(value: unknown, allowed: string[]): Input {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid('Send a JSON object.');
  const input = value as Input;
  if (Object.keys(input).some((key) => !allowed.includes(key))) invalid('Remove unexpected fields.');
  return input;
}

export function label(value: unknown, name: string, limit: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > limit || /[\u0000-\u001f\u007f]/.test(value)) {
    invalid(name + ' must be 1 to ' + limit + ' characters.');
  }
  return value.trim();
}

export function integer(value: unknown, name: string, minimum: number, maximum: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum || value > maximum) {
    invalid(name + ' must be a whole number from ' + minimum + ' to ' + maximum + '.');
  }
  return value;
}

export function uuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value);
}

export function routeId(value: unknown): string {
  if (!uuid(value)) notFound();
  return value;
}

export function mutationKey(request: Request): string {
  const key = request.get('Idempotency-Key');
  if (!uuid(key)) invalid('A UUID Idempotency-Key is required.');
  return key;
}

export function token(): string {
  return randomBytes(32).toString('base64url');
}

export function validToken(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function proof(demo: CheckInContext, purpose: string, ...pieces: unknown[]): string {
  return createHmac('sha256', demo.secret).update(JSON.stringify([purpose, ...pieces])).digest('hex');
}

export function equalSecret(expected: string, supplied: string | undefined): boolean {
  if (!supplied) return false;
  const candidate = Buffer.from(supplied);
  return candidate.length === expected.length && timingSafeEqual(Buffer.from(expected), candidate);
}

export function cookie(request: IncomingMessage, name: string): string | undefined {
  const value = cookieValue(request.headers.cookie, name);
  return validToken(value) ? value : undefined;
}

export function clientAddress(request: Request): string {
  const address = request.ip;
  return address && isIP(address) ? address : request.socket.remoteAddress ?? '';
}

export function cookieOptions(demo: CheckInContext, path: string) {
  return { httpOnly: true, sameSite: 'lax' as const, secure: demo.origin.startsWith('https:'), path };
}

export function setCredential(
  response: Response, demo: CheckInContext, name: string, path: string, value: string, expiresAt: Date | string,
) {
  response.cookie(name, value, { ...cookieOptions(demo, path), expires: new Date(expiresAt) });
}

export function authorizeMutation(demo: CheckInContext, request: Request): void {
  if (request.get('Origin') !== demo.origin || request.get('X-Catalyst-Request') !== 'app') forbidden();
  if (request.method !== 'DELETE' && !request.is('application/json')) invalid('Send application/json.');
}

export function csrf(demo: CheckInContext, purpose: string, credential: string): string {
  return proof(demo, 'csrf:' + purpose, credential);
}

export function verifyCsrf(demo: CheckInContext, request: Request, purpose: string, credential: string): void {
  if (!equalSecret(csrf(demo, purpose, credential), request.get('X-CSRF-Token'))) forbidden();
}

export async function databaseNow(database: Database): Promise<Date> {
  const { rows } = await database.query<{ now: Date }>('SELECT clock_timestamp() AS now');
  return rows[0]!.now;
}

export async function lockScope(client: PoolClient, scope: string): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [scope]);
}

export async function replay<T>(client: PoolClient, scope: string, key: string, fingerprint: string): Promise<T | undefined> {
  const { rows: [record] } = await client.query<{ result: T; fingerprint: string }>(
    'SELECT fingerprint, result FROM foundation_app.mutation_record WHERE scope = $1 AND key = $2', [scope, key],
  );
  if (record && record.fingerprint !== fingerprint) {
    conflict('IDEMPOTENCY_CONFLICT', 'This request key was already used with different values.');
  }
  return record?.result;
}

export async function recordMutation(
  client: PoolClient, scope: string, key: string, fingerprint: string, result: object,
): Promise<void> {
  await client.query(
    'INSERT INTO foundation_app.mutation_record (scope, key, fingerprint, result) VALUES ($1, $2, $3, $4)',
    [scope, key, fingerprint, JSON.stringify(result)],
  );
}
