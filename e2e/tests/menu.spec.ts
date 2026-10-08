import { expect, test } from '@playwright/test';
import { addItem, openTab, signIn } from './helpers';

test('marking an item sold out blocks it at the register until restocked', async ({ page }) => {
  await signIn(page, '3333'); // a barista may 86 items
  await openTab(page, /Menu/);
  const toggle = page.getByRole('switch', { name: 'Butter Croissant available' });
  await toggle.click();
  await expect(page.getByText('Sold out').first()).toBeVisible();

  await signIn(page, '2222');
  await page.getByPlaceholder('Search menu').fill('Butter Croissant');
  await expect(page.getByRole('button', { name: /Butter Croissant.*sold out/i })).toBeVisible();

  await signIn(page, '3333');
  await openTab(page, /Menu/);
  await page.getByRole('switch', { name: 'Butter Croissant available' }).click();
  await signIn(page, '2222');
  await page.getByPlaceholder('Search menu').fill('Butter Croissant');
  await expect(page.getByRole('button', { name: /^Butter Croissant \$/ })).toBeVisible();
});

test('a manager can add a menu item and sell it', async ({ page }) => {
  const name = `Special ${Math.random().toString(36).slice(2, 6)}`;
  await signIn(page, '1234');
  await openTab(page, /Menu/);
  await page.getByRole('button', { name: 'Add item' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Base price').fill('7.50');
  await page.getByRole('button', { name: 'Save item' }).click();
  await expect(page.getByText('Item saved')).toBeVisible();

  await openTab(page, /Register/);
  await addItem(page, name);
  await expect(page.getByText('Charge $7.50')).toBeVisible();
});

test('a manager can change tax settings and the register follows', async ({ page }) => {
  await signIn(page, '1234');
  await openTab(page, /More/);
  await page.getByText('Business settings').click();
  await page.getByRole('button', { name: /Tax added on top/ }).click();
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Settings saved')).toBeVisible();

  await page.goto('/');
  await signIn(page, '2222');
  await addItem(page, 'Anzac Biscuit');
  await expect(page.getByText('Charge $3.30')).toBeVisible(); // 3.00 + 10% added on top

  // Put it back for later tests.
  await signIn(page, '1234');
  await openTab(page, /More/);
  await page.getByText('Business settings').click();
  await page.getByRole('button', { name: /Prices include tax/ }).click();
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Settings saved')).toBeVisible();
});
