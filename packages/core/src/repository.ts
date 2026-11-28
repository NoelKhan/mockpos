import type {
  Category,
  Customer,
  Fulfillment,
  Ingredient,
  MenuItem,
  ModifierGroup,
  Order,
  OrderStatus,
  Settings,
  Shift,
  Staff,
  StockMovement,
} from './types';

export interface Collection<T extends { id: string }> {
  all(): Promise<T[]>;
  get(id: string): Promise<T | undefined>;
  put(value: T): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface OrderQuery {
  businessDate?: string;
  paidDate?: string;
  /** Orders that had a refund on this business date. */
  refundDate?: string;
  statuses?: OrderStatus[];
  fulfillments?: Fulfillment[];
  limit?: number;
}

export interface OrderCollection extends Collection<Order> {
  /** Newest first. */
  query(q: OrderQuery): Promise<Order[]>;
}

export interface Repository {
  categories: Collection<Category>;
  items: Collection<MenuItem>;
  modifierGroups: Collection<ModifierGroup>;
  orders: OrderCollection;
  staff: Collection<Staff>;
  shifts: Collection<Shift>;
  customers: Collection<Customer>;
  stockMovements: Collection<StockMovement>;
  ingredients: Collection<Ingredient>;
  getSettings(): Promise<Settings | undefined>;
  setSettings(settings: Settings): Promise<void>;
  /** Atomically increments and returns the next value for a named counter. */
  nextCounter(name: string): Promise<number>;
  /** Serialises read-modify-write sequences so concurrent requests cannot interleave. */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
  /** Removes every record (used by "reset demo data"). */
  clear(): Promise<void>;
}

export function matchesOrderQuery(order: Order, q: OrderQuery): boolean {
  if (q.businessDate && order.businessDate !== q.businessDate) return false;
  if (q.paidDate && order.paidDate !== q.paidDate) return false;
  if (q.refundDate && !(order.refundDates ?? []).includes(q.refundDate)) return false;
  if (q.statuses && !q.statuses.includes(order.status)) return false;
  if (q.fulfillments && !q.fulfillments.includes(order.fulfillment)) return false;
  return true;
}

export function createMutex() {
  let tail: Promise<unknown> = Promise.resolve();
  return function run<T>(fn: () => Promise<T>): Promise<T> {
    const result = tail.then(fn, fn);
    tail = result.catch(() => undefined);
    return result;
  };
}
