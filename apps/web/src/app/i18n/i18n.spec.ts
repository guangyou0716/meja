import { TestBed } from '@angular/core/testing';
import {
  advanceTicket,
  cancelTicket,
  demoShop,
  emptyBook,
  placeOrder,
  priceLine,
  type DomainError,
  type Result
} from '@meja/domain';
import { domainMs, domainZh, en, LOCALES, ms, zh, type UiKey } from './catalog';
import { fill, I18n, LOCALE_KEY, localParams, pickLocale } from './i18n';

const placeholders = (s: string): string[] =>
  [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

function errorOf<T>(r: Result<T>): DomainError {
  if (r.ok) throw new Error('expected a refusal');
  return r.error;
}

/** One real refusal per user-facing domain rule the app can hit. */
function realErrors(): DomainError[] {
  const shop = demoShop();
  const soldOut = { ...shop, items: shop.items.map((i) => ({ ...i, soldOut: i.id === 'milo' })) };
  const closed = {
    ...shop,
    stalls: shop.stalls.map((s) => ({ ...s, open: s.id !== 'ckt' }))
  };
  const at = '2026-03-02T04:05:00.000Z';
  const placed = placeOrder(shop, emptyBook, {
    orderId: 'o1',
    clientKey: 'key-0001',
    tableId: 't1',
    lines: [{ itemId: 'nasi-lemak-biasa', qty: 1 }],
    at
  });
  if (!placed.ok) throw new Error('setup');
  const ticket = placed.value.book.tickets[0]!;
  return [
    errorOf(priceLine(shop, { itemId: 'nope', qty: 1 }, 'x')),
    errorOf(priceLine(soldOut, { itemId: 'milo', qty: 1 }, 'x')),
    errorOf(priceLine(closed, { itemId: 'ckt-biasa', qty: 1 }, 'x')),
    errorOf(priceLine(shop, { itemId: 'nasi-lemak-biasa', qty: 0 }, 'x')),
    errorOf(priceLine(shop, { itemId: 'nasi-lemak-biasa', qty: 1, note: 'x'.repeat(81) }, 'x')),
    errorOf(priceLine(shop, { itemId: 'teh-tarik', qty: 1, choices: {} }, 'x')),
    errorOf(
      priceLine(
        shop,
        {
          itemId: 'nasi-lemak-biasa',
          qty: 1,
          choices: { addons: ['telur-goreng', 'ayam-goreng', 'sotong'] }
        },
        'x'
      )
    ),
    errorOf(priceLine(shop, { itemId: 'teh-tarik', qty: 1, choices: { nope: ['a'] } }, 'x')),
    errorOf(priceLine(shop, { itemId: 'ckt-biasa', qty: 1, choices: { spicy: ['nope'] } }, 'x')),
    errorOf(
      placeOrder(shop, emptyBook, {
        orderId: 'o2',
        clientKey: 'key-0002',
        tableId: 't1',
        lines: [],
        at
      })
    ),
    errorOf(
      placeOrder(shop, emptyBook, {
        orderId: 'o2',
        clientKey: 'key-0002',
        tableId: 't99',
        lines: [{ itemId: 'nasi-lemak-biasa', qty: 1 }],
        at
      })
    ),
    errorOf(cancelTicket(ticket, '  ', at)),
    errorOf(advanceTicket(ticket, 'served', at))
  ];
}

describe('fill', () => {
  it('fills placeholders and leaves unknown ones visible', () => {
    expect(fill('Pay {who} {total}', { who: 'this stall', total: 'RM 1.80' })).toBe(
      'Pay this stall RM 1.80'
    );
    expect(fill('{n} items', { n: 0 })).toBe('0 items');
    expect(fill('Hello {name}')).toBe('Hello {name}');
  });
});

describe('pickLocale', () => {
  it('uses a saved language, else the browser language, else English', () => {
    expect(pickLocale('zh', ['ms-MY'])).toBe('zh');
    expect(pickLocale('klingon', ['ms-MY'])).toBe('ms');
    expect(pickLocale(null, ['zh-CN', 'en'])).toBe('zh');
    expect(pickLocale(null, ['fr-FR', 'ms'])).toBe('ms');
    expect(pickLocale(null, ['fr-FR'])).toBe('en');
    expect(pickLocale(null, [])).toBe('en');
  });
});

describe('catalogs', () => {
  const keys = Object.keys(en) as UiKey[];

  it('Malay and Chinese have every key, not empty, with the same placeholders as English', () => {
    for (const [name, cat] of [
      ['ms', ms],
      ['zh', zh]
    ] as const) {
      expect(Object.keys(cat).sort(), name).toEqual([...keys].sort());
      for (const k of keys) {
        expect(cat[k].trim(), `${name} ${k}`).not.toBe('');
        expect(placeholders(cat[k]), `${name} ${k}`).toEqual(placeholders(en[k]));
      }
    }
  });

  it('nothing is left in English by mistake (only words that are the same in Malay)', () => {
    const sameInMalay: UiKey[] = ['app.demo', 'tabs.menu'];
    for (const k of keys) {
      if (!sameInMalay.includes(k)) expect(ms[k], `ms ${k}`).not.toBe(en[k]);
      expect(zh[k], `zh ${k}`).not.toBe(en[k]);
      const chineseOnly = zh[k].replace(/\{\w+\}/g, '').replace('meja', '');
      expect(chineseOnly, `zh ${k} has Latin words`).not.toMatch(/[A-Za-z]{2,}/);
    }
  });

  it('every real domain refusal reads fully in Malay and Chinese (no leftover placeholder)', () => {
    const errors = realErrors();
    expect(new Set(errors.map((e) => e.key)).size).toBe(errors.length);
    for (const e of errors) {
      for (const [cat, locale] of [
        [domainMs, 'ms'],
        [domainZh, 'zh']
      ] as const) {
        const out = fill(cat[e.key], localParams(e, locale));
        expect(out, `${e.key}: ${out}`).not.toMatch(/\{\w+\}/);
      }
    }
  });
});

describe('I18n service', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });
  afterEach(() => localStorage.clear());

  it('switching saves the choice and sets <html lang> and the title', () => {
    const i18n = TestBed.inject(I18n);
    expect(i18n.locale()).toBe('en');
    TestBed.tick();
    expect(document.documentElement.lang).toBe('en');
    i18n.set('zh');
    TestBed.tick();
    expect(document.documentElement.lang).toBe('zh-Hans');
    expect(document.title).toBe(zh['app.title']);
    expect(localStorage.getItem(LOCALE_KEY)).toBe('zh');
    expect(i18n.t('tabs.cart', { n: 2 })).toBe('我的订单（2）');

    TestBed.resetTestingModule();
    expect(TestBed.inject(I18n).locale()).toBe('zh');
  });

  it('domain errors: English keeps the domain message; Malay and Chinese translate', () => {
    const i18n = TestBed.inject(I18n);
    const e = realErrors()[1]!; // Milo is sold out
    expect(i18n.error(e)).toBe('Milo is sold out.');
    i18n.set('ms');
    expect(i18n.error(e)).toBe('Milo sudah habis.');
    i18n.set('zh');
    // The shop's Chinese name for the item, not the main name.
    expect(i18n.error(e)).toBe('美禄 (Milo) 已售完。');
  });

  it('domain errors: item and choice names inside refusals follow the language', () => {
    const i18n = TestBed.inject(I18n);
    const missing = errorOf(
      priceLine(demoShop(), { itemId: 'ckt-biasa', qty: 1, choices: { size: ['biasa'] } }, 'x')
    );
    expect(i18n.error(missing)).toBe('Char kuey teow: choose Spicy.');
    i18n.set('ms');
    expect(i18n.error(missing)).toBe('Char kuey teow: pilih Pedas.');
    i18n.set('zh');
    expect(i18n.error(missing)).toBe('炒粿条 (Char kuey teow)：请选择“辣度”。');

    const unknown = errorOf(
      priceLine(demoShop(), { itemId: 'ckt-biasa', qty: 1, choices: { spicy: ['nope'] } }, 'x')
    );
    expect(i18n.error(unknown)).toBe('“辣度”没有这个选项。');
  });

  it('localParams: only name params change; numbers and missing translations stay', () => {
    const e = {
      params: { name: 'Milo', group: 'Sugar', max: 2 },
      paramNames: { name: { zh: '美禄' } }
    };
    expect(localParams(e, 'zh')).toEqual({ name: '美禄', group: 'Sugar', max: 2 });
    expect(localParams(e, 'ms')).toEqual({ name: 'Milo', group: 'Sugar', max: 2 });
    expect(localParams({ params: { max: 2 }, paramNames: { max: { zh: '二' } } }, 'zh')).toEqual({
      max: 2
    });
  });

  it('shop names, table labels and option lists follow the language, with fallbacks', () => {
    const i18n = TestBed.inject(I18n);
    const shop = demoShop();
    const drinks = shop.stalls[0]!;
    const t3 = shop.tables[2]!;
    const options = [
      {
        groupId: 'temp',
        groupName: 'Hot or iced',
        optionId: 'ais',
        optionName: 'Iced (ais)',
        optionNames: { ms: 'Ais', zh: '冰 (ais)' },
        priceDelta: 30
      },
      { groupId: 'x', groupName: 'X', optionId: 'y', optionName: 'Only English', priceDelta: 0 }
    ];
    expect(i18n.name(drinks)).toBe('Drinks counter');
    expect(i18n.tableLabel(t3)).toBe('Table 3');
    expect(i18n.tableLabel(null, 't9')).toBe('t9');
    expect(i18n.optionList(options)).toBe('Iced (ais), Only English');
    i18n.set('ms');
    expect(i18n.name(drinks)).toBe('Kaunter minuman');
    expect(i18n.tableLabel(t3)).toBe('Meja 3');
    expect(i18n.optionList(options)).toBe('Ais, Only English');
    i18n.set('zh');
    expect(i18n.name(drinks)).toBe('饮料柜台');
    expect(i18n.tableLabel(t3)).toBe('3 号桌');
    expect(i18n.optionList(options)).toBe('冰 (ais)、Only English');
    expect(i18n.optionList([])).toBe('');
  });

  it('every locale is offered', () => {
    expect(LOCALES).toEqual(['en', 'ms', 'zh']);
  });
});
