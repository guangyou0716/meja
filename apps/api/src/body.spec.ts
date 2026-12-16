import { describe, expect, it } from 'vitest';
import {
  BodyError,
  parseAdvanceBody,
  parseCancelBody,
  parsePlaceBody,
  parseSoldOutBody
} from './body';

describe('parsePlaceBody', () => {
  it('keeps a well-formed body (only the known fields)', () => {
    expect(
      parsePlaceBody({
        clientKey: 'key-0001',
        tableId: 't1',
        extra: 'ignored',
        lines: [
          { itemId: 'kopi', qty: 1, choices: { temp: ['ais'] }, note: 'kurang manis', price: 1 },
          { itemId: 'milo', qty: 2 }
        ]
      })
    ).toEqual({
      clientKey: 'key-0001',
      tableId: 't1',
      lines: [
        { itemId: 'kopi', qty: 1, choices: { temp: ['ais'] }, note: 'kurang manis' },
        { itemId: 'milo', qty: 2 }
      ]
    });
  });

  it('refuses wrong shapes and oversized parts', () => {
    const line = { itemId: 'kopi', qty: 1 };
    const bad: unknown[] = [
      null,
      'x',
      [],
      { clientKey: 'k', tableId: 't1' },
      { clientKey: 'k', tableId: 1, lines: [] },
      { clientKey: 'k', tableId: 't1', lines: [null] },
      { clientKey: 'k', tableId: 't1', lines: [{ ...line, qty: Number.NaN }] },
      { clientKey: 'k', tableId: 't1', lines: [{ ...line, note: 5 }] },
      { clientKey: 'k', tableId: 't1', lines: [{ ...line, choices: { temp: [1] } }] },
      {
        clientKey: 'k',
        tableId: 't1',
        lines: [{ ...line, choices: { temp: Array.from({ length: 21 }, () => 'a') } }]
      },
      {
        clientKey: 'k',
        tableId: 't1',
        lines: [
          {
            ...line,
            choices: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`g${i}`, []]))
          }
        ]
      },
      { clientKey: 'k', tableId: 't1', lines: Array.from({ length: 101 }, () => line) },
      { clientKey: 'k'.repeat(201), tableId: 't1', lines: [] }
    ];
    for (const b of bad) expect(() => parsePlaceBody(b), JSON.stringify(b)).toThrow(BodyError);
  });
});

describe('small bodies', () => {
  it('advance: only the three forward steps', () => {
    expect(parseAdvanceBody({ to: 'ready' })).toBe('ready');
    for (const to of ['new', 'cancelled', 'x', undefined])
      expect(() => parseAdvanceBody({ to })).toThrow(BodyError);
  });

  it('cancel: a reason string (its rules are the domain’s)', () => {
    expect(parseCancelBody({ reason: '  ' })).toBe('  ');
    expect(() => parseCancelBody({})).toThrow(BodyError);
  });

  it('sold out: a boolean', () => {
    expect(parseSoldOutBody({ soldOut: false })).toBe(false);
    expect(() => parseSoldOutBody({ soldOut: 'yes' })).toThrow(BodyError);
  });
});
