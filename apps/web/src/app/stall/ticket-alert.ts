import { InjectionToken } from '@angular/core';
import type { Ticket } from '@meja/domain';

/** Where this device keeps the stall's "sound and vibration for new tickets" choice. */
export const ALERT_KEY = 'meja.stallAlert';

/** The sound + vibration for a new ticket. Injected so tests can count rings without audio. */
export interface Chime {
  /** Called from the tap that turns alerts on, so the browser lets the page play sound. */
  prime(): void;
  ring(): void;
}

/** Ids of `new` tickets in `queue` that were not in `known` (oldest first, as queued). */
export function arrivedTickets(known: ReadonlySet<string>, queue: readonly Ticket[]): Ticket[] {
  return queue.filter((t) => t.status === 'new' && !known.has(t.id));
}

/** Reads the saved choice; off unless it was turned on (also off if storage is blocked). */
export function loadAlertOn(storage: Storage | null): boolean {
  try {
    return storage?.getItem(ALERT_KEY) === 'on';
  } catch {
    return false;
  }
}

export function saveAlertOn(storage: Storage | null, on: boolean): void {
  try {
    if (on) storage?.setItem(ALERT_KEY, 'on');
    else storage?.removeItem(ALERT_KEY);
  } catch {
    // The choice then lasts until the tab is closed.
  }
}

/**
 * Web Audio beep (two short tones, no sound file to fetch) and a short vibration where the
 * device has one. Browsers only allow both after the user has tapped the page, so a ring before
 * that (e.g. right after a reload) does nothing instead of logging a blocked-call warning.
 */
export function webChime(): Chime {
  let ctx: AudioContext | null = null;
  const activated = (): boolean =>
    typeof navigator === 'undefined' || (navigator.userActivation?.hasBeenActive ?? true);
  const audio = (): AudioContext | null => {
    if (ctx === null && typeof AudioContext !== 'undefined') ctx = new AudioContext();
    return ctx;
  };
  const beep = (): void => {
    const c = audio();
    if (c === null) return;
    void c.resume().catch(() => undefined);
    [0, 0.18].forEach((offset, i) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.frequency.value = i === 0 ? 880 : 1175;
      gain.gain.setValueAtTime(0.0001, c.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.2, c.currentTime + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + offset + 0.15);
      osc.connect(gain).connect(c.destination);
      osc.start(c.currentTime + offset);
      osc.stop(c.currentTime + offset + 0.16);
    });
  };
  return {
    prime: () => {
      try {
        void audio()
          ?.resume()
          .catch(() => undefined);
      } catch {
        // No audio on this device; vibration may still work.
      }
    },
    ring: () => {
      if (!activated()) return;
      try {
        beep();
      } catch {
        // No audio on this device.
      }
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([150, 80, 150]);
      }
    }
  };
}

export const CHIME = new InjectionToken<Chime>('CHIME', {
  providedIn: 'root',
  factory: webChime
});
