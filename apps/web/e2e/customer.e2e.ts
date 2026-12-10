import {
  expect,
  expectNoAxeViolations,
  expectNoSidewaysScroll,
  orderTwoStalls,
  test
} from './fixtures';

test('table QR link opens the menu grouped by stall', async ({ page }) => {
  await page.goto('./?table=t3');
  await expect(page.getByTestId('table-name')).toHaveText('Table 3');
  await expect(page.getByTestId('stall')).toHaveCount(3);
  await expectNoSidewaysScroll(page);
});

test('one order with two stalls becomes two stall tickets, kept after reload', async ({ page }) => {
  await orderTwoStalls(page);
  const tickets = page.getByTestId('ticket');
  await expect(tickets).toHaveCount(2);
  await expect(tickets.nth(0)).toContainText('Drinks counter');
  await expect(tickets.nth(0)).toContainText('1 × Kopi (Iced (ais)');
  await expect(tickets.nth(1)).toContainText('Char Kuey Teow Contoh');
  await expect(page.getByTestId('ticket-status')).toHaveText(['Sent to stall', 'Sent to stall']);
  await page.reload();
  await page.getByTestId('tab-orders').click();
  await expect(page.getByTestId('order')).toHaveCount(1);
  await expect(page.getByTestId('ticket')).toHaveCount(2);
});

test('item choices change the line price before adding', async ({ page }) => {
  await page.goto('./?table=t1');
  await page.getByRole('button', { name: 'Add Kopi' }).click();
  const sheet = page.getByTestId('item-sheet');
  await expect(sheet).toContainText('RM 1.80');
  await page.getByLabel('Iced (ais)').check();
  await expect(sheet).toContainText('RM 2.10');
});

test('axe WCAG 2.2 AA + no sideways scroll on every customer screen', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('table-picker').waitFor();
  await expectNoAxeViolations(page, 'table picker');
  await page.getByRole('button', { name: 'Table 3' }).click();
  await page.getByTestId('stall').first().waitFor();
  await expectNoAxeViolations(page, 'menu');
  await page.getByRole('button', { name: 'Add Kopi' }).click();
  await page.getByTestId('item-sheet').waitFor();
  await expectNoAxeViolations(page, 'item sheet');
  await page.getByTestId('add-to-order').click();
  await page.getByTestId('cartbar').click();
  await page.getByTestId('cart').waitFor();
  await expectNoAxeViolations(page, 'cart');
  await expectNoSidewaysScroll(page);
  await page.getByTestId('place-order').click();
  await page.getByTestId('notice').waitFor();
  await expectNoAxeViolations(page, 'placed orders');
  await expectNoSidewaysScroll(page);
});

for (const width of [320, 360]) {
  test(`small phone ${width} px: whole order flow without sideways scroll`, async ({
    page
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone-390', 'one phone project is enough');
    await page.setViewportSize({ width, height: 700 });
    await orderTwoStalls(page);
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByTestId('stall').first().waitFor();
    await expectNoSidewaysScroll(page);
  });
}
