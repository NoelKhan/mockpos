import type {
  CategoryInput,
  CustomerInput,
  IngredientInput,
  ItemInput,
  ModifierGroupInput,
  OrderInput,
  PaymentInput,
  RefundInput,
  SettingsPatch,
  StaffInput,
  StockAdjustInput,
} from './schemas';
import type { InventoryView } from './stock';
import type {
  Catalog,
  Category,
  ComplianceReport,
  Customer,
  DailyReport,
  Fulfillment,
  Ingredient,
  Invoice,
  MenuItem,
  ModifierGroup,
  Order,
  PickupBoard,
  OrderStatus,
  PublicStaff,
  Session,
  Settings,
  Shift,
  StockMovement,
  ZReport,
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
  /** A plain reason refunds everything; pass an object to refund specific lines or restock. */
  refundOrder(id: string, input: string | RefundInput): Promise<Order>;
  getInvoice(id: string): Promise<Invoice>;
  /** Adjustment / credit note for one refund of an order. */
  getCreditNote(id: string, refundId: string): Promise<Invoice>;
  /** Runs the region's tax-document rules against an invoice (or one of its credit notes). */
  getCompliance(id: string, refundId?: string): Promise<ComplianceReport>;

  listCustomers(search?: string): Promise<Customer[]>;
  upsertCustomer(input: CustomerInput): Promise<Customer>;

  getIngredients(): Promise<Ingredient[]>;
  upsertIngredient(input: IngredientInput): Promise<Ingredient>;
  deleteIngredient(id: string): Promise<void>;
  getInventory(): Promise<InventoryView>;
  adjustStock(input: StockAdjustInput): Promise<StockMovement>;

  /** Public: shows what is being prepared / ready for the customer-facing screen. */
  getPickupBoard(): Promise<PickupBoard>;

  getCurrentShift(): Promise<Shift | null>;
  openShift(openingFloat: number): Promise<Shift>;
  closeShift(countedCash: number, note?: string): Promise<Shift>;
  listShifts(limit?: number): Promise<Shift[]>;

  getDailyReport(date?: string): Promise<DailyReport>;
  getZReport(date?: string): Promise<ZReport>;

  /** Server mode only: sends a document to the configured (or virtual) thermal printer. */
  printDocument?(job: PrintJob): Promise<PrintResult>;
  listPrinterJobs?(): Promise<PrinterJob[]>;
}

export interface PrintJob {
  kind: 'invoice' | 'credit_note' | 'z_report' | 'test' | 'drawer';
  orderId?: string;
  refundId?: string;
  date?: string;
  openDrawer?: boolean;
}

export interface PrintResult {
  printer: string;
  bytes: number;
  virtual: boolean;
}

export interface PrinterJob {
  id: string;
  at: string;
  kind: PrintJob['kind'];
  printer: string;
  bytes: number;
  /** What the paper would show. */
  preview: string;
}
