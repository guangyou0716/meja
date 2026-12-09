/** Money is always a whole number of sen (RM 1 = 100 sen). No floating-point ringgit anywhere. */
export type Sen = number;

/** True for a whole, non-negative number of sen within a sane range (below RM 1,000,000). */
export function isSen(value: unknown): value is Sen {
  return (
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < 100_000_000
  );
}

/** True for a whole number of sen that may be negative (a choice that makes an item cheaper). */
export function isSenDelta(value: unknown): value is Sen {
  return typeof value === 'number' && Number.isSafeInteger(value) && Math.abs(value) < 100_000_000;
}

/** "RM 12.30" (always two decimals, thousands separated: "RM 1,250.00"). */
export function formatRM(sen: Sen): string {
  const sign = sen < 0 ? '-' : '';
  const abs = Math.abs(sen);
  // Grouped by hand: the result must not depend on the runtime's locale data.
  const ringgit = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const cents = String(abs % 100).padStart(2, '0');
  return `${sign}RM ${ringgit}.${cents}`;
}
