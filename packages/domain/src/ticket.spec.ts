import { describe, expect, it } from 'vitest';
import { demoShop } from './demo';
import { emptyBook, placeOrder, type Book, type CartLine } from './order';
import {
  advanceTicket,
  amountsDue,
  cancelTicket,
  isLate,
  LATE_AFTER_MINUTES,
  minutesWaiting,
  stallQueue,
  updateTicket,
  type Ticket
} from './ticket';

const at = (hhmm: string) => `2026-12-10T${hhmm}:00+08:00`;

function must<T>(r: { ok: true; value: T } | { ok: false; error: Error }): T {
  if (!r.ok) throw r.error;
  return r.value;
}

const teh: CartLine = {
  itemId: 'teh-tarik',
  qty: 1,
  choices: { temp: ['hot'], sugar: ['normal'] }
};
const ckt: CartLine = {
  itemId: 'ckt-biasa',
  qty: 1,
  choices: { spicy: ['sikit'], size: ['biasa'] }
};

function book(): Book {
  const shop = demoShop();
  let b = must(
    placeOrder(shop, emptyBook, {
      orderId: 'o1',
      clientKey: 'key-o1-xxxx',
      tableId: 't1',
      lines: [teh, ckt],
      at: at('12:00')
    })
  ).book;
  b = must(
    placeOrder(shop, b, {
      orderId: 'o2',
      clientKey: 'key-o2-xxxx',
      tableId: 't2',
      lines: [ckt],
      at: at('12:05')
    })
  ).book;
  return b;
}

function ticket(id: string): Ticket {
  const t = book().tickets.find((x) => x.id === id);
  if (!t) throw new Error(id);
  return t;
}

describe('ticket steps', () => {
  it('goes new -> preparing -> ready -> served, recording each time', () => {
    let t = ticket('o1-ckt');
    t = must(advanceTicket(t, 'preparing', at('12:01')));
    t = must(advanceTicket(t, 'ready', at('12:09')));
    t = must(advanceTicket(t, 'served', at('12:10')));
    expect(t.status).toBe('served');
    expect(t.steps).toEqual([
      { status: 'new', at: at('12:00') },
      { status: 'preparing', at: at('12:01') },
      { status: 'ready', at: at('12:09') },
      { status: 'served', at: at('12:10') }
    ]);
  });

  it.each([
    ['new', 'ready'],
    ['new', 'served'],
    ['new', 'new'],
    ['preparing', 'new'],
    ['preparing', 'served']
  ] as const)('refuses %s -> %s', (from, to) => {
    let t = ticket('o1-ckt');
    if (from === 'preparing') t = must(advanceTicket(t, 'preparing', at('12:01')));
    const r = advanceTicket(t, to, at('12:02'));
    expect(!r.ok && r.error.key).toBe('ticket_bad_step');
  });

  it('nothing moves after served or cancelled', () => {
    let served = ticket('o1-drinks');
    for (const s of ['preparing', 'ready', 'served'] as const)
      served = must(advanceTicket(served, s, at('12:02')));
    expect(((r) => !r.ok && r.error.key)(advanceTicket(served, 'served', at('12:03')))).toBe(
      'ticket_bad_step'
    );
    expect(((r) => !r.ok && r.error.key)(cancelTicket(served, 'x', at('12:03')))).toBe(
      'cancel_only_new'
    );
    const cancelled = must(cancelTicket(ticket('o1-ckt'), 'Kuey teow habis', at('12:02')));
    expect(((r) => !r.ok && r.error.key)(advanceTicket(cancelled, 'preparing', at('12:03')))).toBe(
      'ticket_bad_step'
    );
  });

  it('cancels only a new ticket, with a trimmed reason', () => {
    const c = must(cancelTicket(ticket('o1-ckt'), '  Kuey teow habis ', at('12:02')));
    expect(c.status).toBe('cancelled');
    expect(c.cancelReason).toBe('Kuey teow habis');
    expect(((r) => !r.ok && r.error.key)(cancelTicket(ticket('o1-ckt'), '   ', at('12:02')))).toBe(
      'cancel_reason_required'
    );
    expect(
      ((r) => !r.ok && r.error.key)(cancelTicket(ticket('o1-ckt'), 'x'.repeat(81), at('12:02')))
    ).toBe('cancel_reason_required');
    const preparing = must(advanceTicket(ticket('o1-ckt'), 'preparing', at('12:01')));
    expect(((r) => !r.ok && r.error.key)(cancelTicket(preparing, 'late', at('12:02')))).toBe(
      'cancel_only_new'
    );
  });

  it('refuses times without a zone', () => {
    expect(
      ((r) => !r.ok && r.error.key)(
        advanceTicket(ticket('o1-ckt'), 'preparing', '2026-12-10T12:01:00')
      )
    ).toBe('time_invalid');
    expect(((r) => !r.ok && r.error.key)(cancelTicket(ticket('o1-ckt'), 'x', '12:01'))).toBe(
      'time_invalid'
    );
  });
});

describe('queues and amounts', () => {
  it('updateTicket changes one ticket by id and refuses an unknown id', () => {
    const b = book();
    const next = must(
      updateTicket(b.tickets, 'o2-ckt', (t) => advanceTicket(t, 'preparing', at('12:06')))
    );
    expect(next.find((t) => t.id === 'o2-ckt')?.status).toBe('preparing');
    expect(next.filter((t) => t.status === 'new')).toHaveLength(2);
    expect(b.tickets.every((t) => t.status === 'new')).toBe(true);
    const r = updateTicket(b.tickets, 'nope', (t) => advanceTicket(t, 'preparing', at('12:06')));
    expect(!r.ok && r.error.key).toBe('ticket_unknown');
  });

  it("a stall's queue has only its open tickets, oldest first", () => {
    const b = book();
    expect(stallQueue(b.tickets, 'ckt').map((t) => t.id)).toEqual(['o1-ckt', 'o2-ckt']);
    expect(stallQueue(b.tickets, 'drinks').map((t) => t.id)).toEqual(['o1-drinks']);
    const served = must(
      updateTicket(b.tickets, 'o1-ckt', (t) =>
        advanceTicket(
          must(
            advanceTicket(must(advanceTicket(t, 'preparing', at('12:01'))), 'ready', at('12:08'))
          ),
          'served',
          at('12:09')
        )
      )
    );
    expect(stallQueue(served, 'ckt').map((t) => t.id)).toEqual(['o2-ckt']);
  });

  it('amounts due: served is due, open is pending, cancelled is not owed', () => {
    const b = book();
    let tickets = must(
      updateTicket(b.tickets, 'o1-drinks', (t) =>
        advanceTicket(
          must(
            advanceTicket(must(advanceTicket(t, 'preparing', at('12:01'))), 'ready', at('12:02'))
          ),
          'served',
          at('12:03')
        )
      )
    );
    tickets = must(updateTicket(tickets, 'o2-ckt', (t) => cancelTicket(t, 'habis', at('12:06'))));
    expect(amountsDue(tickets)).toEqual([
      { stallId: 'ckt', tableId: 't1', due: 0, pending: 900 },
      { stallId: 'drinks', tableId: 't1', due: 200, pending: 0 }
    ]);
  });
});

describe('how long a ticket has waited', () => {
  const ticket = (status: Ticket['status'], placed = at('12:00')) => ({
    status,
    steps: [{ status: 'new' as const, at: placed }]
  });

  it('counts whole minutes since the order, rounded down', () => {
    expect(minutesWaiting(ticket('new'), at('12:00'))).toBe(0);
    expect(minutesWaiting(ticket('new'), '2026-12-10T12:00:59+08:00')).toBe(0);
    expect(minutesWaiting(ticket('new'), at('12:01'))).toBe(1);
    expect(minutesWaiting(ticket('new'), '2026-12-10T12:09:59.999+08:00')).toBe(9);
    expect(minutesWaiting(ticket('new'), at('13:30'))).toBe(90);
  });

  it('compares instants, not clock text, across zones', () => {
    // 12:00 in Kuala Lumpur is 04:00 UTC.
    expect(minutesWaiting(ticket('new'), '2026-12-10T04:07:00Z')).toBe(7);
  });

  it('is never negative and never NaN', () => {
    expect(minutesWaiting(ticket('new'), at('11:58'))).toBe(0);
    expect(minutesWaiting(ticket('new', 'not a time'), at('12:30'))).toBe(0);
    expect(minutesWaiting(ticket('new'), 'later')).toBe(0);
    expect(minutesWaiting({ steps: [] }, at('12:30'))).toBe(0);
  });

  it('is late from LATE_AFTER_MINUTES while new or being made, never once ready or done', () => {
    expect(LATE_AFTER_MINUTES).toBe(10);
    expect(isLate(ticket('new'), '2026-12-10T12:09:59+08:00')).toBe(false);
    expect(isLate(ticket('new'), at('12:10'))).toBe(true);
    expect(isLate(ticket('preparing'), at('12:25'))).toBe(true);
    for (const s of ['ready', 'served', 'cancelled'] as const) {
      expect(isLate(ticket(s), at('12:25'))).toBe(false);
    }
  });
});
