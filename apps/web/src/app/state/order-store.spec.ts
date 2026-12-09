import { TestBed } from '@angular/core/testing';
import { setSoldOut } from '@meja/domain';
import { OrderStore } from './order-store';
import { STORAGE_KEY } from './storage';
import { testProviders } from './test-utils';

function makeStore(): OrderStore {
  TestBed.configureTestingModule({ providers: testProviders() });
  return TestBed.inject(OrderStore);
}

const kopiAis = {
  itemId: 'kopi',
  qty: 2,
  choices: { temp: ['ais'], milk: ['susu'], sugar: ['normal'] }
};
const nasiLemak = { itemId: 'nasi-lemak-biasa', qty: 1 };

describe('OrderStore', () => {
  beforeEach(() => localStorage.clear());

  it('ignores an unknown table from a link', () => {
    const store = makeStore();
    expect(store.chooseTable('t99')).toBe(false);
    expect(store.table()).toBeNull();
    expect(store.chooseTable('t3')).toBe(true);
    expect(store.table()?.label).toBe('Table 3');
  });

  it('prices the cart with choices (iced kopi is RM 2.10 each)', () => {
    const store = makeStore();
    store.chooseTable('t1');
    expect(store.addToCart(kopiAis).ok).toBe(true);
    expect(store.cartCount()).toBe(2);
    expect(store.cartTotal()).toBe(420);
  });

  it('refuses a line the menu does not allow, and leaves the cart as it was', () => {
    const store = makeStore();
    store.chooseTable('t1');
    const r = store.addToCart({ itemId: 'kopi', qty: 1 });
    expect(r.ok).toBe(false);
    expect(store.cart()).toEqual([]);
  });

  it('places one order split into one ticket per stall, then empties the cart', () => {
    const store = makeStore();
    store.chooseTable('t2');
    store.addToCart(kopiAis);
    store.addToCart(nasiLemak);
    const r = store.place();
    expect(r.ok).toBe(true);
    expect(store.cart()).toEqual([]);
    const order = store.myOrders()[0];
    expect(order?.tableId).toBe('t2');
    const tickets = store.ticketsOf(order?.id ?? '');
    expect(tickets.map((t) => t.stallId)).toEqual(['drinks', 'nasi-lemak']);
    expect(tickets.reduce((s, t) => s + t.total, 0)).toBe(order?.total);
    expect(tickets.every((t) => t.status === 'new')).toBe(true);
  });

  it('keeps one client key for the same cart across a failed attempt', () => {
    const store = makeStore();
    store.chooseTable('t2');
    store.addToCart(kopiAis);
    // The kopi sells out between "add" and "place": the first attempt is refused...
    const shop = store.shop();
    const sold = setSoldOut(shop, 'kopi', true);
    if (!sold.ok) throw sold.error;
    store.shop.set(sold.value);
    expect(store.place().ok).toBe(false);
    // ...it comes back, the customer taps again with the same cart: exactly one order.
    store.shop.set(shop);
    expect(store.place().ok).toBe(true);
    expect(store.book().orders).toHaveLength(1);
    // The first id made was the cart's key; the failed attempt did not make a new one.
    expect(store.book().orders[0]?.clientKey).toBe('test-id-0001');
  });

  it('a changed cart after a failed attempt gets a new key (not refused as a reused key)', () => {
    const store = makeStore();
    store.chooseTable('t2');
    store.addToCart(kopiAis);
    store.addToCart(nasiLemak);
    const shop = store.shop();
    const sold = setSoldOut(shop, 'nasi-lemak-biasa', true);
    if (!sold.ok) throw sold.error;
    store.shop.set(sold.value);
    expect(store.place().ok).toBe(false);
    store.removeLine(1);
    const r = store.place();
    expect(r.ok).toBe(true);
    expect(store.book().orders).toHaveLength(1);
    expect(store.book().orders[0]?.clientKey).not.toBe('test-id-0001');
  });

  it('changing quantity to 0 removes the line', () => {
    const store = makeStore();
    store.chooseTable('t1');
    store.addToCart(kopiAis);
    store.setQty(0, 3);
    expect(store.cartCount()).toBe(3);
    store.setQty(0, 0);
    expect(store.cart()).toEqual([]);
  });

  it('changing table empties the cart; orders are shown per table', () => {
    const store = makeStore();
    store.chooseTable('t1');
    store.addToCart(nasiLemak);
    store.place();
    store.chooseTable('t4');
    expect(store.myOrders()).toEqual([]);
    store.addToCart(nasiLemak);
    store.chooseTable('t5');
    expect(store.cart()).toEqual([]);
    store.chooseTable('t1');
    expect(store.myOrders()).toHaveLength(1);
  });

  it('saves to localStorage and a new app on the same phone gets it back', () => {
    const store = makeStore();
    store.chooseTable('t6');
    store.addToCart(nasiLemak);
    TestBed.tick();
    expect(localStorage.getItem(STORAGE_KEY)).toContain('"t6"');
    TestBed.resetTestingModule();
    const again = makeStore();
    expect(again.tableId()).toBe('t6');
    expect(again.cart()).toEqual([nasiLemak]);
  });
});
