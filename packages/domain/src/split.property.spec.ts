import { describe, expect, it } from 'vitest';
import { demoShop } from './demo';
import { emptyBook, placeOrder, type Book, type CartLine } from './order';
import type { Shop } from './shop';

/** Small seeded PRNG (mulberry32) so every run checks the same carts and a failure can be replayed. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random valid cart for the demo shop: 1-6 lines, each choice group answered within its limits. */
function randomCart(shop: Shop, next: () => number): CartLine[] {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)] as T;
  const n = 1 + Math.floor(next() * 6);
  return Array.from({ length: n }, () => {
    const item = pick(shop.items);
    const choices: Record<string, string[]> = {};
    for (const g of item.choiceGroups) {
      const count = g.min + Math.floor(next() * (g.max - g.min + 1));
      const ids = [...g.options.map((o) => o.id)].sort(() => next() - 0.5).slice(0, count);
      choices[g.id] = ids;
    }
    return { itemId: item.id, qty: 1 + Math.floor(next() * 4), choices };
  });
}

describe('split invariant (2,000 random carts)', () => {
  it('every line is in exactly one ticket of its stall; ticket totals add up to the order total', () => {
    const shop = demoShop();
    let book: Book = emptyBook;
    for (let seed = 1; seed <= 2000; seed++) {
      const next = rng(seed);
      const lines = randomCart(shop, next);
      const r = placeOrder(shop, book, {
        orderId: `o${seed}`,
        clientKey: `key-${String(seed).padStart(6, '0')}`,
        tableId: `t${1 + (seed % 8)}`,
        lines,
        at: '2026-12-10T12:00:00+08:00'
      });
      if (!r.ok) throw new Error(`seed ${seed}: ${r.error.message}`);
      const { order } = r.value;
      const tickets = r.value.book.tickets.filter((t) => t.orderId === order.id);
      const seen = tickets.flatMap((t) => t.lines.map((l) => l.lineId)).sort();
      expect(seen, `seed ${seed}`).toEqual(order.lines.map((l) => l.lineId).sort());
      expect(new Set(seen).size).toBe(seen.length);
      expect(tickets.reduce((s, t) => s + t.total, 0)).toBe(order.total);
      expect(tickets.every((t) => t.lines.every((l) => l.stallId === t.stallId))).toBe(true);
      expect(new Set(tickets.map((t) => t.stallId)).size).toBe(tickets.length);
      expect(tickets.length).toBe(new Set(order.lines.map((l) => l.stallId)).size);
      expect(order.lines.every((l) => Number.isSafeInteger(l.lineTotal) && l.lineTotal >= 0)).toBe(
        true
      );
      book = r.value.book;

      // Sending the same cart again (a retry) never adds a second order.
      const again = placeOrder(shop, book, {
        orderId: `retry${seed}`,
        clientKey: `key-${String(seed).padStart(6, '0')}`,
        tableId: `t${1 + (seed % 8)}`,
        lines,
        at: '2026-12-10T12:00:05+08:00'
      });
      expect(again.ok && again.value.replay && again.value.book === book, `seed ${seed}`).toBe(
        true
      );
    }
    expect(book.orders).toHaveLength(2000);
  });
});
