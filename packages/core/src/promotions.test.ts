import { describe, expect, it } from 'vitest';
import { PosEngine } from './engine';
import { buildInvoice } from './invoice';
import { MemoryRepository } from './json-repository';
import { activeHappyHour, isHappyHourActive, priceHappyHour } from './promotions';
import type { HappyHour } from './types';

const TZ = 'Australia/Sydney';
const WEEKDAYS = [1, 2, 3, 4, 5];
const early: HappyHour = {
  id: 'hh_early',
  name: 'Early bird',
  days: WEEKDAYS,
  start: '07:00',
  end: '09:00',
  percent: 20,
  categoryIds: ['cat_coffee'],
};
// 2026-10-09 is a Friday; Sydney is UTC+11 in October.
const sydney = (hhmm: string, day = '2026-10-09') => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return new Date(Date.parse(`${day}T00:00:00Z`) + ((h - 11) * 60 + m) * 60_000);
};

describe('happy hour windows', () => {
  it('is active inside the window on listed days only', () => {
    expect(isHappyHourActive(early, sydney('07:00'), TZ)).toBe(true);
    expect(isHappyHourActive(early, sydney('08:59'), TZ)).toBe(true);
    expect(isHappyHourActive(early, sydney('09:00'), TZ)).toBe(false);
    expect(isHappyHourActive(early, sydney('06:59'), TZ)).toBe(false);
    expect(isHappyHourActive(early, sydney('08:00', '2026-10-10'), TZ)).toBe(false); // Saturday
  });

  it('handles windows that run past midnight on the day they started', () => {
    const late: HappyHour = { ...early, id: 'late', days: [5], start: '22:00', end: '02:00' };
    expect(isHappyHourActive(late, sydney('23:00'), TZ)).toBe(true); // Friday night
    expect(isHappyHourActive(late, sydney('01:00', '2026-10-10'), TZ)).toBe(true); // Saturday early
    expect(isHappyHourActive(late, sydney('01:00'), TZ)).toBe(false); // Friday early belongs to Thursday
    expect(isHappyHourActive(late, sydney('23:00', '2026-10-10'), TZ)).toBe(false);
  });

  it('picks the best of several matching rules and ignores empty windows', () => {
    const better = { ...early, id: 'b', name: 'Better', percent: 30 };
    expect(activeHappyHour([early, better], sydney('08:00'), TZ)?.name).toBe('Better');
    expect(activeHappyHour([{ ...early, end: '07:00' }], sydney('07:00'), TZ)).toBeNull();
    expect(activeHappyHour(undefined, sydney('08:00'), TZ)).toBeNull();
  });

  it('prices only the eligible categories and rounds per line', () => {
    const promo = priceHappyHour(
      [
        { categoryId: 'cat_coffee', lineTotal: 505 },
        { categoryId: 'cat_bakery', lineTotal: 600 },
        { categoryId: 'cat_coffee', lineTotal: 380 },
      ],
      early,
    );
    expect(promo).toEqual({ name: 'Early bird', percent: 20, amount: 101 + 76 });
    expect(priceHappyHour([{ categoryId: 'cat_bakery', lineTotal: 600 }], early)).toBeNull();
    expect(priceHappyHour([{ categoryId: 'cat_coffee', lineTotal: 600 }], null)).toBeNull();
  });
});

describe('happy hour at the register', () => {
  async function setup(at: Date) {
    let now = at;
    const engine = new PosEngine({
      repo: new MemoryRepository(),
      clock: () => now,
      defaultTimezone: TZ,
    });
    await engine.seedIfEmpty({ timezone: TZ });
    await engine.login('1234');
    await engine.updateSettings({ happyHours: [early] });
    return { engine, setNow: (d: Date) => (now = d) };
  }
  const flatWhite = {
    itemId: 'item_flat_white',
    quantity: 1,
    modifierIds: ['mod_size_r', 'mod_milk_full'],
  };
  const croissant = { itemId: 'item_croissant', quantity: 1, modifierIds: [] as string[] };

  it('discounts eligible lines, records the promo and labels the invoice', async () => {
    const { engine } = await setup(sydney('08:00'));
    const order = await engine.saveOrder({ type: 'takeaway', lines: [flatWhite, croissant] });
    expect(order.promo).toEqual({ name: 'Early bird', percent: 20, amount: 100 });
    expect(order.totals.discount).toBe(100);
    expect(order.totals.total).toBe(order.totals.subtotal - 100);
    const invoice = buildInvoice(order, await engine.getSettings());
    expect(invoice.discountLabel).toContain('Early bird');
  });

  it('charges full price outside the window', async () => {
    const { engine } = await setup(sydney('10:00'));
    const order = await engine.saveOrder({ type: 'takeaway', lines: [flatWhite] });
    expect(order.promo).toBeNull();
    expect(order.totals.discount).toBe(0);
  });

  it('keeps the opening time price when an open tab is edited later', async () => {
    const { engine, setNow } = await setup(sydney('08:30'));
    const order = await engine.saveOrder({ type: 'dine_in', lines: [flatWhite] });
    setNow(sydney('09:30'));
    const edited = await engine.saveOrder({
      id: order.id,
      type: 'dine_in',
      lines: [flatWhite, flatWhite],
    });
    expect(edited.promo?.amount).toBe(200);
  });

  it('refunds only what was actually charged', async () => {
    const { engine } = await setup(sydney('08:00'));
    await engine.openShift(0);
    const order = await engine.saveOrder({ type: 'takeaway', lines: [flatWhite] });
    const paid = await engine.payOrder(order.id, {
      method: 'cash',
      amount: order.totals.total,
      tendered: order.totals.total,
    });
    const refunded = await engine.refundOrder(paid.id, 'wrong drink');
    expect(refunded.refundedTotal).toBe(order.totals.total);
  });

  it('rejects malformed windows', async () => {
    const { engine } = await setup(sydney('08:00'));
    await expect(
      engine.updateSettings({ happyHours: [{ ...early, start: '7am' }] }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await expect(
      engine.updateSettings({ happyHours: [{ ...early, days: [] }] }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});
