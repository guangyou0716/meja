import { describe, expect, it } from 'vitest';
import { formatRM, isSen, isSenDelta } from './money';
import { isInstant } from './time';

describe('money in sen', () => {
  it.each([
    [0, 'RM 0.00'],
    [5, 'RM 0.05'],
    [180, 'RM 1.80'],
    [125_000, 'RM 1,250.00'],
    [123_456_789, 'RM 1,234,567.89'],
    [-20, '-RM 0.20']
  ])('formats %i sen as %s', (sen, text) => {
    expect(formatRM(sen)).toBe(text);
  });

  it('accepts only whole sen', () => {
    expect(isSen(180)).toBe(true);
    for (const v of [1.5, -1, Number.NaN, Infinity, '180', null, 100_000_000]) {
      expect(isSen(v)).toBe(false);
    }
    expect(isSenDelta(-20)).toBe(true);
    expect(isSenDelta(0.1)).toBe(false);
  });
});

describe('isInstant', () => {
  it.each([
    '2026-12-10T12:30:00+08:00',
    '2026-12-10T04:30:00Z',
    '2026-12-10T12:30+08:00',
    '2026-12-10T12:30:00.123Z',
    '2028-02-29T00:00:00Z'
  ])('accepts %s', (v) => expect(isInstant(v)).toBe(true));

  it.each([
    '2026-12-10T12:30:00',
    '2026-12-10',
    '2026-12-10T24:00:00+08:00',
    '2026-12-10T12:60:00+08:00',
    '2026-02-30T12:00:00+08:00',
    '2027-02-29T00:00:00Z',
    '2026-12-10T12:30:00+15:00',
    'yesterday',
    12
  ])('refuses %s', (v) => expect(isInstant(v)).toBe(false));
});
