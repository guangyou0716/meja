import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { formatRM, type Order, type OrderLine, type TicketStatus } from '@meja/domain';
import type { UiKey } from '../i18n/catalog';
import { I18n } from '../i18n/i18n';
import { OrderStore } from '../state/order-store';

const LABEL: Record<TicketStatus, UiKey> = {
  new: 'status.new',
  preparing: 'status.preparing',
  ready: 'status.ready',
  served: 'status.served',
  cancelled: 'status.cancelled'
};

/** The orders placed from this phone for this table, with each stall's part and its status. */
@Component({
  selector: 'app-order-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section aria-labelledby="orders-title" class="orders" data-testid="orders">
      <h2 id="orders-title" tabindex="-1">
        {{ i18n.t('orders.title', { table: i18n.tableLabel(store.table()) }) }}
      </h2>
      @for (order of store.myOrders(); track order.id) {
        <article class="order" data-testid="order">
          <h3>{{ i18n.t('orders.at', { time: time(order), total: rm(order.total) }) }}</h3>
          <ul class="tickets">
            @for (t of store.ticketsOf(order.id); track t.id) {
              <li class="ticket" data-testid="ticket">
                <div class="ticket__head">
                  <span class="ticket__stall">{{
                    i18n.name({ name: t.stallName, names: t.stallNames })
                  }}</span>
                  <span class="badge" [attr.data-status]="t.status" data-testid="ticket-status">
                    {{ label(t.status) }}
                  </span>
                </div>
                <p class="ticket__lines">{{ linesOf(t.lines) }}</p>
                <p class="ticket__pay">{{ i18n.t('orders.pay', { total: rm(t.total) }) }}</p>
                @if (t.cancelReason) {
                  <p class="ticket__lines">
                    {{ i18n.t('orders.reason', { reason: t.cancelReason }) }}
                  </p>
                }
              </li>
            }
          </ul>
        </article>
      } @empty {
        <p class="muted" data-testid="orders-empty">{{ i18n.t('orders.empty') }}</p>
      }
    </section>
  `,
  styles: `
    .orders {
      display: flex;
      flex-direction: column;
      gap: 0.9rem;
    }
    h2 {
      margin: 0;
      font-size: 1.3rem;
    }
    h2:focus {
      outline: none;
    }
    h3 {
      margin: 0 0 0.5rem;
      font-size: 1rem;
    }
    .tickets {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .ticket {
      background: #fff;
      border: 1px solid #e7e0d6;
      border-radius: 0.6rem;
      padding: 0.6rem 0.85rem;
    }
    .ticket__head {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 0.5rem;
    }
    .ticket__stall {
      font-weight: 700;
      overflow-wrap: anywhere;
    }
    .ticket__lines,
    .ticket__pay {
      margin: 0.3rem 0 0;
      color: #44403c;
      overflow-wrap: anywhere;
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
    .muted {
      margin: 0;
      color: #57534e;
    }
  `
})
export class OrderStatus {
  readonly store = inject(OrderStore);
  readonly i18n = inject(I18n);

  rm(sen: number): string {
    return formatRM(sen);
  }

  label(s: TicketStatus): string {
    return this.i18n.t(LABEL[s]);
  }

  /** HH:MM of the order, in the phone's own time zone. */
  time(order: Order): string {
    const d = new Date(order.placedAt);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  /** "2 × Kopi (Iced (ais), Condensed milk, Normal)", one item after another. */
  linesOf(lines: readonly OrderLine[]): string {
    return lines
      .map((l) => {
        const opts = this.i18n.optionList(l.options);
        return `${l.qty} × ${this.i18n.name(l)}${opts ? ` (${opts})` : ''}`;
      })
      .join('; ');
  }
}
