import { expect, test, type Page } from '@playwright/test';
import { addItem, openTab, signIn, uniqueName } from './helpers';

test('saving the server connection while signed in goes to the sign-in screen', async ({
  page,
}) => {
  await signIn(page, '1234');
  await openTab(page, /More/);
  await page.getByText('Server connection').click();
  await page.getByRole('button', { name: 'Save connection' }).click();

  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test('saving the server connection before signing in goes back to the sign-in screen', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: /· .* v\d/ }).click();
  await page.getByRole('button', { name: 'Save connection' }).click();

  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test('saving a server connection opened by its address goes to the sign-in screen', async ({
  page,
}) => {
  await page.goto('/connection');
  await page.getByRole('button', { name: 'Save connection' }).click();

  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

const save = (page: Page) => page.getByRole('button', { name: 'Save connection' });

async function chooseOffline(page: Page) {
  await page.getByText('Offline demo (this device)').click();
}

/** Signs in without reloading the page, so whatever the app holds in memory is still there. */
async function enterPin(page: Page, pin: string) {
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  for (const digit of pin) await page.getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Lock and sign out' })).toBeVisible();
}

/** Makes writes to one storage key fail, as a full or blocked device store does. */
async function failWrites(page: Page, key: string | null) {
  await page.evaluate((failing) => {
    const w = window as unknown as { realSetItem?: Storage['setItem'] };
    const real = (w.realSetItem ??= Storage.prototype.setItem);
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k === failing) throw new Error('Storage is full');
      real.call(this, k, v);
    };
  }, key);
}

test('switching to the offline demo is remembered and starts with an empty order', async ({
  page,
}) => {
  await signIn(page, '1234');
  await addItem(page, 'Espresso');
  await expect(page.getByText('No items yet')).toHaveCount(0);
  await openTab(page, /More/);
  await page.getByText('Server connection').click();
  await chooseOffline(page);
  await save(page).click();

  await expect(page.getByText(/Offline demo mode/)).toBeVisible();
  await enterPin(page, '1234');
  await expect(page.getByText('No items yet')).toBeVisible();

  await page.reload();
  await expect(page.getByText(/Offline demo mode/)).toBeVisible();
});

test('resetting the demo data also empties the current order', async ({ page }) => {
  await page.goto('/connection');
  await chooseOffline(page);
  await save(page).click();
  await enterPin(page, '1234');
  await addItem(page, 'Espresso');
  await expect(page.getByText('No items yet')).toHaveCount(0);
  await openTab(page, /More/);
  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await page.getByRole('button', { name: 'Reset', exact: true }).click();

  await enterPin(page, '1234');
  await expect(page.getByText('No items yet')).toBeVisible();
});

test('a connection that cannot be stored says so and keeps you signed in', async ({ page }) => {
  const who = uniqueName('kept');
  await signIn(page, '1234');
  await openTab(page, /More/);
  await page.getByText('Server connection').click();
  await failWrites(page, 'mockpos:connection');
  await save(page).click();
  await expect(page.getByText('Storage is full')).toBeVisible();

  await page.goBack();
  await openTab(page, /Register/);
  await addItem(page, 'Espresso');
  await page.getByPlaceholder('Name for cup').fill(who);
  await page.getByText('Save open').click();
  await openTab(page, /Orders/);
  await expect(page.getByText(who).first()).toBeVisible();
});

test('the offline demo can be set up again after the first try fails', async ({ page }) => {
  await page.goto('/connection');
  await chooseOffline(page);
  await failWrites(page, 'mockpos:local:items');
  await save(page).click();
  await expect(page.getByText('Storage is full')).toBeVisible();

  await failWrites(page, null);
  await save(page).click();
  await enterPin(page, '1234');
  await expect(page.getByRole('button', { name: /^Espresso \$/ })).toBeVisible();
});
