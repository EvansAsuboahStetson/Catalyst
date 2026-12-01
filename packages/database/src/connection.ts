import pg, { type Pool } from 'pg';
import type { RuntimeConfig } from '../../config/src/runtime.js';

type DatabaseBinding = Pick<RuntimeConfig, 'environment' | 'databaseBinding'>;

export function databaseFailureContext(database: Pool | undefined, error: unknown, startedAt: number) {
  const message = error instanceof Error ? error.message : '';
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  const errorCategory = message === 'timeout exceeded when trying to connect' ? 'pool_wait_timeout'
    : message === 'Connection terminated due to connection timeout' ? 'connection_timeout'
    : message === 'Query read timeout' || code === '57014' ? 'query_timeout_or_cancelled'
    : code === '55P03' ? 'lock_unavailable' : 'unexpected';
  return {
    errorCategory,
    durationMs: Math.round(performance.now() - startedAt),
    databasePool: database && { total: database.totalCount, idle: database.idleCount, waiting: database.waitingCount },
  };
}

export function openDatabase(databaseUrl: string, max = 4): Pool {
  return new pg.Pool({
    connectionString: databaseUrl,
    max,
    connectionTimeoutMillis: 700,
    query_timeout: 1100,
    application_name: 'catalyst-foundation',
  });
}

export async function assertDatabaseBinding(
  database: Pool,
  config: DatabaseBinding,
  requireSchema = false,
): Promise<void> {
  const result = await database.query<{
    environment: string;
    binding_id: string;
    heartbeat_exists: boolean;
  }>(
    'SELECT environment, binding_id, to_regclass($1) IS NOT NULL AS heartbeat_exists '
      + 'FROM foundation_control.environment_identity WHERE singleton',
    ['foundation_app.worker_heartbeat'],
  );
  const marker = result.rows[0];
  if (marker?.environment !== config.environment || marker.binding_id !== config.databaseBinding) {
    throw new Error('Database identity mismatch');
  }
  if (requireSchema && !marker.heartbeat_exists) {
    throw new Error('Required database schema is unavailable');
  }
}

export async function writeHeartbeat(
  database: Pool,
  config: DatabaseBinding,
  instanceId: string,
  sourceCommit: string,
): Promise<void> {
  const result = await database.query(
    'INSERT INTO foundation_app.worker_heartbeat (instance_id, source_commit) '
      + 'SELECT $1::uuid, $2 FROM foundation_control.environment_identity '
      + 'WHERE singleton AND environment = $3 AND binding_id = $4::uuid '
      + 'ON CONFLICT (instance_id) DO UPDATE SET observed_at = clock_timestamp()',
    [instanceId, sourceCommit, config.environment, config.databaseBinding],
  );
  if (result.rowCount !== 1) throw new Error('Heartbeat database identity mismatch');
}

export async function pruneHeartbeats(database: Pool): Promise<void> {
  await database.query(
    "DELETE FROM foundation_app.worker_heartbeat WHERE observed_at < CURRENT_TIMESTAMP - INTERVAL '1 day'",
  );
}
