import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { formatRM, type OrderLine, type Ticket, type TicketStatus } from '@meja/domain';
import { StallStore } from '../state/stall-store';

const LABEL: Record<TicketStatus, string> = {
  new: 'New',
  preparing: 'Being made',
  ready: 'Ready',
  served: 'Served',
  cancelled: 'Cancelled'
};

/** What the one button on a ticket does next. */
const ACTION: Partial<Record<TicketStatus, string>> = {
  new: 'Start making',
  preparing: 'Mark ready',
  ready: 'Mark served'
};

/** The stall's screen: its queue, one step forward per tap, cancel with a reason, and what is owed. */
@Component({
  selector: 'app-stall-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section aria-labelledby="queue-title" data-testid="stall-queue">
      <h1 id="queue-title" tabindex="-1">{{ store.stall()?.name }}: queue</h1>
      @if (message()) {
        <p class="error" role="alert" data-testid="stall-error">{{ message() }}</p>
      }
      <ol class="queue">
        @for (t of store.queue(); track t.id) {
          <li class="card" data-testid="stall-ticket" [attr.data-status]="t.status">
            <div class="card__head">
              <h2 class="card__title">{{ store.tableLabel(t.tableId) }}</h2>
              <span class="badge" [attr.data-status]="t.status" data-testid="stall-ticket-status">
                {{ label(t.status) }}
              </span>
            </div>
            <p class="muted">Ordered {{ time(t) }}</p>
            <ul class="lines">
              @for (l of t.lines; track l.lineId) {
                <li>
                  <strong>{{ l.qty }} × {{ l.name }}</strong>
                  @if (options(l)) {
                    <span> ({{ options(l) }})</span>
                  }
                  @if (l.note) {
                    <span class="note"> · Note: {{ l.note }}</span>
                  }
                </li>
              }
            </ul>
            <p class="muted">{{ rm(t.total) }}</p>
            @if (cancelling() === t.id) {
              <form class="cancel" (submit)="$event.preventDefault(); confirmCancel(t)">
                <label [for]="'why-' + t.id">Why can't you make it? (the table sees this)</label>
                <input
                  [id]="'why-' + t.id"
                  class="input"
                  type="text"
                  maxlength="80"
                  autocomplete="off"
                  [value]="reason()"
                  (input)="reason.set($any($event.target).value)"
                />
                <div class="row">
                  <button type="submit" class="btn btn--primary" data-testid="cancel-confirm">
                    Cancel this ticket
                  </button>
                  <button type="button" class="btn btn--quiet" (click)="cancelling.set(null)">
                    Keep it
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
                    Can't make it
                  </button>
                }
              </div>
            }
          </li>
        } @empty {
          <li class="muted" data-testid="stall-empty">
            No tickets waiting. New orders show up here.
          </li>
        }
      </ol>
    </section>

    <section aria-labelledby="due-title" class="due" data-testid="stall-due">
      <h2 id="due-title">Owed by each table</h2>
      <p class="muted">
        Served tickets are due; the rest are still being made. Nothing is paid in the app.
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Table</th>
            <th scope="col" class="num">Due</th>
            <th scope="col" class="num">Still being made</th>
          </tr>
        </thead>
        <tbody>
          @for (r of store.due(); track r.tableId) {
            <tr data-testid="due-row">
              <th scope="row">{{ store.tableLabel(r.tableId) }}</th>
              <td class="num" data-testid="due-amount">{{ rm(r.due) }}</td>
              <td class="num">{{ rm(r.pending) }}</td>
            </tr>
          } @empty {
            <tr>
              <td colspan="3" class="muted">Nothing yet.</td>
            </tr>
          }
        </tbody>
      </table>
    </section>

    <section aria-labelledby="menu-title" data-testid="stall-menu">
      <h2 id="menu-title">Sold out</h2>
      <p class="muted">Tap an item that ran out; customers see it straight away.</p>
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
              {{ i.name }}: {{ i.soldOut ? 'sold out (tap to sell again)' : 'available' }}
            </button>
          </li>
        }
      </ul>
    </section>

    @if (store.finished().length > 0) {
      <section aria-labelledby="done-title" data-testid="stall-finished">
        <h2 id="done-title">Done</h2>
        <ul class="done">
          @for (t of store.finished(); track t.id) {
            <li>
              {{ store.tableLabel(t.tableId) }} · {{ rm(t.total) }} ·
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
  readonly message = signal('');
  readonly cancelling = signal<string | null>(null);
  readonly reason = signal('');

  rm(sen: number): string {
    return formatRM(sen);
  }

  label(s: TicketStatus): string {
    return LABEL[s];
  }

  action(s: TicketStatus): string {
    return ACTION[s] ?? '';
  }

  /** HH:MM the order came in, in this device's time zone. */
  time(t: Ticket): string {
    const d = new Date(t.steps[0]?.at ?? '');
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  options(l: OrderLine): string {
    return l.options.map((o) => o.optionName).join(', ');
  }

  advance(t: Ticket): void {
    const r = this.store.advance(t.id);
    this.message.set(r.ok ? '' : r.error.message);
  }

  openCancel(t: Ticket): void {
    this.message.set('');
    this.reason.set('');
    this.cancelling.set(t.id);
  }

  confirmCancel(t: Ticket): void {
    const r = this.store.cancel(t.id, this.reason());
    this.message.set(r.ok ? '' : r.error.message);
    if (r.ok) this.cancelling.set(null);
  }
}
