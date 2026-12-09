import { describe, expect, it } from 'vitest';
import { demoShop } from './demo';
import { setSoldOut, validateShop, type Shop } from './shop';

function keyOf(shop: Shop): string | null {
  const r = validateShop(shop);
  return r.ok ? null : r.error.key;
}

describe('validateShop', () => {
  it('accepts the demo shop', () => {
    expect(keyOf(demoShop())).toBeNull();
  });

  it('refuses duplicate and empty ids', () => {
    const s = demoShop();
    expect(keyOf({ ...s, stalls: [...s.stalls, s.stalls[0]!] })).toBe('duplicate_id');
    expect(keyOf({ ...s, items: [...s.items, s.items[0]!] })).toBe('duplicate_id');
    expect(keyOf({ ...s, tables: [...s.tables, { id: ' ', label: 'X' }] })).toBe('id_required');
  });

  it('refuses an item on an unknown stall, a bad price and a missing name', () => {
    const s = demoShop();
    const item = s.items[0]!;
    expect(keyOf({ ...s, items: [{ ...item, stallId: 'nope' }] })).toBe('stall_unknown');
    expect(keyOf({ ...s, items: [{ ...item, price: 1.5 }] })).toBe('price_invalid');
    expect(keyOf({ ...s, items: [{ ...item, price: -100 }] })).toBe('price_invalid');
    expect(keyOf({ ...s, items: [{ ...item, name: '  ' }] })).toBe('name_required');
    expect(keyOf({ ...s, items: [{ ...item, name: 'x'.repeat(61) }] })).toBe('name_required');
  });

  it.each([
    ['min above max', { min: 2, max: 1 }],
    ['max 0', { min: 0, max: 0 }],
    ['negative min', { min: -1, max: 1 }],
    ['more to pick than options', { min: 0, max: 5 }],
    ['fractional max', { min: 0, max: 1.5 }]
  ])('refuses a choice group with %s', (_label, shape) => {
    const s = demoShop();
    const item = s.items[0]!;
    const group = { ...item.choiceGroups[0]!, ...shape };
    expect(keyOf({ ...s, items: [{ ...item, choiceGroups: [group] }] })).toBe(
      'choice_group_invalid'
    );
  });

  it('refuses duplicate option ids in a group and duplicate groups in an item', () => {
    const s = demoShop();
    const item = s.items[0]!;
    const g = item.choiceGroups[0]!;
    const dupOpt = { ...g, options: [g.options[0]!, g.options[0]!] };
    expect(keyOf({ ...s, items: [{ ...item, choiceGroups: [dupOpt] }] })).toBe('duplicate_id');
    expect(keyOf({ ...s, items: [{ ...item, choiceGroups: [g, g] }] })).toBe('duplicate_id');
  });
});

describe('setSoldOut', () => {
  it('flips one item and leaves the input alone', () => {
    const s = demoShop();
    const r = setSoldOut(s, 'milo', true);
    if (!r.ok) throw r.error;
    expect(r.value.items.find((i) => i.id === 'milo')?.soldOut).toBe(true);
    expect(s.items.find((i) => i.id === 'milo')?.soldOut).toBe(false);
    expect(r.value.items.filter((i) => i.soldOut)).toHaveLength(1);
  });

  it('refuses an unknown item', () => {
    const r = setSoldOut(demoShop(), 'nope', true);
    expect(!r.ok && r.error.key).toBe('item_unknown');
  });
});
