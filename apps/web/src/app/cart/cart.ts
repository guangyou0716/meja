import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { formatRM, MAX_QTY, type DomainError, type OrderLine } from '@meja/domain';
import type { UiKey } from '../i18n/catalog';
import { I18n } from '../i18n/i18n';
import { OrderStore } from '../state/order-store';

/** The cart: lines with choices and price, change quantity, then place the order for the table. */
@Component({
  selector: 'app-cart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section aria-labelledby="cart-title" class="cart" data-testid="cart">
      <h2 id="cart-title" tabindex="-1">
        {{ i18n.t('cart.title', { table: i18n.tableLabel(store.table()) }) }}
      </h2>
      @if (store.pricedCart().length === 0) {
        <p class="muted" data-testid="cart-empty">{{ i18n.t('cart.empty') }}</p>
        <button type="button" class="btn" (click)="back.emit()">{{ i18n.t('item.back') }}</button>
      } @else {
        <ul class="lines">
          @for (p of store.pricedCart(); track p.index) {
            <li class="line" data-testid="cart-line">
              @if (p.priced.ok) {
                <div class="line__main">
                  <span class="line__name">{{ i18n.name(p.priced.value) }}</span>
                  <span class="line__price">{{ rm(p.priced.value.lineTotal) }}</span>
                </div>
                @if (p.priced.value.options.length > 0) {
                  <p class="line__opts">{{ options(p.priced.value) }}</p>
                }
                @if (p.priced.value.note) {
                  <p class="line__opts">{{ i18n.t('cart.note', { note: p.priced.value.note }) }}</p>
                }
              } @else {
                <p class="error" role="alert" data-testid="line-error">
                  {{ i18n.error(p.priced.error) }}
                </p>
              }
              <div
                class="qty"
                role="group"
                [attr.aria-label]="i18n.t('cart.qtyOf', { name: nameOf(p.line.itemId) })"
              >
                <button
                  type="button"
                  class="btn btn--icon"
                  [attr.aria-label]="
                    p.line.qty === 1
                      ? i18n.t('cart.remove', { name: nameOf(p.line.itemId) })
                      : i18n.t('item.less')
                  "
                  (click)="store.setQty(p.index, p.line.qty - 1)"
                >
                  −
                </button>
                <output data-testid="line-qty">{{ p.line.qty }}</output>
                <button
                  type="button"
                  class="btn btn--icon"
                  [attr.aria-label]="i18n.t('item.more')"
                  [disabled]="p.line.qty >= maxQty"
                  (click)="store.setQty(p.index, p.line.qty + 1)"
                >
                  +
                </button>
              </div>
            </li>
          }
        </ul>
        <p class="total">
          <span>{{ i18n.t('cart.total') }}</span>
          <strong data-testid="cart-total">{{ rm(store.cartTotal()) }}</strong>
        </p>
        <p class="muted small">{{ i18n.t('cart.payEach') }}</p>
        @if (error(); as e) {
          <p class="error" role="alert" data-testid="place-error">
            {{ errorText(e) }}
          </p>
        }
        <div class="actions">
          <button type="button" class="btn btn--quiet" (click)="back.emit()">
            {{ i18n.t('cart.addMore') }}
          </button>
          <button
            type="button"
            class="btn btn--primary"
            data-testid="place-order"
            [disabled]="hasBadLine()"
            (click)="place()"
          >
            {{ i18n.t('cart.place') }}
          </button>
        </div>
      }
    </section>
  `,
  styles: `
    .cart {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    h2 {
      margin: 0;
      font-size: 1.3rem;
    }
    h2:focus {
      outline: none;
    }
    .lines {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .line {
      background: #fff;
      border: 1px solid #e7e0d6;
      border-radius: 0.6rem;
      padding: 0.6rem 0.85rem;
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
    }
    .line__main {
      display: flex;
      justify-content: space-between;
      gap: 0.75rem;
      font-weight: 600;
    }
    .line__name {
      overflow-wrap: anywhere;
    }
    .line__price {
      white-space: nowrap;
    }
    .line__opts {
      margin: 0;
      color: #57534e;
      font-size: 0.95rem;
      overflow-wrap: anywhere;
    }
    .qty {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .qty output {
      min-width: 2ch;
      text-align: center;
    }
    .total {
      display: flex;
      justify-content: space-between;
      font-size: 1.15rem;
      margin: 0;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      justify-content: space-between;
    }
    .muted {
      margin: 0;
      color: #57534e;
    }
    .small {
      font-size: 0.9rem;
    }
    .error {
      margin: 0;
      color: #991b1b;
      background: #fef2f2;
      border-radius: 0.5rem;
      padding: 0.5rem 0.75rem;
    }
  `
})
export class Cart {
  readonly store = inject(OrderStore);
  readonly i18n = inject(I18n);
  readonly back = output<void>();
  readonly placed = output<string>();
  /** What went wrong placing the order: a domain error, or no table chosen. */
  readonly error = signal<DomainError | Extract<UiKey, 'cart.noTable'> | null>(null);
  readonly maxQty = MAX_QTY;

  rm(sen: number): string {
    return formatRM(sen);
  }

  options(line: OrderLine): string {
    return this.i18n.optionList(line.options);
  }

  nameOf(itemId: string): string {
    const item = this.store.shop().items.find((i) => i.id === itemId);
    return item ? this.i18n.name(item) : itemId;
  }

  errorText(e: DomainError | 'cart.noTable'): string {
    return e === 'cart.noTable' ? this.i18n.t(e) : this.i18n.error(e);
  }

  hasBadLine(): boolean {
    return this.store.pricedCart().some((p) => !p.priced.ok);
  }

  place(): void {
    this.error.set(null);
    const r = this.store.place();
    if (r.ok) {
      this.placed.emit(r.value.order.id);
      return;
    }
    this.error.set(r.error === 'no_table' ? 'cart.noTable' : r.error);
  }
}
