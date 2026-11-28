import { expect, test } from '@playwright/test';
import { addItem, signIn } from './helpers';

test.use({ viewport: { width: 390, height: 844 } });

test('the phone layout rings up a sale through the bottom bar and cart screen', async ({
  page,
}) => {
  await signIn(page, '2222');
  await expect(page.getByRole('tab', { name: /Bar/ })).toBeVisible();

  await addItem(page, 'Espresso');
  await page.getByRole('button', { name: /View order/ }).click();
  await expect(page.getByRole('heading', { name: 'Current order' })).toBeVisible();
  await page.getByText('Charge $3.80').click();
  await expect(page.getByText('Charging now')).toBeVisible();
  await page.getByRole('tab', { name: 'Cash' }).click();
  await page.getByText('Complete $3.80').click();
  await expect(page.getByText('Payment complete')).toBeVisible();
  await page.getByRole('button', { name: 'New sale' }).click();
  await expect(page.getByRole('button', { name: /^Espresso \$/ })).toBeVisible();
});
