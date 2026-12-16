import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { demoShop } from '@meja/domain';
import { I18n } from '../i18n/i18n';
import { LangSwitch } from '../i18n/lang-switch';
import { StallStore } from '../state/stall-store';
import { StallScreen } from './stall-screen';
import { UpdateBanner } from '../update/update-banner';

/**
 * The stall id in a link like `?stall=drinks`, or null (customer screen). The stall app is a
 * separate root from the customer app on purpose: it never creates the customer's store, so it
 * can not save a table or cart of its own over the customer's.
 */
export function stallIdFromSearch(search: string): string | null {
  const id = new URLSearchParams(search).get('stall');
  return id !== null && demoShop().stalls.some((s) => s.id === id) ? id : null;
}

/** A stall's screen with its own header (the customer screen is the other root, `App`). */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StallScreen, LangSwitch, UpdateBanner],
  template: `
    <header class="top">
      <div class="top__brand">
        <span class="logo" aria-hidden="true">meja</span>
        <span class="top__shop"
          >Kopitiam Contoh <span class="demo">{{ i18n.t('app.demo') }}</span></span
        >
      </div>
      <div class="top__stall">
        <span data-testid="stall-name">{{ stallName() }}</span>
        <a class="back" href="./">{{ i18n.t('stall.back') }}</a>
      </div>
      <app-lang-switch />
    </header>
    <app-update-banner />
    <main class="main">
      <app-stall-screen />
    </main>
    <footer class="foot">
      {{ i18n.t('stall.foot') }}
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
    .top__brand,
    .top__stall {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 0.25rem 0.75rem;
      min-width: 0;
    }
    .top__stall {
      font-weight: 700;
    }
    .logo {
      font-weight: 800;
      font-size: 1.35rem;
      letter-spacing: 0.02em;
    }
    .demo {
      font-size: 0.75rem;
      text-transform: uppercase;
      border: 1px solid currentColor;
      border-radius: 0.3rem;
      padding: 0 0.3rem;
      margin-left: 0.25rem;
    }
    .back {
      color: #fff7ed;
      font-weight: 400;
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      padding: 0 0.25rem;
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
    .foot {
      text-align: center;
      color: #57534e;
      font-size: 0.85rem;
      padding: 1rem;
    }
  `
})
export class StallApp {
  readonly store = inject(StallStore);
  readonly i18n = inject(I18n);

  stallName(): string {
    const stall = this.store.stall();
    return stall ? this.i18n.name(stall) : '';
  }

  constructor() {
    this.store.chooseStall(stallIdFromSearch(globalThis.location?.search ?? '') ?? '');
  }
}
