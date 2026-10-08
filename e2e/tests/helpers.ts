import { expect, type Locator, type Page } from '@playwright/test';

/** Unique customer name so tests can find their own order among others. */
export const uniqueName = (prefix = 'e2e') => `${prefix}-${Math.random().toString(36).slice(2, 7)}`;

/** A fresh page load clears the in-memory session, so this also switches users. */
export async function signIn(page: Page, pin: string) {
  await page.goto('/');
  for (const digit of pin) {
    await page.getByRole('button', { name: digit, exact: true }).click();
  }
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Lock and sign out' })).toBeVisible();
}

export async function addItem(page: Page, name: string, options: string[] = []) {
  // Searching keeps the tile on screen even though the grid is virtualised.
  await page.getByPlaceholder('Search menu').fill(name);
  await page.getByRole('button', { name: new RegExp(`^${name} \\$`) }).click();
  for (const option of options) {
    await page.getByRole('button', { name: new RegExp(`^${option}`) }).click();
  }
  // Items without options are added instantly; the rest open a sheet.
  const add = page.getByRole('button', { name: 'Add to order' });
  const opened = await add
    .waitFor({ state: 'visible', timeout: 1500 })
    .then(() => true)
    .catch(() => false);
  if (opened) await add.click();
}

export async function openTab(page: Page, name: string | RegExp) {
  await page.getByRole('tab', { name }).click();
}

/** The smallest container holding both the customer's name and a given button (a bar ticket). */
export function ticket(page: Page, who: string, button: string | RegExp): Locator {
  return page
    .locator('div')
    .filter({ has: page.getByText(who) })
    .filter({ has: page.getByRole('button', { name: button }) })
    .last();
}
