import { roundCents } from './money';
import { clockInTimezone } from './time';
import type { Cents, HappyHour, OrderLine, OrderPromo } from './types';

const toMinutes = (hhmm: string): number => {
  const [h = '0', m = '0'] = hhmm.split(':');
  return parseInt(h, 10) * 60 + parseInt(m, 10);
};

/** A window that ends before it starts runs past midnight and belongs to the day it started on. */
export function isHappyHourActive(rule: HappyHour, at: Date | string, timezone: string): boolean {
  const { weekday, minutes } = clockInTimezone(at, timezone);
  const start = toMinutes(rule.start);
  const end = toMinutes(rule.end);
  if (start === end) return false;
  if (start < end) return rule.days.includes(weekday) && minutes >= start && minutes < end;
  if (minutes >= start) return rule.days.includes(weekday);
  return minutes < end && rule.days.includes((weekday + 6) % 7);
}

/** The best matching rule wins; rules never stack with each other. */
export function activeHappyHour(
  rules: HappyHour[] | undefined,
  at: Date | string,
  timezone: string,
): HappyHour | null {
  const active = (rules ?? []).filter((r) => isHappyHourActive(r, at, timezone));
  return active.reduce<HappyHour | null>(
    (best, r) => (!best || r.percent > best.percent ? r : best),
    null,
  );
}

/** Percent off the eligible lines, rounded per line so line and total always agree. */
export function priceHappyHour(
  lines: Pick<OrderLine, 'lineTotal' | 'categoryId'>[],
  rule: HappyHour | null,
): OrderPromo | null {
  if (!rule) return null;
  const amount: Cents = lines
    .filter((l) => rule.categoryIds.length === 0 || rule.categoryIds.includes(l.categoryId))
    .reduce((sum, l) => sum + roundCents((l.lineTotal * rule.percent) / 100), 0);
  return amount > 0 ? { name: rule.name, percent: rule.percent, amount } : null;
}
