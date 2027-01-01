import { expect, type Page, test } from '@playwright/test';
import { addItem, openTab, signIn, uniqueName } from './helpers';

test('roles see only what they are allowed to', async ({ page }) => {
  await signIn(page, '2222');
  await expect(page.getByRole('tab', { name: /Register/ })).toBeVisible();
  await expect(page.getByRole('tab', { name: /Reports/ })).toHaveCount(0);

  await signIn(page, '3333');
  await expect(page.getByRole('tab', { name: /Register/ })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: /Reports/ })).toHaveCount(0);

  await signIn(page, '1234');
  await expect(page.getByRole('tab', { name: /Reports/ })).toBeVisible();
});

/** Follows an in-app link, as a deep link into the running app does, without a page load (which signs out). */
async function followLink(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState(null, '', to);
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
  }, path);
}

test('a link to Reports opens it for a manager but not for a cashier', async ({ page }) => {
  await signIn(page, '1234');
  await followLink(page, '/reports');
  await expect(page.getByRole('tab', { name: /Reports/ })).toHaveAttribute('aria-selected', 'true');

  await signIn(page, '2222');
  await followLink(page, '/reports');
  await expect(page.getByRole('tab', { name: /Register/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page).not.toHaveURL(/reports/);
});

test('a wrong PIN is rejected with a clear message', async ({ page }) => {
  await page.goto('/');
  for (const d of '9999') await page.getByRole('button', { name: d, exact: true }).click();
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Incorrect PIN')).toBeVisible();
});

test('cashiers cannot give large discounts but can give small ones', async ({ page }) => {
  await signIn(page, '2222');
  await addItem(page, 'Espresso');
  await page.getByRole('button', { name: /Discount/ }).click();

  await page.getByLabel('Percent off').fill('50');
  await expect(page.getByRole('button', { name: 'Apply discount' })).toBeDisabled();
  await page.getByLabel('Percent off').fill('10');
  await expect(page.getByRole('button', { name: 'Apply discount' })).toBeEnabled();
  await page.getByRole('button', { name: 'Apply discount' }).click();
  await expect(page.getByText('10% off')).toBeVisible();
  await expect(page.getByText('Charge $3.42')).toBeVisible(); // 380 - 38
});

test('only a manager can refund a paid order', async ({ page }) => {
  const who = uniqueName('refund');
  await signIn(page, '2222');
  await addItem(page, 'Espresso');
  await page.getByPlaceholder('Name for cup').fill(who);
  await page.getByText('Charge $3.80').click();
  await page.getByRole('tab', { name: 'Cash' }).click();
  await page.getByText('Complete $3.80').click();
  await expect(page.getByText('Payment complete')).toBeVisible();

  await page.getByRole('button', { name: 'View order' }).click();
  await expect(page.getByText('Refunds need a manager sign-in.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Refund$/ })).toHaveCount(0);

  await signIn(page, '1234');
  await openTab(page, /Orders/);
  await page.getByText(who).first().click();
  await page.getByRole('button', { name: /Refund$/ }).click();
  await page.getByPlaceholder(/Wrong drink/).fill('wrong drink');
  await page.getByRole('button', { name: 'Refund $3.80' }).click();
  await expect(page.getByText('Refund issued')).toBeVisible();
  await expect(page.getByText(/Refunded \$3\.80: wrong drink/)).toBeVisible();
});
