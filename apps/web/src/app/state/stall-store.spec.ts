import { TestBed } from '@angular/core/testing';
import { CLOCK } from './clock';
import { OrderStore } from './order-store';
import { saveBook, STORAGE_KEY } from './storage';
import { StallStore } from './stall-store';
import { testProviders } from './test-utils';

const kopi = {
  itemId: 'kopi',
  qty: 1,
  choices: { temp: ['hot'], milk: ['susu'], sugar: ['normal'] }
};
const nasiLemak = { itemId: 'nasi-lemak-biasa', qty: 2 };

/** A customer places one order from t2 with a drink and a rice dish; the book is saved. */
function customerOrders(): void {
  const customer = TestBed.inject(OrderStore);
  customer.chooseTable('t2');
  customer.addToCart(kopi);
  customer.addToCart(nasiLemak);
  expect(customer.place().ok).toBe(true);
  TestBed.tick();
}

function stallApp(stallId: string): StallStore {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: testProviders('2026-03-02T04:30:00.000Z') });
  const s = TestBed.inject(StallStore);
  expect(s.chooseStall(stallId)).toBe(true);
  return s;
}

describe('StallStore', () => {
  beforeEach(() => localStorage.clear());

  it('ignores an unknown stall in the link', () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    const s = TestBed.inject(StallStore);
    expect(s.chooseStall('nope')).toBe(false);
    expect(s.stall()).toBeNull();
    expect(s.queue()).toEqual([]);
  });

  it('shows only this stall its own ticket of an order made on another phone', () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    customerOrders();
    const drinks = stallApp('drinks');
    expect(drinks.queue().map((t) => [t.stallId, t.tableId, t.status])).toEqual([
      ['drinks', 't2', 'new']
    ]);
    const rice = stallApp('nasi-lemak');
    expect(rice.queue().map((t) => t.lines[0]?.name)).toEqual(['Nasi lemak']);
    expect(stallApp('ckt').queue()).toEqual([]);
  });

  it('moves a ticket new -> preparing -> ready -> served, then it leaves the queue', () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    customerOrders();
    const s = stallApp('drinks');
    const id = s.queue()[0]?.id ?? '';
    for (const status of ['preparing', 'ready']) {
      expect(s.advance(id).ok).toBe(true);
      expect(s.queue()[0]?.status).toBe(status);
    }
    expect(s.advance(id).ok).toBe(true);
    expect(s.queue()).toEqual([]);
    expect(s.finished().map((t) => t.status)).toEqual(['served']);
    // A served ticket cannot move again.
    const again = s.advance(id);
    expect(again.ok).toBe(false);
    expect(s.finished()[0]?.steps.map((x) => x.status)).toEqual([
      'new',
      'preparing',
      'ready',
      'served'
    ]);
  });

  it('cancel needs a reason and only works on a new ticket', () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    customerOrders();
    const s = stallApp('drinks');
    const id = s.queue()[0]?.id ?? '';
    expect(s.cancel(id, '   ').ok).toBe(false);
    expect(s.queue()).toHaveLength(1);
    expect(s.cancel(id, 'Out of kopi').ok).toBe(true);
    expect(s.queue()).toEqual([]);
    expect(s.finished()[0]?.cancelReason).toBe('Out of kopi');
    expect(s.due()).toEqual([]); // a cancelled ticket is not owed
  });

  it('amounts due: served counts as due, open as pending, per table', () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    customerOrders();
    const s = stallApp('nasi-lemak');
    expect(s.due()).toEqual([{ stallId: 'nasi-lemak', tableId: 't2', due: 0, pending: 900 }]);
    const id = s.queue()[0]?.id ?? '';
    s.advance(id);
    s.advance(id);
    s.advance(id);
    expect(s.due()).toEqual([{ stallId: 'nasi-lemak', tableId: 't2', due: 900, pending: 0 }]);
  });

  it('saves only the book: the customer table and cart in storage are kept', () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    const customer = TestBed.inject(OrderStore);
    customer.chooseTable('t2');
    customer.addToCart(kopi);
    customer.addToCart(nasiLemak);
    customer.place();
    customer.addToCart(nasiLemak);
    TestBed.tick();
    const s = stallApp('drinks');
    s.advance(s.queue()[0]?.id ?? '');
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      data: { tableId: string; cart: unknown[]; book: { tickets: { status: string }[] } };
    };
    expect(saved.data.tableId).toBe('t2');
    expect(saved.data.cart).toHaveLength(1);
    expect(saved.data.book.tickets.map((t) => t.status)).toContain('preparing');
  });

  it('picks up a ticket another tab adds, and a customer picks up a status change', () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    const customer = TestBed.inject(OrderStore);
    const before = customer.book();
    expect(before.tickets).toHaveLength(0);
    // The stall screen of ANOTHER tab saves a changed book: simulate the storage event.
    customer.chooseTable('t2');
    customer.addToCart(nasiLemak);
    customer.place();
    TestBed.tick();
    const placed = customer.book();
    const changed = {
      ...placed,
      tickets: placed.tickets.map((t) => ({ ...t, status: 'preparing' as const }))
    };
    saveBook(localStorage, changed);
    const newValue = localStorage.getItem(STORAGE_KEY);
    dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue }));
    expect(customer.book().tickets[0]?.status).toBe('preparing');
    expect(customer.tableId()).toBe('t2');
    // Another key, or an unreadable value, changes nothing.
    dispatchEvent(new StorageEvent('storage', { key: 'other', newValue: '{}' }));
    dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: 'not json' }));
    expect(customer.book().tickets[0]?.status).toBe('preparing');
  });

  it('uses the clock for each step', () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    customerOrders();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: CLOCK, useValue: () => '2026-03-02T04:45:00.000Z' }]
    });
    const s = TestBed.inject(StallStore);
    s.chooseStall('drinks');
    s.advance(s.queue()[0]?.id ?? '');
    expect(s.queue()[0]?.steps.at(-1)).toEqual({
      status: 'preparing',
      at: '2026-03-02T04:45:00.000Z'
    });
  });

  it('marks its own item sold out, saves it, and the customer shop shows it', () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    const s = TestBed.inject(StallStore);
    s.chooseStall('drinks');
    expect(s.items().map((i) => i.id)).toContain('kopi');
    expect(s.setSoldOut('kopi', true)).toBe(true);
    expect(s.items().find((i) => i.id === 'kopi')?.soldOut).toBe(true);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: testProviders() });
    const customer = TestBed.inject(OrderStore);
    expect(customer.shop().items.find((i) => i.id === 'kopi')?.soldOut).toBe(true);
    customer.chooseTable('t1');
    const r = customer.addToCart(kopi);
    expect(r.ok).toBe(false);
  });

  it('can sell the item again, and refuses an item of another stall or an unknown item', () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    const s = TestBed.inject(StallStore);
    s.chooseStall('drinks');
    s.setSoldOut('kopi', true);
    s.setSoldOut('kopi', false);
    expect(s.items().find((i) => i.id === 'kopi')?.soldOut).toBe(false);
    expect(s.setSoldOut('nasi-lemak-biasa', true)).toBe(false);
    expect(s.setSoldOut('nope', true)).toBe(false);
  });

  it("keeps the customer table, cart and the other tab's sold-out items when it saves", () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    customerOrders();
    const s = stallApp('drinks');
    s.setSoldOut('kopi', true);
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}').data;
    expect(saved.tableId).toBe('t2');
    expect(saved.soldOut).toEqual(['kopi']);
    expect(saved.book.tickets.length).toBe(2);
  });
});
