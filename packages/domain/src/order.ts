import { err, ok, paramNames, type Result } from './errors';
import type { Sen } from './money';
import type { OtherNames, Shop } from './shop';
import { splitOrder, type Ticket } from './ticket';
import { isInstant } from './time';

export const MAX_QTY = 20;
export const MAX_LINES = 30;
export const MAX_NOTE = 80;

/** What the customer put in the cart: an item, how many, the options picked per choice group. */
export interface CartLine {
  readonly itemId: string;
  readonly qty: number;
  /** Option ids picked, per choice group id. A group left out counts as nothing picked. */
  readonly choices?: Readonly<Record<string, readonly string[]>>;
  /** Free text for the stall, e.g. "ikat tepi" (up to 80 characters). */
  readonly note?: string;
}

export interface PickedOption {
  readonly groupId: string;
  readonly groupName: string;
  readonly groupNames?: OtherNames;
  readonly optionId: string;
  readonly optionName: string;
  readonly optionNames?: OtherNames;
  readonly priceDelta: Sen;
}

/**
 * One line of a placed order. Names and prices are copied from the menu when the order is placed,
 * so a later menu change does not alter what the customer ordered or owes.
 */
export interface OrderLine {
  readonly lineId: string;
  readonly itemId: string;
  readonly stallId: string;
  readonly name: string;
  /** The item's other-language names, copied like the name (absent if the shop gave none). */
  readonly names?: OtherNames;
  readonly unitPrice: Sen;
  /** In the item's choice-group order, then the group's option order. */
  readonly options: readonly PickedOption[];
  readonly qty: number;
  readonly note?: string;
  /** (unit price + option deltas) x qty, in sen. */
  readonly lineTotal: Sen;
}

export interface Order {
  readonly id: string;
  /** Key made by the customer's phone for this cart; the same key never makes a second order. */
  readonly clientKey: string;
  readonly tableId: string;
  readonly placedAt: string;
  readonly lines: readonly OrderLine[];
  readonly total: Sen;
  /** `cartFingerprint(tableId, cart)` of the cart this order was placed from (for replays). */
  readonly cartFingerprint: string;
}

/** All orders and their stall tickets (append-only for orders; tickets change state). */
export interface Book {
  readonly orders: readonly Order[];
  readonly tickets: readonly Ticket[];
}

export const emptyBook: Book = { orders: [], tickets: [] };

export interface PlaceInput {
  readonly orderId: string;
  readonly clientKey: string;
  readonly tableId: string;
  readonly lines: readonly CartLine[];
  /** ISO 8601 instant with a zone, given by the caller (the domain never reads the clock). */
  readonly at: string;
}

export interface Placed {
  readonly book: Book;
  readonly order: Order;
  /** True when this key was already used for the same cart: nothing new was added. */
  readonly replay: boolean;
}

/** Prices one cart line against the shop, checking that it can be ordered right now. */
export function priceLine(shop: Shop, line: CartLine, lineId: string): Result<OrderLine> {
  const item = shop.items.find((i) => i.id === line.itemId);
  if (!item)
    return err('not_found', `No item "${line.itemId}".`, 'item_unknown', { id: line.itemId });
  const stall = shop.stalls.find((s) => s.id === item.stallId);
  if (!stall || !stall.open)
    return err(
      'unavailable',
      `${item.name}: the stall is closed.`,
      'stall_closed',
      { name: item.name },
      paramNames({ name: item.names })
    );
  if (item.soldOut)
    return err(
      'unavailable',
      `${item.name} is sold out.`,
      'sold_out',
      { name: item.name },
      paramNames({ name: item.names })
    );
  if (!Number.isInteger(line.qty) || line.qty < 1 || line.qty > MAX_QTY)
    return err('invalid_input', `Quantity must be 1 to ${MAX_QTY}.`, 'qty_invalid', {
      max: MAX_QTY
    });
  const note = line.note?.trim() ?? '';
  if (note.length > MAX_NOTE)
    return err('invalid_input', `Note is longer than ${MAX_NOTE} characters.`, 'note_too_long', {
      max: MAX_NOTE
    });

  const picked = line.choices ?? {};
  for (const groupId of Object.keys(picked)) {
    if (!item.choiceGroups.some((g) => g.id === groupId))
      return err(
        'invalid_choice',
        `${item.name} has no choice "${groupId}".`,
        'choice_group_unknown',
        {
          name: item.name,
          group: groupId
        },
        paramNames({ name: item.names })
      );
  }
  const options: PickedOption[] = [];
  for (const g of item.choiceGroups) {
    const ids = picked[g.id] ?? [];
    if (new Set(ids).size !== ids.length)
      return err(
        'invalid_choice',
        `${g.name}: an option is picked twice.`,
        'choice_too_many',
        { group: g.name, max: g.max },
        paramNames({ group: g.names })
      );
    if (ids.length < g.min)
      return err(
        'invalid_choice',
        `${item.name}: choose ${g.name}.`,
        'choice_missing',
        { name: item.name, group: g.name, min: g.min },
        paramNames({ name: item.names, group: g.names })
      );
    if (ids.length > g.max)
      return err(
        'invalid_choice',
        `${item.name}: at most ${g.max} for ${g.name}.`,
        'choice_too_many',
        {
          group: g.name,
          max: g.max
        },
        paramNames({ group: g.names })
      );
    const unknown = ids.find((id) => !g.options.some((o) => o.id === id));
    if (unknown !== undefined)
      return err(
        'invalid_choice',
        `${g.name} has no option "${unknown}".`,
        'choice_unknown',
        { group: g.name, option: unknown },
        paramNames({ group: g.names })
      );
    for (const o of g.options) {
      if (ids.includes(o.id))
        options.push({
          groupId: g.id,
          groupName: g.name,
          ...(g.names ? { groupNames: g.names } : {}),
          optionId: o.id,
          optionName: o.name,
          ...(o.names ? { optionNames: o.names } : {}),
          priceDelta: o.priceDelta
        });
    }
  }
  const unit = item.price + options.reduce((sum, o) => sum + o.priceDelta, 0);
  // A discount option can never make a line cost less than nothing.
  const lineTotal = Math.max(0, unit) * line.qty;
  return ok({
    lineId,
    itemId: item.id,
    stallId: item.stallId,
    name: item.name,
    ...(item.names ? { names: item.names } : {}),
    unitPrice: item.price,
    options,
    qty: line.qty,
    ...(note !== '' ? { note } : {}),
    lineTotal
  });
}

/** A stable text form of a cart, to tell "same cart sent twice" from "different cart, same key". */
export function cartFingerprint(tableId: string, lines: readonly CartLine[]): string {
  return JSON.stringify([
    tableId,
    lines.map((l) => [
      l.itemId,
      l.qty,
      Object.entries(l.choices ?? {})
        .filter(([, ids]) => ids.length > 0)
        .map(([g, ids]) => [g, [...ids].sort()])
        .sort(([a], [b]) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0)),
      l.note?.trim() ?? ''
    ])
  ]);
}

/**
 * Places a table's order: prices every line, then splits it into one ticket per stall. Placing
 * again with a client key that was already used returns the first order (a double tap or a retry
 * on a flaky connection) and adds nothing; the same key with a different cart is refused.
 */
export function placeOrder(shop: Shop, book: Book, input: PlaceInput): Result<Placed> {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(input.clientKey))
    return err('invalid_input', 'The order key is not valid.', 'client_key_invalid');
  const fingerprint = cartFingerprint(input.tableId, input.lines);
  const earlier = book.orders.find((o) => o.clientKey === input.clientKey);
  if (earlier) {
    if (earlier.cartFingerprint === fingerprint) return ok({ book, order: earlier, replay: true });
    return err(
      'key_reused',
      'This order key was already used for a different order.',
      'client_key_reused'
    );
  }
  if (!isInstant(input.at))
    return err(
      'invalid_input',
      `Time must be an ISO 8601 instant with a zone, got "${input.at}".`,
      'time_invalid',
      {
        at: input.at
      }
    );
  if (input.orderId.trim() === '' || book.orders.some((o) => o.id === input.orderId))
    return err('invalid_input', `Order id "${input.orderId}" is missing or used.`, 'duplicate_id', {
      kind: 'order',
      id: input.orderId
    });
  if (!shop.tables.some((t) => t.id === input.tableId))
    return err('not_found', `No table "${input.tableId}".`, 'table_unknown', { id: input.tableId });
  if (input.lines.length === 0) return err('invalid_input', 'The cart is empty.', 'cart_empty');
  if (input.lines.length > MAX_LINES)
    return err('invalid_input', `At most ${MAX_LINES} lines per order.`, 'cart_too_big', {
      max: MAX_LINES
    });

  const lines: OrderLine[] = [];
  for (const [i, cartLine] of input.lines.entries()) {
    const priced = priceLine(shop, cartLine, `${input.orderId}-L${i + 1}`);
    if (!priced.ok) return priced;
    lines.push(priced.value);
  }
  const order: Order = {
    id: input.orderId,
    clientKey: input.clientKey,
    tableId: input.tableId,
    placedAt: input.at,
    lines,
    total: lines.reduce((sum, l) => sum + l.lineTotal, 0),
    cartFingerprint: fingerprint
  };
  const tickets = splitOrder(order, shop);
  return ok({
    book: { orders: [...book.orders, order], tickets: [...book.tickets, ...tickets] },
    order,
    replay: false
  });
}
