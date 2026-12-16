import type { CartLine, TicketStatus } from '@meja/domain';

/**
 * Checks the SHAPE of request bodies (types and sizes). The meaning (item exists, quantity range,
 * choices allowed...) is checked by the domain, exactly as in the browser. A shape error is a 400
 * with a plain message; a rule refusal is a domain error (see http.ts).
 */
export class BodyError extends Error {
  override readonly name = 'BodyError';
}

const MAX_TEXT = 200;
const MAX_LINES_IN_BODY = 100; // the domain allows 30; this only stops oversized bodies early
const MAX_GROUPS = 20;
const MAX_PICKS = 20;

export interface PlaceBody {
  readonly clientKey: string;
  readonly tableId: string;
  readonly lines: readonly CartLine[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function text(v: unknown, field: string): string {
  if (typeof v !== 'string') throw new BodyError(`${field} must be a string.`);
  if (v.length > MAX_TEXT) throw new BodyError(`${field} is longer than ${MAX_TEXT} characters.`);
  return v;
}

function line(v: unknown, i: number): CartLine {
  const at = `lines[${i}]`;
  if (!isRecord(v)) throw new BodyError(`${at} must be an object.`);
  const itemId = text(v['itemId'], `${at}.itemId`);
  const qty = v['qty'];
  if (typeof qty !== 'number' || !Number.isFinite(qty))
    throw new BodyError(`${at}.qty must be a number.`);
  const out: { itemId: string; qty: number; choices?: Record<string, string[]>; note?: string } = {
    itemId,
    qty
  };
  if (v['note'] !== undefined) out.note = text(v['note'], `${at}.note`);
  const choices = v['choices'];
  if (choices !== undefined) {
    if (!isRecord(choices)) throw new BodyError(`${at}.choices must be an object.`);
    const groups = Object.entries(choices);
    if (groups.length > MAX_GROUPS) throw new BodyError(`${at}.choices has too many groups.`);
    const picked: Record<string, string[]> = {};
    for (const [group, ids] of groups) {
      text(group, `${at}.choices key`);
      if (!Array.isArray(ids) || ids.length > MAX_PICKS)
        throw new BodyError(`${at}.choices.${group} must be a list of up to ${MAX_PICKS} ids.`);
      picked[group] = ids.map((id, j) => text(id, `${at}.choices.${group}[${j}]`));
    }
    out.choices = picked;
  }
  return out;
}

export function parsePlaceBody(v: unknown): PlaceBody {
  if (!isRecord(v)) throw new BodyError('The body must be a JSON object.');
  const lines = v['lines'];
  if (!Array.isArray(lines)) throw new BodyError('lines must be a list.');
  if (lines.length > MAX_LINES_IN_BODY) throw new BodyError('lines has too many entries.');
  return {
    clientKey: text(v['clientKey'], 'clientKey'),
    tableId: text(v['tableId'], 'tableId'),
    lines: lines.map(line)
  };
}

const STEPS: readonly TicketStatus[] = ['preparing', 'ready', 'served'];

export function parseAdvanceBody(v: unknown): TicketStatus {
  if (!isRecord(v) || !STEPS.includes(v['to'] as TicketStatus))
    throw new BodyError('to must be "preparing", "ready" or "served".');
  return v['to'] as TicketStatus;
}

export function parseCancelBody(v: unknown): string {
  if (!isRecord(v)) throw new BodyError('The body must be a JSON object.');
  return text(v['reason'], 'reason');
}

export function parseSoldOutBody(v: unknown): boolean {
  if (!isRecord(v) || typeof v['soldOut'] !== 'boolean')
    throw new BodyError('soldOut must be true or false.');
  return v['soldOut'];
}
