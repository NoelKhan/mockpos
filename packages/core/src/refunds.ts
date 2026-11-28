import { PosError } from './errors';
import { roundCents } from './money';
import type { Order, RefundLine } from './types';

export interface RefundRequestLine {
  lineId: string;
  quantity: number;
}

export interface RefundPlan {
  lines: RefundLine[];
  amount: number;
  tax: number;
  /** True when nothing remains to be refunded afterwards. */
  final: boolean;
}

/** Units of a line already returned by earlier refunds. */
function refundedQty(order: Order, lineId: string): number {
  return order.refunds
    .flatMap((r) => r.lines)
    .filter((l) => l.lineId === lineId)
    .reduce((t, l) => t + l.quantity, 0);
}

/** Spreads the order discount over its lines (largest remainder) so line nets add up exactly. */
function netByLine(order: Order): Map<string, number> {
  const { subtotal, discount } = order.totals;
  const shares = order.lines.map((l) => {
    const exact = subtotal > 0 ? (discount * l.lineTotal) / subtotal : 0;
    return {
      id: l.id,
      floor: Math.floor(exact),
      frac: exact - Math.floor(exact),
      total: l.lineTotal,
    };
  });
  let leftover = discount - shares.reduce((t, s) => t + s.floor, 0);
  for (const s of [...shares].sort((a, b) => b.frac - a.frac)) {
    if (leftover <= 0) break;
    s.floor += 1;
    leftover -= 1;
  }
  return new Map(shares.map((s) => [s.id, s.total - s.floor]));
}

function value(net: number, taxable: boolean, rate: number, mode: 'inclusive' | 'exclusive') {
  if (!taxable) return { gross: net, tax: 0 };
  if (mode === 'inclusive') return { gross: net, tax: roundCents(net - net / (1 + rate)) };
  const tax = roundCents(net * rate);
  return { gross: net + tax, tax };
}

export function remainingUnits(order: Order): number {
  return order.lines.reduce((t, l) => t + l.quantity - refundedQty(order, l.id), 0);
}

/**
 * Works out the money to return for a set of line quantities. Rounding is cumulative per line
 * and the last refund is reconciled against the order totals, so refunds always add up to
 * exactly what was charged.
 */
export function planRefund(order: Order, request?: RefundRequestLine[]): RefundPlan {
  if (remainingUnits(order) === 0)
    throw new PosError('CONFLICT', 'Everything has already been refunded');

  const wanted = new Map<string, number>();
  if (request) {
    for (const r of request) wanted.set(r.lineId, (wanted.get(r.lineId) ?? 0) + r.quantity);
  } else {
    for (const l of order.lines) {
      const left = l.quantity - refundedQty(order, l.id);
      if (left > 0) wanted.set(l.id, left);
    }
  }

  const nets = netByLine(order);
  const rate = order.totals.taxRate / 100;
  const mode = order.totals.taxMode;
  const lines: RefundLine[] = [];

  for (const [lineId, qty] of wanted) {
    const line = order.lines.find((l) => l.id === lineId);
    if (!line) throw new PosError('NOT_FOUND', 'Order line not found', 'lines');
    const before = refundedQty(order, lineId);
    if (qty > line.quantity - before) {
      throw new PosError(
        'VALIDATION_ERROR',
        `Only ${line.quantity - before} of ${line.name} can still be refunded`,
        'lines',
      );
    }
    const net = nets.get(lineId) ?? 0;
    const cum = (k: number) =>
      value(roundCents((net * k) / line.quantity), line.taxable, rate, mode);
    const a = cum(before);
    const b = cum(before + qty);
    lines.push({
      lineId,
      name: line.name,
      quantity: qty,
      amount: b.gross - a.gross,
      tax: b.tax - a.tax,
    });
  }

  let amount = lines.reduce((t, l) => t + l.amount, 0);
  let tax = lines.reduce((t, l) => t + l.tax, 0);

  const left = order.lines.reduce((t, l) => t + l.quantity - refundedQty(order, l.id), 0);
  const taking = lines.reduce((t, l) => t + l.quantity, 0);
  const final = left - taking === 0;
  if (final) {
    const priorAmount = order.refunds.reduce((t, r) => t + r.amount, 0);
    const priorTax = order.refunds.reduce((t, r) => t + r.tax, 0);
    const remainderAmount = order.totals.total - priorAmount;
    const remainderTax = order.totals.tax - priorTax;
    // Put any rounding difference on the largest refunded line so the lines still sum.
    const gap = remainderAmount - amount;
    const gapTax = remainderTax - tax;
    const target = [...lines].sort((a, b) => b.amount - a.amount)[0];
    if (target) {
      target.amount += gap;
      target.tax += gapTax;
    }
    amount = remainderAmount;
    tax = remainderTax;
  }
  return { lines, amount, tax, final };
}
