import type { Pool } from 'pg';
import { inTransaction } from './db';

/**
 * Schema changes, applied in order and recorded in `schema_migrations`. Never edit one that has
 * shipped: add the next one. Orders and tickets keep the domain objects as JSON (`body`) next to
 * the columns the API filters on, so the stored record is exactly what the domain produced.
 */
export const MIGRATIONS: readonly { readonly id: string; readonly sql: string }[] = [
  {
    id: '001_orders_tickets_sold_out',
    sql: `
      CREATE TABLE orders (
        id text PRIMARY KEY,
        client_key text NOT NULL UNIQUE,
        table_id text NOT NULL,
        placed_at timestamptz NOT NULL,
        total_sen integer NOT NULL CHECK (total_sen >= 0),
        body jsonb NOT NULL
      );

      CREATE TABLE tickets (
        id text PRIMARY KEY,
        order_id text NOT NULL REFERENCES orders (id),
        -- Position in the order (the shop's stall order, as the domain split it).
        seq integer NOT NULL,
        table_id text NOT NULL,
        stall_id text NOT NULL,
        status text NOT NULL
          CHECK (status IN ('new', 'preparing', 'ready', 'served', 'cancelled')),
        placed_at timestamptz NOT NULL,
        body jsonb NOT NULL,
        UNIQUE (order_id, seq)
      );
      CREATE INDEX tickets_stall_placed ON tickets (stall_id, placed_at);

      CREATE TABLE sold_out (
        item_id text PRIMARY KEY,
        since timestamptz NOT NULL
      );
    `
  }
];

/** Applies the migrations not yet applied. Safe to run from several API processes at once. */
export async function migrate(pool: Pool): Promise<string[]> {
  return inTransaction(pool, async (c) => {
    // One migrator at a time; the lock ends with the transaction.
    await c.query(`SELECT pg_advisory_xact_lock(hashtext('meja.migrate'))`);
    await c.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         id text PRIMARY KEY,
         applied_at timestamptz NOT NULL DEFAULT now()
       )`
    );
    const done = new Set(
      (await c.query<{ id: string }>('SELECT id FROM schema_migrations')).rows.map((r) => r.id)
    );
    const applied: string[] = [];
    for (const m of MIGRATIONS) {
      if (done.has(m.id)) continue;
      await c.query(m.sql);
      await c.query('INSERT INTO schema_migrations (id) VALUES ($1)', [m.id]);
      applied.push(m.id);
    }
    return applied;
  });
}
