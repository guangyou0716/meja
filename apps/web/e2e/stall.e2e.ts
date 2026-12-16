import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  expectNoSidewaysScroll,
  orderTwoStalls,
  test
} from './fixtures';

/** The stall's tab must be as clean as the customer's: no console errors, no CSP violations. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

test('stall tab: a customer order shows up live, moves forward live, and the customer tab follows', async ({
  page,
  context
}) => {
  // Tab 1: the customer (Table 3) is on the "Placed" screen with two tickets.
  await orderTwoStalls(page);
  await expect(page.getByTestId('ticket-status')).toHaveText(['Sent to stall', 'Sent to stall']);

  // Tab 2: the drinks stall of the same shop (same browser storage).
  const stall = await context.newPage();
  const errors = watchErrors(stall);
  await stall.goto('./?stall=drinks');
  await expect(stall.getByTestId('stall-name')).toHaveText('Drinks counter');
  const ticket = stall.getByTestId('stall-ticket');
  await expect(ticket).toHaveCount(1);
  await expect(ticket).toContainText('Table 3');
  await expect(ticket).toContainText('1 × Kopi (Iced (ais)');
  await expect(ticket).toContainText('Note: kurang ais');
  await expectNoAxeViolations(stall, 'stall queue');
  await expectNoSidewaysScroll(stall);

  // One tap per step; the customer's tab changes without a reload.
  await stall.getByTestId('advance').click();
  await expect(stall.getByTestId('stall-ticket-status')).toHaveText('Being made');
  await expect(page.getByTestId('ticket-status').nth(0)).toHaveText('Being made');
  await expect(page.getByTestId('ticket-status').nth(1)).toHaveText('Sent to stall');
  await stall.getByTestId('advance').click();
  await expect(page.getByTestId('ticket-status').nth(0)).toHaveText('Ready');
  await stall.getByTestId('advance').click();
  await expect(stall.getByTestId('stall-ticket')).toHaveCount(0);
  await expect(page.getByTestId('ticket-status').nth(0)).toHaveText('Served');
  // Served = owed by the table.
  await expect(stall.getByTestId('due-row')).toContainText('Table 3');
  await expect(stall.getByTestId('due-amount')).toHaveText('RM 2.10');
  await expectNoAxeViolations(stall, 'stall after serving');

  // The other stall's ticket was never touched, and the customer's cart/table were not wiped.
  await expect(page.getByTestId('table-name')).toHaveText('Table 3');
  await page.reload();
  await page.getByTestId('tab-orders').click();
  await expect(page.getByTestId('ticket-status')).toHaveText(['Served', 'Sent to stall']);
  expect(errors, 'stall tab: no console errors or CSP violations').toEqual([]);
});

test('stall tab: a new order arrives while the stall screen is open; cancel shows the reason to the table', async ({
  page,
  context
}) => {
  const stall = await context.newPage();
  const errors = watchErrors(stall);
  await stall.goto('./?stall=ckt');
  await expect(stall.getByTestId('stall-empty')).toBeVisible();

  await orderTwoStalls(page);
  const ticket = stall.getByTestId('stall-ticket');
  await expect(ticket).toHaveCount(1);
  await expect(ticket).toContainText('Char kuey teow');

  // Cancel needs a reason.
  await stall.getByTestId('cancel-open').click();
  await stall.getByTestId('cancel-confirm').click();
  await expect(stall.getByTestId('stall-error')).toContainText('reason');
  await stall.getByLabel("Why can't you make it?").fill('Out of prawns');
  await expectNoAxeViolations(stall, 'cancel form');
  await stall.getByTestId('cancel-confirm').click();
  await expect(stall.getByTestId('stall-ticket')).toHaveCount(0);
  await expect(stall.getByTestId('stall-finished')).toContainText('Out of prawns');
  await expect(page.getByTestId('ticket-status').nth(1)).toHaveText('Cancelled');
  await expect(page.getByTestId('ticket').nth(1)).toContainText('Reason: Out of prawns');
  expect(errors, 'stall tab: no console errors or CSP violations').toEqual([]);
});

test('customer screen links to each stall screen; an unknown stall falls back', async ({
  page
}) => {
  await page.goto('./');
  await expect(
    page.getByRole('navigation', { name: 'Stall screens' }).getByRole('link')
  ).toHaveCount(3);
  await page.getByRole('link', { name: 'Nasi Lemak Contoh' }).click();
  await expect(page.getByTestId('stall-name')).toHaveText('Nasi Lemak Contoh');
  await page.getByRole('link', { name: 'Customer screen' }).click();
  await expect(page.getByTestId('table-picker')).toBeVisible();
  await page.goto('./?stall=nope');
  await expect(page.getByTestId('table-picker')).toBeVisible();
});

test('stall tab: marking an item sold out shows "Sold out" on the open customer tab, and back', async ({
  page,
  context
}) => {
  await page.goto('./?table=t3');
  const kopi = page.getByTestId('item-kopi');
  await expect(kopi.getByRole('button', { name: 'Add Kopi' })).toBeVisible();

  const stall = await context.newPage();
  const errors = watchErrors(stall);
  await stall.goto('./?stall=drinks');
  const toggle = stall.getByTestId('sold-out-toggle').filter({ hasText: 'Kopi:' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expectNoAxeViolations(stall, 'stall sold-out list');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  await expect(kopi.getByTestId('sold-out')).toBeVisible();
  await expect(kopi.getByRole('button', { name: 'Add Kopi' })).toHaveCount(0);

  await toggle.click();
  await expect(kopi.getByRole('button', { name: 'Add Kopi' })).toBeVisible();
  // The customer's table survived the stall tab's saves.
  await expect(page.getByTestId('table-name')).toHaveText('Table 3');
  await expectNoSidewaysScroll(stall);
  expect(errors, 'stall tab: no console errors or CSP violations').toEqual([]);
});

test('stall tab: each ticket shows how long it has waited and is marked late from 10 min (fake clock)', async ({
  page,
  context
}) => {
  // The browser's clock is faked, so this does not depend on real time passing.
  await context.clock.install({ time: new Date('2026-03-02T12:00:00+08:00') });
  await orderTwoStalls(page);

  const stall = await context.newPage();
  const errors = watchErrors(stall);
  await stall.goto('./?stall=drinks');
  const ticket = stall.getByTestId('stall-ticket');
  await expect(ticket.getByTestId('ticket-age')).toHaveText('Just in');
  await expect(ticket.getByTestId('ticket-late')).toHaveCount(0);

  // No reload: the screen's own timer brings the age up to date.
  await context.clock.fastForward('07:00');
  await expect(ticket.getByTestId('ticket-age')).toHaveText('Waiting 7 min');
  await expect(ticket.getByTestId('ticket-late')).toHaveCount(0);

  await context.clock.fastForward('03:00');
  await expect(ticket.getByTestId('ticket-age')).toHaveText('Waiting 10 min');
  await expect(ticket.getByTestId('ticket-late')).toHaveText('Late');
  await expectNoAxeViolations(stall, 'late ticket');
  await stall.setViewportSize({ width: 320, height: 700 });
  await expectNoSidewaysScroll(stall);

  // Being made is still late; ready is not (the stall's part is done).
  await stall.getByTestId('advance').click();
  await expect(ticket.getByTestId('ticket-late')).toHaveText('Late');
  await stall.getByTestId('advance').click();
  await expect(ticket).toHaveAttribute('data-status', 'ready');
  await expect(ticket.getByTestId('ticket-late')).toHaveCount(0);
  expect(errors, 'stall tab: no console errors or CSP violations').toEqual([]);
});

test('stall tab: opt-in sound/vibration rings for a ticket from another tab; screen readers hear it either way', async ({
  page,
  context
}) => {
  const stall = await context.newPage();
  const errors = watchErrors(stall);
  // Count vibrations instead of shaking anything (the Web Audio chime itself plays silently in CI).
  await stall.addInitScript(() => {
    const w = window as unknown as { buzz: unknown[] };
    w.buzz = [];
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: (pattern: unknown) => {
        w.buzz.push(pattern);
        return true;
      }
    });
  });
  const buzzes = (): Promise<number> =>
    stall.evaluate(() => (window as unknown as { buzz: unknown[] }).buzz.length);
  await stall.goto('./?stall=drinks');
  const toggle = stall.getByTestId('alert-toggle');
  await expect(toggle).not.toBeChecked();
  await expect(stall.getByLabel('Sound and vibration for new tickets')).toBeVisible();

  // Off: the queue and the live region update, nothing rings.
  await orderTwoStalls(page);
  await expect(stall.getByTestId('stall-ticket')).toHaveCount(1);
  await expect(stall.getByTestId('stall-announce')).toHaveText('New ticket: Table 3');
  expect(await buzzes()).toBe(0);

  // On (a tap, which is what lets the browser play sound): the next order rings once.
  await toggle.check();
  await expectNoAxeViolations(stall, 'stall with alert option');
  await orderTwoStalls(page);
  await expect(stall.getByTestId('stall-ticket')).toHaveCount(2);
  await expect.poll(buzzes).toBe(1);

  // The choice is kept on this device after a reload. (Whether the browser then lets the page
  // ring before the next tap is the browser's rule; the chime checks it, see ticket-alert.spec.ts.)
  await stall.reload();
  await expect(toggle).toBeChecked();
  await orderTwoStalls(page);
  await expect(stall.getByTestId('stall-ticket')).toHaveCount(3);
  await expect(stall.getByTestId('stall-announce')).toHaveText('New ticket: Table 3');
  expect(errors, 'stall tab: no console errors or CSP violations').toEqual([]);
});
