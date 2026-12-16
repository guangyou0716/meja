import type { Pool, PoolClient } from 'pg';

/** Injection tokens (no decorator metadata is emitted, so every dependency is named). */
export const POOL = Symbol('POOL');

/** Runs `work` in one transaction: COMMIT when it returns, ROLLBACK when it throws. */
export async function inTransaction<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
