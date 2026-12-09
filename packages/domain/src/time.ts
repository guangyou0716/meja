/**
 * True for an ISO 8601 instant with a zone ("2026-12-10T12:30:00+08:00" or "...Z") whose clock
 * fields are valid (no 24:00, no 25:61). Dates are checked against the calendar.
 */
export function isInstant(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-](\d{2}):(\d{2}))$/.exec(
      value
    );
  if (!m) return false;
  const [, y, mo, d, h, mi, s = '00', , oh = '00', om = '00'] = m;
  const day = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  const calendarOk =
    day.getUTCFullYear() === Number(y) &&
    day.getUTCMonth() === Number(mo) - 1 &&
    day.getUTCDate() === Number(d);
  return (
    calendarOk &&
    Number(h) <= 23 &&
    Number(mi) <= 59 &&
    Number(s) <= 59 &&
    Number(oh) <= 14 &&
    Number(om) <= 59
  );
}
