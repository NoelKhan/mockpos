import { expect, test } from '@playwright/test';
import { addItem, openTab, signIn, ticket, uniqueName } from './helpers';

test('an order saved at the register shows up on the bar and moves to collected', async ({
  page,
}) => {
  const who = uniqueName('bar');
  await signIn(page, '2222');
  await addItem(page, 'Cappuccino');
  await page.getByPlaceholder('Name for cup').fill(who);
  await page.getByText('Save open').click();
  await expect(page.getByText(/saved as open/)).toBeVisible();

  await signIn(page, '3333'); // barista lands on the bar, not the register
  await expect(page).toHaveURL(/\/bar$/);
  await expect(page.getByText(who)).toBeVisible();

  await ticket(page, who, 'Start').getByRole('button', { name: 'Start' }).click();
  await ticket(page, who, 'Ready').getByRole('button', { name: 'Ready' }).click();
  await ticket(page, who, 'Collected').getByRole('button', { name: 'Collected' }).click();
  await expect(page.getByText(who)).toHaveCount(0);
});

test('the bar updates live when another device rings up an order', async ({ browser }) => {
  const who = uniqueName('live');
  const barContext = await browser.newContext();
  const counterContext = await browser.newContext();
  const bar = await barContext.newPage();
  const counter = await counterContext.newPage();

  await signIn(bar, '3333');
  await expect(bar.getByText(who)).toHaveCount(0);

  await signIn(counter, '2222');
  await addItem(counter, 'Long Black');
  await counter.getByPlaceholder('Name for cup').fill(who);
  await counter.getByText('Save open').click();

  // The 8s polling fallback would be too slow for this timeout, so this proves server push works.
  await expect(bar.getByText(who)).toBeVisible({ timeout: 4000 });

  await barContext.close();
  await counterContext.close();
});

test('practice rush fills the bar with orders', async ({ page }) => {
  await signIn(page, '2222');
  await openTab(page, /More/);
  await page.getByText('Practice rush: add 8 orders').click();
  await expect(page.getByText('8 practice orders sent to the Bar tab')).toBeVisible();
  await openTab(page, /Bar/);
  await expect(page.getByRole('button', { name: 'Start' }).first()).toBeVisible();
});
