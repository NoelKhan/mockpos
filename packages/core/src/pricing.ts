import { PosError } from './errors';
import { newId } from './ids';
import { roundCents } from './money';
import type {
  Catalog,
  Discount,
  MenuItem,
  ModifierGroup,
  OrderLine,
  OrderLineModifier,
  OrderTotals,
  Settings,
} from './types';

export interface LineInput {
  itemId: string;
  quantity: number;
  modifierIds: string[];
  note?: string;
}

function pickModifiers(item: MenuItem, groups: ModifierGroup[], modifierIds: string[]) {
  const itemGroups = item.modifierGroupIds
    .map((id) => groups.find((g) => g.id === id))
    .filter((g): g is ModifierGroup => !!g);
  const selected: OrderLineModifier[] = [];
  const unique = [...new Set(modifierIds)];

  for (const modifierId of unique) {
    const group = itemGroups.find((g) => g.modifiers.some((m) => m.id === modifierId));
    const modifier = group?.modifiers.find((m) => m.id === modifierId);
    if (!group || !modifier) {
      throw new PosError('VALIDATION_ERROR', `Option is not valid for ${item.name}`, 'modifierIds');
    }
    if (!modifier.available) {
      throw new PosError('VALIDATION_ERROR', `${modifier.name} is unavailable`, 'modifierIds');
    }
    selected.push({
      groupId: group.id,
      modifierId: modifier.id,
      name: modifier.name,
      priceDelta: modifier.priceDelta,
    });
  }

  for (const group of itemGroups) {
    const count = selected.filter((s) => s.groupId === group.id).length;
    if (group.required && count === 0) {
      throw new PosError(
        'VALIDATION_ERROR',
        `${group.name} is required for ${item.name}`,
        'modifierIds',
      );
    }
    if (group.selection === 'single' && count > 1) {
      throw new PosError('VALIDATION_ERROR', `Choose only one ${group.name}`, 'modifierIds');
    }
    if (group.selection === 'multiple' && group.maxSelect > 0 && count > group.maxSelect) {
      throw new PosError(
        'VALIDATION_ERROR',
        `${group.name}: choose at most ${group.maxSelect}`,
        'modifierIds',
      );
    }
  }
  // Keep modifiers in the menu's group order so tickets read consistently.
  return selected.sort(
    (a, b) =>
      itemGroups.findIndex((g) => g.id === a.groupId) -
      itemGroups.findIndex((g) => g.id === b.groupId),
  );
}

/** Prices a line from the catalog (never trusts client-supplied prices). */
export function buildOrderLine(input: LineInput, catalog: Catalog): OrderLine {
  const item = catalog.items.find((i) => i.id === input.itemId);
  if (!item) throw new PosError('NOT_FOUND', 'Menu item not found', 'itemId');
  if (!item.available) throw new PosError('VALIDATION_ERROR', `${item.name} is sold out`, 'itemId');

  const modifiers = pickModifiers(item, catalog.modifierGroups, input.modifierIds);
  const unit = item.price + modifiers.reduce((sum, m) => sum + m.priceDelta, 0);
  const category = catalog.categories.find((c) => c.id === item.categoryId);
  return {
    id: newId('line'),
    itemId: item.id,
    name: item.name,
    categoryId: item.categoryId,
    categoryName: category?.name ?? 'Other',
    station: item.station,
    taxable: item.taxable,
    unitPrice: item.price,
    modifiers,
    quantity: input.quantity,
    note: (input.note ?? '').trim(),
    lineTotal: Math.max(0, unit) * input.quantity,
    loyaltyStamp: item.loyaltyStamp ?? false,
  };
}

export function lineUnitTotal(line: Pick<OrderLine, 'unitPrice' | 'modifiers'>): number {
  return line.unitPrice + line.modifiers.reduce((s, m) => s + m.priceDelta, 0);
}

export function resolveDiscountAmount(subtotal: number, discount: Discount | null): number {
  if (!discount || subtotal <= 0) return 0;
  const raw =
    discount.type === 'percent' ? roundCents((subtotal * discount.value) / 100) : discount.value;
  return Math.min(Math.max(0, raw), subtotal);
}

/**
 * Totals pipeline: subtotal -> discount (shared pro-rata across taxable/non-taxable) -> tax.
 * Inclusive mode extracts tax from the price; exclusive mode adds it on top.
 */
export function computeTotals(
  lines: Pick<OrderLine, 'lineTotal' | 'taxable'>[],
  discount: Discount | null,
  settings: Pick<Settings, 'taxRate' | 'taxMode'>,
  /** Extra amount off (e.g. a loyalty reward) applied on top of the discount. */
  rewardDiscount = 0,
): OrderTotals {
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const discountAmount = Math.min(
    subtotal,
    resolveDiscountAmount(subtotal, discount) + Math.max(0, rewardDiscount),
  );
  const taxableSubtotal = lines.filter((l) => l.taxable).reduce((s, l) => s + l.lineTotal, 0);
  const taxableDiscount =
    subtotal > 0 ? roundCents((discountAmount * taxableSubtotal) / subtotal) : 0;
  const taxableBase = Math.max(0, taxableSubtotal - taxableDiscount);
  const rate = settings.taxRate / 100;

  let tax: number;
  let total: number;
  if (settings.taxMode === 'inclusive') {
    tax = roundCents(taxableBase - taxableBase / (1 + rate));
    total = subtotal - discountAmount;
  } else {
    tax = roundCents(taxableBase * rate);
    total = subtotal - discountAmount + tax;
  }
  return {
    subtotal,
    discount: discountAmount,
    tax,
    total,
    taxMode: settings.taxMode,
    taxRate: settings.taxRate,
  };
}

export function describeModifiers(line: Pick<OrderLine, 'modifiers'>): string {
  return line.modifiers.map((m) => m.name).join(', ');
}
