import AxeBuilder from '@axe-core/playwright';
import { test as base, expect, type Page } from '@playwright/test';

/**
 * Every test fails on a console error, an uncaught page error or a CSP violation (the server
 * sends the demo's Content-Security-Policy, so a violation here would also break the live demo).
 */
export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (e) =>
          // eslint-disable-next-line no-console
          console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`)
        );
      });
      await use(errors);
      expect(errors, 'no console errors or CSP violations').toEqual([]);
    },
    { auto: true }
  ]
});

export { expect };

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

export async function expectNoAxeViolations(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = results.violations.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join('; ')})`
  );
  expect(summary, `axe violations on ${label}`).toEqual([]);
}

export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(extra, 'page wider than the screen').toBeLessThanOrEqual(0);
}

/**
 * Customer: Table 3, an iced Kopi with a note (drinks stall) + a Char Kuey Teow (noodle stall).
 * Uses test ids and option ids only, so it works in every app language.
 */
export async function orderTwoStalls(page: Page): Promise<void> {
  await page.goto('./?table=t3');
  await page.getByTestId('stall').first().waitFor();
  await page.getByTestId('item-kopi').getByRole('button').click();
  await page.getByTestId('group-temp').locator('input[value="ais"]').check();
  await page.getByTestId('note').fill('kurang ais');
  await page.getByTestId('add-to-order').click();
  await page.getByTestId('item-ckt-biasa').getByRole('button').click();
  await page.getByTestId('add-to-order').click();
  await page.getByTestId('cartbar').click();
  await page.getByTestId('place-order').click();
  await expect(page.getByTestId('notice')).toBeVisible();
}
