import type {
  CategoryInput,
  ItemInput,
  ModifierGroupInput,
  OrderInput,
  PaymentInput,
  SettingsPatch,
  StaffInput,
} from './schemas';
import type {
  Catalog,
  Category,
  DailyReport,
  Fulfillment,
  Invoice,
  MenuItem,
  ModifierGroup,
  Order,
  OrderStatus,
  PublicStaff,
  Session,
  Settings,
  Shift,
} from './types';

export interface ChangeHandlers {
  /** Something changed on the server; refetch what is on screen. */
  onChange(): void;
  /** Connectivity to the server changed. */
  onStatus?(online: boolean): void;
}

export interface OrderFilter {
  businessDate?: string;
  statuses?: OrderStatus[];
  fulfillments?: Fulfillment[];
  limit?: number;
}

/**
 * The single contract the UI talks to. Implemented by PosEngine (on-device, offline demo mode)
 * and HttpPosApi (remote server), so screens never care where data lives.
 */
export interface PosApi {
  login(pin: string): Promise<Session>;
  logout(): Promise<void>;
  getSession(): Session | null;
  /** Optional push channel (server mode only). Returns an unsubscribe function. */
  watchChanges?(handlers: ChangeHandlers): () => void;

  getCatalog(): Promise<Catalog>;
  upsertCategory(input: CategoryInput): Promise<Category>;
  deleteCategory(id: string): Promise<void>;
  upsertItem(input: ItemInput): Promise<MenuItem>;
  setItemAvailability(id: string, available: boolean): Promise<MenuItem>;
  deleteItem(id: string): Promise<void>;
  upsertModifierGroup(input: ModifierGroupInput): Promise<ModifierGroup>;
  deleteModifierGroup(id: string): Promise<void>;

  getSettings(): Promise<Settings>;
  updateSettings(patch: SettingsPatch): Promise<Settings>;
  listStaff(): Promise<PublicStaff[]>;
  upsertStaff(input: StaffInput): Promise<PublicStaff>;

  saveOrder(input: OrderInput): Promise<Order>;
  getOrder(id: string): Promise<Order>;
  listOrders(filter?: OrderFilter): Promise<Order[]>;
  payOrder(id: string, payment: PaymentInput): Promise<Order>;
  setFulfillment(id: string, fulfillment: Fulfillment): Promise<Order>;
  voidOrder(id: string, reason: string): Promise<Order>;
  refundOrder(id: string, reason: string): Promise<Order>;
  getInvoice(id: string): Promise<Invoice>;

  getCurrentShift(): Promise<Shift | null>;
  openShift(openingFloat: number): Promise<Shift>;
  closeShift(countedCash: number, note?: string): Promise<Shift>;
  listShifts(limit?: number): Promise<Shift[]>;

  getDailyReport(date?: string): Promise<DailyReport>;
}
