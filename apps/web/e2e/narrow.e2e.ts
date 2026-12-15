import type { BrowserContext, Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  expectNoSidewaysScroll,
  orderTwoStalls,
  test
} from './fixtures';

/**
 * Small phones (320 / 360 px CSS width, e.g. iPhone SE 1st gen, many budget Androids) on the
 * stall screen, which is often an old phone propped next to the wok. Every state of the stall
 * screen must fit: nothing past the screen edge, no clipped text, every control at least 44 px
 * tall (the project's tap-target rule; WCAG 2.2 AA asks for 24 px).
 */

interface LayoutProblem {
  what: string;
  el: string;
}

async function layoutProblems(page: Page): Promise<LayoutProblem[]> {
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

async function expectFits(page: Page, label: string): Promise<void> {
  await expectNoSidewaysScroll(page);
  expect(await layoutProblems(page), `layout problems on ${label}`).toEqual([]);
}

/** Every width in every language: Malay is the longest text, Chinese the widest glyphs. */
const CASES = [320, 360].flatMap((w) => (['en', 'ms', 'zh'] as const).map((l) => [w, l] as const));

/** Starts the app in a language (as if chosen earlier on this device). */
async function useLocale(context: BrowserContext, locale: string): Promise<void> {
  await context.addInitScript((l) => localStorage.setItem('meja.locale', l), locale);
}

for (const [width, locale] of CASES) {
  test(`stall screen at ${width} px in ${locale}: every state fits, controls >= 44 px, axe clean`, async ({
    page,
    context
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone-390', 'one phone project is enough');
    await useLocale(context, locale);
    await page.setViewportSize({ width, height: 700 });
    // Empty queue first (fresh storage, nothing ordered yet).
    const stall = await context.newPage();
    await stall.setViewportSize({ width, height: 700 });
    await stall.goto('./?stall=drinks');
    await expect(stall.getByTestId('stall-empty')).toBeVisible();
    await expect(stall.locator('html')).toHaveAttribute(
      'lang',
      locale === 'zh' ? 'zh-Hans' : locale
    );
    await expectFits(stall, `${width} px empty queue`);

    // A ticket with options and a note arrives live.
    await orderTwoStalls(page);
    await expect(stall.getByTestId('stall-ticket')).toHaveCount(1);
    await expectFits(stall, `${width} px queue with a ticket`);
    await expectNoAxeViolations(stall, `${width} px queue`);

    // Ready, then served: the owed-by-table table and the done list.
    await stall.getByTestId('advance').click();
    await stall.getByTestId('advance').click();
    await expect(stall.getByTestId('stall-ticket')).toHaveAttribute('data-status', 'ready');
    await expectFits(stall, `${width} px ready ticket`);
    await stall.getByTestId('advance').click();
    await expect(stall.getByTestId('due-amount')).toHaveText('RM 2.10');
    await expect(stall.getByTestId('stall-finished')).toBeVisible();
    await expectFits(stall, `${width} px owed + done`);

    // The cancel form on the noodle stall, with the error shown.
    await stall.goto('./?stall=ckt');
    await stall.getByTestId('cancel-open').click();
    await stall.getByTestId('cancel-confirm').click();
    await expect(stall.getByTestId('stall-error')).toBeVisible();
    await expectFits(stall, `${width} px cancel form with error`);
    await expectNoAxeViolations(stall, `${width} px cancel form`);
    await stall.getByTestId('cancel-reason').fill('Habis udang hari ini, maaf ya');
    await stall.getByTestId('cancel-confirm').click();
    await expect(stall.getByTestId('stall-finished')).toContainText('Habis udang');
    await expectFits(stall, `${width} px cancelled in done list`);

    // A sold-out item.
    await stall
      .getByTestId('sold-out-toggle')
      .filter({ hasText: 'Char kuey teow' })
      .first()
      .click();
    await expect(stall.getByTestId('sold-out-toggle').first()).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expectFits(stall, `${width} px sold-out item`);
  });
}

for (const [width, locale] of CASES) {
  test(`customer screens at ${width} px in ${locale}: menu, item sheet, cart and orders fit, controls >= 44 px`, async ({
    page,
    context
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone-390', 'one phone project is enough');
    await useLocale(context, locale);
    await page.setViewportSize({ width, height: 700 });
    await page.goto('./');
    await expect(page.getByTestId('table-picker')).toBeVisible();
    await expectFits(page, `${width} px table picker`);
    await page.goto('./?table=t3');
    await page.getByTestId('stall').first().waitFor();
    await expectFits(page, `${width} px menu`);
    await page.getByTestId('item-kopi').getByRole('button').click();
    await page.getByTestId('group-temp').locator('input[value="ais"]').check();
    await expectFits(page, `${width} px item sheet`);
    await page.getByTestId('add-to-order').click();
    await expectFits(page, `${width} px menu with cart bar`);
    await page.getByTestId('cartbar').click();
    await page.getByTestId('cart').waitFor();
    await expectFits(page, `${width} px cart`);
    await page.getByTestId('place-order').click();
    await expect(page.getByTestId('notice')).toBeVisible();
    await expectFits(page, `${width} px placed orders`);
  });
}
