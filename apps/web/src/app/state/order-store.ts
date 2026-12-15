import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import {
  demoShop,
  emptyBook,
  placeOrder,
  priceLine,
  type Book,
  type CartLine,
  type DomainError,
  type OrderLine,
  type Placed,
  type Result,
  type Shop
} from '@meja/domain';
import { CLOCK, NEW_ID } from './clock';
import { withSoldOut } from './shop-view';
import { load, save, watchOtherTabs } from './storage';

/** One cart line with its price now (or why it cannot be ordered any more). */
export interface PricedCartLine {
  readonly index: number;
  readonly line: CartLine;
  readonly priced: Result<OrderLine>;
}

/**
 * The customer's side of the app: the table, the cart and the orders placed from this phone.
 * State is in signals and saved to localStorage after every change.
 */
@Injectable({ providedIn: 'root' })
export class OrderStore {
  private readonly clock = inject(CLOCK);
  private readonly newId = inject(NEW_ID);
  private readonly storage: Storage | null =
    typeof localStorage === 'undefined' ? null : localStorage;

  /** Item ids the stalls marked sold out (set from the saved state and by other tabs). */
  readonly soldOut = signal<readonly string[]>([]);
  /** The demo shop with the items the stalls marked sold out. */
  readonly shop = computed<Shop>(() => withSoldOut(demoShop(), this.soldOut()));
  readonly book = signal<Book>(emptyBook);
  readonly tableId = signal<string | null>(null);
  readonly cart = signal<readonly CartLine[]>([]);
  /** Client key of the current cart; any change to the cart clears it (a changed cart is a new order). */
  private readonly cartKey = signal<string | null>(null);

  readonly table = computed(() => this.shop().tables.find((t) => t.id === this.tableId()) ?? null);

  readonly pricedCart = computed<PricedCartLine[]>(() =>
    this.cart().map((line, index) => ({
      index,
      line,
      priced: priceLine(this.shop(), line, `cart-${index + 1}`)
    }))
  );

  readonly cartCount = computed(() => this.cart().reduce((n, l) => n + l.qty, 0));
  readonly cartTotal = computed(() =>
    this.pricedCart().reduce((sum, p) => sum + (p.priced.ok ? p.priced.value.lineTotal : 0), 0)
  );

  /** Orders placed from this phone for the current table, newest first. */
  readonly myOrders = computed(() =>
    this.book()
      .orders.filter((o) => o.tableId === this.tableId())
      .slice()
      .reverse()
  );

  constructor() {
    const saved = this.storage ? load(this.storage) : null;
    if (saved) {
      this.tableId.set(saved.tableId);
      this.cart.set(saved.cart);
      this.cartKey.set(saved.cartKey);
      this.book.set(saved.book);
      this.soldOut.set(saved.soldOut);
    }
    effect(() => {
      const state = {
        tableId: this.tableId(),
        cart: this.cart(),
        cartKey: this.cartKey(),
        soldOut: this.soldOut(),
        book: this.book()
      };
      if (this.storage) save(this.storage, state);
    });
    // A stall screen in another tab moves tickets forward: show the new status without a reload.
    // Only the book is taken over; this phone's own table and cart stay as they are.
    const stop = watchOtherTabs((saved) => {
      this.book.set(saved.book);
      this.soldOut.set(saved.soldOut);
    });
    inject(DestroyRef).onDestroy(stop);
  }

  private changeCart(next: (c: readonly CartLine[]) => readonly CartLine[]): void {
    this.cart.update(next);
    this.cartKey.set(null);
  }

  /** Picks the table from a QR link (`?table=t3`); unknown ids are ignored. */
  chooseTable(tableId: string): boolean {
    if (!this.shop().tables.some((t) => t.id === tableId)) return false;
    if (tableId !== this.tableId()) {
      this.tableId.set(tableId);
      this.changeCart(() => []);
    }
    return true;
  }

  clearTable(): void {
    this.tableId.set(null);
    this.changeCart(() => []);
  }

  /** Adds a line after checking it against the menu now. */
  addToCart(line: CartLine): Result<OrderLine> {
    const priced = priceLine(this.shop(), line, 'check');
    if (priced.ok) this.changeCart((c) => [...c, line]);
    return priced;
  }

  setQty(index: number, qty: number): void {
    this.changeCart((c) =>
      qty <= 0
        ? c.filter((_, i) => i !== index)
        : c.map((l, i) => (i === index ? { ...l, qty } : l))
    );
  }

  removeLine(index: number): void {
    this.setQty(index, 0);
  }

  /**
   * Places the cart for the table. The cart gets one client key, kept until the order is placed:
   * if the same cart is sent again (a retry), the domain returns the first order instead of a
   * second one. On success the cart is emptied.
   */
  place(): Result<Placed> | { ok: false; error: DomainError | 'no_table' } {
    const tableId = this.tableId();
    if (tableId === null) return { ok: false, error: 'no_table' };
    let key = this.cartKey();
    if (key === null) {
      key = this.newId();
      this.cartKey.set(key);
    }
    const r = placeOrder(this.shop(), this.book(), {
      orderId: `o-${this.newId()}`,
      clientKey: key,
      tableId,
      lines: this.cart(),
      at: this.clock()
    });
    if (r.ok) {
      this.book.set(r.value.book);
      this.changeCart(() => []);
    }
    return r;
  }

  ticketsOf(orderId: string) {
    return this.book().tickets.filter((t) => t.orderId === orderId);
  }
}
