import { describe, expect, it } from 'vitest';
import { PosError } from './errors';
import { buildOrderLine, computeTotals } from './pricing';
import { createSeedData } from './seed';

const catalog = (() => {
  const { items, categories, modifierGroups } = createSeedData('UTC');
  return { items, categories, modifierGroups };
})();

describe('computeTotals', () => {
  const line = (lineTotal: number, taxable = true) => ({ lineTotal, taxable });

  it('extracts tax from inclusive prices', () => {
    const t = computeTotals([line(580)], null, { taxRate: 10, taxMode: 'inclusive' });
    expect(t).toMatchObject({ subtotal: 580, tax: 53, total: 580, discount: 0 });
  });

  it('adds tax on top for exclusive prices', () => {
    const t = computeTotals([line(580)], null, { taxRate: 10, taxMode: 'exclusive' });
    expect(t).toMatchObject({ tax: 58, total: 638 });
  });

  it('applies percent discount before tax', () => {
    const t = computeTotals(
      [line(1000)],
      { type: 'percent', value: 10, reason: '' },
      { taxRate: 10, taxMode: 'inclusive' },
    );
    expect(t).toMatchObject({ discount: 100, total: 900, tax: 82 });
  });

  it('caps fixed discounts at the subtotal', () => {
    const t = computeTotals(
      [line(500)],
      { type: 'amount', value: 9999, reason: '' },
      { taxRate: 10, taxMode: 'exclusive' },
    );
    expect(t).toMatchObject({ discount: 500, total: 0, tax: 0 });
  });

  it('ignores non-taxable lines for tax but not for the total', () => {
    const t = computeTotals([line(1100), line(500, false)], null, {
      taxRate: 10,
      taxMode: 'exclusive',
    });
    expect(t).toMatchObject({ subtotal: 1600, tax: 110, total: 1710 });
  });

  it('allocates discounts pro-rata between taxable and non-taxable lines', () => {
    const t = computeTotals(
      [line(1000), line(1000, false)],
      { type: 'percent', value: 50, reason: '' },
      { taxRate: 10, taxMode: 'exclusive' },
    );
    // Discount 1000 -> 500 comes off the taxable half -> tax on 500 = 50
    expect(t).toMatchObject({ discount: 1000, tax: 50, total: 1050 });
  });
});

describe('buildOrderLine', () => {
  it('prices base + modifiers and snapshots names', () => {
    const line = buildOrderLine(
      {
        itemId: 'item_flat_white',
        quantity: 2,
        modifierIds: ['mod_size_l', 'mod_milk_oat', 'mod_shot_1'],
      },
      catalog,
    );
    // 500 + 60 + 80 + 80 = 720 each
    expect(line.lineTotal).toBe(1440);
    expect(line.modifiers.map((m) => m.name)).toEqual(['Large', 'Oat', '+1 Shot']);
    expect(line.categoryName).toBe('Coffee');
  });

  it('rejects missing required groups', () => {
    expect(() =>
      buildOrderLine({ itemId: 'item_latte', quantity: 1, modifierIds: ['mod_milk_soy'] }, catalog),
    ).toThrow(/Size is required/);
  });

  it('rejects two options in a single-select group', () => {
    expect(() =>
      buildOrderLine(
        {
          itemId: 'item_latte',
          quantity: 1,
          modifierIds: ['mod_size_r', 'mod_size_l', 'mod_milk_soy'],
        },
        catalog,
      ),
    ).toThrow(/only one Size/i);
  });

  it('enforces maxSelect on multi-select groups', () => {
    const ids = [
      'mod_size_r',
      'mod_milk_soy',
      'mod_syr_vanilla',
      'mod_syr_caramel',
      'mod_syr_hazelnut',
      'mod_syr_sf_vanilla',
    ];
    expect(() =>
      buildOrderLine({ itemId: 'item_latte', quantity: 1, modifierIds: ids }, catalog),
    ).toThrow(/at most 3/);
  });

  it('rejects modifiers that do not belong to the item', () => {
    expect(() =>
      buildOrderLine({ itemId: 'item_oj', quantity: 1, modifierIds: ['mod_milk_soy'] }, catalog),
    ).toThrow(PosError);
  });

  it('rejects sold-out items', () => {
    const sold = {
      ...catalog,
      items: catalog.items.map((i) => (i.id === 'item_oj' ? { ...i, available: false } : i)),
    };
    expect(() => buildOrderLine({ itemId: 'item_oj', quantity: 1, modifierIds: [] }, sold)).toThrow(
      /sold out/,
    );
  });

  it('never goes below zero when discounts exceed the price', () => {
    const line = buildOrderLine(
      { itemId: 'item_babyccino', quantity: 1, modifierIds: ['mod_milk_full'] },
      catalog,
    );
    expect(line.lineTotal).toBeGreaterThanOrEqual(0);
  });
});
