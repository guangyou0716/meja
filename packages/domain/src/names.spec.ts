import { describe, expect, it } from 'vitest';
import { demoShop } from './demo';
import { emptyBook, placeOrder, priceLine } from './order';
import { localName, validateShop, type OtherNames, type Shop } from './shop';

function keyOf(shop: Shop): string | null {
  const r = validateShop(shop);
  return r.ok ? null : r.error.key;
}

describe('localName', () => {
  const kopi = { name: 'Kopi', names: { zh: '咖啡 (Kopi)' } };

  it("uses the shop's translation, else the main name", () => {
    expect(localName(kopi, 'zh')).toBe('咖啡 (Kopi)');
    expect(localName(kopi, 'ms')).toBe('Kopi');
    expect(localName(kopi, 'en')).toBe('Kopi');
    expect(localName({ name: 'Milo' }, 'zh')).toBe('Milo');
    expect(localName({ name: 'Milo', names: undefined }, 'ms')).toBe('Milo');
  });

  it('ignores languages it does not know (and inherited keys)', () => {
    expect(localName(kopi, 'fr')).toBe('Kopi');
    expect(localName(kopi, 'toString')).toBe('Kopi');
  });
});

describe('validateShop: other-language names', () => {
  const s = demoShop();
  const item = s.items[0]!;
  const group = item.choiceGroups[0]!;
  const bad: OtherNames[] = [
    { ms: '' },
    { zh: '   ' },
    { ms: 'x'.repeat(61) },
    { fr: 'Café' } as unknown as OtherNames,
    { zh: 42 } as unknown as OtherNames
  ];

  it('accepts the demo shop, which has Malay and Chinese names', () => {
    expect(keyOf(s)).toBeNull();
    expect(s.tables[2]!.names).toEqual({ ms: 'Meja 3', zh: '3 号桌' });
  });

  it('refuses an empty, too long or unknown-language name on every kind of thing', () => {
    for (const names of bad) {
      expect(keyOf({ ...s, stalls: [{ ...s.stalls[0]!, names }, ...s.stalls.slice(1)] })).toBe(
        'name_required'
      );
      expect(keyOf({ ...s, tables: [{ ...s.tables[0]!, names }] })).toBe('name_required');
      expect(keyOf({ ...s, items: [{ ...item, names }] })).toBe('name_required');
      expect(keyOf({ ...s, items: [{ ...item, choiceGroups: [{ ...group, names }] }] })).toBe(
        'choice_group_invalid'
      );
      const options = [{ ...group.options[0]!, names }, ...group.options.slice(1)];
      expect(keyOf({ ...s, items: [{ ...item, choiceGroups: [{ ...group, options }] }] })).toBe(
        'choice_group_invalid'
      );
    }
  });
});

describe('names are copied into the order like the main name', () => {
  it('order lines carry item, group and option names; tickets carry the stall names', () => {
    const shop = demoShop();
    const placed = placeOrder(shop, emptyBook, {
      orderId: 'o1',
      clientKey: 'key-0001',
      tableId: 't1',
      lines: [
        { itemId: 'kopi', qty: 1, choices: { temp: ['ais'], milk: ['susu'], sugar: ['normal'] } }
      ],
      at: '2026-03-02T04:05:00.000Z'
    });
    if (!placed.ok) throw new Error(placed.error.message);
    const line = placed.value.order.lines[0]!;
    expect(line.names).toEqual({ zh: '咖啡 (Kopi)' });
    const iced = line.options.find((o) => o.optionId === 'ais')!;
    expect(iced.groupNames).toEqual({ ms: 'Panas atau sejuk', zh: '热或冰' });
    expect(iced.optionNames).toEqual({ ms: 'Ais', zh: '冰 (ais)' });
    expect(placed.value.book.tickets[0]!.stallNames).toEqual({
      ms: 'Kaunter minuman',
      zh: '饮料柜台'
    });
  });

  it('a later change to the translation does not change a placed order', () => {
    const shop = demoShop();
    const placed = placeOrder(shop, emptyBook, {
      orderId: 'o1',
      clientKey: 'key-0001',
      tableId: 't1',
      lines: [{ itemId: 'nasi-lemak-biasa', qty: 1 }],
      at: '2026-03-02T04:05:00.000Z'
    });
    if (!placed.ok) throw new Error(placed.error.message);
    const renamed: Shop = {
      ...shop,
      items: shop.items.map((i) =>
        i.id === 'nasi-lemak-biasa' ? { ...i, names: { zh: '新名字' } } : i
      )
    };
    expect(renamed.items.find((i) => i.id === 'nasi-lemak-biasa')!.names).toEqual({ zh: '新名字' });
    expect(placed.value.order.lines[0]!.names).toEqual({ zh: '椰浆饭 (Nasi lemak)' });
  });

  it('a shop without translations adds no name fields (older saved orders look the same)', () => {
    const shop = demoShop();
    // The same shop with every translation taken out.
    const plain = JSON.parse(
      JSON.stringify(shop, (key, value: unknown) => (key === 'names' ? undefined : value))
    ) as Shop;
    const line = priceLine(
      plain,
      { itemId: 'nasi-lemak-biasa', qty: 1, choices: { addons: ['telur-goreng'] } },
      'L1'
    );
    if (!line.ok) throw new Error(line.error.message);
    expect(line.value.options).toHaveLength(1);
    expect('names' in line.value).toBe(false);
    expect(line.value.options.every((o) => !('groupNames' in o) && !('optionNames' in o))).toBe(
      true
    );
  });
});

describe('refusals carry the shop names in other languages (I22-4e)', () => {
  function refusal(shop: Shop, line: Parameters<typeof priceLine>[1]) {
    const r = priceLine(shop, line, 'L1');
    if (r.ok) throw new Error('expected a refusal');
    return r.error;
  }

  it('sold out and stall closed: the item names', () => {
    const shop = demoShop();
    const soldOut: Shop = {
      ...shop,
      items: shop.items.map((i) => (i.id === 'milo' ? { ...i, soldOut: true } : i))
    };
    const e = refusal(soldOut, { itemId: 'milo', qty: 1 });
    expect(e.key).toBe('sold_out');
    expect(e.params).toEqual({ name: 'Milo' });
    expect(e.paramNames).toEqual({ name: { zh: '美禄 (Milo)' } });
    expect(e.message).toBe('Milo is sold out.');

    const closed: Shop = { ...shop, stalls: shop.stalls.map((s) => ({ ...s, open: false })) };
    expect(refusal(closed, { itemId: 'ckt-biasa', qty: 1 }).paramNames).toEqual({
      name: { zh: '炒粿条 (Char kuey teow)' }
    });
  });

  it('choice refusals: the item and choice group names', () => {
    const shop = demoShop();
    const missing = refusal(shop, { itemId: 'ckt-biasa', qty: 1, choices: { size: ['biasa'] } });
    expect(missing.key).toBe('choice_missing');
    expect(missing.paramNames).toEqual({
      name: { zh: '炒粿条 (Char kuey teow)' },
      group: { ms: 'Pedas', zh: '辣度' }
    });

    const twice = refusal(shop, {
      itemId: 'ckt-biasa',
      qty: 1,
      choices: { spicy: ['pedas', 'pedas'], size: ['biasa'] }
    });
    expect(twice.key).toBe('choice_too_many');
    expect(twice.paramNames).toEqual({ group: { ms: 'Pedas', zh: '辣度' } });

    const tooMany = refusal(shop, {
      itemId: 'ckt-biasa',
      qty: 1,
      choices: { spicy: ['pedas', 'sikit'], size: ['biasa'] }
    });
    expect(tooMany.key).toBe('choice_too_many');
    expect(tooMany.paramNames).toEqual({ group: { ms: 'Pedas', zh: '辣度' } });

    const unknown = refusal(shop, {
      itemId: 'ckt-biasa',
      qty: 1,
      choices: { spicy: ['nope'], size: ['biasa'] }
    });
    expect(unknown.key).toBe('choice_unknown');
    expect(unknown.paramNames).toEqual({ group: { ms: 'Pedas', zh: '辣度' } });

    const noGroup = refusal(shop, { itemId: 'milo', qty: 1, choices: { nope: ['a'] } });
    expect(noGroup.key).toBe('choice_group_unknown');
    // The unknown group id itself is not a shop name, so only the item is translated.
    expect(noGroup.paramNames).toEqual({ name: { zh: '美禄 (Milo)' } });
  });

  it('a shop without translations gives no name translations; other refusals have none', () => {
    const plain = JSON.parse(
      JSON.stringify(demoShop(), (key, value: unknown) => (key === 'names' ? undefined : value))
    ) as Shop;
    const soldOut: Shop = {
      ...plain,
      items: plain.items.map((i) => (i.id === 'milo' ? { ...i, soldOut: true } : i))
    };
    expect(refusal(soldOut, { itemId: 'milo', qty: 1 }).paramNames).toEqual({});
    expect(refusal(demoShop(), { itemId: 'milo', qty: 0 }).paramNames).toEqual({});
    expect(refusal(demoShop(), { itemId: 'nope', qty: 1 }).paramNames).toEqual({});
  });
});
