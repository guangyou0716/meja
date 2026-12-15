import { setSoldOut, type Shop } from '@meja/domain';

/** The shop with these item ids marked sold out (ids the shop does not know are ignored). */
export function withSoldOut(shop: Shop, soldOut: readonly string[]): Shop {
  let next = shop;
  for (const id of soldOut) {
    const r = setSoldOut(next, id, true);
    if (r.ok) next = r.value;
  }
  return next;
}
