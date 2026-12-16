import { expect, expectNoAxeViolations, orderTwoStalls, test } from './fixtures';

test('customer switches to BM: every screen in Malay, kept after a reload, axe clean', async ({
  page
}) => {
  await page.goto('./?table=t3');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const bm = page.getByTestId('lang-ms');
  await expect(bm).toHaveAttribute('aria-pressed', 'false');
  await bm.click();
  await expect(bm).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ms');
  await expect(page).toHaveTitle('meja · pesan dari meja anda (demo)');
  await expect(page.getByTestId('tab-cart')).toHaveText('Pesanan anda (0)');
  await expectNoAxeViolations(page, 'menu in BM');

  await page.reload();
  await expect(page.getByTestId('lang-ms')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Tambah Nasi lemak' }).click();
  await expect(page.getByTestId('add-to-order')).toHaveText('Tambah ke pesanan · RM 4.50');
  await expect(page.getByTestId('group-addons').locator('legend')).toContainText('Tambahan');
  await expect(page.getByTestId('group-addons')).toContainText('Telur goreng');
  await expectNoAxeViolations(page, 'item sheet in BM');
  await page.getByTestId('add-to-order').click();
  await expect(page.getByTestId('cartbar')).toHaveText('Lihat pesanan · 1 item · RM 4.50');
  await page.getByTestId('cartbar').click();
  await expect(page.getByTestId('place-order')).toHaveText('Hantar pesanan');
  await expectNoAxeViolations(page, 'cart in BM');
  await page.getByTestId('place-order').click();
  await expect(page.getByTestId('notice')).toHaveText(
    'Pesanan dihantar. Setiap gerai kini ada bahagiannya.'
  );
  await expect(page.getByTestId('ticket-status')).toHaveText('Dihantar ke gerai');
  await expect(page.getByTestId('ticket')).toContainText('Bayar gerai ini RM 4.50');
  await expectNoAxeViolations(page, 'placed orders in BM');
});

test('stall screen in 中文: queue, refusal and steps in Chinese; the customer tab keeps its own words', async ({
  page,
  context
}) => {
  await orderTwoStalls(page);
  const stall = await context.newPage();
  await stall.goto('./?stall=ckt');
  await stall.getByTestId('lang-zh').click();
  await expect(stall.locator('html')).toHaveAttribute('lang', 'zh-Hans');
  await expect(stall.getByRole('heading', { level: 1 })).toHaveText(
    'Char Kuey Teow Contoh：待做的单'
  );
  await expect(stall.getByTestId('stall-ticket-status')).toHaveText('新单');
  // The same ticket reads in Chinese on the stall: names come from the shop's translations.
  await expect(stall.getByTestId('stall-ticket')).toContainText('3 号桌');
  await expect(stall.getByTestId('stall-ticket')).toContainText('1 × 炒粿条 (Char kuey teow)');
  await expect(stall.getByTestId('stall-ticket')).toContainText('(不辣、普通)');
  await expect(stall.getByTestId('advance')).toHaveText('开始制作');
  await expectNoAxeViolations(stall, 'stall queue in ZH');

  await stall.getByTestId('cancel-open').click();
  await stall.getByTestId('cancel-confirm').click();
  await expect(stall.getByTestId('stall-error')).toHaveText('请填写原因（1-80 个字符）。');
  await expect(stall.getByLabel('为什么做不了？（顾客会看到原因）')).toBeVisible();
  await expectNoAxeViolations(stall, 'cancel form in ZH');
  await stall.getByTestId('cancel-reason').fill('今天没有虾了');
  await stall.getByTestId('cancel-confirm').click();
  await expect(stall.getByTestId('stall-finished')).toContainText('已取消');

  // The customer's open tab (English) shows the cancel with the stall's reason, in English.
  await expect(page.getByTestId('ticket-status').nth(1)).toHaveText('Cancelled');
  await expect(page.getByTestId('ticket').nth(1)).toContainText('Reason: 今天没有虾了');
  await expect(page.getByTestId('ticket').nth(1)).toContainText(
    '1 × Char kuey teow (Not spicy, Regular)'
  );
});

test.describe('first visit on a Malay phone', () => {
  test.use({ locale: 'ms-MY' });

  test('opens in BM without a choice saved', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ms');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Anda di meja mana?');
    await expect(page.getByTestId('lang-ms')).toHaveAttribute('aria-pressed', 'true');
  });
});

test('refusal in the cart names the item in the chosen language (I22-4e)', async ({
  page,
  context
}) => {
  await page.goto('./?table=t3');
  await page.getByTestId('item-ckt-biasa').getByRole('button').click();
  await page.getByTestId('add-to-order').click();
  await page.getByTestId('cartbar').click();
  await page.getByTestId('lang-zh').click();
  await expect(page.getByTestId('cart-line')).toContainText('炒粿条 (Char kuey teow)');

  // The stall runs out while the line is still in the customer's cart.
  const stall = await context.newPage();
  await stall.goto('./?stall=ckt');
  await stall.getByTestId('lang-en').click();
  await stall.getByTestId('sold-out-toggle').filter({ hasText: 'Char kuey teow:' }).click();

  const refusal = page.getByTestId('line-error');
  await expect(refusal).toHaveText('炒粿条 (Char kuey teow) 已售完。');
  await page.getByTestId('lang-ms').click();
  // No Malay name in the shop data: the main name is used.
  await expect(refusal).toHaveText('Char kuey teow sudah habis.');
  await page.getByTestId('lang-en').click();
  await expect(refusal).toHaveText('Char kuey teow is sold out.');
  await expectNoAxeViolations(page, 'cart refusal');
});
