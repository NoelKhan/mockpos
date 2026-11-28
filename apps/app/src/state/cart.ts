import { create } from 'zustand';
import {
  activeHappyHour,
  buildOrderLine,
  computeTotals,
  priceHappyHour,
  newId,
  type Catalog,
  type Customer,
  type DiscountInput,
  type Order,
  type OrderInput,
  type OrderLine,
  type OrderPromo,
  type OrderTotals,
  type OrderType,
  type Settings,
} from '@mockpos/core';

export interface CartLine {
  key: string;
  itemId: string;
  quantity: number;
  modifierIds: string[];
  note: string;
}

interface CartState {
  /** Set when the cart was loaded from an existing open order (editing it). */
  editingOrderId: string | null;
  /** When the edited tab was opened: its happy-hour price is fixed at that time. */
  openedAt: string | null;
  customer: Pick<Customer, 'id' | 'name' | 'stamps' | 'businessName' | 'taxId'> | null;
  redeemReward: boolean;
  type: OrderType;
  customerName: string;
  tableLabel: string;
  note: string;
  discount: DiscountInput | null;
  lines: CartLine[];
  addLine(line: Omit<CartLine, 'key'>): void;
  updateLine(key: string, patch: Partial<Omit<CartLine, 'key'>>): void;
  removeLine(key: string): void;
  setMeta(
    patch: Partial<
      Pick<
        CartState,
        'type' | 'customerName' | 'tableLabel' | 'note' | 'discount' | 'customer' | 'redeemReward'
      >
    >,
  ): void;
  loadFromOrder(order: Order): void;
  clear(): void;
}

const sameSelection = (a: string[], b: string[]) =>
  a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

const EMPTY = {
  editingOrderId: null,
  openedAt: null,
  customer: null,
  redeemReward: false,
  type: 'takeaway' as OrderType,
  customerName: '',
  tableLabel: '',
  note: '',
  discount: null,
  lines: [] as CartLine[],
};

export const useCart = create<CartState>((set) => ({
  ...EMPTY,
  addLine: (line) =>
    set((s) => {
      // Identical drink + modifiers + note just bumps the quantity, like a real register.
      const match = s.lines.find(
        (l) =>
          l.itemId === line.itemId &&
          l.note === line.note &&
          sameSelection(l.modifierIds, line.modifierIds),
      );
      if (match) {
        return {
          lines: s.lines.map((l) =>
            l.key === match.key ? { ...l, quantity: Math.min(99, l.quantity + line.quantity) } : l,
          ),
        };
      }
      return { lines: [...s.lines, { ...line, key: newId('cl') }] };
    }),
  updateLine: (key, patch) =>
    set((s) => ({ lines: s.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) })),
  removeLine: (key) => set((s) => ({ lines: s.lines.filter((l) => l.key !== key) })),
  setMeta: (patch) => set(patch),
  loadFromOrder: (o) =>
    set({
      editingOrderId: o.id,
      openedAt: o.createdAt,
      customer: o.customerId
        ? {
            id: o.customerId,
            name: o.customerName,
            stamps: 0,
            businessName: o.buyer.name,
            taxId: o.buyer.taxId,
          }
        : null,
      redeemReward: o.loyalty.redeemed,
      type: o.type,
      customerName: o.customerName,
      tableLabel: o.tableLabel,
      note: o.note,
      discount: o.discount,
      lines: o.lines.map((l) => ({
        key: newId('cl'),
        itemId: l.itemId,
        quantity: l.quantity,
        modifierIds: l.modifiers.map((m) => m.modifierId),
        note: l.note,
      })),
    }),
  clear: () => set(EMPTY),
}));

export interface PricedCart {
  lines: { cart: CartLine; priced: OrderLine | null; problem: string | null }[];
  totals: OrderTotals;
  reward: number;
  promo: OrderPromo | null;
  itemCount: number;
  valid: boolean;
}

/** Same pricing code the engine/server uses, so the on-screen total always matches the receipt. */
export function priceCart(
  cart: Pick<CartState, 'lines' | 'discount'> &
    Partial<Pick<CartState, 'redeemReward' | 'openedAt'>>,
  catalog: Catalog,
  settings: Pick<Settings, 'taxRate' | 'taxMode'> &
    Partial<Pick<Settings, 'happyHours' | 'timezone'>>,
): PricedCart {
  const lines = cart.lines.map((c) => {
    try {
      return {
        cart: c,
        priced: buildOrderLine(
          { itemId: c.itemId, quantity: c.quantity, modifierIds: c.modifierIds, note: c.note },
          catalog,
        ),
        problem: null,
      };
    } catch (err) {
      return { cart: c, priced: null, problem: err instanceof Error ? err.message : 'Unavailable' };
    }
  });
  const ok = lines.flatMap((l) => (l.priced ? [l.priced] : []));
  const discount =
    cart.discount && cart.discount.value > 0
      ? { ...cart.discount, reason: cart.discount.reason ?? '' }
      : null;
  // A loyalty reward makes the cheapest eligible drink free (same rule the engine applies).
  const eligible = ok.filter((l) => l.loyaltyStamp).map((l) => l.lineTotal / l.quantity);
  const reward = cart.redeemReward && eligible.length > 0 ? Math.min(...eligible) : 0;
  const promo = priceHappyHour(
    ok,
    activeHappyHour(
      settings.happyHours,
      cart.openedAt ?? new Date().toISOString(),
      settings.timezone ?? 'UTC',
    ),
  );
  return {
    lines,
    reward,
    promo,
    totals: computeTotals(ok, discount, settings, reward + (promo?.amount ?? 0)),
    itemCount: cart.lines.reduce((n, l) => n + l.quantity, 0),
    valid: lines.length > 0 && lines.every((l) => !l.problem),
  };
}

export function cartToOrderInput(cart: CartState): OrderInput {
  return {
    id: cart.editingOrderId ?? undefined,
    customerId: cart.customer?.id ?? null,
    redeemReward: cart.redeemReward && !!cart.customer,
    type: cart.type,
    customerName: cart.customerName,
    tableLabel: cart.tableLabel,
    note: cart.note,
    discount: cart.discount && cart.discount.value > 0 ? cart.discount : null,
    lines: cart.lines.map((l) => ({
      itemId: l.itemId,
      quantity: l.quantity,
      modifierIds: l.modifierIds,
      note: l.note,
    })),
  };
}
