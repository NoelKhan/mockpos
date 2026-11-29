import { beforeEach, describe, expect, it } from 'vitest';
import { PosEngine } from './engine';
import { PosError } from './errors';
import { MemoryRepository } from './json-repository';

const now = new Date('2026-10-09T01:30:00Z');
let repo: MemoryRepository;

const engine = () => new PosEngine({ repo, clock: () => now, defaultTimezone: 'Australia/Sydney' });
async function as(pin: string) {
  const e = engine();
  await e.login(pin);
  return e;
}
async function fails(p: Promise<unknown>, code: string) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(PosError);
  expect((err as PosError).code).toBe(code);
}

const MANAGER = '1234';
const CASHIER = '2222';
const LATTE = { itemId: 'item_latte', modifierIds: ['mod_size_r', 'mod_milk_full'], note: '' };

/** Gives the latte a bean recipe and full-cream milk a milk recipe. */
async function setUpRecipes(manager: PosEngine) {
  const beans = await manager.upsertIngredient({
    name: 'Coffee beans',
    unit: 'g',
    stock: 1000,
    parLevel: 500,
  });
  const milk = await manager.upsertIngredient({
    name: 'Full cream milk',
    unit: 'ml',
    stock: 2000,
    parLevel: 1000,
  });
  const catalog = await manager.getCatalog();
  const latte = catalog.items.find((i) => i.id === 'item_latte')!;
  await manager.upsertItem({ ...latte, recipe: [{ ingredientId: beans.id, quantity: 18 }] });
  const group = catalog.modifierGroups.find((g) =>
    g.modifiers.some((m) => m.id === 'mod_milk_full'),
  )!;
  await manager.upsertModifierGroup({
    ...group,
    modifiers: group.modifiers.map((m) =>
      m.id === 'mod_milk_full' ? { ...m, recipe: [{ ingredientId: milk.id, quantity: 200 }] } : m,
    ),
  });
  return { beans, milk };
}

async function sellLattes(cashier: PosEngine, quantity: number) {
  const order = await cashier.saveOrder({ type: 'takeaway', lines: [{ ...LATTE, quantity }] });
  return cashier.payOrder(order.id, {
    method: 'cash',
    amount: order.totals.total,
    tendered: order.totals.total,
  });
}

const stockOf = async (e: PosEngine, id: string) =>
  (await e.getIngredients()).find((g) => g.id === id)?.stock;

beforeEach(async () => {
  repo = new MemoryRepository();
  await engine().seedIfEmpty();
  await (await as(CASHIER)).openShift(10000);
});

describe('ingredients', () => {
  it('creates, lists (by name) and updates ingredients without resetting the count', async () => {
    const manager = await as(MANAGER);
    const milk = await manager.upsertIngredient({
      name: 'Milk',
      unit: 'ml',
      stock: 500,
      parLevel: 1000,
    });
    await manager.upsertIngredient({ name: 'Cups', unit: 'each', stock: 50, parLevel: 100 });
    expect((await manager.getIngredients()).map((g) => g.name)).toEqual(['Cups', 'Milk']);

    const renamed = await manager.upsertIngredient({
      id: milk.id,
      name: 'Whole milk',
      unit: 'ml',
      parLevel: 800,
    });
    expect(renamed).toMatchObject({ id: milk.id, name: 'Whole milk', stock: 500, parLevel: 800 });
  });

  it('only lets staff with inventory rights change ingredients', async () => {
    await fails((await as(CASHIER)).upsertIngredient({ name: 'Milk', unit: 'ml' }), 'FORBIDDEN');
  });

  it('rejects recipes that name an unknown ingredient', async () => {
    const manager = await as(MANAGER);
    const latte = (await manager.getCatalog()).items.find((i) => i.id === 'item_latte')!;
    await fails(
      manager.upsertItem({ ...latte, recipe: [{ ingredientId: 'ing_nope', quantity: 1 }] }),
      'VALIDATION_ERROR',
    );
  });

  it('keeps an item recipe when a client saves the item without sending one', async () => {
    const manager = await as(MANAGER);
    const { beans } = await setUpRecipes(manager);
    const latte = (await manager.getCatalog()).items.find((i) => i.id === 'item_latte')!;
    const { recipe: _omit, ...withoutRecipe } = latte;
    const saved = await manager.upsertItem(withoutRecipe);
    expect(saved.recipe).toEqual([{ ingredientId: beans.id, quantity: 18 }]);
  });

  it('uses item and option recipes when an order is paid, and logs the movements', async () => {
    const manager = await as(MANAGER);
    const { beans, milk } = await setUpRecipes(manager);
    await sellLattes(await as(CASHIER), 2);

    expect(await stockOf(manager, beans.id)).toBe(1000 - 2 * 18);
    expect(await stockOf(manager, milk.id)).toBe(2000 - 2 * 200);
    const movements = (await manager.getInventory()).movements.filter(
      (m) => m.targetType === 'ingredient',
    );
    expect(movements).toHaveLength(2);
    expect(movements.every((m) => m.type === 'sale')).toBe(true);
  });

  it('never blocks a sale on ingredients, and stops at zero', async () => {
    const manager = await as(MANAGER);
    const { beans } = await setUpRecipes(manager);
    await manager.adjustStock({
      targetType: 'ingredient',
      targetId: beans.id,
      mode: 'count',
      quantity: 10,
      reason: '',
    });
    await sellLattes(await as(CASHIER), 1);
    expect(await stockOf(manager, beans.id)).toBe(0);
    const row = (await manager.getInventory()).rows.find((r) => r.targetId === beans.id);
    expect(row).toMatchObject({ status: 'out', group: 'Ingredients' });
  });

  it('puts ingredients back when a refund restocks the order', async () => {
    const manager = await as(MANAGER);
    const { milk } = await setUpRecipes(manager);
    const order = await sellLattes(await as(CASHIER), 2);
    await manager.refundOrder(order.id, {
      reason: 'wrong milk',
      lines: [{ lineId: order.lines[0]!.id, quantity: 1 }],
      restock: true,
    });
    expect(await stockOf(manager, milk.id)).toBe(2000 - 200);
  });

  it('records deliveries and waste for ingredients', async () => {
    const manager = await as(MANAGER);
    const milk = await manager.upsertIngredient({
      name: 'Milk',
      unit: 'ml',
      stock: 100,
      parLevel: 1000,
    });
    await manager.adjustStock({
      targetType: 'ingredient',
      targetId: milk.id,
      mode: 'delivery',
      quantity: 900,
      reason: '',
    });
    await manager.adjustStock({
      targetType: 'ingredient',
      targetId: milk.id,
      mode: 'waste',
      quantity: 50,
      reason: 'spilt',
    });
    expect(await stockOf(manager, milk.id)).toBe(950);
  });

  it('deleting an ingredient removes it from every recipe', async () => {
    const manager = await as(MANAGER);
    const { milk } = await setUpRecipes(manager);
    await manager.deleteIngredient(milk.id);
    const catalog = await manager.getCatalog();
    const usesMilk = catalog.modifierGroups.some((g) =>
      g.modifiers.some((m) => m.recipe.some((r) => r.ingredientId === milk.id)),
    );
    expect(usesMilk).toBe(false);
    await fails(manager.deleteIngredient(milk.id), 'NOT_FOUND');
  });
});
