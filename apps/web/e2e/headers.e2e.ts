import { expect, test } from './fixtures';

test('served with the demo security headers and no inline script', async ({ page, request }) => {
  const res = await request.get('./');
  const csp = res.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("script-src 'self';");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(res.headers()['x-content-type-options']).toBe('nosniff');
  await page.goto('./?table=t2');
  await page.getByTestId('stall').first().waitFor();
  expect(await page.locator('script:not([src])').count(), 'inline scripts').toBe(0);
});

test('_headers is configuration, not a page', async ({ request }) => {
  expect((await request.get('./_headers')).status()).toBe(404);
});
