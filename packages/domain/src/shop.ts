import { err, ok, type Result } from './errors';
import { isSen, isSenDelta, type Sen } from './money';

/** Languages a shop can add names in, besides the main `name` (English in the demo shop). */
export const NAME_LANGS = ['ms', 'zh'] as const;
export type NameLang = (typeof NAME_LANGS)[number];

/**
 * A name in other languages, written by the shop. A language left out falls back to the main
 * name (many kopitiam names are the same in every language: Kopi, Teh tarik, Nasi Lemak Contoh).
 */
export type OtherNames = Readonly<Partial<Record<NameLang, string>>>;

/** The name to show in `lang` ('en', 'ms', 'zh'...): the shop's translation, else the main name. */
export function localName(
  thing: { readonly name: string; readonly names?: OtherNames | undefined },
  lang: string
): string {
  if (!(NAME_LANGS as readonly string[]).includes(lang)) return thing.name;
  return thing.names?.[lang as NameLang] ?? thing.name;
}

/** One stall in a kopitiam / food court: the drinks counter run by the shop, or a food stall tenant. */
export interface Stall {
  readonly id: string;
  readonly name: string;
  readonly names?: OtherNames;
  /** A closed stall takes no orders (its items show as unavailable). */
  readonly open: boolean;
}

export interface ChoiceOption {
  readonly id: string;
  readonly name: string;
  readonly names?: OtherNames;
  /** Added to the item price for this option, in sen (may be 0 or negative). */
  readonly priceDelta: Sen;
}

/**
 * A choice the customer makes for an item, e.g. "Sugar" (normal / kurang manis / kosong), exactly
 * one; or "Add-ons" (telur, sayur), zero to three.
 */
export interface ChoiceGroup {
  readonly id: string;
  readonly name: string;
  readonly names?: OtherNames;
  /** Fewest options to pick (0 = optional). */
  readonly min: number;
  /** Most options to pick (>= 1 and >= min). */
  readonly max: number;
  readonly options: readonly ChoiceOption[];
}

export interface MenuItem {
  readonly id: string;
  readonly stallId: string;
  readonly name: string;
  readonly names?: OtherNames;
  /** Base price in sen. */
  readonly price: Sen;
  readonly choiceGroups: readonly ChoiceGroup[];
  /** Sold out for now (the stall flips it back when there is more). */
  readonly soldOut: boolean;
}

export interface Table {
  readonly id: string;
  readonly label: string;
  /** The label in other languages ("Meja 3", "3 号桌"). */
  readonly names?: OtherNames;
}

/** Everything a shop sets up: stalls, their menu items, and the tables customers order from. */
export interface Shop {
  readonly stalls: readonly Stall[];
  readonly items: readonly MenuItem[];
  readonly tables: readonly Table[];
}

const MAX_NAME = 60;

function nameOk(name: string): boolean {
  return name.trim() !== '' && name.length <= MAX_NAME;
}

/** Other-language names: only known languages, each a valid name (1..60 characters). */
function namesOk(names: OtherNames | undefined): boolean {
  if (names === undefined) return true;
  return Object.entries(names).every(
    ([lang, name]) =>
      (NAME_LANGS as readonly string[]).includes(lang) && typeof name === 'string' && nameOk(name)
  );
}

/**
 * Checks a shop setup: ids present and unique (per kind; option ids unique within their group),
 * names 1..60 characters, prices whole sen, every item on a known stall, and choice groups with
 * 0 <= min <= max, max >= 1, at least `max` options and unique group ids within an item.
 */
export function validateShop(shop: Shop): Result<Shop> {
  const dup = (kind: string, ids: readonly string[]): Result<Shop> | null => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (id.trim() === '')
        return err('invalid_shop', `A ${kind} has no id.`, 'id_required', { kind });
      if (seen.has(id))
        return err('invalid_shop', `Duplicate ${kind} id "${id}".`, 'duplicate_id', { kind, id });
      seen.add(id);
    }
    return null;
  };
  const badIds =
    dup(
      'stall',
      shop.stalls.map((s) => s.id)
    ) ??
    dup(
      'item',
      shop.items.map((i) => i.id)
    ) ??
    dup(
      'table',
      shop.tables.map((t) => t.id)
    );
  if (badIds) return badIds;
  for (const s of shop.stalls) {
    if (!nameOk(s.name) || !namesOk(s.names))
      return err(
        'invalid_shop',
        `Stall "${s.id}" needs a name (1-60 characters).`,
        'name_required',
        { id: s.id }
      );
  }
  for (const t of shop.tables) {
    if (!nameOk(t.label) || !namesOk(t.names))
      return err(
        'invalid_shop',
        `Table "${t.id}" needs a label (1-60 characters).`,
        'name_required',
        { id: t.id }
      );
  }
  const stallIds = new Set(shop.stalls.map((s) => s.id));
  for (const item of shop.items) {
    if (!nameOk(item.name) || !namesOk(item.names))
      return err(
        'invalid_shop',
        `Item "${item.id}" needs a name (1-60 characters).`,
        'name_required',
        { id: item.id }
      );
    if (!stallIds.has(item.stallId))
      return err(
        'invalid_shop',
        `Item "${item.id}" is on an unknown stall "${item.stallId}".`,
        'stall_unknown',
        {
          id: item.id,
          stallId: item.stallId
        }
      );
    if (!isSen(item.price))
      return err('invalid_shop', `Item "${item.id}" has an invalid price.`, 'price_invalid', {
        id: item.id
      });
    const groupDup = dup(
      `choice group of ${item.id}`,
      item.choiceGroups.map((g) => g.id)
    );
    if (groupDup) return groupDup;
    for (const g of item.choiceGroups) {
      const optDup = dup(
        `option of ${item.id}/${g.id}`,
        g.options.map((o) => o.id)
      );
      if (optDup) return optDup;
      const shapeOk =
        Number.isInteger(g.min) &&
        Number.isInteger(g.max) &&
        g.min >= 0 &&
        g.max >= 1 &&
        g.min <= g.max &&
        g.options.length >= g.max &&
        nameOk(g.name) &&
        namesOk(g.names) &&
        g.options.every((o) => nameOk(o.name) && namesOk(o.names) && isSenDelta(o.priceDelta));
      if (!shapeOk)
        return err(
          'invalid_shop',
          `Choice group "${g.id}" of item "${item.id}" is not valid.`,
          'choice_group_invalid',
          { id: item.id, group: g.id }
        );
    }
  }
  return ok(shop);
}

/** Marks an item sold out (or available again). Returns a new shop; the input is not changed. */
export function setSoldOut(shop: Shop, itemId: string, soldOut: boolean): Result<Shop> {
  if (!shop.items.some((i) => i.id === itemId))
    return err('not_found', `No item "${itemId}".`, 'item_unknown', { id: itemId });
  return ok({
    ...shop,
    items: shop.items.map((i) => (i.id === itemId ? { ...i, soldOut } : i))
  });
}
