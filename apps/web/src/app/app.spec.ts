import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';
import { AGE_REFRESH_MS } from './stall/stall-screen';
import { StallApp, stallIdFromSearch } from './stall/stall-app';
import { CLOCK } from './state/clock';
import { STORAGE_KEY } from './state/storage';
import { ALERT_KEY, CHIME } from './stall/ticket-alert';
import { testProviders } from './state/test-utils';

async function render(search = ''): Promise<{ fixture: ComponentFixture<App>; el: HTMLElement }> {
  history.replaceState(null, '', `/${search}`);
  TestBed.configureTestingModule({ imports: [App], providers: testProviders() });
  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

/** The stall root, as main.ts starts it for `?stall=<id>`. */
async function renderStall(
  search: string,
  providers: unknown[] = testProviders()
): Promise<{ fixture: ComponentFixture<StallApp>; el: HTMLElement }> {
  history.replaceState(null, '', `/${search}`);
  TestBed.configureTestingModule({ imports: [StallApp], providers: providers as never[] });
  const fixture = TestBed.createComponent(StallApp);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

function byText(el: HTMLElement, selector: string, text: string): HTMLElement {
  const found = [...el.querySelectorAll<HTMLElement>(selector)].find((e) =>
    e.textContent?.replace(/\s+/g, ' ').includes(text)
  );
  if (!found) throw new Error(`No ${selector} with "${text}"`);
  return found;
}

async function click(fixture: ComponentFixture<unknown>, target: HTMLElement): Promise<void> {
  target.click();
  fixture.detectChanges();
  await fixture.whenStable();
}

function text(el: Element | null): string {
  return el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

describe('App (customer screen)', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => history.replaceState(null, '', '/'));

  it('asks for the table when the link has none', async () => {
    const { el } = await render();
    expect(el.querySelector('[data-testid="table-picker"]')).not.toBeNull();
    expect(el.querySelectorAll('.table-btn')).toHaveLength(8);
  });

  it('takes the table from the QR link (?table=t3)', async () => {
    const { el } = await render('?table=t3');
    expect(text(el.querySelector('[data-testid="table-name"]'))).toBe('Table 3');
    expect(el.querySelectorAll('[data-testid="stall"]')).toHaveLength(3);
  });

  it('ignores an unknown table in the link and asks instead', async () => {
    const { el } = await render('?table=t42');
    expect(el.querySelector('[data-testid="table-picker"]')).not.toBeNull();
  });

  it('orders from two stalls and shows one ticket per stall', async () => {
    const { fixture, el } = await render('?table=t2');

    // Kopi: required choices start on their first option; pick iced (+RM 0.30).
    await click(fixture, el.querySelector<HTMLElement>('[aria-label="Add Kopi"]')!);
    expect(el.querySelector('[data-testid="item-sheet"]')).not.toBeNull();
    expect(document.activeElement?.id).toBe('item-title');
    await click(fixture, byText(el, '.option', 'Iced (ais)').querySelector('input')!);
    expect(text(el.querySelector('[data-testid="add-to-order"]'))).toContain('RM 2.10');
    await click(fixture, el.querySelector<HTMLElement>('[aria-label="One more"]')!);
    expect(text(el.querySelector('[data-testid="add-to-order"]'))).toContain('RM 4.20');
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="add-to-order"]')!);

    // Back on the menu with the cart bar.
    expect(text(el.querySelector('[data-testid="cartbar"]'))).toContain('2 items');
    await click(fixture, el.querySelector<HTMLElement>('[aria-label="Add Nasi lemak"]')!);
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="add-to-order"]')!);
    expect(text(el.querySelector('[data-testid="cartbar"]'))).toContain('RM 8.70');

    await click(fixture, el.querySelector<HTMLElement>('[data-testid="cartbar"]')!);
    expect(el.querySelectorAll('[data-testid="cart-line"]')).toHaveLength(2);
    expect(text(el.querySelector('[data-testid="cart-total"]'))).toBe('RM 8.70');

    await click(fixture, el.querySelector<HTMLElement>('[data-testid="place-order"]')!);
    expect(text(el.querySelector('[data-testid="notice"]'))).toContain('Order sent');
    const tickets = [...el.querySelectorAll('[data-testid="ticket"]')].map(text);
    expect(tickets).toHaveLength(2);
    expect(tickets[0]).toContain('Drinks counter');
    expect(tickets[0]).toContain('Sent to stall');
    expect(tickets[0]).toContain('2 × Kopi (Iced (ais), Condensed milk, Normal)');
    expect(tickets[0]).toContain('Pay this stall RM 4.20');
    expect(tickets[1]).toContain('Nasi Lemak Contoh');
    expect(tickets[1]).toContain('Pay this stall RM 4.50');
    expect(text(el.querySelector('[data-testid="tab-cart"]'))).toContain('(0)');
    expect(text(el.querySelector('[data-testid="tab-orders"]'))).toContain('(1)');
  });

  it('a required choice left empty is refused with the reason', async () => {
    const { fixture, el } = await render('?table=t1');
    await click(fixture, el.querySelector<HTMLElement>('[aria-label="Add Teh tarik"]')!);
    // Uncheck is not possible on radios, so clear the picks directly to simulate an empty group.
    const sheet = fixture.debugElement.query((d) => d.name === 'app-item-sheet');
    sheet.componentInstance.picked.set({});
    fixture.detectChanges();
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="add-to-order"]')!);
    expect(text(el.querySelector('[data-testid="item-error"]'))).toContain('choose Hot or iced');
    expect(el.querySelector('[data-testid="item-sheet"]')).not.toBeNull();
  });

  it('sold-out items have no Add button', async () => {
    const { fixture, el } = await render('?table=t1');
    const store = fixture.componentInstance.store;
    store.soldOut.set(['milo']);
    fixture.detectChanges();
    await fixture.whenStable();
    const milo = el.querySelector('[data-testid="item-milo"]');
    expect(text(milo)).toContain('Sold out');
    expect(milo?.querySelector('button')).toBeNull();
  });

  it('change table empties the cart and goes back to the picker', async () => {
    const { fixture, el } = await render('?table=t1');
    await click(fixture, el.querySelector<HTMLElement>('[aria-label="Add Nasi lemak"]')!);
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="add-to-order"]')!);
    await click(fixture, byText(el, 'button', 'Change table'));
    expect(el.querySelector('[data-testid="table-picker"]')).not.toBeNull();
    expect(fixture.componentInstance.store.cart()).toEqual([]);
  });

  it("?stall= opens that stall's screen with its queue; a tap moves the ticket on", async () => {
    // An order from a phone is already saved.
    const first = await render('?table=t2');
    const store = first.fixture.componentInstance.store;
    store.addToCart({ itemId: 'nasi-lemak-biasa', qty: 1, note: 'extra sambal' });
    store.place();
    TestBed.tick();
    first.fixture.destroy();
    TestBed.resetTestingModule();

    const { fixture, el } = await renderStall('?stall=nasi-lemak');
    expect(text(el.querySelector('[data-testid="stall-name"]'))).toBe('Nasi Lemak Contoh');
    expect(el.querySelector('[data-testid="table-picker"]')).toBeNull();
    const card = el.querySelector('[data-testid="stall-ticket"]');
    expect(text(card)).toContain('Table 2');
    expect(text(card)).toContain('1 × Nasi lemak');
    expect(text(card)).toContain('Note: extra sambal');
    expect(text(el.querySelector('[data-testid="stall-ticket-status"]'))).toBe('New');
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="advance"]')!);
    expect(text(el.querySelector('[data-testid="stall-ticket-status"]'))).toBe('Being made');
    expect(text(el.querySelector('[data-testid="due-row"]'))).toContain('Table 2');
  });

  it('each ticket shows how long it has waited, and is marked late from 10 min until ready', async () => {
    // Order placed at 12:05 (testProviders' fixed clock).
    const first = await render('?table=t2');
    first.fixture.componentInstance.store.addToCart({ itemId: 'nasi-lemak-biasa', qty: 1 });
    first.fixture.componentInstance.store.place();
    TestBed.tick();
    first.fixture.destroy();
    TestBed.resetTestingModule();

    // The stall's own clock, moved by the test; only the refresh timer is faked.
    let now = '2026-03-02T04:05:30.000Z';
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const { fixture, el } = await renderStall('?stall=nasi-lemak', [
        ...testProviders(),
        { provide: CLOCK, useValue: () => now }
      ]);
      const card = (): HTMLElement =>
        el.querySelector<HTMLElement>('[data-testid="stall-ticket"]')!;
      const tick = async (to: string): Promise<void> => {
        now = to;
        vi.advanceTimersByTime(AGE_REFRESH_MS);
        fixture.detectChanges();
        await fixture.whenStable();
      };
      expect(text(card().querySelector('[data-testid="ticket-age"]'))).toBe('Just in');
      expect(card().querySelector('[data-testid="ticket-late"]')).toBeNull();

      // The screen is not reloaded: the timer brings the age up to date.
      await tick('2026-03-02T04:12:00.000Z');
      expect(text(card().querySelector('[data-testid="ticket-age"]'))).toBe('Waiting 7 min');
      expect(card().classList).not.toContain('card--late');

      await tick('2026-03-02T04:15:00.000Z');
      expect(text(card().querySelector('[data-testid="ticket-age"]'))).toBe('Waiting 10 min');
      expect(text(card().querySelector('[data-testid="ticket-late"]'))).toBe('Late');
      expect(card().classList).toContain('card--late');

      // Still late while being made; not once it is ready (the stall's part is done).
      await click(fixture, el.querySelector<HTMLElement>('[data-testid="advance"]')!);
      expect(card().querySelector('[data-testid="ticket-late"]')).not.toBeNull();
      await click(fixture, el.querySelector<HTMLElement>('[data-testid="lang-ms"]')!);
      expect(text(card().querySelector('[data-testid="ticket-age"]'))).toBe('Menunggu 10 minit');
      expect(text(card().querySelector('[data-testid="ticket-late"]'))).toBe('Lewat');
      await click(fixture, el.querySelector<HTMLElement>('[data-testid="lang-zh"]')!);
      expect(text(card().querySelector('[data-testid="ticket-age"]'))).toBe('已等 10 分钟');
      expect(text(card().querySelector('[data-testid="ticket-late"]'))).toBe('超时');
      await click(fixture, el.querySelector<HTMLElement>('[data-testid="advance"]')!);
      expect(card().getAttribute('data-status')).toBe('ready');
      expect(card().querySelector('[data-testid="ticket-late"]')).toBeNull();
      fixture.destroy();
      // The refresh timer is stopped with the screen.
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a ticket arriving from another tab is announced, and rings only when the stall turned sound on', async () => {
    const first = await render('?table=t2');
    first.fixture.componentInstance.store.addToCart({ itemId: 'nasi-lemak-biasa', qty: 1 });
    first.fixture.componentInstance.store.place();
    TestBed.tick();
    first.fixture.destroy();
    TestBed.resetTestingModule();

    const chime = { prime: vi.fn(), ring: vi.fn() };
    const { fixture, el } = await renderStall('?stall=nasi-lemak', [
      ...testProviders(),
      { provide: CHIME, useValue: chime }
    ]);
    const announce = (): string => text(el.querySelector('[data-testid="stall-announce"]'));
    const toggle = el.querySelector<HTMLInputElement>('[data-testid="alert-toggle"]')!;
    // What was already queued when the screen opened is not an arrival.
    expect(announce()).toBe('');
    expect(toggle.checked).toBe(false);

    /** Another tab (a customer at `tableId`) saves one more nasi lemak ticket. */
    let n = 0;
    const arrive = async (tableId: string): Promise<void> => {
      const doc = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
      const tickets = doc.data.book.tickets;
      tickets.push({ ...tickets[0], id: `other-${++n}-nasi-lemak`, tableId, status: 'new' });
      const raw = JSON.stringify(doc);
      localStorage.setItem(STORAGE_KEY, raw);
      dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: raw }));
      fixture.detectChanges();
      await fixture.whenStable();
    };

    // Off: announced for screen readers, no sound.
    await arrive('t5');
    expect(announce()).toBe('New ticket: Table 5');
    expect(chime.ring).not.toHaveBeenCalled();

    // On (a tap): primes audio, is remembered on this device, rings once per arrival.
    toggle.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(chime.prime).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(ALERT_KEY)).toBe('on');
    await arrive('t6');
    expect(chime.ring).toHaveBeenCalledTimes(1);
    expect(announce()).toBe('New ticket: Table 6');

    // The stall's own steps are not arrivals.
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="advance"]')!);
    expect(chime.ring).toHaveBeenCalledTimes(1);

    // The announcement follows the language switch.
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="lang-zh"]')!);
    expect(announce()).toBe('新单：6 号桌');
    expect(text(toggle.parentElement)).toBe('新单时响铃并振动');

    // Off again: forgotten, silent.
    toggle.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(localStorage.getItem(ALERT_KEY)).toBeNull();
    await arrive('t7');
    expect(chime.ring).toHaveBeenCalledTimes(1);
  });

  it('the sound choice is kept for the next visit of the stall screen', async () => {
    localStorage.setItem(ALERT_KEY, 'on');
    const chime = { prime: vi.fn(), ring: vi.fn() };
    const { el } = await renderStall('?stall=drinks', [
      ...testProviders(),
      { provide: CHIME, useValue: chime }
    ]);
    expect(el.querySelector<HTMLInputElement>('[data-testid="alert-toggle"]')!.checked).toBe(true);
    expect(chime.ring).not.toHaveBeenCalled();
  });

  it('cancelling asks for a reason first and shows it', async () => {
    const first = await render('?table=t2');
    first.fixture.componentInstance.store.addToCart({ itemId: 'nasi-lemak-biasa', qty: 1 });
    first.fixture.componentInstance.store.place();
    TestBed.tick();
    first.fixture.destroy();
    TestBed.resetTestingModule();

    const { fixture, el } = await renderStall('?stall=nasi-lemak');
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="cancel-open"]')!);
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="cancel-confirm"]')!);
    expect(text(el.querySelector('[data-testid="stall-error"]'))).toContain('reason');
    const input = el.querySelector<HTMLInputElement>('input[type="text"]')!;
    input.value = 'Sold out';
    input.dispatchEvent(new Event('input'));
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="cancel-confirm"]')!);
    expect(el.querySelector('[data-testid="stall-ticket"]')).toBeNull();
    expect(text(el.querySelector('[data-testid="stall-finished"]'))).toContain('Sold out');
  });

  it('the customer screen links to the stall screens; an unknown ?stall= is the customer screen', async () => {
    expect(stallIdFromSearch('?stall=ckt')).toBe('ckt');
    expect(stallIdFromSearch('?stall=nope')).toBeNull();
    expect(stallIdFromSearch('?table=t1')).toBeNull();
    const { el } = await render('?stall=nope');
    expect(el.querySelector('[data-testid="table-picker"]')).not.toBeNull();
    expect(el.querySelectorAll('.foot__stalls a')).toHaveLength(3);
  });
  it('EN · BM · 中文: the switch changes every screen text and is remembered', async () => {
    const { fixture, el } = await render('?table=t2');
    const bm = el.querySelector<HTMLElement>('[data-testid="lang-ms"]')!;
    expect(bm.getAttribute('aria-pressed')).toBe('false');
    expect(bm.getAttribute('lang')).toBe('ms');
    await click(fixture, bm);
    expect(bm.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('meja.locale')).toBe('ms');
    expect(text(el.querySelector('[data-testid="tab-cart"]'))).toBe('Pesanan anda (0)');
    // Shop data in Malay where the shop gave a Malay name; the same word stays as it is.
    expect(text(el.querySelector('[data-testid="table-name"]'))).toBe('Meja 2');
    expect(text(el.querySelector('#stall-drinks'))).toBe('Kaunter minuman');
    expect(text(el.querySelector('[data-testid="item-kopi"] .item__name'))).toBe('Kopi');
    await click(fixture, el.querySelector<HTMLElement>('[aria-label="Tambah Nasi lemak"]')!);
    expect(text(el.querySelector('[data-testid="add-to-order"]'))).toBe(
      'Tambah ke pesanan · RM 4.50'
    );
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="add-to-order"]')!);
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="cartbar"]')!);
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="place-order"]')!);
    expect(text(el.querySelector('[data-testid="notice"]'))).toContain('Pesanan dihantar');
    expect(text(el.querySelector('[data-testid="ticket-status"]'))).toBe('Dihantar ke gerai');

    // The notice is kept as a key, so it follows a later switch.
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="lang-zh"]')!);
    expect(text(el.querySelector('[data-testid="notice"]'))).toContain('订单已发送');
    expect(text(el.querySelector('[data-testid="ticket"]'))).toContain('付给此档口 RM 4.50');
    expect(text(el.querySelector('[data-testid="ticket"]'))).toContain('1 × 椰浆饭 (Nasi lemak)');
    expect(text(el.querySelector('[data-testid="table-name"]'))).toBe('2 号桌');
    expect(document.documentElement.lang).toBe('zh-Hans');
  });

  it('a stall refusal shown in English is re-read in Chinese after a switch', async () => {
    const first = await render('?table=t2');
    first.fixture.componentInstance.store.addToCart({ itemId: 'nasi-lemak-biasa', qty: 1 });
    first.fixture.componentInstance.store.place();
    TestBed.tick();
    first.fixture.destroy();
    TestBed.resetTestingModule();

    const { fixture, el } = await renderStall('?stall=nasi-lemak');
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="cancel-open"]')!);
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="cancel-confirm"]')!);
    expect(text(el.querySelector('[data-testid="stall-error"]'))).toBe(
      'Give a reason (1-80 characters).'
    );
    await click(fixture, el.querySelector<HTMLElement>('[data-testid="lang-zh"]')!);
    expect(text(el.querySelector('[data-testid="stall-error"]'))).toBe(
      '请填写原因（1-80 个字符）。'
    );
    expect(text(el.querySelector('[data-testid="stall-ticket-status"]'))).toBe('新单');
    expect(text(el.querySelector('[data-testid="cancel-confirm"]'))).toBe('取消这张单');
  });
});
