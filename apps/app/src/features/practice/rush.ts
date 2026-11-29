import type { Catalog, MenuItem, ModifierGroup, OrderInput } from '@mockpos/core';

const NAMES = [
  'Alex',
  'Jordan',
  'Sam',
  'Priya',
  'Mateo',
  'Chloe',
  'Liam',
  'Aisha',
  'Noah',
  'Mei',
  'Zoe',
  'Omar',
];
const NOTES = [
  'extra hot',
  'no lid',
  'half sweet',
  'for here, thanks',
  'allergy: nuts',
  'in a hurry',
];

type Rand = () => number;

const pick = <T>(list: T[], rand: Rand): T => list[Math.floor(rand() * list.length)] as T;

function chooseModifiers(item: MenuItem, groups: ModifierGroup[], rand: Rand): string[] | null {
  const ids: string[] = [];
  for (const groupId of item.modifierGroupIds) {
    const group = groups.find((g) => g.id === groupId);
    const options = group?.modifiers.filter((m) => m.available) ?? [];
    if (!group) continue;
    if (group.required) {
      if (options.length === 0) return null;
      const defaults = options.filter((m) => m.isDefault);
      ids.push(pick(defaults.length && rand() < 0.6 ? defaults : options, rand).id);
    } else if (options.length > 0 && rand() < (group.selection === 'single' ? 0.25 : 0.12)) {
      ids.push(pick(options, rand).id);
    }
  }
  return ids;
}

/**
 * Realistic-looking unpaid orders for practising the bar workflow. Dine-in orders
 * are seated at one of the venue's tables; with no tables set up, all are takeaway.
 */
export function buildRush(
  catalog: Catalog,
  count: number,
  rand: Rand = Math.random,
  tables: string[] = [],
): OrderInput[] {
  const items = catalog.items.filter((i) => i.available);
  const orders: OrderInput[] = [];
  let guard = 0;
  while (orders.length < count && items.length > 0 && guard++ < count * 20) {
    const lines: OrderInput['lines'] = [];
    const wanted = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < wanted; i++) {
      const item = pick(items, rand);
      const modifierIds = chooseModifiers(item, catalog.modifierGroups, rand);
      if (!modifierIds) continue;
      lines.push({
        itemId: item.id,
        quantity: rand() < 0.85 ? 1 : 2,
        modifierIds,
        note: rand() < 0.15 ? pick(NOTES, rand) : '',
      });
    }
    if (lines.length === 0) continue;
    const dineIn = rand() < 0.3 && tables.length > 0;
    orders.push({
      type: dineIn ? 'dine_in' : 'takeaway',
      tableLabel: dineIn ? pick(tables, rand) : '',
      customerName: pick(NAMES, rand),
      lines,
    });
  }
  return orders;
}
