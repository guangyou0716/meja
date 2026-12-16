import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked
} from '@angular/core';
import {
  formatRM,
  isLate,
  minutesWaiting,
  type DomainError,
  type OrderLine,
  type Ticket,
  type TicketStatus
} from '@meja/domain';
import type { UiKey } from '../i18n/catalog';
import { I18n } from '../i18n/i18n';
import { CLOCK } from '../state/clock';
import { StallStore } from '../state/stall-store';
import { arrivedTickets, CHIME, loadAlertOn, saveAlertOn } from './ticket-alert';

/** How often the ticket ages on the stall screen are brought up to date. */
export const AGE_REFRESH_MS = 30_000;

const LABEL: Record<TicketStatus, UiKey> = {
  new: 'stall.new',
  preparing: 'status.preparing',
  ready: 'status.ready',
  served: 'status.served',
  cancelled: 'status.cancelled'
};

/** What the one button on a ticket does next. */
const ACTION: Partial<Record<TicketStatus, UiKey>> = {
  new: 'action.new',
  preparing: 'action.preparing',
  ready: 'action.ready'
};

/** The stall's screen: its queue, one step forward per tap, cancel with a reason, and what is owed. */
@Component({
  selector: 'app-stall-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section aria-labelledby="queue-title" data-testid="stall-queue">
      <h1 id="queue-title" tabindex="-1">
        {{ i18n.t('stall.queue', { stall: stallName() }) }}
      </h1>
      <label class="alert-opt">
        <input
          type="checkbox"
          data-testid="alert-toggle"
          [checked]="alertOn()"
          (change)="setAlert($any($event.target).checked)"
        />
        <span>{{ i18n.t('stall.alert') }}</span>
      </label>
      <p class="visually-hidden" aria-live="polite" data-testid="stall-announce">
        {{ announcement() }}
      </p>
      @if (message(); as e) {
        <p class="error" role="alert" data-testid="stall-error">{{ i18n.error(e) }}</p>
      }
      <ol class="queue">
        @for (t of store.queue(); track t.id) {
          <li
            class="card"
            data-testid="stall-ticket"
            [attr.data-status]="t.status"
            [class.card--late]="late(t)"
          >
            <div class="card__head">
              <h2 class="card__title">{{ table(t.tableId) }}</h2>
              <span class="badge" [attr.data-status]="t.status" data-testid="stall-ticket-status">
                {{ label(t.status) }}
              </span>
            </div>
            <p class="muted">
              {{ i18n.t('stall.ordered', { time: time(t) }) }} ·
              <span data-testid="ticket-age">{{ age(t) }}</span>
              @if (late(t)) {
                <strong class="late" data-testid="ticket-late">{{ i18n.t('stall.late') }}</strong>
              }
            </p>
            <ul class="lines">
              @for (l of t.lines; track l.lineId) {
                <li>
                  <strong>{{ l.qty }} × {{ i18n.name(l) }}</strong>
                  @if (options(l)) {
                    <span> ({{ options(l) }})</span>
                  }
                  @if (l.note) {
                    <span class="note"> · {{ i18n.t('cart.note', { note: l.note }) }}</span>
                  }
                </li>
              }
            </ul>
            <p class="muted">{{ rm(t.total) }}</p>
            @if (cancelling() === t.id) {
              <form class="cancel" (submit)="$event.preventDefault(); confirmCancel(t)">
                <label [for]="'why-' + t.id">{{ i18n.t('stall.why') }}</label>
                <input
                  [id]="'why-' + t.id"
                  data-testid="cancel-reason"
                  class="input"
                  type="text"
                  maxlength="80"
                  autocomplete="off"
                  [value]="reason()"
                  (input)="reason.set($any($event.target).value)"
                />
                <div class="row">
                  <button type="submit" class="btn btn--primary" data-testid="cancel-confirm">
                    {{ i18n.t('stall.cancelConfirm') }}
                  </button>
                  <button type="button" class="btn btn--quiet" (click)="cancelling.set(null)">
                    {{ i18n.t('stall.keep') }}
                  </button>
                </div>
              </form>
            } @else {
              <div class="row">
                <button
                  type="button"
                  class="btn btn--primary"
                  data-testid="advance"
                  (click)="advance(t)"
                >
                  {{ action(t.status) }}
                </button>
                @if (t.status === 'new') {
                  <button
                    type="button"
                    class="btn btn--quiet"
                    data-testid="cancel-open"
                    (click)="openCancel(t)"
                  >
                    {{ i18n.t('stall.cantMake') }}
                  </button>
                }
              </div>
            }
          </li>
        } @empty {
          <li class="muted" data-testid="stall-empty">
            {{ i18n.t('stall.empty') }}
          </li>
        }
      </ol>
    </section>

    <section aria-labelledby="due-title" class="due" data-testid="stall-due">
      <h2 id="due-title">{{ i18n.t('due.title') }}</h2>
      <p class="muted">{{ i18n.t('due.help') }}</p>
      <table>
        <thead>
          <tr>
            <th scope="col">{{ i18n.t('due.table') }}</th>
            <th scope="col" class="num">{{ i18n.t('due.due') }}</th>
            <th scope="col" class="num">{{ i18n.t('due.pending') }}</th>
          </tr>
        </thead>
        <tbody>
          @for (r of store.due(); track r.tableId) {
            <tr data-testid="due-row">
              <th scope="row">{{ table(r.tableId) }}</th>
              <td class="num" data-testid="due-amount">{{ rm(r.due) }}</td>
              <td class="num">{{ rm(r.pending) }}</td>
            </tr>
          } @empty {
            <tr>
              <td colspan="3" class="muted">{{ i18n.t('due.none') }}</td>
            </tr>
          }
        </tbody>
      </table>
    </section>

    <section aria-labelledby="menu-title" data-testid="stall-menu">
      <h2 id="menu-title">{{ i18n.t('soldOut.title') }}</h2>
      <p class="muted">{{ i18n.t('soldOut.help') }}</p>
      <ul class="items">
        @for (i of store.items(); track i.id) {
          <li>
            <button
              type="button"
              class="btn btn--quiet"
              data-testid="sold-out-toggle"
              [attr.aria-pressed]="i.soldOut"
              (click)="store.setSoldOut(i.id, !i.soldOut)"
            >
              {{ i18n.t(i.soldOut ? 'soldOut.on' : 'soldOut.off', { name: i18n.name(i) }) }}
            </button>
          </li>
        }
      </ul>
    </section>

    @if (store.finished().length > 0) {
      <section aria-labelledby="done-title" data-testid="stall-finished">
        <h2 id="done-title">{{ i18n.t('done.title') }}</h2>
        <ul class="done">
          @for (t of store.finished(); track t.id) {
            <li>
              {{ table(t.tableId) }} · {{ rm(t.total) }} ·
              <span class="badge" [attr.data-status]="t.status">{{ label(t.status) }}</span>
              @if (t.cancelReason) {
                <span class="muted"> ({{ t.cancelReason }})</span>
              }
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
    }
    h1 {
      font-size: 1.4rem;
      margin: 0 0 0.75rem;
    }
    h1:focus {
      outline: none;
    }
    h2 {
      font-size: 1.15rem;
      margin: 0;
    }
    .card__title {
      font-size: 1.1rem;
    }
    .queue,
    .lines,
    .done {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .queue {
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
    }
    .card {
      background: #fff;
      border: 1px solid #e7e0d6;
      border-radius: 0.6rem;
      padding: 0.7rem 0.9rem;
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
    }
    .alert-opt {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      min-height: 44px;
      margin-bottom: 0.4rem;
      cursor: pointer;
    }
    .alert-opt input {
      width: 1.25rem;
      height: 1.25rem;
      margin: 0;
      accent-color: #9a3412;
    }
    .card--late {
      border-left: 0.35rem solid #b91c1c;
    }
    .late {
      margin-left: 0.4rem;
      border-radius: 999px;
      padding: 0.05rem 0.55rem;
      background: #fee2e2;
      color: #991b1b;
      white-space: nowrap;
    }
    .card__head,
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }
    .card__head {
      justify-content: space-between;
    }
    .lines li {
      overflow-wrap: anywhere;
    }
    .note {
      color: #7c2d12;
    }
    .muted {
      margin: 0;
      color: #57534e;
    }
    .error {
      margin: 0 0 0.6rem;
      background: #fee2e2;
      color: #991b1b;
      border-radius: 0.5rem;
      padding: 0.6rem 0.85rem;
    }
    .cancel {
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
    }
    .input {
      font: inherit;
      min-height: 44px;
      padding: 0.3rem 0.6rem;
      border: 1px solid #78716c;
      border-radius: 0.4rem;
      width: 100%;
      box-sizing: border-box;
    }
    .badge {
      border-radius: 999px;
      padding: 0.15rem 0.65rem;
      font-size: 0.9rem;
      font-weight: 600;
      background: #e0f2fe;
      color: #075985;
    }
    .badge[data-status='preparing'] {
      background: #fef3c7;
      color: #92400e;
    }
    .badge[data-status='ready'] {
      background: #dcfce7;
      color: #166534;
    }
    .badge[data-status='served'] {
      background: #f5f5f4;
      color: #44403c;
    }
    .badge[data-status='cancelled'] {
      background: #fee2e2;
      color: #991b1b;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 0.5rem;
    }
    th,
    td {
      text-align: left;
      padding: 0.4rem 0.5rem;
      border-bottom: 1px solid #e7e0d6;
    }
    .num {
      text-align: right;
    }
    /* Amounts stay on one line on a 320 px phone; headers and table names may wrap. */
    td.num {
      white-space: nowrap;
    }
    .items {
      list-style: none;
      margin: 0.5rem 0 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
    }
    .items button {
      width: 100%;
      text-align: left;
      overflow-wrap: anywhere;
    }
    .done li {
      padding: 0.25rem 0;
      overflow-wrap: anywhere;
    }
  `
})
export class StallScreen {
  readonly store = inject(StallStore);
  readonly i18n = inject(I18n);
  /** The last refused step, shown in the chosen language (and re-shown if the language changes). */
  readonly message = signal<DomainError | null>(null);
  readonly cancelling = signal<string | null>(null);
  readonly reason = signal('');
  private readonly clock = inject(CLOCK);
  /** "Now" for the ticket ages: read from the injected clock, refreshed on a timer. */
  readonly now = signal(this.clock());

  private readonly chime = inject(CHIME);
  private readonly storage: Storage | null =
    typeof localStorage === 'undefined' ? null : localStorage;
  /** This device's choice: ring (sound + vibration) when a new ticket arrives. Off by default. */
  readonly alertOn = signal(loadAlertOn(this.storage));
  /** Tables of the tickets that arrived last, read out by screen readers (polite live region). */
  private readonly arrived = signal<readonly string[]>([]);
  readonly announcement = computed(() => {
    const tables = this.arrived();
    return tables.length === 0
      ? ''
      : this.i18n.t('stall.arrived', { tables: tables.map((id) => this.table(id)).join(', ') });
  });
  /** Ticket ids already seen on this screen; null until the first queue is read. */
  private known: Set<string> | null = null;

  constructor() {
    // Tickets already queued when the screen opens are not "new arrivals"; later ones are.
    effect(() => {
      const queue = this.store.queue();
      if (this.known === null) {
        this.known = new Set(queue.map((t) => t.id));
        return;
      }
      const fresh = arrivedTickets(this.known, queue);
      for (const t of queue) this.known.add(t.id);
      if (fresh.length === 0) return;
      this.arrived.set(fresh.map((t) => t.tableId));
      if (untracked(this.alertOn)) this.chime.ring();
    });

    // Timers in a hidden tab may be slowed down by the browser, so also refresh when it is shown.
    const doc = inject(DOCUMENT);
    const refresh = (): void => this.now.set(this.clock());
    const onVisible = (): void => {
      if (doc.visibilityState === 'visible') refresh();
    };
    const timer = setInterval(refresh, AGE_REFRESH_MS);
    doc.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      doc.removeEventListener('visibilitychange', onVisible);
    });
  }

  stallName(): string {
    const stall = this.store.stall();
    return stall ? this.i18n.name(stall) : '';
  }

  /** A table's label in the chosen language (the id if the table is gone from the shop). */
  table(tableId: string): string {
    return this.i18n.tableLabel(
      this.store.shop().tables.find((t) => t.id === tableId),
      tableId
    );
  }

  rm(sen: number): string {
    return formatRM(sen);
  }

  label(s: TicketStatus): string {
    return this.i18n.t(LABEL[s]);
  }

  action(s: TicketStatus): string {
    const key = ACTION[s];
    return key ? this.i18n.t(key) : '';
  }

  /** HH:MM the order came in, in this device's time zone. */
  time(t: Ticket): string {
    const d = new Date(t.steps[0]?.at ?? '');
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  /** Turned on by a tap, so the browser lets the page play the chime from then on. */
  setAlert(on: boolean): void {
    this.alertOn.set(on);
    saveAlertOn(this.storage, on);
    if (on) this.chime.prime();
  }

  /** "Just in" for the first minute, then "Waiting N min" (since the order came in). */
  age(t: Ticket): string {
    const min = minutesWaiting(t, this.now());
    return min < 1 ? this.i18n.t('stall.justIn') : this.i18n.t('stall.waiting', { min });
  }

  late(t: Ticket): boolean {
    return isLate(t, this.now());
  }

  options(l: OrderLine): string {
    return this.i18n.optionList(l.options);
  }

  advance(t: Ticket): void {
    const r = this.store.advance(t.id);
    this.message.set(r.ok ? null : r.error);
  }

  openCancel(t: Ticket): void {
    this.message.set(null);
    this.reason.set('');
    this.cancelling.set(t.id);
  }

  confirmCancel(t: Ticket): void {
    const r = this.store.cancel(t.id, this.reason());
    this.message.set(r.ok ? null : r.error);
    if (r.ok) this.cancelling.set(null);
  }
}
