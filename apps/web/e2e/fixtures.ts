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

/**
 * Layout rules for small phones: nothing past the screen edge, no clipped text, every control at
 * least 44 px in both directions (the project's tap-target rule; WCAG 2.2 AA asks for 24 px).
 */
interface LayoutProblem {
  what: string;
  el: string;
}

export async function layoutProblems(page: Page): Promise<LayoutProblem[]> {
  return page.evaluate(() => {
    const problems: { what: string; el: string }[] = [];
    const vw = document.documentElement.clientWidth;
    const describe = (el: Element): string => {
      const id = el.getAttribute('data-testid');
      const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
      return `${el.tagName.toLowerCase()}${id ? `[${id}]` : ''} "${text}"`;
    };
    const hidden = (el: Element): boolean =>
      el.closest('.visually-hidden') !== null || !el.checkVisibility();
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      if (hidden(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.right > vw + 0.5 || r.left < -0.5)
        problems.push({ what: 'past the edge', el: describe(el) });
      const s = getComputedStyle(el);
      const clips = s.overflowX !== 'visible' || s.textOverflow === 'ellipsis';
      if (
        clips &&
        el.scrollWidth > el.clientWidth + 1 &&
        el.tagName !== 'HTML' &&
        el.tagName !== 'BODY'
      )
        problems.push({ what: 'text clipped', el: describe(el) });
    }
    for (const el of Array.from(
      document.body.querySelectorAll('button, a[href], input, select, textarea')
    )) {
      if (hidden(el)) continue;
      // A radio or checkbox is tapped through its label, so the label is the target.
      const box =
        el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox')
          ? (el.labels?.[0] ?? el)
          : el;
      const r = box.getBoundingClientRect();
      if (r.height < 44 - 0.5)
        problems.push({ what: `tap target ${Math.round(r.height)} px tall`, el: describe(el) });
      if (r.width < 44 - 0.5)
        problems.push({ what: `tap target ${Math.round(r.width)} px wide`, el: describe(el) });
    }
    return problems;
  });
}

export async function expectFits(page: Page, label: string): Promise<void> {
  await expectNoSidewaysScroll(page);
  expect(await layoutProblems(page), `layout problems on ${label}`).toEqual([]);
}

/**
 * Waits until the service worker controls the page and has saved every file of the app (the list
 * is its own ngsw.json), as a phone or stall tablet would after its first visit. Returns that list.
 */
export async function waitForAppSaved(page: Page): Promise<string[]> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((ok) =>
        navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true })
      );
    }
  });
  const files = await page.evaluate(async () => {
    const ngsw = (await (await fetch('ngsw.json')).json()) as {
      assetGroups: { urls: string[] }[];
    };
    return ngsw.assetGroups.flatMap((g) => g.urls);
  });
  await expect
    .poll(
      () =>
        page.evaluate(
          async (urls) =>
            (
              await Promise.all(urls.map((u) => caches.match(new URL(u, location.href).href)))
            ).filter((r) => !r).length,
          files
        ),
      { message: 'app files not yet saved by the service worker', timeout: 15_000 }
    )
    .toBe(0);
  return files;
}
