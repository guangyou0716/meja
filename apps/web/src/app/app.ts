import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  signal
} from '@angular/core';
import { formatRM } from '@meja/domain';
import { Cart } from './cart/cart';
import type { UiKey } from './i18n/catalog';
import { I18n } from './i18n/i18n';
import { LangSwitch } from './i18n/lang-switch';
import { ItemSheet } from './item/item-sheet';
import { Menu } from './menu/menu';
import { OrderStore } from './state/order-store';
import { OrderStatus } from './status/order-status';
import { UpdateBanner } from './update/update-banner';

export type View =
  { kind: 'menu' } | { kind: 'item'; itemId: string } | { kind: 'cart' } | { kind: 'orders' };

/** The customer screen: pick the table (or come from its QR link), browse, add, place, follow. */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Menu, ItemSheet, Cart, OrderStatus, LangSwitch, UpdateBanner],
  template: `
    <header class="top">
      <div class="top__brand">
        <span class="logo" aria-hidden="true">meja</span>
        <span class="top__shop"
          >Kopitiam Contoh <span class="demo">{{ i18n.t('app.demo') }}</span></span
        >
      </div>
      @if (store.table(); as table) {
        <div class="top__table">
          <span data-testid="table-name">{{ i18n.tableLabel(table) }}</span>
          <button type="button" class="btn btn--quiet btn--small" (click)="changeTable()">
            {{ i18n.t('top.changeTable') }}
          </button>
        </div>
      }
      <app-lang-switch />
    </header>

    <app-update-banner />
    <main class="main" #main>
      @if (!store.table()) {
        <section aria-labelledby="pick-title" data-testid="table-picker">
          <h1 id="pick-title" tabindex="-1">{{ i18n.t('pick.title') }}</h1>
          <p class="muted">{{ i18n.t('pick.help') }}</p>
          <ul class="tables">
            @for (t of store.shop().tables; track t.id) {
              <li>
                <button type="button" class="btn table-btn" (click)="pickTable(t.id)">
                  {{ i18n.tableLabel(t) }}
                </button>
              </li>
            }
          </ul>
        </section>
      } @else {
        <h1 class="visually-hidden">
          {{ i18n.t('order.heading', { table: i18n.tableLabel(store.table()) }) }}
        </h1>
        <nav class="tabs" [attr.aria-label]="i18n.t('tabs.label')">
          <button
            type="button"
            class="tab"
            [attr.aria-current]="view().kind === 'menu' || view().kind === 'item' ? 'page' : null"
            (click)="go({ kind: 'menu' })"
          >
            {{ i18n.t('tabs.menu') }}
          </button>
          <button
            type="button"
            class="tab"
            data-testid="tab-cart"
            [attr.aria-current]="view().kind === 'cart' ? 'page' : null"
            (click)="go({ kind: 'cart' })"
          >
            {{ i18n.t('tabs.cart', { n: store.cartCount() }) }}
          </button>
          <button
            type="button"
            class="tab"
            data-testid="tab-orders"
            [attr.aria-current]="view().kind === 'orders' ? 'page' : null"
            (click)="go({ kind: 'orders' })"
          >
            {{ i18n.t('tabs.placed', { n: store.myOrders().length }) }}
          </button>
        </nav>
        @if (notice(); as key) {
          <p class="notice" role="status" data-testid="notice">{{ i18n.t(key) }}</p>
        }
        @switch (view().kind) {
          @case ('item') {
            <app-item-sheet [itemId]="itemId()" (done)="go({ kind: 'menu' })" />
          }
          @case ('cart') {
            <app-cart (back)="go({ kind: 'menu' })" (placed)="onPlaced()" />
          }
          @case ('orders') {
            <app-order-status />
          }
          @default {
            <app-menu (pick)="go({ kind: 'item', itemId: $event })" />
          }
        }
        @if (view().kind === 'menu' && store.cartCount() > 0) {
          <div class="cartbar">
            <button
              type="button"
              class="btn btn--primary cartbar__btn"
              data-testid="cartbar"
              (click)="go({ kind: 'cart' })"
            >
              {{
                i18n.t(store.cartCount() === 1 ? 'cartbar.one' : 'cartbar.many', {
                  n: store.cartCount(),
                  total: rm(store.cartTotal())
                })
              }}
            </button>
          </div>
        }
      }
    </main>
    <footer class="foot">
      {{ i18n.t('foot.customer') }}
      <nav [attr.aria-label]="i18n.t('foot.stallNav')" class="foot__stalls">
        {{ i18n.t('foot.stallStaff') }}
        @for (s of store.shop().stalls; track s.id) {
          <a [href]="'?stall=' + s.id">{{ i18n.name(s) }}</a>
        }
      </nav>
    </footer>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 100dvh;
    }
    .top {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 0.5rem 1rem;
      padding: 0.6rem 1rem;
      background: #7c2d12;
      color: #fff7ed;
    }
    .top__brand {
      display: flex;
      align-items: baseline;
      gap: 0.6rem;
      min-width: 0;
    }
    .logo {
      font-weight: 800;
      font-size: 1.35rem;
      letter-spacing: 0.02em;
    }
    .top__shop {
      overflow-wrap: anywhere;
    }
    .demo {
      font-size: 0.75rem;
      text-transform: uppercase;
      border: 1px solid currentColor;
      border-radius: 0.3rem;
      padding: 0 0.3rem;
      margin-left: 0.25rem;
    }
    .top__table {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-weight: 700;
    }
    .top .btn--quiet {
      color: #fff7ed;
      border-color: #fed7aa;
    }
    .main {
      flex: 1;
      width: 100%;
      max-width: 42rem;
      margin: 0 auto;
      padding: 1rem 1rem 0.5rem;
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    h1 {
      font-size: 1.4rem;
      margin: 0 0 0.5rem;
    }
    h1:focus {
      outline: none;
    }
    .tables {
      list-style: none;
      margin: 1rem 0 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
      gap: 0.6rem;
    }
    .table-btn {
      width: 100%;
      min-height: 3.25rem;
    }
    .tabs {
      display: flex;
      gap: 0.25rem;
      border-bottom: 2px solid #e7e0d6;
    }
    .tab {
      font: inherit;
      background: none;
      border: 0;
      border-bottom: 3px solid transparent;
      margin-bottom: -2px;
      /* Shrink and wrap on a 320 px phone instead of hiding the last tab behind a scroll. */
      flex: 0 1 auto;
      padding: 0.6rem 0.6rem;
      min-height: 44px;
      color: #44403c;
      cursor: pointer;
      text-align: center;
    }
    .tab[aria-current='page'] {
      border-bottom-color: #b45309;
      color: #1c1917;
      font-weight: 700;
    }
    .notice {
      margin: 0;
      background: #ecfdf5;
      color: #065f46;
      border-radius: 0.5rem;
      padding: 0.6rem 0.85rem;
    }
    .muted {
      color: #57534e;
      margin: 0;
    }
    /* Sticky inside the page column (not fixed), so it never covers the last menu items. */
    .cartbar {
      position: sticky;
      bottom: 0;
      margin: 0 -1rem;
      padding: 0.6rem 1rem calc(0.6rem + env(safe-area-inset-bottom));
      background: linear-gradient(transparent, #faf7f2 35%);
      display: flex;
      justify-content: center;
    }
    .cartbar__btn {
      width: 100%;
      max-width: 40rem;
      min-height: 3rem;
    }
    .foot__stalls {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      align-items: center;
      gap: 0 1rem;
      margin-top: 0.4rem;
    }
    .foot__stalls a {
      color: #7c2d12;
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      padding: 0 0.25rem;
    }
    .foot {
      text-align: center;
      color: #57534e;
      font-size: 0.85rem;
      padding: 1rem;
    }
  `
})
export class App {
  readonly store = inject(OrderStore);
  readonly i18n = inject(I18n);
  private readonly injector = inject(Injector);
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly view = signal<View>({ kind: 'menu' });
  readonly notice = signal<UiKey | null>(null);

  constructor() {
    const table = new URLSearchParams(globalThis.location?.search ?? '').get('table');
    if (table !== null) this.store.chooseTable(table);
  }

  itemId(): string {
    const v = this.view();
    return v.kind === 'item' ? v.itemId : '';
  }

  rm(sen: number): string {
    return formatRM(sen);
  }

  go(next: View): void {
    if (next.kind !== 'orders') this.notice.set(null);
    this.view.set(next);
    this.focusHeading();
  }

  pickTable(id: string): void {
    this.store.chooseTable(id);
    this.go({ kind: 'menu' });
  }

  changeTable(): void {
    this.store.clearTable();
    this.notice.set(null);
    this.view.set({ kind: 'menu' });
    this.focusHeading();
  }

  onPlaced(): void {
    this.view.set({ kind: 'orders' });
    this.notice.set('notice.placed');
    this.focusHeading();
  }

  /** After a screen change, move focus to its heading so screen readers announce the new screen. */
  private focusHeading(): void {
    afterNextRender(
      () => {
        const h = (this.host.nativeElement as HTMLElement).querySelector<HTMLElement>(
          'main h2[tabindex], main h1[tabindex]'
        );
        h?.focus();
      },
      { injector: this.injector }
    );
  }
}
