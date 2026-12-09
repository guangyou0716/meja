import { CLOCK, NEW_ID } from './clock';

/** Predictable providers: a fixed clock and counting ids. */
export function testProviders(at = '2026-03-02T04:05:00.000Z') {
  let n = 0;
  return [
    { provide: CLOCK, useValue: () => at },
    { provide: NEW_ID, useValue: () => `test-id-${String(++n).padStart(4, '0')}` }
  ];
}
