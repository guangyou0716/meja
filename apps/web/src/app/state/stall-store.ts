import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import {
  advanceTicket,
  amountsDue,
  cancelTicket,
  demoShop,
  emptyBook,
  NEXT_STATUS,
  stallQueue,
  updateTicket,
  type AmountDue,
  type Book,
  type Result,
  type Shop,
  type Ticket
} from '@meja/domain';
import { CLOCK } from './clock';
import { load, saveBook, watchOtherTabs } from './storage';

/**
 * The stall's side of the app: its queue of tickets from the book saved on this device, and the
 * steps it takes. Changes are saved as the book only (see `saveBook`), and tickets that other
 * tabs (customers ordering) add or change arrive without a reload.
 */
@Injectable({ providedIn: 'root' })
export class StallStore {
  private readonly clock = inject(CLOCK);
  private readonly storage: Storage | null =
    typeof localStorage === 'undefined' ? null : localStorage;

  readonly shop = signal<Shop>(demoShop());
  readonly book = signal<Book>(emptyBook);
  readonly stallId = signal<string | null>(null);

  readonly stall = computed(() => this.shop().stalls.find((s) => s.id === this.stallId()) ?? null);

  /** Not yet served or cancelled, oldest first. */
  readonly queue = computed<Ticket[]>(() => {
    const id = this.stallId();
    return id === null ? [] : stallQueue(this.book().tickets, id);
  });

  /** Served and cancelled tickets of this stall, newest first. */
  readonly finished = computed<Ticket[]>(() =>
    this.book()
      .tickets.filter(
        (t) => t.stallId === this.stallId() && (t.status === 'served' || t.status === 'cancelled')
      )
      .slice()
      .reverse()
  );

  /** What each table owes this stall (served = due, open = pending). Money is shown only. */
  readonly due = computed<AmountDue[]>(() =>
    amountsDue(this.book().tickets).filter((r) => r.stallId === this.stallId())
  );

  constructor() {
    const saved = this.storage ? load(this.storage) : null;
    if (saved) this.book.set(saved.book);
    const stop = watchOtherTabs((s) => this.book.set(s.book));
    inject(DestroyRef).onDestroy(stop);
  }

  /** Picks the stall from the link (`?stall=drinks`); unknown ids are ignored. */
  chooseStall(stallId: string): boolean {
    if (!this.shop().stalls.some((s) => s.id === stallId)) return false;
    this.stallId.set(stallId);
    return true;
  }

  tableLabel(tableId: string): string {
    return this.shop().tables.find((t) => t.id === tableId)?.label ?? tableId;
  }

  /** Moves a ticket one step forward (new -> preparing -> ready -> served). */
  advance(ticketId: string): Result<Ticket[]> {
    return this.change(ticketId, (t) => {
      const to = NEXT_STATUS[t.status];
      return to === undefined
        ? advanceTicket(t, t.status, this.clock())
        : advanceTicket(t, to, this.clock());
    });
  }

  /** The stall cannot make this ticket (only while it is new); the table sees the reason. */
  cancel(ticketId: string, reason: string): Result<Ticket[]> {
    return this.change(ticketId, (t) => cancelTicket(t, reason, this.clock()));
  }

  private change(ticketId: string, f: (t: Ticket) => Result<Ticket>): Result<Ticket[]> {
    // Start from what is saved now, so a ticket another tab just added or moved is not lost.
    const saved = this.storage ? load(this.storage) : null;
    const base = saved ? saved.book : this.book();
    const r = updateTicket(base.tickets, ticketId, f);
    if (r.ok) {
      const next: Book = { ...base, tickets: r.value };
      this.book.set(next);
      if (this.storage) saveBook(this.storage, next);
    }
    return r;
  }
}
