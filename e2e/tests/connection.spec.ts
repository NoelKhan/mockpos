import { expect, test } from '@playwright/test';
import { openTab, signIn } from './helpers';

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
