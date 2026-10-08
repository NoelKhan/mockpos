import { expect, test } from '@playwright/test';
import { addItem, signIn, ticket, uniqueName } from './helpers';

test('bar taps made while offline are queued, shown instantly and synced on reconnect', async ({
  browser,
}) => {
  test.setTimeout(100_000);
  const who = uniqueName('offline');
  const counterContext = await browser.newContext();
  const barContext = await browser.newContext();
  const counter = await counterContext.newPage();
  const bar = await barContext.newPage();

  await signIn(counter, '2222');
  await addItem(counter, 'Espresso');
  await counter.getByPlaceholder('Name for cup').fill(who);
  await counter.getByText('Save open').click();

  await signIn(bar, '3333');
  await expect(bar.getByText(who)).toBeVisible();

  await barContext.setOffline(true);
  await ticket(bar, who, 'Start').getByRole('button', { name: 'Start' }).click();

  // Applied optimistically: the ticket already offers the next step, and the banner explains why.
  await expect(ticket(bar, who, 'Ready').getByRole('button', { name: 'Ready' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(bar.getByRole('alert')).toContainText('Offline');
  await expect(bar.getByRole('alert')).toContainText('1 change waiting to sync');

  await barContext.setOffline(false);
  await expect(bar.getByRole('alert')).toHaveCount(0, { timeout: 40_000 });

  // The server really has the change: a fresh session sees the ticket as "preparing".
  await signIn(bar, '3333');
  await expect(ticket(bar, who, 'Ready').getByRole('button', { name: 'Ready' })).toBeVisible();

  await counterContext.close();
  await barContext.close();
});
