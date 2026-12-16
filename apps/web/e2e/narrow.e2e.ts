import type { BrowserContext } from '@playwright/test';
import { expect, expectFits, expectNoAxeViolations, orderTwoStalls, test } from './fixtures';

/**
 * Small phones (320 / 360 px CSS width, e.g. iPhone SE 1st gen, many budget Androids) on the
 * stall screen, which is often an old phone propped next to the wok. Every state of the stall
 * screen must fit: nothing past the screen edge, no clipped text, every control at least 44 px
 * tall (the project's tap-target rule; WCAG 2.2 AA asks for 24 px).
 */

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
