import { describe, expect, it } from 'vitest';
import { MemoryRepository, PosEngine, createSeedData } from '@mockpos/core';
import { buildRush } from './rush';

function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('buildRush', () => {
  const seed = createSeedData('UTC');
  const catalog = {
    categories: seed.categories,
    items: seed.items,
    modifierGroups: seed.modifierGroups,
  };

  it('produces the requested number of orders the engine accepts', async () => {
    const engine = new PosEngine({ repo: new MemoryRepository(), defaultTimezone: 'UTC' });
    await engine.seedIfEmpty({ timezone: 'UTC' });
    await engine.login('2222');
    const orders = buildRush(catalog, 25, seeded(42));
    expect(orders).toHaveLength(25);
    for (const o of orders) await engine.saveOrder(o);
    expect(await engine.listOrders()).toHaveLength(25);
  });

  it('skips sold-out items and unsatisfiable required groups', () => {
    const noOat = catalog.modifierGroups.map((g) =>
      g.id === 'grp_milk'
        ? { ...g, modifiers: g.modifiers.map((m) => ({ ...m, available: false })) }
        : g,
    );
    const soldOut = {
      ...catalog,
      modifierGroups: noOat,
      items: catalog.items.map((i) => ({ ...i, available: i.id !== 'item_oj' })),
    };
    const orders = buildRush(soldOut, 30, seeded(7));
    const ids = orders.flatMap((o) => o.lines.map((l) => l.itemId));
    expect(ids).not.toContain('item_oj');
    expect(ids).not.toContain('item_latte');
  });

  it('only seats dine-in orders at tables the venue has', () => {
    const seated = buildRush(catalog, 60, seeded(3), ['1', '2']).filter(
      (o) => o.type === 'dine_in',
    );
    expect(seated.length).toBeGreaterThan(0);
    expect(seated.every((o) => ['1', '2'].includes(o.tableLabel!))).toBe(true);
    expect(buildRush(catalog, 30, seeded(3)).every((o) => o.type === 'takeaway')).toBe(true);
  });

  it('returns nothing for an empty menu', () => {
    expect(buildRush({ ...catalog, items: [] }, 5)).toEqual([]);
  });
});
