import { describe, expect, it } from 'vitest';
import { demoShop } from './demo';
import {
  cartFingerprint,
  emptyBook,
  MAX_LINES,
  placeOrder,
  priceLine,
  type CartLine,
  type PlaceInput
} from './order';
import { setSoldOut, type Shop } from './shop';

const AT = '2026-12-10T12:30:00+08:00';
const KEY = 'k-0001-abcdef';

const kopiPeng: CartLine = {
  itemId: 'kopi',
  qty: 2,
  choices: { temp: ['ais'], milk: ['susu'], sugar: ['kurang'] }
};
const nasiLemak: CartLine = {
  itemId: 'nasi-lemak-biasa',
  qty: 1,
  choices: { addons: ['telur-goreng', 'ayam-goreng'] },
  note: '  sambal asing  '
};
const ckt: CartLine = {
  itemId: 'ckt-biasa',
  qty: 1,
  choices: { spicy: ['pedas'], size: ['besar'] }
};

function input(lines: CartLine[], over: Partial<PlaceInput> = {}): PlaceInput {
  return { orderId: 'o1', clientKey: KEY, tableId: 't3', lines, at: AT, ...over };
}

function must<T>(r: { ok: true; value: T } | { ok: false; error: Error }): T {
  if (!r.ok) throw r.error;
  return r.value;
}

describe('priceLine', () => {
  it('adds option surcharges and multiplies by the quantity, in sen', () => {
    const line = must(priceLine(demoShop(), kopiPeng, 'L1'));
    // Kopi 180 + ais 30 = 210 x 2
    expect(line.lineTotal).toBe(420);
    expect(line.unitPrice).toBe(180);
    expect(line.options.map((o) => o.optionId)).toEqual(['ais', 'susu', 'kurang']);
  });

  it('applies a cheaper option (kopi-O) and keeps the options in menu order', () => {
    const line = must(
      priceLine(
        demoShop(),
        { itemId: 'kopi', qty: 1, choices: { sugar: ['kosong'], milk: ['o'], temp: ['hot'] } },
        'L1'
      )
    );
    expect(line.lineTotal).toBe(160);
    expect(line.options.map((o) => o.groupId)).toEqual(['temp', 'milk', 'sugar']);
  });

  it('trims the note and leaves it out when empty', () => {
    expect(must(priceLine(demoShop(), nasiLemak, 'L1')).note).toBe('sambal asing');
    expect('note' in must(priceLine(demoShop(), { ...nasiLemak, note: '   ' }, 'L1'))).toBe(false);
  });

  it.each<[string, CartLine, string]>([
    ['an unknown item', { itemId: 'roti', qty: 1 }, 'item_unknown'],
    ['qty 0', { ...ckt, qty: 0 }, 'qty_invalid'],
    ['qty 21', { ...ckt, qty: 21 }, 'qty_invalid'],
    ['qty 1.5', { ...ckt, qty: 1.5 }, 'qty_invalid'],
    ['a note over 80 characters', { ...ckt, note: 'x'.repeat(81) }, 'note_too_long'],
    [
      'a required choice left out',
      { itemId: 'ckt-biasa', qty: 1, choices: { size: ['biasa'] } },
      'choice_missing'
    ],
    [
      'two options in a pick-one group',
      { ...ckt, choices: { spicy: ['pedas', 'sikit'], size: ['biasa'] } },
      'choice_too_many'
    ],
    [
      'the same option twice',
      { ...nasiLemak, choices: { addons: ['sotong', 'sotong'] } },
      'choice_too_many'
    ],
    [
      'three add-ons where two is the most',
      { ...nasiLemak, choices: { addons: ['sotong', 'telur-goreng', 'ayam-goreng'] } },
      'choice_too_many'
    ],
    [
      'an unknown option',
      { ...ckt, choices: { spicy: ['volcano'], size: ['biasa'] } },
      'choice_unknown'
    ],
    [
      'an unknown choice group',
      { ...ckt, choices: { ...ckt.choices, sauce: ['x'] } },
      'choice_group_unknown'
    ]
  ])('refuses %s', (_label, line, key) => {
    const r = priceLine(demoShop(), line, 'L1');
    expect(!r.ok && r.error.key).toBe(key);
  });

  it('refuses a sold-out item and an item of a closed stall', () => {
    const sold = must(setSoldOut(demoShop(), 'ckt-biasa', true));
    expect(((r) => !r.ok && r.error.key)(priceLine(sold, ckt, 'L1'))).toBe('sold_out');
    const shop = demoShop();
    const closed: Shop = {
      ...shop,
      stalls: shop.stalls.map((s) => (s.id === 'ckt' ? { ...s, open: false } : s))
    };
    expect(((r) => !r.ok && r.error.key)(priceLine(closed, ckt, 'L1'))).toBe('stall_closed');
  });

  it('never prices a line below zero', () => {
    const shop = demoShop();
    const cheap: Shop = {
      ...shop,
      items: shop.items.map((i) => (i.id === 'kopi' ? { ...i, price: 10 } : i))
    };
    const line = must(
      priceLine(
        cheap,
        { itemId: 'kopi', qty: 3, choices: { temp: ['hot'], milk: ['o'], sugar: ['normal'] } },
        'L1'
      )
    );
    expect(line.lineTotal).toBe(0);
  });
});

describe('placeOrder', () => {
  it('prices the cart, snapshots names and prices, and makes one ticket per stall', () => {
    const shop = demoShop();
    const placed = must(placeOrder(shop, emptyBook, input([kopiPeng, nasiLemak, ckt])));
    expect(placed.replay).toBe(false);
    const { order } = placed;
    // 420 + (450 + 150 + 550) + (900 + 300)
    expect(order.total).toBe(420 + 1150 + 1200);
    expect(order.lines.map((l) => l.lineId)).toEqual(['o1-L1', 'o1-L2', 'o1-L3']);
    expect(placed.book.orders).toEqual([order]);
    expect(placed.book.tickets.map((t) => [t.id, t.stallId, t.total, t.status])).toEqual([
      ['o1-drinks', 'drinks', 420, 'new'],
      ['o1-nasi-lemak', 'nasi-lemak', 1150, 'new'],
      ['o1-ckt', 'ckt', 1200, 'new']
    ]);
    // A later price change does not touch the placed order.
    const dearer: Shop = {
      ...shop,
      items: shop.items.map((i) => ({ ...i, price: i.price + 100 }))
    };
    expect(dearer.items[0]!.price).toBe(280);
    expect(order.lines[0]!.unitPrice).toBe(180);
  });

  it('the same key with the same cart is a replay: the first order comes back, nothing is added', () => {
    const shop = demoShop();
    const first = must(placeOrder(shop, emptyBook, input([kopiPeng, ckt])));
    // Same cart (choices listed in another order), sent again under a new order id and later.
    const again = must(
      placeOrder(
        shop,
        first.book,
        input(
          [{ ...kopiPeng, choices: { sugar: ['kurang'], milk: ['susu'], temp: ['ais'] } }, ckt],
          { orderId: 'o2', at: '2026-12-10T12:31:00+08:00' }
        )
      )
    );
    expect(again.replay).toBe(true);
    expect(again.order).toBe(first.order);
    expect(again.book).toBe(first.book);
  });

  it('a replay still works when the item went sold out in between', () => {
    const shop = demoShop();
    const first = must(placeOrder(shop, emptyBook, input([ckt])));
    const sold = must(setSoldOut(shop, 'ckt-biasa', true));
    expect(must(placeOrder(sold, first.book, input([ckt]))).replay).toBe(true);
  });

  it('refuses a used key with a different cart', () => {
    const shop = demoShop();
    const first = must(placeOrder(shop, emptyBook, input([ckt])));
    const r = placeOrder(shop, first.book, input([ckt, kopiPeng], { orderId: 'o2' }));
    expect(!r.ok && r.error.key).toBe('client_key_reused');
    const r2 = placeOrder(shop, first.book, input([ckt], { orderId: 'o2', tableId: 't4' }));
    expect(!r2.ok && r2.error.key).toBe('client_key_reused');
  });

  it.each<[string, Partial<PlaceInput>, CartLine[], string]>([
    ['a short key', { clientKey: 'abc' }, [ckt], 'client_key_invalid'],
    ['a key with spaces', { clientKey: 'abc def ghi' }, [ckt], 'client_key_invalid'],
    ['a time without a zone', { at: '2026-12-10T12:30:00' }, [ckt], 'time_invalid'],
    ['an unknown table', { tableId: 't99' }, [ckt], 'table_unknown'],
    ['an empty cart', {}, [], 'cart_empty'],
    ['an empty order id', { orderId: ' ' }, [ckt], 'duplicate_id'],
    ['a bad line', {}, [ckt, { itemId: 'nope', qty: 1 }], 'item_unknown']
  ])('refuses %s', (_label, over, lines, key) => {
    const r = placeOrder(demoShop(), emptyBook, input(lines, over));
    expect(!r.ok && r.error.key).toBe(key);
  });

  it('refuses more than the line limit and an order id that is taken', () => {
    const many = Array.from({ length: MAX_LINES + 1 }, () => ckt);
    const r = placeOrder(demoShop(), emptyBook, input(many));
    expect(!r.ok && r.error.key).toBe('cart_too_big');
    const first = must(placeOrder(demoShop(), emptyBook, input([ckt])));
    const r2 = placeOrder(demoShop(), first.book, input([ckt], { clientKey: 'k-0002-abcdef' }));
    expect(!r2.ok && r2.error.key).toBe('duplicate_id');
  });

  it('cartFingerprint ignores choice order and empty groups, not quantities or notes', () => {
    const a = cartFingerprint('t1', [kopiPeng]);
    expect(
      cartFingerprint('t1', [{ ...kopiPeng, choices: { ...kopiPeng.choices, takeaway: [] } }])
    ).toBe(a);
    expect(cartFingerprint('t1', [{ ...kopiPeng, qty: 3 }])).not.toBe(a);
    expect(cartFingerprint('t1', [{ ...kopiPeng, note: 'x' }])).not.toBe(a);
    expect(cartFingerprint('t2', [kopiPeng])).not.toBe(a);
  });
});
