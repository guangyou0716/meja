import type { INestApplication } from '@nestjs/common';
import type { Order, Shop, Ticket } from '@meja/domain';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app';
import { migrate } from '../src/migrations';

/**
 * The API against a real PostgreSQL. MEJA_TEST_DATABASE_URL must point at a database used ONLY for
 * these tests (its tables are emptied). CI runs a postgres:17 service and sets it; locally the
 * suite is skipped when it is not set.
 */
const url = process.env['MEJA_TEST_DATABASE_URL'];
if (!url && process.env['CI']) throw new Error('MEJA_TEST_DATABASE_URL must be set in CI.');

interface Res<T = unknown> {
  status: number;
  body: T;
}

interface Placed {
  order: Order;
  tickets: Ticket[];
  replay: boolean;
}

interface ErrorBody {
  error: {
    code: string;
    key: string;
    message: string;
    params: Record<string, unknown>;
    paramNames: Record<string, unknown>;
  };
}

describe.skipIf(!url)('meja API on PostgreSQL', () => {
  let pool: pg.Pool;
  let app: INestApplication;
  let base: string;
  let tick = 0;
  let ids = 0;
  // A fixed, moving clock: every reading is one second later (the domain needs instants).
  const clock = () => new Date(Date.UTC(2026, 2, 2, 4, 0, tick++)).toISOString();
  const newId = () => `o${++ids}`;

  async function start(): Promise<{ app: INestApplication; base: string }> {
    const a = await createApp({ pool, clock, newId, logs: false });
    await a.listen(0, '127.0.0.1');
    return { app: a, base: `${await a.getUrl()}/api` };
  }

  async function call<T>(method: string, path: string, body?: unknown, at = base): Promise<Res<T>> {
    const init: RequestInit = { method };
    if (body !== undefined) {
      init.headers = { 'content-type': 'application/json' };
      init.body = typeof body === 'string' ? body : JSON.stringify(body);
    }
    const r = await fetch(at + path, init);
    return { status: r.status, body: (await r.json()) as T };
  }

  const kopiAndCkt = {
    clientKey: 'key-0001',
    tableId: 't3',
    lines: [
      {
        itemId: 'kopi',
        qty: 2,
        choices: { temp: ['ais'], milk: ['susu'], sugar: ['normal'] },
        note: 'kurang ais'
      },
      { itemId: 'ckt-biasa', qty: 1, choices: { spicy: ['tak-pedas'], size: ['biasa'] } }
    ]
  };

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url, max: 10 });
    await pool.query('DROP TABLE IF EXISTS tickets, orders, sold_out, schema_migrations CASCADE');
    expect(await migrate(pool)).toEqual(['001_orders_tickets_sold_out']);
    ({ app, base } = await start());
  });

  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });

  beforeEach(async () => {
    await pool.query('TRUNCATE tickets, orders, sold_out');
    tick = 0;
    ids = 0;
  });

  it('migrations run once; health answers; no framework banner header', async () => {
    expect(await migrate(pool)).toEqual([]);
    expect(await call('GET', '/health')).toEqual({ status: 200, body: { ok: true } });
    expect((await fetch(`${base}/health`)).headers.get('x-powered-by')).toBeNull();
  });

  it('the shop is the demo shop with nothing sold out', async () => {
    const r = await call<Shop>('GET', '/shop');
    expect(r.status).toBe(200);
    expect(r.body.stalls.map((s) => s.id)).toEqual(['drinks', 'nasi-lemak', 'ckt']);
    expect(r.body.items.every((i) => i.soldOut === false)).toBe(true);
  });

  it('places an order: one ticket per stall, stored, seen by the table and by each stall', async () => {
    const r = await call<Placed>('POST', '/orders', kopiAndCkt);
    expect(r.status).toBe(201);
    expect(r.body.replay).toBe(false);
    const { order, tickets } = r.body;
    expect(order.id).toBe('o1');
    expect(order.lines.map((l) => l.lineTotal)).toEqual([420, 900]); // (1.80 + 0.30) x 2; 9.00
    expect(order.total).toBe(1320);
    expect(tickets.map((t) => [t.stallId, t.total, t.status])).toEqual([
      ['drinks', 420, 'new'],
      ['ckt', 900, 'new']
    ]);
    // The split rule holds for what was stored.
    const sum = await pool.query<{ n: string }>(
      "SELECT sum((body->>'total')::int) AS n FROM tickets"
    );
    expect(Number(sum.rows[0]!.n)).toBe(order.total);

    // The phone reads its order back by its own key.
    const mine = await call<Placed>('GET', '/orders/key-0001');
    expect(mine.status).toBe(200);
    expect(mine.body.order).toEqual(order);
    expect(mine.body.tickets.map((t) => t.id)).toEqual(['o1-drinks', 'o1-ckt']);

    // A later diner at the same table sees only their own order, not the earlier one.
    await call('POST', '/orders', {
      clientKey: 'key-0009',
      tableId: 't3',
      lines: [{ itemId: 'nasi-lemak-biasa', qty: 1 }]
    });
    const next = await call<Placed>('GET', '/orders/key-0009');
    expect(next.body.tickets.map((t) => t.id)).toEqual(['o2-nasi-lemak']);

    const drinks = await call<{ queue: Ticket[]; amountsDue: unknown[] }>(
      'GET',
      '/stalls/drinks/queue'
    );
    expect(drinks.body.queue.map((t) => t.id)).toEqual(['o1-drinks']);
    expect(drinks.body.queue[0]!.lines[0]!.note).toBe('kurang ais');
    expect(drinks.body.amountsDue).toEqual([
      { stallId: 'drinks', tableId: 't3', due: 0, pending: 420 }
    ]);
  });

  it('a retry with the same key returns the first order; another cart with that key is refused', async () => {
    const first = await call<Placed>('POST', '/orders', kopiAndCkt);
    const again = await call<Placed>('POST', '/orders', kopiAndCkt);
    expect(again.status).toBe(200);
    expect(again.body.replay).toBe(true);
    expect(again.body.order).toEqual(first.body.order);
    expect(again.body.tickets).toEqual(first.body.tickets);

    const other = await call<ErrorBody>('POST', '/orders', {
      ...kopiAndCkt,
      lines: [{ itemId: 'milo', qty: 1, choices: { temp: ['hot'], sugar: ['normal'] } }]
    });
    expect(other.status).toBe(409);
    expect(other.body.error.key).toBe('client_key_reused');
    const n = await pool.query('SELECT count(*)::int AS n FROM orders');
    expect(n.rows[0].n).toBe(1);
  });

  it('the same order sent 6 times at once is stored once', async () => {
    const all = await Promise.all(
      Array.from({ length: 6 }, () => call<Placed>('POST', '/orders', kopiAndCkt))
    );
    expect(all.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 200, 201]);
    expect(new Set(all.map((r) => r.body.order.id)).size).toBe(1);
    const counts = await pool.query(
      'SELECT (SELECT count(*) FROM orders)::int AS o, (SELECT count(*) FROM tickets)::int AS t'
    );
    expect(counts.rows[0]).toEqual({ o: 1, t: 2 });
  });

  it('sold out: the stall marks it, the shop shows it, an order is refused with translatable names', async () => {
    const mark = await call<Shop>('PUT', '/stalls/drinks/items/milo/sold-out', { soldOut: true });
    expect(mark.status).toBe(200);
    expect(mark.body.items.find((i) => i.id === 'milo')!.soldOut).toBe(true);
    expect(
      (await call<Shop>('GET', '/shop')).body.items.find((i) => i.id === 'milo')!.soldOut
    ).toBe(true);

    const refused = await call<ErrorBody>('POST', '/orders', {
      clientKey: 'key-0002',
      tableId: 't1',
      lines: [{ itemId: 'milo', qty: 1, choices: { temp: ['hot'], sugar: ['normal'] } }]
    });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toEqual({
      code: 'unavailable',
      key: 'sold_out',
      message: 'Milo is sold out.',
      params: { name: 'Milo' },
      paramNames: { name: { zh: '美禄 (Milo)' } }
    });

    // Marking twice is fine; then back on sale and the same key now places the order.
    await call('PUT', '/stalls/drinks/items/milo/sold-out', { soldOut: true });
    await call('PUT', '/stalls/drinks/items/milo/sold-out', { soldOut: false });
    const placed = await call<Placed>('POST', '/orders', {
      clientKey: 'key-0002',
      tableId: 't1',
      lines: [{ itemId: 'milo', qty: 1, choices: { temp: ['hot'], sugar: ['normal'] } }]
    });
    expect(placed.status).toBe(201);
  });

  it('a stall can only mark its own items', async () => {
    const r = await call('PUT', '/stalls/ckt/items/milo/sold-out', { soldOut: true });
    expect(r.status).toBe(404);
    expect((await call('PUT', '/stalls/nope/items/milo/sold-out', { soldOut: true })).status).toBe(
      404
    );
    const n = await pool.query('SELECT count(*)::int AS n FROM sold_out');
    expect(n.rows[0].n).toBe(0);
  });

  it('bad bodies are 400s; rule refusals are domain errors (422 / 404)', async () => {
    const bad: unknown[] = [
      '{not json',
      [],
      { clientKey: 'key-0003', tableId: 't1', lines: 'kopi' },
      { clientKey: 'key-0003', tableId: 't1', lines: [{ itemId: 'kopi', qty: '1' }] },
      { clientKey: 'key-0003', tableId: 't1', lines: [{ itemId: 'kopi', qty: 1, choices: [] }] },
      {
        clientKey: 'key-0003',
        tableId: 't1',
        lines: [{ itemId: 'kopi', qty: 1, choices: { temp: 'ais' } }]
      },
      { clientKey: 7, tableId: 't1', lines: [] },
      { clientKey: 'key-0003', tableId: 't1', lines: [{ itemId: 'x'.repeat(201), qty: 1 }] }
    ];
    for (const body of bad) {
      const r = await call('POST', '/orders', body);
      expect(r.status, JSON.stringify(body)).toBe(400);
    }
    const qty = await call<ErrorBody>('POST', '/orders', {
      clientKey: 'key-0003',
      tableId: 't1',
      lines: [{ itemId: 'nasi-lemak-biasa', qty: 0 }]
    });
    expect([qty.status, qty.body.error.key]).toEqual([422, 'qty_invalid']);
    const table = await call<ErrorBody>('POST', '/orders', {
      clientKey: 'key-0003',
      tableId: 't99',
      lines: [{ itemId: 'nasi-lemak-biasa', qty: 1 }]
    });
    expect([table.status, table.body.error.key]).toEqual([404, 'table_unknown']);
    const key = await call<ErrorBody>('POST', '/orders', { ...kopiAndCkt, clientKey: 'short' });
    expect([key.status, key.body.error.key]).toEqual([422, 'client_key_invalid']);
    expect((await call('GET', '/orders/key-0404')).status).toBe(404);
    expect((await call('GET', '/orders/bad%20key')).status).toBe(404);
    expect((await call('GET', '/stalls/nope/queue')).status).toBe(404);
    const n = await pool.query('SELECT count(*)::int AS n FROM orders');
    expect(n.rows[0].n).toBe(0);
  });

  it('a stall moves its ticket one step at a time; the table sees it; other stalls cannot', async () => {
    await call('POST', '/orders', kopiAndCkt);
    const step = (stall: string, ticket: string, to: string) =>
      call<{ ticket: Ticket } & ErrorBody>('POST', `/stalls/${stall}/tickets/${ticket}/advance`, {
        to
      });

    expect((await step('ckt', 'o1-drinks', 'preparing')).status).toBe(404);
    const skip = await step('drinks', 'o1-drinks', 'served');
    expect([skip.status, skip.body.error.key]).toEqual([409, 'ticket_bad_step']);
    expect((await step('drinks', 'o1-drinks', 'cooking')).status).toBe(400);

    for (const to of ['preparing', 'ready', 'served']) {
      const r = await step('drinks', 'o1-drinks', to);
      expect([r.status, r.body.ticket.status]).toEqual([200, to]);
    }
    const table = await call<{ tickets: Ticket[] }>('GET', '/orders/key-0001');
    expect(table.body.tickets.map((t) => t.status)).toEqual(['served', 'new']);
    expect(table.body.tickets[0]!.steps.map((s) => s.status)).toEqual([
      'new',
      'preparing',
      'ready',
      'served'
    ]);
    const drinks = await call<{ queue: Ticket[]; amountsDue: unknown[] }>(
      'GET',
      '/stalls/drinks/queue'
    );
    expect(drinks.body.queue).toEqual([]);
    expect(drinks.body.amountsDue).toEqual([
      { stallId: 'drinks', tableId: 't3', due: 420, pending: 0 }
    ]);
  });

  it('two taps on the same step at once: one wins, the other is refused', async () => {
    await call('POST', '/orders', kopiAndCkt);
    const both = await Promise.all(
      [1, 2].map(() =>
        call('POST', '/stalls/drinks/tickets/o1-drinks/advance', { to: 'preparing' })
      )
    );
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const row = await pool.query<{ body: Ticket }>(
      "SELECT body FROM tickets WHERE id = 'o1-drinks'"
    );
    expect(row.rows[0]!.body.steps.map((s) => s.status)).toEqual(['new', 'preparing']);
  });

  it('cancel needs a reason, only for a new ticket; the table sees why and owes nothing', async () => {
    await call('POST', '/orders', kopiAndCkt);
    const noReason = await call<ErrorBody>('POST', '/stalls/ckt/tickets/o1-ckt/cancel', {
      reason: '  '
    });
    expect([noReason.status, noReason.body.error.key]).toEqual([422, 'cancel_reason_required']);
    expect((await call('POST', '/stalls/ckt/tickets/o1-ckt/cancel', {})).status).toBe(400);

    const ok = await call<{ ticket: Ticket }>('POST', '/stalls/ckt/tickets/o1-ckt/cancel', {
      reason: 'Kuey teow habis'
    });
    expect([ok.status, ok.body.ticket.status, ok.body.ticket.cancelReason]).toEqual([
      200,
      'cancelled',
      'Kuey teow habis'
    ]);
    const again = await call<ErrorBody>('POST', '/stalls/ckt/tickets/o1-ckt/cancel', {
      reason: 'again'
    });
    expect([again.status, again.body.error.key]).toEqual([409, 'cancel_only_new']);
    const table = await call<{ tickets: Ticket[] }>('GET', '/orders/key-0001');
    expect(table.body.tickets[1]!.cancelReason).toBe('Kuey teow habis');
    const ckt = await call<{ amountsDue: unknown[] }>('GET', '/stalls/ckt/queue');
    expect(ckt.body.amountsDue).toEqual([]);
  });

  it('two API processes on one database see the same orders (phone and stall on different devices)', async () => {
    const second = await start();
    try {
      await call('POST', '/orders', kopiAndCkt, second.base);
      const drinks = await call<{ queue: Ticket[] }>('GET', '/stalls/drinks/queue');
      expect(drinks.body.queue.map((t) => t.id)).toEqual(['o1-drinks']);
      await call('POST', '/stalls/drinks/tickets/o1-drinks/advance', { to: 'preparing' });
      const table = await call<{ tickets: Ticket[] }>(
        'GET',
        '/orders/key-0001',
        undefined,
        second.base
      );
      expect(table.body.tickets[0]!.status).toBe('preparing');
    } finally {
      await second.app.close();
    }
  });
});
