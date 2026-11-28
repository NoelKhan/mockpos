import { defaultSettings } from './seed';
import type { MenuItem, ModifierGroup, Order, Refund, Settings } from './types';

/**
 * Data written by older versions lacks newer fields. These helpers fill defaults on read so
 * existing devices and databases keep working without a migration step.
 */

export function normalizeSettings(raw: Partial<Settings> | undefined, timezone: string): Settings {
  return { ...defaultSettings(timezone), ...(raw ?? {}) };
}

export function normalizeItem(raw: MenuItem): MenuItem {
  return {
    ...raw,
    stock: raw.stock ?? null,
    parLevel: raw.parLevel ?? 0,
    loyaltyStamp: raw.loyaltyStamp ?? false,
    recipe: raw.recipe ?? [],
  };
}

export function normalizeGroup(raw: ModifierGroup): ModifierGroup {
  return {
    ...raw,
    modifiers: raw.modifiers.map((m) => ({
      ...m,
      stock: m.stock ?? null,
      parLevel: m.parLevel ?? 0,
      recipe: m.recipe ?? [],
    })),
  };
}

export function normalizeOrder(raw: Order): Order {
  let refunds: Refund[] = raw.refunds ?? [];
  let refundedTotal = raw.refundedTotal;
  let refundDates = raw.refundDates;

  if (!raw.refunds && raw.refund) {
    const legacy = raw.refund;
    refunds = [
      {
        id: `legacy_${raw.id}`,
        at: legacy.at,
        byStaffId: legacy.byStaffId,
        reason: legacy.reason,
        amount: legacy.amount,
        tax: 0,
        tip: 0,
        method: legacy.cashAmount > 0 ? 'cash' : 'card',
        cashAmount: legacy.cashAmount,
        shiftId: legacy.shiftId,
        lines: [],
        creditNoteNumber: null,
        restocked: false,
      },
    ];
    refundedTotal = legacy.amount;
    refundDates = [legacy.at.slice(0, 10)];
  }

  return {
    ...raw,
    lines: raw.lines.map((l) => ({ ...l, loyaltyStamp: l.loyaltyStamp ?? false })),
    refunds,
    refundedTotal: refundedTotal ?? 0,
    refundDates: refundDates ?? [],
    customerId: raw.customerId ?? null,
    buyer: raw.buyer ?? { name: '', taxId: '', email: '', address: '' },
    loyalty: raw.loyalty ?? { earned: 0, redeemed: false, rewardValue: 0 },
    promo: raw.promo ?? null,
    stockApplied: raw.stockApplied ?? false,
  };
}
