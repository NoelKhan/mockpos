import { describe, expect, it } from 'vitest';
import { MemoryRepository, PosEngine, createSeedData, type OrderInput } from '@mockpos/core';
import { SCENARIOS, availableScenarios, scoreOrder, starsFor, type Scenario } from './scenarios';

async function setup() {
  const engine = new PosEngine({ repo: new MemoryRepository(), defaultTimezone: 'UTC' });
  await engine.seedIfEmpty({ timezone: 'UTC' });
  await engine.login('1234');
  await engine.openShift(10000);
  const catalog = await engine.getCatalog();
  const mod = (name: string) =>
    catalog.modifierGroups.flatMap((g) => g.modifiers).find((m) => m.name === name)!.id;
  /** A line with the given options; required groups fall back to their defaults like the register does. */
  const line = (name: string, quantity: number, options: string[] = [], note = '') => {
    const menuItem = catalog.items.find((i) => i.name === name)!;
    const chosen = options.map(mod);
    for (const groupId of menuItem.modifierGroupIds) {
      const group = catalog.modifierGroups.find((g) => g.id === groupId)!;
      if (group.required && !group.modifiers.some((m) => chosen.includes(m.id))) {
        chosen.push((group.modifiers.find((m) => m.isDefault) ?? group.modifiers[0]!).id);
      }
    }
    return { itemId: menuItem.id, quantity, modifierIds: chosen, note };
  };
  return { engine, catalog, line };
}

const scenario = (id: string): Scenario => SCENARIOS.find((s) => s.id === id)!;

describe('training scenarios', () => {
  it('all scenarios are possible on the sample menu', () => {
    const seed = createSeedData('UTC');
    const catalog = {
      categories: seed.categories,
      items: seed.items,
      modifierGroups: seed.modifierGroups,
    };
    expect(availableScenarios(catalog)).toHaveLength(SCENARIOS.length);
  });

  it('hides scenarios when the menu no longer has the items', () => {
    const seed = createSeedData('UTC');
    const items = seed.items.map((i) => (i.name === 'Latte' ? { ...i, available: false } : i));
    const left = availableScenarios({
      categories: seed.categories,
      items,
      modifierGroups: seed.modifierGroups,
    });
    expect(left.find((s) => s.id === 'oat-latte')).toBeUndefined();
    expect(left.find((s) => s.id === 'first-sale')).toBeDefined();
  });

  it('gives full marks to a correct paid order', async () => {
    const { engine, line } = await setup();
    const input: OrderInput = {
      type: 'takeaway',
      lines: [line('Flat White', 1, ['Regular', 'Full Cream'])],
    };
    const order = await engine.saveOrder(input);
    const paid = await engine.payOrder(order.id, {
      method: 'cash',
      amount: order.totals.total,
      tendered: order.totals.total,
    });
    const result = scoreOrder(scenario('first-sale'), paid, 30);
    expect(result.score).toBe(100);
    expect(result.stars).toBe(3);
    expect(result.fast).toBe(true);
  });

  it('marks wrong options, missing payment and extras', async () => {
    const { engine, line } = await setup();
    const order = await engine.saveOrder({
      type: 'dine_in',
      lines: [line('Flat White', 2, ['Soy']), line('Espresso', 1, [])],
    });
    const result = scoreOrder(scenario('first-sale'), order, 200);
    const failed = result.checks.filter((c) => !c.ok).map((c) => c.label);
    expect(failed).toEqual(
      expect.arrayContaining([
        'Flat White: quantity',
        'Flat White: Full Cream',
        'Nothing extra on the order',
        'Order type: takeaway',
        'Paid by cash',
      ]),
    );
    expect(result.fast).toBe(false);
    expect(result.score).toBeLessThan(50);
    expect(result.stars).toBe(0);
  });

  it('requires two separate lines when options differ', async () => {
    const { engine, line } = await setup();
    const order = await engine.saveOrder({
      type: 'takeaway',
      lines: [line('Cappuccino', 1, ['Soy']), line('Cappuccino', 1, ['Full Cream'])],
    });
    const paid = await engine.payOrder(order.id, {
      method: 'cash',
      amount: order.totals.total,
      tendered: order.totals.total,
    });
    expect(scoreOrder(scenario('two-cappuccinos'), paid, 10).score).toBe(100);

    const merged = await engine.saveOrder({
      type: 'takeaway',
      lines: [line('Cappuccino', 2, ['Soy'])],
    });
    expect(scoreOrder(scenario('two-cappuccinos'), merged, 10).score).toBeLessThan(70);
  });

  it('checks the line note, table and tip', async () => {
    const { engine, line } = await setup();
    const order = await engine.saveOrder({
      type: 'takeaway',
      lines: [line('Latte', 1, ['Small', 'Oat'], 'NUT allergy')],
    });
    const paid = await engine.payOrder(order.id, {
      method: 'cash',
      amount: order.totals.total,
      tendered: order.totals.total,
    });
    expect(scoreOrder(scenario('allergy'), paid, 10).score).toBe(100);
    const noNote = { ...paid, lines: paid.lines.map((l) => ({ ...l, note: '' })) };
    expect(scoreOrder(scenario('allergy'), noNote, 10).checks.some((c) => !c.ok)).toBe(true);

    const table = scoreOrder(scenario('dine-in-table'), paid, 10);
    expect(table.checks.find((c) => c.label === 'Table 3')?.ok).toBe(false);
    expect(table.checks.find((c) => c.label === 'Tip added')?.ok).toBe(false);
  });

  it('maps scores to stars', () => {
    expect([100, 90, 89, 70, 69, 50, 49].map(starsFor)).toEqual([3, 3, 2, 2, 1, 1, 0]);
  });
});
