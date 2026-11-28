import { escapeHtml } from './invoice';
import { formatMoney } from './money';
import { businessDate, formatDateTime, hourInTimezone } from './time';
import { makeLayout } from './text-layout';
import type {
  DailyReport,
  Order,
  PaymentMethod,
  ReportLineItem,
  Settings,
  Shift,
  ZReport,
} from './types';
import { expectedCash } from './types';

function topN(map: Map<string, ReportLineItem>, n: number): ReportLineItem[] {
  return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, n);
}

const emptyPayments = (): Record<
  PaymentMethod,
  { count: number; amount: number; tips: number }
> => ({
  cash: { count: 0, amount: 0, tips: 0 },
  card: { count: 0, amount: 0, tips: 0 },
  other: { count: 0, amount: 0, tips: 0 },
});

/** Refunds made on `date`, taken from orders that had any refund activity that day. */
function refundsOn(date: string, refundOrders: Order[], timezone: string) {
  const out = { count: 0, amount: 0, tax: 0, tips: 0, creditNotes: [] as string[] };
  for (const order of refundOrders) {
    for (const r of order.refunds) {
      if (businessDate(r.at, timezone) !== date) continue;
      out.count += 1;
      out.amount += r.amount;
      out.tax += r.tax;
      out.tips += r.tip;
      if (r.creditNoteNumber) out.creditNotes.push(r.creditNoteNumber);
    }
  }
  return out;
}

/**
 * Sales summary for orders paid on `date` (including ones refunded later) plus refunds made
 * that day, so each figure reconciles with the till and the credit notes.
 */
export function buildDailyReport(
  date: string,
  paidOrders: Order[],
  timezone: string,
  refundOrders: Order[] = [],
): DailyReport {
  const byPayment = emptyPayments();
  const items = new Map<string, ReportLineItem>();
  const categories = new Map<string, ReportLineItem>();
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0, revenue: 0 }));
  let orderCount = 0;
  let grossSales = 0;
  let discounts = 0;
  let tax = 0;
  let total = 0;
  let tips = 0;

  for (const order of paidOrders) {
    if (order.status !== 'paid' && order.status !== 'refunded') continue;
    orderCount += 1;
    grossSales += order.totals.subtotal;
    discounts += order.totals.discount;
    tax += order.totals.tax;
    total += order.totals.total;
    tips += order.tipTotal;

    for (const p of order.payments) {
      const bucket = byPayment[p.method];
      bucket.count += 1;
      bucket.amount += p.amount;
      bucket.tips += p.tip;
    }

    // Line revenue is pre-discount; report discounts separately like most POS systems.
    for (const line of order.lines) {
      const i = items.get(line.name) ?? { name: line.name, quantity: 0, revenue: 0 };
      i.quantity += line.quantity;
      i.revenue += line.lineTotal;
      items.set(line.name, i);
      const c = categories.get(line.categoryName) ?? {
        name: line.categoryName,
        quantity: 0,
        revenue: 0,
      };
      c.quantity += line.quantity;
      c.revenue += line.lineTotal;
      categories.set(line.categoryName, c);
    }

    const bucket = hourly[hourInTimezone(order.paidAt ?? order.createdAt, timezone)];
    if (bucket) {
      bucket.orders += 1;
      bucket.revenue += order.totals.total;
    }
  }

  const refunds = refundsOn(date, refundOrders, timezone);
  const netTotal = total - refunds.amount;
  const netTax = tax - refunds.tax;

  return {
    date,
    orderCount,
    grossSales,
    discounts,
    tax,
    total,
    netSales: total - tax,
    tips,
    averageOrder: orderCount ? Math.round(total / orderCount) : 0,
    refunds: {
      count: refunds.count,
      amount: refunds.amount,
      tax: refunds.tax,
      tips: refunds.tips,
    },
    afterRefunds: { total: netTotal, tax: netTax, exTax: netTotal - netTax },
    byPayment,
    topItems: topN(items, 10),
    byCategory: topN(categories, 10),
    hourly,
  };
}

export interface ZReportInput {
  date: string;
  paidOrders: Order[];
  refundOrders: Order[];
  voidOrders: Order[];
  shifts: Shift[];
  settings: Settings;
  now: Date;
}

export function buildZReport(input: ZReportInput): ZReport {
  const { date, settings } = input;
  const daily = buildDailyReport(date, input.paidOrders, settings.timezone, input.refundOrders);
  const refunds = refundsOn(date, input.refundOrders, settings.timezone);

  const sold = input.paidOrders.filter((o) => o.status === 'paid' || o.status === 'refunded');
  const numbers = sold
    .map((o) => o.invoiceNumber)
    .filter((n): n is string => !!n)
    .sort();
  const seqs = numbers.map((n) => parseInt(n.slice(n.lastIndexOf('-') + 1), 10));
  const prefix = numbers[0] ? numbers[0].slice(0, numbers[0].lastIndexOf('-') + 1) : '';
  const missing: string[] = [];
  if (seqs.length > 0) {
    const have = new Set(seqs);
    for (let i = Math.min(...seqs); i <= Math.max(...seqs); i++) {
      if (!have.has(i)) missing.push(`${prefix}${String(i).padStart(4, '0')}`);
    }
  }

  const dayShifts = input.shifts
    .filter((s) => businessDate(s.openedAt, settings.timezone) === date)
    .sort((a, b) => a.openedAt.localeCompare(b.openedAt));
  const drawerShifts = dayShifts.map((s) => ({
    openedByName: s.openedByName,
    openedAt: s.openedAt,
    closedAt: s.closedAt,
    openingFloat: s.openingFloat,
    cashSales: s.cashSales,
    cashTips: s.cashTips,
    cashRefunds: s.cashRefunds,
    expected: s.expectedCash ?? expectedCash(s),
    counted: s.countedCash,
    variance: s.variance,
  }));

  return {
    date,
    generatedAt: input.now.toISOString(),
    business: {
      name: settings.businessName,
      address: settings.address,
      taxId: settings.taxId,
    },
    region: settings.region,
    currency: settings.currency,
    locale: settings.locale,
    timezone: settings.timezone,
    taxName: settings.taxName,
    taxRate: settings.taxRate,
    taxMode: settings.taxMode,
    sales: {
      orders: daily.orderCount,
      gross: daily.grossSales,
      discounts: daily.discounts,
      tax: daily.tax,
      exTax: daily.netSales,
      total: daily.total,
      tips: daily.tips,
    },
    payments: daily.byPayment,
    refunds,
    voids: {
      count: input.voidOrders.length,
      amount: input.voidOrders.reduce((t, o) => t + o.totals.total, 0),
    },
    net: daily.afterRefunds,
    invoices: {
      first: numbers[0] ?? null,
      last: numbers[numbers.length - 1] ?? null,
      count: numbers.length,
      missing,
    },
    drawer: {
      shifts: drawerShifts,
      totalVariance: drawerShifts.reduce((t, s) => t + (s.variance ?? 0), 0),
    },
    loyalty: {
      stampsIssued: sold.reduce((t, o) => t + o.loyalty.earned, 0),
      rewardsRedeemed: sold.filter((o) => o.loyalty.redeemed).length,
    },
    topItems: daily.topItems.slice(0, 5),
  };
}

export function renderZReportText(z: ZReport, width = 42): string {
  const money = (c: number) => formatMoney(c, z.currency, z.locale);
  const { center, row, rule } = makeLayout(width);
  const out: string[] = [];
  out.push(center(z.business.name), center('END OF DAY REPORT (Z)'), center(z.date), '');
  out.push(row('Printed', formatDateTime(z.generatedAt, z.locale, z.timezone)));
  if (z.business.taxId) out.push(z.business.taxId);
  out.push(rule(), 'SALES');
  out.push(row('Orders paid', String(z.sales.orders)));
  out.push(row('Gross sales', money(z.sales.gross)));
  out.push(row('Discounts', `-${money(z.sales.discounts)}`));
  out.push(row('Total takings', money(z.sales.total)));
  out.push(
    row(
      `  ${z.taxName} ${z.taxRate}%${z.taxMode === 'inclusive' ? ' incl.' : ''}`,
      money(z.sales.tax),
    ),
  );
  out.push(row('  Sales excl. tax', money(z.sales.exTax)));
  out.push(row('Tips', money(z.sales.tips)));
  out.push(rule(), 'PAYMENTS');
  for (const m of ['cash', 'card', 'other'] as const) {
    const p = z.payments[m];
    out.push(row(`${m[0]?.toUpperCase()}${m.slice(1)} (${p.count})`, money(p.amount + p.tips)));
  }
  out.push(rule(), 'REFUNDS & VOIDS');
  out.push(row(`Refunds (${z.refunds.count})`, `-${money(z.refunds.amount + z.refunds.tips)}`));
  out.push(row(`  ${z.taxName} returned`, `-${money(z.refunds.tax)}`));
  for (const cn of z.refunds.creditNotes) out.push(`  ${cn}`);
  out.push(row(`Voided orders (${z.voids.count})`, money(z.voids.amount)));
  out.push(rule(), 'NET AFTER REFUNDS');
  out.push(row('Net takings', money(z.net.total)));
  out.push(row(`  ${z.taxName} payable`, money(z.net.tax)));
  out.push(row('  Net excl. tax', money(z.net.exTax)));
  out.push(rule(), 'INVOICE NUMBERS');
  out.push(row('Issued', String(z.invoices.count)));
  if (z.invoices.first)
    out.push(row('First', z.invoices.first), row('Last', z.invoices.last ?? ''));
  out.push(
    row('Gaps in sequence', z.invoices.missing.length ? z.invoices.missing.join(' ') : 'none'),
  );
  out.push(rule(), 'CASH DRAWER');
  if (z.drawer.shifts.length === 0) out.push('No shifts opened');
  for (const s of z.drawer.shifts) {
    out.push(`${s.openedByName}${s.closedAt ? '' : ' (still open)'}`);
    out.push(row('  Float', money(s.openingFloat)));
    out.push(row('  Cash sales + tips', money(s.cashSales + s.cashTips)));
    out.push(row('  Cash refunds', `-${money(s.cashRefunds)}`));
    out.push(row('  Expected', money(s.expected)));
    if (s.counted !== null) {
      out.push(row('  Counted', money(s.counted)));
      out.push(row('  Variance', money(s.variance ?? 0)));
    }
  }
  if (z.loyalty.stampsIssued || z.loyalty.rewardsRedeemed) {
    out.push(rule(), 'LOYALTY');
    out.push(row('Stamps issued', String(z.loyalty.stampsIssued)));
    out.push(row('Rewards redeemed', String(z.loyalty.rewardsRedeemed)));
  }
  if (z.topItems.length) {
    out.push(rule(), 'TOP ITEMS');
    for (const i of z.topItems) out.push(row(`${i.quantity} x ${i.name}`, money(i.revenue)));
  }
  out.push(rule(), '', 'Signed: ______________________', 'Manager');
  return out.join('\n');
}

export function renderZReportHtml(z: ZReport): string {
  const text = escapeHtml(renderZReportText(z, 46));
  return `<!doctype html><html><head><meta charset="utf-8"><title>Z report ${escapeHtml(z.date)}</title>
<style>body{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;max-width:460px;margin:24px auto;padding:0 12px;color:#111}pre{white-space:pre-wrap}</style>
</head><body><pre>${text}</pre></body></html>`;
}
