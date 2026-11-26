import type { Pool, PoolClient } from 'pg';

export async function transaction<T>(database: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await database.connect();
  let broken = false;
  try {
    await client.query('BEGIN');
    // Resolve lock timeouts on the server before the driver's query deadline.
    await client.query("SET LOCAL lock_timeout = '800ms'");
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      broken = true;
    }
    throw error;
  } finally {
    client.release(broken);
  }
}
