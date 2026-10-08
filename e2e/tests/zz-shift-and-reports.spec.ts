import { expect, test } from '@playwright/test';
import { openTab, signIn } from './helpers';

// Named so it runs last: closing the shift would block payments in later files.
test('the cash drawer closes with a counted amount and records the variance', async ({ page }) => {
  await signIn(page, '2222');
  await openTab(page, /More/);
  await page.getByText('Cash drawer & shift').click();
  await expect(page.getByText('Shift in progress')).toBeVisible();

  await page.getByLabel('Counted cash').fill('1.00');
  await expect(page.getByText(/Short by/)).toBeVisible();
  await page.getByRole('button', { name: 'Close shift' }).click();
  await expect(page.getByText('Shift closed')).toBeVisible();
  await expect(page.getByText(/Short \$/).first()).toBeVisible();
});

test('reports reflect the day, for managers only', async ({ page }) => {
  await signIn(page, '1234');
  await openTab(page, /Reports/);
  await expect(page.getByText('Total sales')).toBeVisible();
  await expect(page.getByText('Top items')).toBeVisible();
});
