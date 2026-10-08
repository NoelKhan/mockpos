import type { Cents } from './types';

/** Formats minor units as a currency string; falls back if Intl is unavailable. */
export function formatMoney(cents: Cents, currency = 'USD', locale = 'en-US'): string {
  const value = cents / 100;
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value);
  } catch {
    const sign = value < 0 ? '-' : '';
    return `${sign}${Math.abs(value).toFixed(2)} ${currency}`;
  }
}

/** Parses user text like "12", "12.5" or "$12.50" into cents. Returns null when invalid. */
export function parseMoney(input: string): Cents | null {
  const cleaned = input.replace(/[^0-9.]/g, '');
  if (!cleaned || cleaned === '.') return null;
  const [whole = '0', frac = ''] = cleaned.split('.');
  if (cleaned.split('.').length > 2) return null;
  const cents = parseInt(whole || '0', 10) * 100 + parseInt((frac + '00').slice(0, 2), 10);
  return Number.isFinite(cents) ? cents : null;
}

/** Banker-safe integer rounding for positive and negative cents. */
export function roundCents(value: number): Cents {
  return Math.sign(value) * Math.round(Math.abs(value));
}
