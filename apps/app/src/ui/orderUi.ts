import type { Fulfillment, Order, OrderStatus } from '@mockpos/core';

export const STATUS_TONE: Record<OrderStatus, 'warning' | 'success' | 'danger' | 'neutral'> = {
  open: 'warning',
  paid: 'success',
  refunded: 'danger',
  void: 'neutral',
};

export const STATUS_LABEL: Record<OrderStatus, string> = {
  open: 'Unpaid',
  paid: 'Paid',
  refunded: 'Refunded',
  void: 'Void',
};

export const FULFILLMENT_LABEL: Record<Fulfillment, string> = {
  queued: 'Queued',
  preparing: 'Preparing',
  ready: 'Ready',
  completed: 'Collected',
};

export const FULFILLMENT_TONE: Record<Fulfillment, 'neutral' | 'info' | 'success' | 'warning'> = {
  queued: 'neutral',
  preparing: 'info',
  ready: 'success',
  completed: 'neutral',
};

export function itemSummary(order: Pick<Order, 'lines'>): string {
  return order.lines.map((l) => `${l.quantity}× ${l.name}`).join(', ');
}

/** "Large · Oat · +1 Shot" style text used on bar tickets. */
export function modifierText(line: Order['lines'][number]): string {
  return line.modifiers.map((m) => m.name).join(' · ');
}

export function minutesSince(iso: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
}
