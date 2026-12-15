import { load, parse, save, saveSoldOut, SCHEMA_VERSION, STORAGE_KEY, type Saved } from './storage';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

const state: Saved = {
  tableId: 't3',
  cart: [{ itemId: 'kopi', qty: 2, choices: { temp: ['ais'] }, note: 'kurang ais' }],
  cartKey: 'k-1',
  soldOut: ['kopi'],
  book: { orders: [], tickets: [] }
};

describe('storage', () => {
  it('saves and loads the same state', () => {
    const s = new MemoryStorage();
    expect(save(s, state)).toBe(true);
    expect(load(s)).toEqual(state);
    expect(JSON.parse(s.getItem(STORAGE_KEY) ?? '{}').schemaVersion).toBe(SCHEMA_VERSION);
  });

  it('gives null when nothing is saved', () => {
    expect(load(new MemoryStorage())).toBeNull();
  });

  it('keeps unreadable data aside instead of losing it', () => {
    const s = new MemoryStorage();
    s.setItem(STORAGE_KEY, '{not json');
    expect(load(s)).toBeNull();
    expect(s.getItem(`${STORAGE_KEY}.unreadable`)).toBe('{not json');
  });

  it.each([
    ['another format', { schemaVersion: 99, data: state }],
    ['no data', { schemaVersion: SCHEMA_VERSION }],
    ['bad table', { schemaVersion: SCHEMA_VERSION, data: { ...state, tableId: 3 } }],
    [
      'bad cart line',
      { schemaVersion: SCHEMA_VERSION, data: { ...state, cart: [{ itemId: 'x' }] } }
    ],
    [
      'bad choices',
      {
        schemaVersion: SCHEMA_VERSION,
        data: { ...state, cart: [{ itemId: 'x', qty: 1, choices: { a: [1] } }] }
      }
    ],
    ['bad book', { schemaVersion: SCHEMA_VERSION, data: { ...state, book: { orders: {} } } }]
  ])('rejects %s', (_name, doc) => {
    expect(parse(JSON.stringify(doc))).toBeNull();
  });

  it('reports a failed save (storage full or blocked) instead of throwing', () => {
    const s = new MemoryStorage();
    s.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    expect(save(s, state)).toBe(false);
  });

  it('reads a save made before the sold-out list existed as "nothing sold out"', () => {
    const old: Record<string, unknown> = { ...state };
    delete old['soldOut'];
    const raw = JSON.stringify({ schemaVersion: SCHEMA_VERSION, data: old });
    expect(parse(raw)).toEqual({ ...state, soldOut: [] });
  });

  it('refuses a sold-out list that is not a list of ids', () => {
    const raw = JSON.stringify({ schemaVersion: SCHEMA_VERSION, data: { ...state, soldOut: [1] } });
    expect(parse(raw)).toBeNull();
  });

  it('saveSoldOut changes only the list and keeps the table, cart and book', () => {
    const s = new MemoryStorage();
    save(s, state);
    expect(saveSoldOut(s, ['milo'])).toBe(true);
    expect(load(s)).toEqual({ ...state, soldOut: ['milo'] });
  });
});
