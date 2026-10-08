import { hourInTimezone } from './time';
import type { DailyReport, Order, PaymentMethod, ReportLineItem } from './types';

function topN(map: Map<string, ReportLineItem>, n: number): ReportLineItem[] {
  return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, n);
}

/** Builds a sales summary from orders paid on `date` (paid + refunded orders). */
export function buildDailyReport(date: string, orders: Order[], timezone: string): DailyReport {
  const byPayment: DailyReport['byPayment'] = {
    cash: { count: 0, amount: 0, tips: 0 },
    card: { count: 0, amount: 0, tips: 0 },
    other: { count: 0, amount: 0, tips: 0 },
  };
  const items = new Map<string, ReportLineItem>();
  const categories = new Map<string, ReportLineItem>();
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0, revenue: 0 }));
  const refunds = { count: 0, amount: 0 };
  let orderCount = 0;
  let grossSales = 0;
  let discounts = 0;
  let tax = 0;
  let total = 0;
  let tips = 0;

  for (const order of orders) {
    if (order.status === 'refunded') {
      refunds.count += 1;
      refunds.amount += order.refund?.amount ?? 0;
      continue;
    }
    if (order.status !== 'paid') continue;

    orderCount += 1;
    grossSales += order.totals.subtotal;
    discounts += order.totals.discount;
    tax += order.totals.tax;
    total += order.totals.total;
    tips += order.tipTotal;

    for (const p of order.payments) {
      const bucket = byPayment[p.method as PaymentMethod];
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
    refunds,
    byPayment,
    topItems: topN(items, 10),
    byCategory: topN(categories, 10),
    hourly,
  };
}
