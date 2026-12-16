import type { BrowserContext, Page } from '@playwright/test';
import { expect, expectFits, expectNoAxeViolations, test, waitForAppSaved } from './fixtures';

// The update bar, end to end with the real Angular service worker: the app is saved on the
// device, then the demo is "redeployed" (e2e/serve.mjs serves a next build to this browser
// context only, chosen by a cookie), the worker downloads it in the background and the bar
// offers Reload. No test hook in the app. Only against the local test server: the live demo
// cannot be redeployed from a test.

const TEXT = {
  en: { ready: 'A new version of meja is ready.', reload: 'Reload' },
  ms: { ready: 'Versi baharu meja sudah sedia.', reload: 'Muat semula' },
  zh: { ready: 'meja 新版本已准备好。', reload: '重新加载' }
} as const;
type Locale = keyof typeof TEXT;

async function useLocale(context: BrowserContext, locale: Locale): Promise<void> {
  await context.addInitScript((l) => localStorage.setItem('meja.locale', l), locale);
}

/** Saves the app on the device at `url`, then makes the server hand this context a next build. */
async function savedThenRedeployed(page: Page, context: BrowserContext, url: string) {
  await page.goto(url);
  await waitForAppSaved(page);
  await expect(page.getByTestId('update-banner')).toHaveCount(0);
  const { origin } = new URL(page.url());
  await context.addCookies([{ name: 'meja-e2e-build', value: 'next', url: origin }]);
  // A navigation makes the worker look for a new version (when the page is idle).
  await page.reload();
}

/** True once the page was loaded from the next build's index.html. */
function onNextBuild(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    Array.from(document.childNodes).some(
      (n) => n.nodeType === Node.COMMENT_NODE && (n as Comment).data.includes('next build')
    )
  );
}

test.beforeEach(({ baseURL }) => {
  test.skip(
    !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(baseURL ?? ''),
    'needs the local test server to fake a redeploy'
  );
});

test('after a redeploy the bar offers Reload; Reload opens the new version and the bar goes away', async ({
  page,
  context
}) => {
  await savedThenRedeployed(page, context, './?table=t3');
  // The page still runs the saved (old) version until the user chooses to reload.
  expect(await onNextBuild(page)).toBe(false);
  const bar = page.getByTestId('update-banner');
  await expect(bar).toHaveText(new RegExp(TEXT.en.ready), { timeout: 30_000 });
  // Announced politely: the bar sits inside a live region that was there before it appeared.
  await expect(page.getByRole('status').filter({ has: bar })).toHaveCount(1);
  await expectNoAxeViolations(page, 'update bar');

  await page.getByTestId('update-reload').click();
  await page.waitForLoadState('load');
  await page.getByTestId('stall').first().waitFor();
  expect(await onNextBuild(page)).toBe(true);
  // The table chosen before the reload is kept (it lives in the URL and localStorage).
  await expect(page).toHaveURL(/table=t3/);
  await expect(page.getByTestId('update-banner')).toHaveCount(0);
});

for (const width of [320, 360]) {
  for (const locale of ['en', 'ms', 'zh'] as const) {
    test(`update bar at ${width} px in ${locale}: fits, Reload >= 44 px, axe clean`, async ({
      page,
      context
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'phone-390', 'one phone project is enough');
      await useLocale(context, locale);
      await page.setViewportSize({ width, height: 700 });
      await savedThenRedeployed(page, context, './?table=t3');
      await expect(page.getByTestId('update-banner')).toContainText(TEXT[locale].ready, {
        timeout: 30_000
      });
      await expect(page.getByTestId('update-reload')).toHaveText(TEXT[locale].reload);
      await expectFits(page, `${width} px ${locale} menu with update bar`);
      await expectNoAxeViolations(page, `${width} px ${locale} update bar`);
    });
  }
}

test('the stall screen shows the same bar at 320 px', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone-390', 'one phone project is enough');
  await page.setViewportSize({ width: 320, height: 700 });
  await savedThenRedeployed(page, context, './?stall=drinks');
  await expect(page.getByTestId('update-banner')).toContainText(TEXT.en.ready, {
    timeout: 30_000
  });
  await expectFits(page, '320 px stall screen with update bar');
  await expectNoAxeViolations(page, '320 px stall update bar');
});
