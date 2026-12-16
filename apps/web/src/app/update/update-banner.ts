import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  InjectionToken,
  signal
} from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { I18n } from '../i18n/i18n';

/** Reloads the page; a token so tests can see the reload without leaving the page. */
export const RELOAD = new InjectionToken<() => void>('RELOAD', {
  providedIn: 'root',
  factory: () => {
    const doc = inject(DOCUMENT);
    return () => doc.location.reload();
  }
});

/**
 * The app is installable and works offline: the service worker keeps a copy of it on the device.
 * When a newer version has been downloaded in the background this says so, and Reload switches to
 * it (nothing is lost: orders and the cart are in localStorage, not in the page). If the saved
 * copy can no longer be used (the server no longer has its files), it asks for a reload too.
 * Without a service worker (development, tests, an old browser) it shows nothing.
 */
@Component({
  selector: 'app-update-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="update-slot" role="status">
      @if (state(); as s) {
        <div class="update" data-testid="update-banner">
          <span>{{ i18n.t(s === 'ready' ? 'update.ready' : 'update.broken') }}</span>
          <button type="button" class="update__btn" data-testid="update-reload" (click)="reload()">
            {{ i18n.t('update.reload') }}
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .update {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem 1rem;
      padding: 0.5rem 1rem;
      background: #fef3c7;
      color: #451a03;
      border-bottom: 1px solid #f59e0b;
    }
    .update__btn {
      font: inherit;
      font-weight: 600;
      min-height: 44px;
      padding: 0 1rem;
      border-radius: 0.45rem;
      border: 1px solid #7c2d12;
      background: #7c2d12;
      color: #fff7ed;
      cursor: pointer;
    }
  `
})
export class UpdateBanner {
  readonly i18n = inject(I18n);
  readonly reload = inject(RELOAD);
  /** null: nothing to say; 'ready': a newer version is downloaded; 'broken': saved copy unusable. */
  readonly state = signal<'ready' | 'broken' | null>(null);

  constructor() {
    const updates = inject(SwUpdate, { optional: true });
    if (!updates?.isEnabled) return;
    const subs = [
      updates.versionUpdates.subscribe((e) => {
        if (e.type === 'VERSION_READY' && this.state() === null) this.state.set('ready');
      }),
      updates.unrecoverable.subscribe(() => this.state.set('broken'))
    ];
    inject(DestroyRef).onDestroy(() => subs.forEach((s) => s.unsubscribe()));
  }
}
