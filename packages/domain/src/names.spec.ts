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
