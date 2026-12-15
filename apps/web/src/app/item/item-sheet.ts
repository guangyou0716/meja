import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  output,
  signal
} from '@angular/core';
import {
  formatRM,
  MAX_NOTE,
  MAX_QTY,
  priceLine,
  type ChoiceGroup,
  type DomainError
} from '@meja/domain';
import { I18n } from '../i18n/i18n';
import { OrderStore } from '../state/order-store';

/** One item: its choices (sugar, ice, add-ons...), how many, a note, and "Add to order". */
@Component({
  selector: 'app-item-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (item(); as item) {
      <section class="sheet" aria-labelledby="item-title" data-testid="item-sheet">
        <h2 id="item-title" tabindex="-1">{{ i18n.name(item) }}</h2>
        <p class="muted">{{ stallName() }} · {{ base() }}</p>
        <form (submit)="$event.preventDefault(); add()">
          @for (g of item.choiceGroups; track g.id) {
            <fieldset [attr.data-testid]="'group-' + g.id">
              <legend>
                {{ i18n.name(g) }}
                <span class="hint">{{ hint(g) }}</span>
              </legend>
              @for (o of g.options; track o.id) {
                <label class="option">
                  <input
                    [type]="g.max === 1 ? 'radio' : 'checkbox'"
                    [name]="'g-' + g.id"
                    [value]="o.id"
                    [checked]="isPicked(g.id, o.id)"
                    [disabled]="g.max > 1 && !isPicked(g.id, o.id) && pickedCount(g.id) >= g.max"
                    (change)="toggle(g, o.id)"
                  />
                  <span>{{ i18n.name(o) }}</span>
                  @if (o.priceDelta !== 0) {
                    <span class="delta">{{ delta(o.priceDelta) }}</span>
                  }
                </label>
              }
            </fieldset>
          }
          <div class="qty" role="group" aria-labelledby="qty-label">
            <span id="qty-label">{{ i18n.t('item.qty') }}</span>
            <button
              type="button"
              class="btn btn--icon"
              [attr.aria-label]="i18n.t('item.less')"
              [disabled]="qty() <= 1"
              (click)="qty.set(qty() - 1)"
            >
              −
            </button>
            <output data-testid="qty" aria-live="polite">{{ qty() }}</output>
            <button
              type="button"
              class="btn btn--icon"
              [attr.aria-label]="i18n.t('item.more')"
              [disabled]="qty() >= maxQty"
              (click)="qty.set(qty() + 1)"
            >
              +
            </button>
          </div>
          <label class="note">
            <span>{{ i18n.t('item.note') }}</span>
            <input
              type="text"
              [maxLength]="maxNote"
              [value]="note()"
              (input)="note.set($any($event.target).value)"
              data-testid="note"
            />
          </label>
          @if (error(); as e) {
            <p class="error" role="alert" data-testid="item-error">{{ i18n.error(e) }}</p>
          }
          <div class="actions">
            <button type="button" class="btn btn--quiet" (click)="done.emit()">
              {{ i18n.t('item.back') }}
            </button>
            <button type="submit" class="btn btn--primary" data-testid="add-to-order">
              {{ i18n.t('item.add', { total: total() }) }}
            </button>
          </div>
        </form>
      </section>
    }
  `,
  styles: `
    .sheet {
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
    form {
      display: flex;
      flex-direction: column;
      gap: 0.9rem;
    }
    fieldset {
      border: 1px solid #e7e0d6;
      border-radius: 0.6rem;
      background: #fff;
      margin: 0;
      padding: 0.5rem 0.85rem 0.6rem;
      min-width: 0;
    }
    legend {
      font-weight: 700;
      padding: 0 0.25rem;
    }
    .hint {
      font-weight: 400;
      color: #57534e;
      font-size: 0.9rem;
    }
    .option {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      min-height: 44px;
      overflow-wrap: anywhere;
    }
    .option input {
      width: 1.25rem;
      height: 1.25rem;
      flex: none;
      accent-color: #b45309;
    }
    .delta {
      margin-left: auto;
      color: #57534e;
      white-space: nowrap;
    }
    .qty {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      font-weight: 600;
    }
    .qty output {
      min-width: 2ch;
      text-align: center;
      font-size: 1.2rem;
    }
    .note {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      font-weight: 600;
    }
    .note input {
      min-height: 44px;
      font: inherit;
      padding: 0.4rem 0.6rem;
      border: 1px solid #78716c;
      border-radius: 0.5rem;
      min-width: 0;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      justify-content: space-between;
    }
    .error {
      margin: 0;
      color: #991b1b;
      background: #fef2f2;
      border-radius: 0.5rem;
      padding: 0.5rem 0.75rem;
    }
    .muted {
      margin: 0;
      color: #57534e;
    }
  `
})
export class ItemSheet implements OnInit {
  private readonly store = inject(OrderStore);
  readonly i18n = inject(I18n);
  readonly itemId = input.required<string>();
  readonly done = output<void>();
  readonly maxQty = MAX_QTY;
  readonly maxNote = MAX_NOTE;

  readonly item = computed(
    () => this.store.shop().items.find((i) => i.id === this.itemId()) ?? null
  );
  readonly stallName = computed(() => {
    const item = this.item();
    const stall = this.store.shop().stalls.find((s) => s.id === item?.stallId);
    return stall ? this.i18n.name(stall) : '';
  });

  readonly picked = signal<Record<string, readonly string[]>>({});
  readonly qty = signal(1);
  readonly note = signal('');
  readonly error = signal<DomainError | null>(null);

  readonly base = computed(() => formatRM(this.item()?.price ?? 0));

  /** Price of the line as chosen so far (choices not yet complete are priced as picked). */
  readonly total = computed(() => {
    const item = this.item();
    if (!item) return formatRM(0);
    const deltas = item.choiceGroups.flatMap((g) =>
      g.options.filter((o) => (this.picked()[g.id] ?? []).includes(o.id)).map((o) => o.priceDelta)
    );
    const unit = item.price + deltas.reduce((a, b) => a + b, 0);
    return formatRM(Math.max(0, unit) * this.qty());
  });

  /** "Choose exactly 1" groups start on their first option (the usual order: hot, normal sugar...). */
  ngOnInit(): void {
    const item = this.item();
    if (!item) return;
    const start: Record<string, readonly string[]> = {};
    for (const g of item.choiceGroups) {
      const first = g.options[0];
      if (g.min === 1 && g.max === 1 && first) start[g.id] = [first.id];
    }
    this.picked.set(start);
  }

  hint(g: ChoiceGroup): string {
    if (g.min === 1 && g.max === 1) return this.i18n.t('item.choose1');
    if (g.min === 0 && g.max === 1) return this.i18n.t('item.optional');
    if (g.min === 0) return this.i18n.t('item.optionalUpTo', { max: g.max });
    return this.i18n.t('item.chooseRange', { min: g.min, max: g.max });
  }

  delta(sen: number): string {
    return sen > 0 ? `+${formatRM(sen)}` : formatRM(sen);
  }

  isPicked(groupId: string, optionId: string): boolean {
    return (this.picked()[groupId] ?? []).includes(optionId);
  }

  pickedCount(groupId: string): number {
    return (this.picked()[groupId] ?? []).length;
  }

  toggle(g: ChoiceGroup, optionId: string): void {
    this.error.set(null);
    this.picked.update((p) => {
      const now = p[g.id] ?? [];
      if (g.max === 1) return { ...p, [g.id]: [optionId] };
      return {
        ...p,
        [g.id]: now.includes(optionId) ? now.filter((x) => x !== optionId) : [...now, optionId]
      };
    });
  }

  add(): void {
    const item = this.item();
    if (!item) return;
    const note = this.note().trim();
    const line = {
      itemId: item.id,
      qty: this.qty(),
      choices: this.picked(),
      ...(note !== '' ? { note } : {})
    };
    const check = priceLine(this.store.shop(), line, 'check');
    if (!check.ok) {
      this.error.set(check.error);
      return;
    }
    this.store.addToCart(line);
    this.done.emit();
  }
}
