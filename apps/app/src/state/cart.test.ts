import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryRepository, PosEngine, createSeedData } from '@mockpos/core';
import { cartToOrderInput, priceCart, useCart } from './cart';

const seed = createSeedData('UTC');
const catalog = {
  categories: seed.categories,
  items: seed.items,
  modifierGroups: seed.modifierGroups,
};

beforeEach(() => useCart.getState().clear());

describe('cart store', () => {
  it('merges identical lines and keeps different selections apart', () => {
    const { addLine } = useCart.getState();
    addLine({
      itemId: 'item_latte',
      quantity: 1,
      modifierIds: ['mod_size_r', 'mod_milk_oat'],
      note: '',
    });
    addLine({
      itemId: 'item_latte',
      quantity: 2,
      modifierIds: ['mod_milk_oat', 'mod_size_r'],
      note: '',
    });
    addLine({
      itemId: 'item_latte',
      quantity: 1,
      modifierIds: ['mod_size_l', 'mod_milk_oat'],
      note: '',
    });
    const { lines } = useCart.getState();
    expect(lines).toHaveLength(2);
    expect(lines[0]?.quantity).toBe(3);
  });

  it('caps quantity at 99', () => {
    const { addLine } = useCart.getState();
    addLine({ itemId: 'item_oj', quantity: 98, modifierIds: [], note: '' });
    addLine({ itemId: 'item_oj', quantity: 5, modifierIds: [], note: '' });
    expect(useCart.getState().lines[0]?.quantity).toBe(99);
  });
});

describe('priceCart', () => {
  const settings = { taxRate: 10, taxMode: 'inclusive' as const };

  it('totals lines with modifiers, discount and tax', () => {
    const { addLine, setMeta } = useCart.getState();
    addLine({
      itemId: 'item_flat_white',
      quantity: 2,
      modifierIds: ['mod_size_l', 'mod_milk_oat'],
      note: '',
    });
    setMeta({ discount: { type: 'percent', value: 10, reason: 'staff' } });
    const priced = priceCart(useCart.getState(), catalog, settings);
    // (500 + 60 + 80) * 2 = 1280, minus 10%
    expect(priced.totals).toMatchObject({ subtotal: 1280, discount: 128, total: 1152 });
    expect(priced.itemCount).toBe(2);
    expect(priced.valid).toBe(true);
  });

  it('flags lines that can no longer be sold instead of throwing', () => {
    useCart.getState().addLine({ itemId: 'item_oj', quantity: 1, modifierIds: [], note: '' });
    const soldOut = {
      ...catalog,
      items: catalog.items.map((i) => (i.id === 'item_oj' ? { ...i, available: false } : i)),
    };
    const priced = priceCart(useCart.getState(), soldOut, settings);
    expect(priced.valid).toBe(false);
    expect(priced.lines[0]?.problem).toMatch(/sold out/);
  });

  it('is invalid when empty', () => {
    expect(priceCart(useCart.getState(), catalog, settings).valid).toBe(false);
  });

  it('matches the total the engine charges', async () => {
    const engine = new PosEngine({ repo: new MemoryRepository(), defaultTimezone: 'UTC' });
    await engine.seedIfEmpty({ timezone: 'UTC' });
    await engine.login('2222');
    useCart.getState().addLine({
      itemId: 'item_mocha',
      quantity: 1,
      modifierIds: ['mod_size_l', 'mod_milk_soy', 'mod_top_cream'],
      note: 'hot',
    });
    const preview = priceCart(useCart.getState(), catalog, settings);
    const order = await engine.saveOrder(cartToOrderInput(useCart.getState()));
    expect(order.totals).toEqual(preview.totals);
  });
});

describe('editing an order', () => {
  it('round-trips an open order back into the cart', async () => {
    const engine = new PosEngine({ repo: new MemoryRepository(), defaultTimezone: 'UTC' });
    await engine.seedIfEmpty({ timezone: 'UTC' });
    await engine.login('2222');
    const order = await engine.saveOrder({
      type: 'dine_in',
      tableLabel: '3',
      customerName: 'Sam',
      lines: [
        {
          itemId: 'item_latte',
          quantity: 2,
          modifierIds: ['mod_size_r', 'mod_milk_soy'],
          note: 'x',
        },
      ],
    });
    useCart.getState().loadFromOrder(order);
    const input = cartToOrderInput(useCart.getState());
    expect(input).toMatchObject({
      id: order.id,
      type: 'dine_in',
      tableLabel: '3',
      customerName: 'Sam',
    });
    const resaved = await engine.saveOrder(input);
    expect(resaved.totals).toEqual(order.totals);
    expect(resaved.number).toBe(order.number);
  });
});

describe('priceCart happy hour', () => {
  const rule = {
    id: 'hh',
    name: 'Early bird',
    days: [0, 1, 2, 3, 4, 5, 6],
    start: '00:00',
    end: '23:59',
    percent: 20,
    categoryIds: ['cat_coffee'],
  };
  const settings = {
    taxRate: 10,
    taxMode: 'inclusive' as const,
    timezone: 'UTC',
    happyHours: [rule],
  };

  it('takes the percentage off eligible lines and matches the engine', async () => {
    const { addLine } = useCart.getState();
    addLine({
      itemId: 'item_flat_white',
      quantity: 1,
      modifierIds: ['mod_size_r', 'mod_milk_full'],
      note: '',
    });
    addLine({ itemId: 'item_croissant', quantity: 1, modifierIds: [], note: '' });
    const priced = priceCart(useCart.getState(), catalog, settings);
    expect(priced.promo).toMatchObject({ name: 'Early bird', amount: 100 });
    expect(priced.totals.total).toBe(priced.totals.subtotal - 100);

    const engine = new PosEngine({ repo: new MemoryRepository(), defaultTimezone: 'UTC' });
    await engine.seedIfEmpty({ timezone: 'UTC' });
    await engine.login('1234');
    await engine.updateSettings({ happyHours: [rule] });
    const order = await engine.saveOrder(cartToOrderInput(useCart.getState()));
    expect(order.totals).toEqual(priced.totals);
  });

  it('uses the time the tab was opened when editing', () => {
    useCart.getState().addLine({
      itemId: 'item_flat_white',
      quantity: 1,
      modifierIds: ['mod_size_r', 'mod_milk_full'],
      note: '',
    });
    const narrow = {
      ...settings,
      happyHours: [{ ...rule, days: [0, 1, 2, 3, 4, 5, 6], start: '08:00', end: '09:00' }],
    };
    const inside = priceCart(
      { ...useCart.getState(), openedAt: '2026-10-09T08:30:00Z' },
      catalog,
      narrow,
    );
    const outside = priceCart(
      { ...useCart.getState(), openedAt: '2026-10-09T10:30:00Z' },
      catalog,
      narrow,
    );
    expect(inside.promo?.amount).toBe(100);
    expect(outside.promo).toBeNull();
  });
});
