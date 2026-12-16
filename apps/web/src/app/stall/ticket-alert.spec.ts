import type { Ticket } from '@meja/domain';
import { ALERT_KEY, arrivedTickets, loadAlertOn, saveAlertOn, webChime } from './ticket-alert';

const ticket = (id: string, status: Ticket['status'] = 'new'): Ticket =>
  ({ id, status, tableId: 't1', steps: [] }) as unknown as Ticket;

describe('new-ticket alert', () => {
  beforeEach(() => localStorage.clear());

  it('only new tickets not seen before count as arrivals, in queue order', () => {
    const known = new Set(['a']);
    const queue = [ticket('a'), ticket('b'), ticket('c', 'preparing'), ticket('d')];
    expect(arrivedTickets(known, queue).map((t) => t.id)).toEqual(['b', 'd']);
    expect(arrivedTickets(new Set(['a', 'b', 'd']), queue)).toEqual([]);
  });

  it('is off by default, remembered when turned on, forgotten when turned off', () => {
    expect(loadAlertOn(localStorage)).toBe(false);
    saveAlertOn(localStorage, true);
    expect(localStorage.getItem(ALERT_KEY)).toBe('on');
    expect(loadAlertOn(localStorage)).toBe(true);
    saveAlertOn(localStorage, false);
    expect(localStorage.getItem(ALERT_KEY)).toBeNull();
    expect(loadAlertOn(null)).toBe(false);
    localStorage.setItem(ALERT_KEY, 'yes please');
    expect(loadAlertOn(localStorage)).toBe(false);
  });

  it('blocked storage: off, and saving does not throw', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      }
    } as unknown as Storage;
    expect(loadAlertOn(blocked)).toBe(false);
    expect(() => saveAlertOn(blocked, true)).not.toThrow();
  });

  it('the web chime never throws where audio or vibration is missing', () => {
    const chime = webChime();
    expect(() => chime.prime()).not.toThrow();
    expect(() => chime.ring()).not.toThrow();
  });
});

describe('web chime and the browser’s tap rule', () => {
  const real = Object.getOwnPropertyDescriptor(navigator, 'userActivation');
  let buzz: unknown[];
  beforeEach(() => {
    buzz = [];
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: (p: unknown) => buzz.push(p) > 0
    });
  });
  afterEach(() => {
    delete (navigator as unknown as Record<string, unknown>)['vibrate'];
    if (real) Object.defineProperty(navigator, 'userActivation', real);
    else delete (navigator as unknown as Record<string, unknown>)['userActivation'];
  });
  const activation = (hasBeenActive: boolean): void => {
    Object.defineProperty(navigator, 'userActivation', {
      configurable: true,
      value: { hasBeenActive, isActive: false }
    });
  };

  it('before any tap on the page it stays silent (no blocked-call warnings)', () => {
    activation(false);
    webChime().ring();
    expect(buzz).toEqual([]);
  });

  it('after a tap it vibrates a short double pulse', () => {
    activation(true);
    webChime().ring();
    expect(buzz).toEqual([[150, 80, 150]]);
  });
});
