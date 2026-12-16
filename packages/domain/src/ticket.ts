import { err, ok, type Result } from './errors';
import type { Sen } from './money';
import type { Order, OrderLine } from './order';
import type { OtherNames, Shop } from './shop';
import { isInstant } from './time';

/** new -> preparing -> ready -> served; or new -> cancelled (the stall cannot make it). */
export type TicketStatus = 'new' | 'preparing' | 'ready' | 'served' | 'cancelled';

export interface TicketStep {
  readonly status: TicketStatus;
  readonly at: string;
}

/** The part of one order that one stall makes, serves and is paid for. */
export interface Ticket {
  /** `<order id>-<stall id>`: one ticket per stall per order. */
  readonly id: string;
  readonly orderId: string;
  readonly tableId: string;
  readonly stallId: string;
  readonly stallName: string;
  /** The stall's other-language names when the order was placed (absent if none). */
  readonly stallNames?: OtherNames;
  /** This stall's lines of the order, in the order the customer added them. */
  readonly lines: readonly OrderLine[];
  readonly total: Sen;
  readonly status: TicketStatus;
  /** Every status the ticket had, oldest first (starts with `new` at the order time). */
  readonly steps: readonly TicketStep[];
  readonly cancelReason?: string;
}

/**
 * Splits an order into one ticket per stall, in the shop's stall order. THE SPLIT RULE: every
 * order line is in exactly one ticket (its item's stall), and the ticket totals add up to the
 * order total.
 */
export function splitOrder(order: Order, shop: Shop): Ticket[] {
  const tickets: Ticket[] = [];
  const stallOrder = shop.stalls.map((s) => s.id);
  const stallIds = [...new Set(order.lines.map((l) => l.stallId))].sort(
    (a, b) => rank(stallOrder, a) - rank(stallOrder, b)
  );
  for (const stallId of stallIds) {
    const lines = order.lines.filter((l) => l.stallId === stallId);
    const stall = shop.stalls.find((s) => s.id === stallId);
    tickets.push({
      id: `${order.id}-${stallId}`,
      orderId: order.id,
      tableId: order.tableId,
      stallId,
      stallName: stall?.name ?? stallId,
      ...(stall?.names ? { stallNames: stall.names } : {}),
      lines,
      total: lines.reduce((sum, l) => sum + l.lineTotal, 0),
      status: 'new',
      steps: [{ status: 'new', at: order.placedAt }]
    });
  }
  return tickets;
}

function rank(order: readonly string[], id: string): number {
  const i = order.indexOf(id);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
}

/** The one step forward from each status (cancel is separate). */
export const NEXT_STATUS: Readonly<Partial<Record<TicketStatus, TicketStatus>>> = {
  new: 'preparing',
  preparing: 'ready',
  ready: 'served'
};

/** Stall: moves a ticket one step forward (new -> preparing -> ready -> served). */
export function advanceTicket(ticket: Ticket, to: TicketStatus, at: string): Result<Ticket> {
  if (!isInstant(at))
    return err(
      'invalid_input',
      `Time must be an ISO 8601 instant with a zone, got "${at}".`,
      'time_invalid',
      {
        at
      }
    );
  if (NEXT_STATUS[ticket.status] !== to)
    return err(
      'invalid_transition',
      `A ${ticket.status} ticket cannot become ${to}.`,
      'ticket_bad_step',
      { from: ticket.status, to }
    );
  return ok({ ...ticket, status: to, steps: [...ticket.steps, { status: to, at }] });
}

/**
 * Stall: cannot make this part of the order (ran out after the order came in). Only a ticket
 * that is still `new` can be cancelled, with a reason the table sees. A cancelled ticket is not owed.
 */
export function cancelTicket(ticket: Ticket, reason: string, at: string): Result<Ticket> {
  if (!isInstant(at))
    return err(
      'invalid_input',
      `Time must be an ISO 8601 instant with a zone, got "${at}".`,
      'time_invalid',
      {
        at
      }
    );
  if (ticket.status !== 'new')
    return err('invalid_transition', 'Only a new ticket can be cancelled.', 'cancel_only_new', {
      status: ticket.status
    });
  const why = reason.trim();
  if (why === '' || why.length > 80)
    return err('invalid_input', 'Give a reason (1-80 characters).', 'cancel_reason_required');
  return ok({
    ...ticket,
    status: 'cancelled',
    cancelReason: why,
    steps: [...ticket.steps, { status: 'cancelled', at }]
  });
}

/** Replaces one ticket in the book's ticket list by id (tickets are never removed). */
export function updateTicket(
  tickets: readonly Ticket[],
  ticketId: string,
  change: (t: Ticket) => Result<Ticket>
): Result<Ticket[]> {
  const current = tickets.find((t) => t.id === ticketId);
  if (!current)
    return err('not_found', `No ticket "${ticketId}".`, 'ticket_unknown', { id: ticketId });
  const next = change(current);
  if (!next.ok) return next;
  return ok(tickets.map((t) => (t.id === ticketId ? next.value : t)));
}

/** A stall's queue: tickets not yet served or cancelled, oldest first. */
export function stallQueue(tickets: readonly Ticket[], stallId: string): Ticket[] {
  return tickets
    .filter((t) => t.stallId === stallId && t.status !== 'served' && t.status !== 'cancelled')
    .sort((a, b) => Date.parse(a.steps[0]?.at ?? '') - Date.parse(b.steps[0]?.at ?? ''));
}

export interface AmountDue {
  readonly stallId: string;
  readonly tableId: string;
  /** Served tickets: the stall collects this from the table. */
  readonly due: Sen;
  /** Tickets still being made (new / preparing / ready). */
  readonly pending: Sen;
}

/**
 * What each stall is owed per table: served tickets count as due, open ones as pending, and
 * cancelled ones not at all. Rows are sorted by stall, then table. Money is only shown here;
 * nothing is charged or paid by the app.
 */
export function amountsDue(tickets: readonly Ticket[]): AmountDue[] {
  const rows = new Map<
    string,
    { stallId: string; tableId: string; due: number; pending: number }
  >();
  for (const t of tickets) {
    if (t.status === 'cancelled') continue;
    const key = `${t.stallId}\u0000${t.tableId}`;
    const row = rows.get(key) ?? { stallId: t.stallId, tableId: t.tableId, due: 0, pending: 0 };
    if (t.status === 'served') row.due += t.total;
    else row.pending += t.total;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) =>
    a.stallId === b.stallId ? cmp(a.tableId, b.tableId) : cmp(a.stallId, b.stallId)
  );
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** A ticket still `new` or `preparing` this many minutes after the order is shown as late. */
export const LATE_AFTER_MINUTES = 10;

/**
 * Whole minutes since the order came in (the ticket's first step), rounded down. Never negative:
 * a device clock a little behind the one that placed the order shows 0, not "-1 min". An
 * unreadable time also gives 0, so the screen never shows "NaN".
 */
export function minutesWaiting(ticket: Pick<Ticket, 'steps'>, now: string): number {
  const from = Date.parse(ticket.steps[0]?.at ?? '');
  const to = Date.parse(now);
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from) return 0;
  return Math.floor((to - from) / 60_000);
}

/** Not started or still being made, `LATE_AFTER_MINUTES` or more after the order came in. */
export function isLate(ticket: Pick<Ticket, 'status' | 'steps'>, now: string): boolean {
  return (
    (ticket.status === 'new' || ticket.status === 'preparing') &&
    minutesWaiting(ticket, now) >= LATE_AFTER_MINUTES
  );
}
