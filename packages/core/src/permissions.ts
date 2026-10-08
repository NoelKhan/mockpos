import type { Role } from './types';

export type Permission =
  | 'sale'
  | 'discount.any'
  | 'fulfill'
  | 'void'
  | 'refund'
  | 'menu.edit'
  | 'menu.availability'
  | 'settings.edit'
  | 'staff.manage'
  | 'reports.view'
  | 'shift.manage';

const MATRIX: Record<Role, readonly Permission[]> = {
  cashier: ['sale', 'fulfill', 'void', 'menu.availability', 'shift.manage'],
  barista: ['fulfill', 'menu.availability'],
  manager: [
    'sale',
    'discount.any',
    'fulfill',
    'void',
    'refund',
    'menu.edit',
    'menu.availability',
    'settings.edit',
    'staff.manage',
    'reports.view',
    'shift.manage',
  ],
};

/** Cashiers may apply percentage discounts up to this value without a manager. */
export const CASHIER_MAX_DISCOUNT_PERCENT = 20;

export function can(role: Role | undefined | null, permission: Permission): boolean {
  return !!role && MATRIX[role].includes(permission);
}
