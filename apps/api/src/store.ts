import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  advanceTicket,
  amountsDue,
  cancelTicket,
  emptyBook,
  ok,
  placeOrder,
  setSoldOut,
  stallQueue,
  type AmountDue,
  type Order,
  type Result,
  type Shop,
  type Ticket,
  type TicketStatus
} from '@meja/domain';
import type { Pool, PoolClient } from 'pg';
import type { PlaceBody } from './body';
import { inTransaction, POOL } from './db';
import { CLOCK, NEW_ID, SHOP, type Clock, type NewId } from './tokens';

type Db = Pool | PoolClient;

export interface PlacedOrder {
  readonly order: Order;
  readonly tickets: readonly Ticket[];
  /** True when this client key was used before for the same cart: nothing new was stored. */
  readonly replay: boolean;
}

export interface StallView {
  readonly queue: readonly Ticket[];
  readonly amountsDue: readonly AmountDue[];
}

/** Returned by one attempt when another request stored the same client key first. */
const LOST_RACE = Symbol('LOST_RACE');

/**
 * Orders, tickets and sold-out marks in PostgreSQL. Every change goes through the same domain
 * functions as the browser demo (placeOrder, advanceTicket, cancelTicket, setSoldOut) inside one
 * transaction, so the rules hold for every device.
 */
@Injectable()
export class Store {
  constructor(
    @Inject(POOL) private readonly pool: Pool,
    @Inject(SHOP) private readonly baseShop: Shop,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(NEW_ID) private readonly newId: NewId
  ) {}

  /** The shop with the current sold-out marks. */
  async shop(db: Db = this.pool): Promise<Shop> {
    const rows = await db.query<{ item_id: string }>('SELECT item_id FROM sold_out');
    const soldOut = new Set(rows.rows.map((r) => r.item_id));
    return {
      ...this.baseShop,
      items: this.baseShop.items.map((i) => ({ ...i, soldOut: soldOut.has(i.id) }))
    };
  }

  /**
   * Places an order. The client key makes it safe to retry: the same key and cart returns the
   * first order (replay), the same key with another cart is refused — also when two requests with
   * one key arrive at the same moment (the UNIQUE client_key decides; the loser re-reads).
   */
  async placeOrder(body: PlaceBody): Promise<Result<PlacedOrder>> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const out = await inTransaction(this.pool, (c) => this.tryPlace(c, body));
      if (out !== LOST_RACE) return out;
    }
    throw new Error(`Order key ${body.clientKey}: could not settle a concurrent insert.`);
  }

  private async tryPlace(
    c: PoolClient,
    body: PlaceBody
  ): Promise<Result<PlacedOrder> | typeof LOST_RACE> {
    const shop = await this.shop(c);
    const prior = await c.query<{ body: Order }>('SELECT body FROM orders WHERE client_key = $1', [
      body.clientKey
    ]);
    const book = prior.rows[0] ? { orders: [prior.rows[0].body], tickets: [] } : emptyBook;
    const placed = placeOrder(shop, book, { ...body, orderId: this.newId(), at: this.clock() });
    if (!placed.ok) return placed;
    const { order, replay } = placed.value;
    if (replay) return ok({ order, tickets: await this.ticketsOf(c, order.id), replay: true });

    const inserted = await c.query(
      `INSERT INTO orders (id, client_key, table_id, placed_at, total_sen, body)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (client_key) DO NOTHING`,
      [order.id, order.clientKey, order.tableId, order.placedAt, order.total, JSON.stringify(order)]
    );
    if (inserted.rowCount === 0) return LOST_RACE;
    const tickets = placed.value.book.tickets.filter((t) => t.orderId === order.id);
    for (const [seq, t] of tickets.entries())
      await c.query(
        `INSERT INTO tickets (id, order_id, seq, table_id, stall_id, status, placed_at, body)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [t.id, t.orderId, seq, t.tableId, t.stallId, t.status, order.placedAt, JSON.stringify(t)]
      );
    return ok({ order, tickets, replay: false });
  }

  private async ticketsOf(db: Db, orderId: string): Promise<Ticket[]> {
    const rows = await db.query<{ body: Ticket }>(
      'SELECT body FROM tickets WHERE order_id = $1 ORDER BY seq',
      [orderId]
    );
    return rows.rows.map((r) => r.body);
  }

  /**
   * One order and its tickets by the client key that placed it: what the customer's phone polls
   * for status. Only that phone knows its key (random, 8-64 characters), so a later diner at the
   * same table cannot list the earlier diners' orders.
   */
  async orderByKey(clientKey: string): Promise<PlacedOrder> {
    const row = /^[A-Za-z0-9_-]{8,64}$/.test(clientKey)
      ? (
          await this.pool.query<{ body: Order }>('SELECT body FROM orders WHERE client_key = $1', [
            clientKey
          ])
        ).rows[0]
      : undefined;
    if (!row) throw new NotFoundException('No order with that key.');
    return { order: row.body, tickets: await this.ticketsOf(this.pool, row.body.id), replay: true };
  }

  /** A stall's open queue and what each table owes it (no day close yet: all its tickets). */
  async stallView(stallId: string): Promise<StallView> {
    this.requireStall(stallId);
    const rows = await this.pool.query<{ body: Ticket }>(
      'SELECT body FROM tickets WHERE stall_id = $1 ORDER BY placed_at, order_id, seq',
      [stallId]
    );
    const tickets = rows.rows.map((r) => r.body);
    return { queue: stallQueue(tickets, stallId), amountsDue: amountsDue(tickets) };
  }

  advance(stallId: string, ticketId: string, to: TicketStatus): Promise<Result<Ticket>> {
    return this.changeTicket(stallId, ticketId, (t, at) => advanceTicket(t, to, at));
  }

  cancel(stallId: string, ticketId: string, reason: string): Promise<Result<Ticket>> {
    return this.changeTicket(stallId, ticketId, (t, at) => cancelTicket(t, reason, at));
  }

  /** Locks the ticket row, applies the domain step and saves it (two taps cannot both win). */
  private async changeTicket(
    stallId: string,
    ticketId: string,
    change: (t: Ticket, at: string) => Result<Ticket>
  ): Promise<Result<Ticket>> {
    this.requireStall(stallId);
    return inTransaction(this.pool, async (c) => {
      const row = await c.query<{ body: Ticket }>(
        'SELECT body FROM tickets WHERE id = $1 AND stall_id = $2 FOR UPDATE',
        [ticketId, stallId]
      );
      // Another stall's ticket is "not found" for this stall.
      if (!row.rows[0])
        throw new NotFoundException(`Stall ${stallId} has no ticket "${ticketId}".`);
      const next = change(row.rows[0].body, this.clock());
      if (!next.ok) return next;
      await c.query('UPDATE tickets SET status = $2, body = $3 WHERE id = $1', [
        ticketId,
        next.value.status,
        JSON.stringify(next.value)
      ]);
      return next;
    });
  }

  /** Stall: marks one of its own items sold out (or back on sale); returns the shop. */
  async setSoldOut(stallId: string, itemId: string, soldOut: boolean): Promise<Result<Shop>> {
    this.requireStall(stallId);
    const item = this.baseShop.items.find((i) => i.id === itemId);
    if (!item || item.stallId !== stallId)
      throw new NotFoundException(`Stall ${stallId} has no item "${itemId}".`);
    return inTransaction(this.pool, async (c) => {
      const next = setSoldOut(await this.shop(c), itemId, soldOut);
      if (!next.ok) return next;
      if (soldOut)
        await c.query(
          'INSERT INTO sold_out (item_id, since) VALUES ($1, $2) ON CONFLICT (item_id) DO NOTHING',
          [itemId, this.clock()]
        );
      else await c.query('DELETE FROM sold_out WHERE item_id = $1', [itemId]);
      return next;
    });
  }

  private requireStall(stallId: string): void {
    if (!this.baseShop.stalls.some((s) => s.id === stallId))
      throw new NotFoundException(`No stall "${stallId}".`);
  }
}
