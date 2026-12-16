import { TestBed } from '@angular/core/testing';
import { SwUpdate, type UnrecoverableStateEvent, type VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { I18n } from '../i18n/i18n';
import { testProviders } from '../state/test-utils';
import { RELOAD, UpdateBanner } from './update-banner';

function fakeSw(isEnabled = true) {
  const versionUpdates = new Subject<VersionEvent>();
  const unrecoverable = new Subject<UnrecoverableStateEvent>();
  return { sw: { isEnabled, versionUpdates, unrecoverable }, versionUpdates, unrecoverable };
}

function render(sw: object | null) {
  const reloads: number[] = [];
  TestBed.configureTestingModule({
    imports: [UpdateBanner],
    providers: [
      ...testProviders(),
      { provide: RELOAD, useValue: () => reloads.push(1) },
      ...(sw ? [{ provide: SwUpdate, useValue: sw }] : [])
    ]
  });
  const fixture = TestBed.createComponent(UpdateBanner);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const banner = () => el.querySelector('[data-testid="update-banner"]');
  return { fixture, el, banner, reloads };
}

const version = { hash: 'abc', appData: {} };

describe('UpdateBanner', () => {
  beforeEach(() => localStorage.clear());

  it('shows nothing without a service worker, and nothing while it is off', () => {
    expect(render(null).banner()).toBeNull();
    TestBed.resetTestingModule();
    const off = fakeSw(false);
    const { banner } = render(off.sw);
    off.versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: version,
      latestVersion: version
    });
    expect(banner()).toBeNull();
  });

  it('a found or failed download says nothing; a ready one offers Reload', () => {
    const f = fakeSw();
    const { fixture, banner, reloads, el } = render(f.sw);
    f.versionUpdates.next({ type: 'VERSION_DETECTED', version });
    f.versionUpdates.next({ type: 'NO_NEW_VERSION_DETECTED', version });
    f.versionUpdates.next({ type: 'VERSION_INSTALLATION_FAILED', version, error: 'offline' });
    fixture.detectChanges();
    expect(banner()).toBeNull();

    f.versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: version,
      latestVersion: version
    });
    fixture.detectChanges();
    expect(banner()?.textContent).toContain('A new version of meja is ready.');
    // The live region is there from the start, so screen readers announce the message.
    expect(el.querySelector('[role="status"]')?.contains(banner())).toBe(true);
    (el.querySelector('[data-testid="update-reload"]') as HTMLButtonElement).click();
    expect(reloads).toEqual([1]);
  });

  it('an unusable saved copy asks for a reload, in the chosen language', () => {
    const f = fakeSw();
    const { fixture, banner } = render(f.sw);
    TestBed.inject(I18n).set('zh');
    f.unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'missing file' });
    fixture.detectChanges();
    expect(banner()?.textContent).toContain('已过时');
    expect(banner()?.textContent).toContain('重新加载');
    // A later "ready" does not hide the more serious message.
    f.versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: version,
      latestVersion: version
    });
    fixture.detectChanges();
    expect(banner()?.textContent).toContain('已过时');
  });
});
