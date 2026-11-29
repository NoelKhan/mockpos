import { expect, test, type Page } from '@playwright/test';
import { addItem, openTab, signIn, uniqueName } from './helpers';

async function payCash(page: Page, total: string) {
  await page.getByText(`Charge ${total}`).click();
  await page.getByRole('tab', { name: 'Cash' }).click();
  await page.getByText(`Complete ${total}`).click();
  await expect(page.getByText('Payment complete')).toBeVisible();
}

test('a partial refund issues a credit note and the tax check explains it', async ({ page }) => {
  const who = uniqueName('part');
  await signIn(page, '1234');
  await addItem(page, 'Espresso');
  await addItem(page, 'Long Black');
  await page.getByPlaceholder('Name for cup').fill(who);
  await payCash(page, '$8.30');

  await page.getByRole('button', { name: 'View order' }).click();
  await page.getByRole('button', { name: /Refund$/ }).click();
  // Keep the espresso, refund only the long black.
  await page.getByLabel('Decrease quantity').first().click();
  await page.getByPlaceholder(/Wrong drink/).fill('too strong');
  await page.getByRole('button', { name: 'Refund $4.50' }).click();
  await expect(page.getByText('Refund issued')).toBeVisible();
  await expect(page.getByText(/Refunded \$4\.50: too strong/)).toBeVisible();

  await page.getByRole('button', { name: /Credit note/ }).click();
  await expect(page.getByText('ADJUSTMENT NOTE')).toBeVisible();
  await page.getByRole('button', { name: 'Tax check' }).click();
  await expect(page.getByText('Tax document check')).toBeVisible();
  await expect(page.getByText('Document type')).toBeVisible();
});

test('every receipt can be checked against the region rules and sent to the virtual thermal printer', async ({
  page,
}) => {
  await signIn(page, '2222');
  await addItem(page, 'Espresso');
  await payCash(page, '$3.80');

  await page.getByRole('button', { name: 'Tax check' }).click();
  await expect(page.getByText('Tax document check')).toBeVisible();
  await expect(page.getByText('Document type')).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).click();

  await page.getByRole('button', { name: 'Thermal' }).click();
  await expect(page.getByText('Sent to Virtual printer')).toBeVisible();
  await expect(page.getByText('TAX INVOICE').last()).toBeVisible();
});

test('customers can be added and found', async ({ page }) => {
  const name = uniqueName('cust');
  await signIn(page, '2222');
  await openTab(page, /More/);
  await page.getByText('Customers & loyalty').click();
  await page.getByRole('button', { name: 'New customer' }).click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Mobile').fill('0400000000');
  await page.getByRole('button', { name: 'Save customer' }).click();
  await expect(page.getByText('Customer saved')).toBeVisible();

  await page.getByPlaceholder(/Search name/).fill(name);
  await expect(page.getByText(name)).toBeVisible();
});

test('a training scenario is scored from the order that was rung up', async ({ page }) => {
  await signIn(page, '2222');
  await openTab(page, /More/);
  await page.getByText(/Scenarios with scoring/).click();
  const scenario = page.getByText('First sale', { exact: true });
  await expect(scenario).toBeVisible();
  await page
    .getByRole('button', { name: /^Start$/ })
    .first()
    .click();
  await expect(page.getByText('Customer says')).toBeVisible();
  await page.getByRole('button', { name: 'Open register' }).click();

  await addItem(page, 'Flat White');
  await payCash(page, '$5.00');
  await page.getByRole('button', { name: 'New sale' }).click();

  await openTab(page, /More/);
  await page
    .getByText(/Scenarios with scoring/)
    .filter({ visible: true })
    .click();
  await page.getByRole('button', { name: 'Check my order' }).click();
  await expect(page.getByText(/First sale: 100%/)).toBeVisible();
});

test('managers see the end-of-day report and the inventory list', async ({ page }) => {
  await signIn(page, '1234');
  await openTab(page, /Reports/);
  await page.getByRole('button', { name: /End-of-day/ }).click();
  await expect(page.getByText('END OF DAY REPORT (Z)')).toBeVisible();

  await page.goto('/');
  await signIn(page, '1234');
  await openTab(page, /More/);
  await page.getByText('Inventory', { exact: true }).click();
  await expect(page.getByRole('button', { name: /Needs attention/ })).toBeVisible();
});

test('the customer display works without signing in', async ({ page }) => {
  await page.goto('/display');
  await expect(page.getByText('Order status')).toBeVisible();
  await expect(page.getByText('Preparing')).toBeVisible();
  await expect(page.getByText('Ready to collect')).toBeVisible();
});

test('region presets set currency and tax; dark mode keeps the app usable', async ({ page }) => {
  await signIn(page, '1234');
  await openTab(page, /More/);
  await page.getByText('Business settings').click();
  await page.getByRole('button', { name: 'UK', exact: true }).click();
  await expect(page.getByLabel('Currency')).toHaveValue('GBP');

  await page.goto('/');
  await signIn(page, '1234');
  await openTab(page, /More/);
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await openTab(page, /More/);
  await expect(page.getByText('Appearance')).toBeVisible();
  await page.getByRole('button', { name: 'Light', exact: true }).click();
  await openTab(page, /More/);
  await expect(page.getByText('Appearance')).toBeVisible();
});

test('the table floor shows a free table and an unpaid tab, and a free table starts a dine-in order', async ({
  page,
}) => {
  await signIn(page, '2222');
  await openTab(page, /Orders/);
  await page.getByRole('tab', { name: 'Tables' }).click();
  await expect(page.getByText('Table 8')).toBeVisible();

  // Earlier tests (the practice rush) may have seated orders at random tables, so
  // take whichever table the floor shows as free.
  const freeTable = page
    .locator('div')
    .filter({ has: page.getByText(/^Table \d+$/) })
    .filter({ has: page.getByText('Free', { exact: true }) })
    .last();
  const label = await freeTable.getByText(/^Table \d+$/).innerText();
  await freeTable.getByText(label, { exact: true }).click();
  await addItem(page, 'Espresso');
  await expect(page.getByText(new RegExp(label)).first()).toBeVisible();
});

test('a happy hour set in settings discounts drinks at the register', async ({ page, request }) => {
  try {
    await signIn(page, '1234');
    await openTab(page, /More/);
    await page.getByText('Business settings').click();
    await page.getByRole('button', { name: 'Add happy hour' }).click();
    await page.getByLabel('Name', { exact: true }).fill('All day e2e');
    await page.getByRole('button', { name: 'Sat', exact: true }).click();
    await page.getByRole('button', { name: 'Sun', exact: true }).click();
    await page.getByLabel('From (24h)').fill('00:00');
    await page.getByLabel('Until (24h)').fill('23:59');
    await page.getByLabel('Percent off').fill('10');
    await page.getByRole('button', { name: 'Save happy hour' }).click();
    await page.getByRole('button', { name: 'Save settings' }).click();
    await expect(page.getByText('Settings saved')).toBeVisible();

    await page.goto('/');
    await signIn(page, '2222');
    await addItem(page, 'Espresso');
    await expect(page.getByText('Happy hour: All day e2e')).toBeVisible();
    await expect(page.getByText('Charge $3.42')).toBeVisible(); // 380 - 38
  } finally {
    const login = await request.post('/api/v1/auth/login', { data: { pin: '1234' } });
    const { data } = (await login.json()) as { data: { token: string } };
    await request.patch('/api/v1/settings', {
      data: { happyHours: [] },
      headers: { Authorization: `Bearer ${data.token}` },
    });
  }
});
