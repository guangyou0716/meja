import { emptyBook, type Book, type CartLine } from '@meja/domain';

/** What the customer's phone keeps between visits (this increment: local only, no server). */
export interface Saved {
  readonly tableId: string | null;
  readonly cart: readonly CartLine[];
  /** Client key of the cart being placed (kept so a retry of the same cart is not a second order). */
  readonly cartKey: string | null;
  readonly book: Book;
  /** Item ids the stalls marked sold out (absent in older saves = none). */
  readonly soldOut: readonly string[];
}

export const STORAGE_KEY = 'meja.state';
export const SCHEMA_VERSION = 1;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isCartLine(v: unknown): v is CartLine {
  if (!isRecord(v) || typeof v['itemId'] !== 'string' || typeof v['qty'] !== 'number') return false;
  const choices = v['choices'];
  if (choices !== undefined) {
    if (!isRecord(choices)) return false;
    for (const ids of Object.values(choices)) {
      if (!Array.isArray(ids) || !ids.every((x) => typeof x === 'string')) return false;
    }
  }
  return v['note'] === undefined || typeof v['note'] === 'string';
}

/**
 * Reads the saved state. Anything unreadable (not JSON, another format, wrong shape) gives null;
 * the raw text is then copied to `<key>.unreadable` so it is not lost, and the app starts fresh.
 * Orders and tickets are only checked for shape here; they were made by this app's own rules.
 */
export function load(storage: Storage): Saved | null {
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;
  const parsed = parse(raw);
  if (!parsed) {
    try {
      storage.setItem(`${STORAGE_KEY}.unreadable`, raw);
    } catch {
      // Nothing more to do: the app still works without saving.
    }
  }
  return parsed;
}

export function parse(raw: string): Saved | null {
  let doc: unknown;
  try {
    doc = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(doc) || doc['schemaVersion'] !== SCHEMA_VERSION || !isRecord(doc['data']))
    return null;
  const d = doc['data'];
  const tableId = d['tableId'];
  const cartKey = d['cartKey'];
  const cart = d['cart'];
  const book = d['book'];
  const soldOut = d['soldOut'] ?? [];
  if (tableId !== null && typeof tableId !== 'string') return null;
  if (cartKey !== null && typeof cartKey !== 'string') return null;
  if (!Array.isArray(cart) || !cart.every(isCartLine)) return null;
  if (!isRecord(book) || !Array.isArray(book['orders']) || !Array.isArray(book['tickets']))
    return null;
  if (!Array.isArray(soldOut) || !soldOut.every((x) => typeof x === 'string')) return null;
  return { tableId, cartKey, cart, soldOut, book: book as unknown as Book };
}

export function save(storage: Storage, state: Saved): boolean {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, data: state }));
    return true;
  } catch {
    return false;
  }
}

/**
 * Stall screen: replaces only the book in the saved state (the customer's table and cart are kept
 * as they are), so a stall tab never wipes what the customer's tab saved.
 */
export function saveBook(storage: Storage, book: Book): boolean {
  let current: Saved = { tableId: null, cart: [], cartKey: null, soldOut: [], book };
  try {
    const raw = storage.getItem(STORAGE_KEY);
    const parsed = raw === null ? null : parse(raw);
    if (parsed) current = { ...parsed, book };
  } catch {
    return false;
  }
  return save(storage, current);
}

/**
 * Calls `onChange` with the new saved state when ANOTHER tab saves it (the browser sends the
 * `storage` event only to the other tabs). Returns a function that stops listening.
 */
export function watchOtherTabs(onChange: (saved: Saved) => void): () => void {
  if (typeof addEventListener === 'undefined') return () => undefined;
  const handler = (e: StorageEvent): void => {
    if (e.key !== STORAGE_KEY || e.newValue === null) return;
    const saved = parse(e.newValue);
    if (saved) onChange(saved);
  };
  addEventListener('storage', handler);
  return () => removeEventListener('storage', handler);
}

/** Stall screen: replaces only the sold-out list (table, cart and book are kept as saved). */
export function saveSoldOut(storage: Storage, soldOut: readonly string[]): boolean {
  let current: Saved = { tableId: null, cart: [], cartKey: null, soldOut, book: emptyBook };
  try {
    const raw = storage.getItem(STORAGE_KEY);
    const parsed = raw === null ? null : parse(raw);
    if (parsed) current = { ...parsed, soldOut };
  } catch {
    return false;
  }
  return save(storage, current);
}
