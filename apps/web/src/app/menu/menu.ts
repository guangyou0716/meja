import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { formatRM, type MenuItem } from '@meja/domain';
import { OrderStore } from '../state/order-store';

/** The menu, one section per stall in the shop's order. */
@Component({
  selector: 'app-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (section of sections(); track section.stall.id) {
      <section
        class="stall"
        [attr.aria-labelledby]="'stall-' + section.stall.id"
        data-testid="stall"
      >
        <h2 [id]="'stall-' + section.stall.id">{{ section.stall.name }}</h2>
        @if (!section.stall.open) {
          <p class="muted" data-testid="stall-closed">Closed now: not taking orders.</p>
        }
        <ul class="items">
          @for (item of section.items; track item.id) {
            <li class="item" [attr.data-testid]="'item-' + item.id">
              <span class="item__name">{{ item.name }}</span>
              <span class="item__price">{{ price(item) }}</span>
              @if (item.soldOut) {
                <span class="tag" data-testid="sold-out">Sold out</span>
              } @else if (section.stall.open) {
                <button
                  type="button"
                  class="btn"
                  [attr.aria-label]="'Add ' + item.name"
                  (click)="pick.emit(item.id)"
                >
                  Add
                </button>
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
    h2 {
      font-size: 1.1rem;
      margin: 0 0 0.5rem;
    }
    .items {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .item {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      align-items: center;
      gap: 0.5rem 0.75rem;
      background: #fff;
      border: 1px solid #e7e0d6;
      border-radius: 0.6rem;
      padding: 0.5rem 0.5rem 0.5rem 0.85rem;
    }
    .item__name {
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .item__price {
      color: #57534e;
      white-space: nowrap;
    }
    .tag {
      color: #9a3412;
      font-weight: 600;
      padding: 0 0.5rem;
    }
    .muted {
      color: #57534e;
      margin: 0 0 0.5rem;
    }
  `
})
export class Menu {
  private readonly store = inject(OrderStore);
  readonly pick = output<string>();

  readonly sections = computed(() => {
    const shop = this.store.shop();
    return shop.stalls.map((stall) => ({
      stall,
      items: shop.items.filter((i) => i.stallId === stall.id)
    }));
  });

  price(item: MenuItem): string {
    return formatRM(item.price);
  }
}
