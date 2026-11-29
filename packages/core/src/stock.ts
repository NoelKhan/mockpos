import { PosError } from './errors';
import { newId } from './ids';
import { normalizeGroup, normalizeItem } from './normalize';
import type { Repository } from './repository';
import type {
  Ingredient,
  MenuItem,
  Modifier,
  Order,
  OrderLine,
  RefundLine,
  StockMovement,
  StockMovementType,
  StockTarget,
} from './types';

export interface StockActor {
  id: string;
  name: string;
}

export type StockStatus = 'ok' | 'low' | 'out' | 'untracked';

export interface StockRow {
  targetType: StockTarget;
  targetId: string;
  name: string;
  /** Option group name for modifiers, category for items. */
  group: string;
  stock: number | null;
  parLevel: number;
  status: StockStatus;
  /** How many to order to get back to par. */
  reorder: number;
}

export interface InventoryView {
  rows: StockRow[];
  movements: StockMovement[];
}

export function stockStatus(stock: number | null, par: number): StockStatus {
  if (stock === null) return 'untracked';
  if (stock <= 0) return 'out';
  return stock <= Math.max(1, Math.ceil(par * 0.25)) ? 'low' : 'ok';
}

/** Quantity needed per tracked item/modifier across the lines of an order. */
function demand(lines: Pick<OrderLine, 'itemId' | 'quantity' | 'modifiers'>[]) {
  const items = new Map<string, number>();
  const mods = new Map<string, number>();
  for (const l of lines) {
    items.set(l.itemId, (items.get(l.itemId) ?? 0) + l.quantity);
    for (const m of l.modifiers) mods.set(m.modifierId, (mods.get(m.modifierId) ?? 0) + l.quantity);
  }
  return { items, mods };
}

/**
 * Ingredient use for order lines: each item's recipe per unit sold, plus the recipe
 * of every option chosen on the line. Ingredient stock is soft-tracked: it goes down
 * (never below zero) and shows as low/out in the inventory, but never blocks a sale.
 */
async function ingredientDemand(
  repo: Repository,
  lines: Pick<OrderLine, 'itemId' | 'quantity' | 'modifiers'>[],
): Promise<Map<string, number>> {
  const use = new Map<string, number>();
  const add = (recipe: { ingredientId: string; quantity: number }[], units: number) => {
    for (const r of recipe)
      use.set(r.ingredientId, (use.get(r.ingredientId) ?? 0) + r.quantity * units);
  };
  const groups = (await repo.modifierGroups.all()).map(normalizeGroup);
  for (const l of lines) {
    const raw = await repo.items.get(l.itemId);
    if (raw) add(normalizeItem(raw).recipe, l.quantity);
    for (const chosen of l.modifiers) {
      for (const g of groups) {
        const m = g.modifiers.find((x) => x.id === chosen.modifierId);
        if (m) add(m.recipe, l.quantity);
      }
    }
  }
  return use;
}

/** Ingredient quantities can be fractional (0.2 L of milk); keep balances readable. */
const roundQty = (n: number) => Math.round(n * 1000) / 1000;

async function findModifier(repo: Repository, modifierId: string) {
  for (const raw of await repo.modifierGroups.all()) {
    const group = normalizeGroup(raw);
    const modifier = group.modifiers.find((m) => m.id === modifierId);
    if (modifier) return { group, modifier };
  }
  return undefined;
}

/** Rejects an order that asks for more than what is left of a tracked item or option. */
export async function validateStock(
  repo: Repository,
  lines: Pick<OrderLine, 'itemId' | 'quantity' | 'modifiers'>[],
): Promise<void> {
  const { items, mods } = demand(lines);
  for (const [itemId, qty] of items) {
    const raw = await repo.items.get(itemId);
    const item = raw && normalizeItem(raw);
    if (item && item.stock !== null && qty > item.stock) {
      throw new PosError(
        'VALIDATION_ERROR',
        item.stock === 0 ? `${item.name} is sold out` : `Only ${item.stock} ${item.name} left`,
        'lines',
      );
    }
  }
  for (const [modifierId, qty] of mods) {
    const found = await findModifier(repo, modifierId);
    if (found && found.modifier.stock !== null && qty > found.modifier.stock) {
      throw new PosError(
        'VALIDATION_ERROR',
        found.modifier.stock === 0
          ? `${found.modifier.name} is sold out`
          : `Only ${found.modifier.stock} ${found.modifier.name} left`,
        'lines',
      );
    }
  }
}

async function logMovement(repo: Repository, m: Omit<StockMovement, 'id'>): Promise<StockMovement> {
  const movement = { ...m, id: newId('stk') };
  await repo.stockMovements.put(movement);
  return movement;
}

/** Applies a stock change to an item and keeps its "available" flag in step with the count. */
async function changeItem(repo: Repository, item: MenuItem, next: number): Promise<MenuItem> {
  const updated = { ...item, stock: next };
  if (next <= 0) updated.available = false;
  else if (item.stock !== null && item.stock <= 0) updated.available = true;
  await repo.items.put(updated);
  return updated;
}

async function changeModifier(
  repo: Repository,
  groupId: string,
  modifierId: string,
  next: number,
): Promise<void> {
  const raw = await repo.modifierGroups.get(groupId);
  if (!raw) return;
  const group = normalizeGroup(raw);
  await repo.modifierGroups.put({
    ...group,
    modifiers: group.modifiers.map((m): Modifier => {
      if (m.id !== modifierId) return m;
      const available = next <= 0 ? false : m.stock !== null && m.stock <= 0 ? true : m.available;
      return { ...m, stock: next, available };
    }),
  });
}

interface Movement {
  type: StockMovementType;
  actor: StockActor;
  at: string;
  orderId: string | null;
  reason: string;
}

/** Reduces stock for a paid order (once). Returns the movements written. */
export async function deductForOrder(
  repo: Repository,
  order: Order,
  actor: StockActor,
  at: string,
): Promise<void> {
  if (order.stockApplied) return;
  const meta: Movement = {
    type: 'sale',
    actor,
    at,
    orderId: order.id,
    reason: `Order #${order.number}`,
  };
  await applyDemand(repo, demand(order.lines), -1, meta);
  await applyIngredients(repo, await ingredientDemand(repo, order.lines), -1, meta);
  order.stockApplied = true;
}

/** Puts refunded units back on the shelf. */
export async function restockRefund(
  repo: Repository,
  order: Order,
  refundLines: RefundLine[],
  actor: StockActor,
  at: string,
): Promise<void> {
  if (!order.stockApplied) return;
  const lines = refundLines.flatMap((rl) => {
    const line = order.lines.find((l) => l.id === rl.lineId);
    return line ? [{ itemId: line.itemId, quantity: rl.quantity, modifiers: line.modifiers }] : [];
  });
  const meta: Movement = {
    type: 'refund',
    actor,
    at,
    orderId: order.id,
    reason: `Refund of order #${order.number}`,
  };
  await applyDemand(repo, demand(lines), 1, meta);
  await applyIngredients(repo, await ingredientDemand(repo, lines), 1, meta);
}

async function applyIngredients(
  repo: Repository,
  use: Map<string, number>,
  direction: 1 | -1,
  meta: Movement,
) {
  for (const [ingredientId, qty] of use) {
    const ingredient = await repo.ingredients.get(ingredientId);
    if (!ingredient) continue;
    const next = roundQty(Math.max(0, ingredient.stock + direction * qty));
    await repo.ingredients.put({ ...ingredient, stock: next });
    await logMovement(repo, {
      targetType: 'ingredient',
      targetId: ingredient.id,
      name: ingredient.name,
      type: meta.type,
      delta: roundQty(next - ingredient.stock),
      balance: next,
      reason: meta.reason,
      staffId: meta.actor.id,
      staffName: meta.actor.name,
      orderId: meta.orderId,
      at: meta.at,
    });
  }
}

async function applyDemand(
  repo: Repository,
  d: ReturnType<typeof demand>,
  direction: 1 | -1,
  meta: Movement,
) {
  for (const [itemId, qty] of d.items) {
    const raw = await repo.items.get(itemId);
    const item = raw && normalizeItem(raw);
    if (!item || item.stock === null) continue;
    const next = Math.max(0, item.stock + direction * qty);
    await changeItem(repo, item, next);
    await logMovement(repo, {
      targetType: 'item',
      targetId: item.id,
      name: item.name,
      type: meta.type,
      delta: next - item.stock,
      balance: next,
      reason: meta.reason,
      staffId: meta.actor.id,
      staffName: meta.actor.name,
      orderId: meta.orderId,
      at: meta.at,
    });
  }
  for (const [modifierId, qty] of d.mods) {
    const found = await findModifier(repo, modifierId);
    if (!found || found.modifier.stock === null) continue;
    const next = Math.max(0, found.modifier.stock + direction * qty);
    await changeModifier(repo, found.group.id, modifierId, next);
    await logMovement(repo, {
      targetType: 'modifier',
      targetId: modifierId,
      name: found.modifier.name,
      type: meta.type,
      delta: next - found.modifier.stock,
      balance: next,
      reason: meta.reason,
      staffId: meta.actor.id,
      staffName: meta.actor.name,
      orderId: meta.orderId,
      at: meta.at,
    });
  }
}

export interface AdjustInput {
  targetType: StockTarget;
  targetId: string;
  mode: 'delivery' | 'waste' | 'count';
  quantity: number;
  reason: string;
}

/** Manual stock changes: deliveries add, waste removes, a count sets the exact number. */
export async function adjustStock(
  repo: Repository,
  input: AdjustInput,
  actor: StockActor,
  at: string,
): Promise<StockMovement> {
  const modifierRef =
    input.targetType === 'modifier' ? await findModifier(repo, input.targetId) : undefined;
  const itemRaw = input.targetType === 'item' ? await repo.items.get(input.targetId) : undefined;
  const item = itemRaw && normalizeItem(itemRaw);
  const ingredient: Ingredient | undefined =
    input.targetType === 'ingredient' ? await repo.ingredients.get(input.targetId) : undefined;
  if (!item && !modifierRef && !ingredient) throw new PosError('NOT_FOUND', 'Stock item not found');

  const name =
    item?.name ??
    ingredient?.name ??
    (modifierRef as NonNullable<typeof modifierRef>).modifier.name;
  const current = item
    ? item.stock
    : ingredient
      ? ingredient.stock
      : (modifierRef as NonNullable<typeof modifierRef>).modifier.stock;
  if (current === null && input.mode !== 'count') {
    throw new PosError('CONFLICT', `${name} is not stock-tracked yet. Do a stock count first.`);
  }

  const base = current ?? 0;
  const next =
    input.mode === 'count'
      ? input.quantity
      : input.mode === 'delivery'
        ? base + input.quantity
        : Math.max(0, base - input.quantity);

  if (item) await changeItem(repo, item, next);
  else if (ingredient) await repo.ingredients.put({ ...ingredient, stock: next });
  else {
    const found = modifierRef as NonNullable<typeof modifierRef>;
    await changeModifier(repo, found.group.id, found.modifier.id, next);
  }

  const defaults = { delivery: 'Delivery received', waste: 'Waste', count: 'Stock count' } as const;
  return logMovement(repo, {
    targetType: input.targetType,
    targetId: input.targetId,
    name,
    type: input.mode,
    delta: next - base,
    balance: next,
    reason: input.reason || defaults[input.mode],
    staffId: actor.id,
    staffName: actor.name,
    orderId: null,
    at,
  });
}

export async function buildInventory(repo: Repository): Promise<InventoryView> {
  const [items, groups, categories, movements, ingredients] = await Promise.all([
    repo.items.all(),
    repo.modifierGroups.all(),
    repo.categories.all(),
    repo.stockMovements.all(),
    repo.ingredients.all(),
  ]);
  const rows: StockRow[] = [];
  for (const raw of items) {
    const item = normalizeItem(raw);
    if (item.stock === null) continue;
    rows.push({
      targetType: 'item',
      targetId: item.id,
      name: item.name,
      group: categories.find((c) => c.id === item.categoryId)?.name ?? '',
      stock: item.stock,
      parLevel: item.parLevel,
      status: stockStatus(item.stock, item.parLevel),
      reorder: Math.max(0, item.parLevel - item.stock),
    });
  }
  for (const raw of groups) {
    const group = normalizeGroup(raw);
    for (const m of group.modifiers) {
      if (m.stock === null) continue;
      rows.push({
        targetType: 'modifier',
        targetId: m.id,
        name: m.name,
        group: group.name,
        stock: m.stock,
        parLevel: m.parLevel,
        status: stockStatus(m.stock, m.parLevel),
        reorder: Math.max(0, m.parLevel - m.stock),
      });
    }
  }
  for (const g of ingredients) {
    rows.push({
      targetType: 'ingredient',
      targetId: g.id,
      name: `${g.name} (${g.unit})`,
      group: 'Ingredients',
      stock: g.stock,
      parLevel: g.parLevel,
      status: stockStatus(g.stock, g.parLevel),
      reorder: roundQty(Math.max(0, g.parLevel - g.stock)),
    });
  }
  const order = { out: 0, low: 1, ok: 2, untracked: 3 } as const;
  rows.sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
  return {
    rows,
    movements: movements.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60),
  };
}
