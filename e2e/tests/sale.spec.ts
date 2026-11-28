import { expect, test } from '@playwright/test';
import { addItem, signIn, uniqueName } from './helpers';

test('cashier rings up a cash sale, gives change and gets a tax invoice', async ({ page }) => {
  const who = uniqueName();
  await signIn(page, '2222');

  await addItem(page, 'Flat White', ['Large', 'Oat']); // 5.00 + 0.60 + 0.80
  await page.getByPlaceholder('Name for cup').fill(who);
  await page.getByText('Charge $6.40').click();

  await expect(page.getByText('Charging now')).toBeVisible();
  await page.getByRole('tab', { name: 'Cash' }).click();
  await page.getByText('$10.00', { exact: true }).first().click();
  await expect(page.getByText('Change due $3.60')).toBeVisible();
  await page.getByText('Complete $6.40').click();

  await expect(page.getByText('Payment complete')).toBeVisible();
  await expect(page.getByText('TAX INVOICE')).toBeVisible();
  await expect(page.getByText(/Includes GST \(10%\)\s+\$0\.58/)).toBeVisible();
  await expect(page.getByText(/Change\s+\$3\.60/)).toBeVisible();
  await expect(page.getByText(who)).toBeVisible();
});

test('a split bill stays open until the balance reaches zero', async ({ page }) => {
  await signIn(page, '2222');
  await addItem(page, 'Latte'); // defaults: regular size, full cream => $5.00
  await page.getByText('Charge $5.00').click();

  await page.getByRole('tab', { name: 'Cash' }).click();
  await page.getByRole('button', { name: '1 of 2' }).click();
  await expect(page.getByText('Complete $2.50')).toBeVisible();
  await page.getByText('Complete $2.50').click();
  await expect(page.getByText('$2.50 still due.')).toBeVisible();

  await page.getByRole('button', { name: 'Pay in full' }).click();
  await page.getByText('Complete $2.50').click();
  await expect(page.getByText('Payment complete')).toBeVisible();
});

test('a card payment runs through the simulated terminal and prints the card on the receipt', async ({
  page,
}) => {
  await signIn(page, '2222');
  await addItem(page, 'Espresso');
  await page.getByText('Charge $3.80').click();
  await page.getByText('Charge card $3.80').click();

  await expect(page.getByText(/Card terminal/)).toBeVisible();
  await expect(page.getByText(/Approved/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Payment complete')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/\*\*\*\*4242/)).toBeVisible();
});

test('a declined card does not charge and cash still works', async ({ page }) => {
  await signIn(page, '2222');
  await addItem(page, 'Espresso');
  await page.getByText('Charge $3.80').click();
  await page.getByRole('button', { name: 'Insufficient funds' }).click();
  await page.getByText('Charge card $3.80').click();

  await expect(page.getByText(/Insufficient funds \(code 51\)/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Payment complete')).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel card payment' }).click();

  await page.getByRole('tab', { name: 'Cash' }).click();
  await page.getByText('Complete $3.80').click();
  await expect(page.getByText('Payment complete')).toBeVisible();
});
