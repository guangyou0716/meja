import { InjectionToken } from '@angular/core';

/** The current time as an ISO 8601 instant. Injected so tests can pin it. */
export const CLOCK = new InjectionToken<() => string>('CLOCK', {
  providedIn: 'root',
  factory: () => () => new Date().toISOString()
});

/** Random ids (order ids, client keys). Injected so tests get predictable ids. */
export const NEW_ID = new InjectionToken<() => string>('NEW_ID', {
  providedIn: 'root',
  factory: () => () => crypto.randomUUID()
});
