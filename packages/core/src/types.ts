/** All money values are integer minor units (cents) to avoid float drift. */
export type Cents = number;

export type Role = 'cashier' | 'barista' | 'manager';
export type Station = 'bar' | 'kitchen';
export type OrderType = 'dine_in' | 'takeaway';
export type OrderStatus = 'open' | 'paid' | 'refunded' | 'void';
export type Fulfillment = 'queued' | 'preparing' | 'ready' | 'completed';
export type PaymentMethod = 'cash' | 'card' | 'other';
export type TaxMode = 'inclusive' | 'exclusive';

export interface Staff {
  id: string;
  name: string;
  role: Role;
  pinHash: string;
  pinSalt: string;
  active: boolean;
  createdAt: string;
}

export type PublicStaff = Pick<Staff, 'id' | 'name' | 'role' | 'active'>;

export interface Session {
  staff: PublicStaff;
  /** Present only when talking to a remote server. */
  token?: string;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
}

export interface Modifier {
  id: string;
  name: string;
  priceDelta: Cents;
  isDefault: boolean;
  available: boolean;
}

export interface ModifierGroup {
  id: string;
  name: string;
  selection: 'single' | 'multiple';
  required: boolean;
  /** Only meaningful for 'multiple'. 0 means unlimited. */
  maxSelect: number;
  modifiers: Modifier[];
  sortOrder: number;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  icon: string;
  /** Base price (cents) before modifiers. */
  price: Cents;
  modifierGroupIds: string[];
  available: boolean;
  taxable: boolean;
  station: Station;
  sortOrder: number;
}

export interface Catalog {
  categories: Category[];
  items: MenuItem[];
  modifierGroups: ModifierGroup[];
}

export interface Settings {
  businessName: string;
  address: string;
  phone: string;
  /** ABN / VAT / EIN shown on tax invoices. */
  taxId: string;
  currency: string;
  locale: string;
  timezone: string;
  /** Percent, e.g. 10 means 10%. */
  taxRate: number;
  taxName: string;
  taxMode: TaxMode;
  tipPresets: number[];
  invoicePrefix: string;
  receiptFooter: string;
  requireOpenShift: boolean;
}

export interface OrderLineModifier {
  groupId: string;
  modifierId: string;
  name: string;
  priceDelta: Cents;
}

export interface OrderLine {
  id: string;
  itemId: string;
  name: string;
  categoryId: string;
  categoryName: string;
  station: Station;
  taxable: boolean;
  unitPrice: Cents;
  modifiers: OrderLineModifier[];
  quantity: number;
  note: string;
  /** (unitPrice + modifiers) * quantity. */
  lineTotal: Cents;
}

export interface Discount {
  type: 'percent' | 'amount';
  /** Percent (0-100) or cents depending on type. */
  value: number;
  reason: string;
}

export interface OrderTotals {
  subtotal: Cents;
  discount: Cents;
  tax: Cents;
  total: Cents;
  taxMode: TaxMode;
  taxRate: number;
}

export interface Payment {
  id: string;
  method: PaymentMethod;
  /** Amount applied to the order balance. */
  amount: Cents;
  tip: Cents;
  /** Cash handed over by customer (cash only). */
  tendered: Cents;
  change: Cents;
  reference: string;
  staffId: string;
  shiftId: string | null;
  createdAt: string;
}

export interface Refund {
  at: string;
  byStaffId: string;
  reason: string;
  amount: Cents;
  cashAmount: Cents;
  shiftId: string | null;
}

export interface Order {
  id: string;
  /** Sequence number that resets each business day. */
  number: number;
  /** Day the order was created, in the business timezone (YYYY-MM-DD). */
  businessDate: string;
  invoiceNumber: string | null;
  type: OrderType;
  status: OrderStatus;
  fulfillment: Fulfillment;
  customerName: string;
  tableLabel: string;
  note: string;
  lines: OrderLine[];
  discount: Discount | null;
  totals: OrderTotals;
  payments: Payment[];
  tipTotal: Cents;
  paidTotal: Cents;
  balanceDue: Cents;
  staffId: string;
  staffName: string;
  voidReason: string;
  refund: Refund | null;
  createdAt: string;
  updatedAt: string;
  paidAt: string | null;
  /** Business date of the final payment; reports group by this. */
  paidDate: string | null;
  readyAt: string | null;
  completedAt: string | null;
}

export interface Shift {
  id: string;
  openedBy: string;
  openedByName: string;
  openedAt: string;
  openingFloat: Cents;
  /** Running totals, updated as payments and refunds are recorded. */
  cashSales: Cents;
  cashTips: Cents;
  cashRefunds: Cents;
  cardSales: Cents;
  paymentCount: number;
  closedAt: string | null;
  closedBy: string | null;
  countedCash: Cents | null;
  expectedCash: Cents | null;
  variance: Cents | null;
  note: string;
  createdAt: string;
}

/** Cash that should be in the drawer right now. */
export function expectedCash(
  shift: Pick<Shift, 'openingFloat' | 'cashSales' | 'cashTips' | 'cashRefunds'>,
): Cents {
  return shift.openingFloat + shift.cashSales + shift.cashTips - shift.cashRefunds;
}

export interface ReportLineItem {
  name: string;
  quantity: number;
  revenue: Cents;
}

export interface DailyReport {
  date: string;
  orderCount: number;
  grossSales: Cents;
  discounts: Cents;
  tax: Cents;
  /** Collected from customers excluding tips. */
  total: Cents;
  netSales: Cents;
  tips: Cents;
  averageOrder: Cents;
  refunds: { count: number; amount: Cents };
  byPayment: Record<PaymentMethod, { count: number; amount: Cents; tips: Cents }>;
  topItems: ReportLineItem[];
  byCategory: ReportLineItem[];
  hourly: { hour: number; orders: number; revenue: Cents }[];
}

export interface InvoiceLine {
  description: string;
  modifiers: string[];
  note: string;
  quantity: number;
  unitPrice: Cents;
  total: Cents;
}

export interface Invoice {
  number: string;
  title: string;
  status: 'PAID' | 'UNPAID' | 'REFUNDED' | 'VOID';
  issuedAt: string;
  orderNumber: number;
  orderType: OrderType;
  customerName: string;
  tableLabel: string;
  staffName: string;
  business: { name: string; address: string; phone: string; taxId: string };
  lines: InvoiceLine[];
  totals: OrderTotals;
  discountLabel: string;
  taxName: string;
  tipTotal: Cents;
  grandTotal: Cents;
  payments: {
    label: string;
    amount: Cents;
    tip: Cents;
    tendered: Cents;
    change: Cents;
    reference: string;
  }[];
  balanceDue: Cents;
  footer: string;
  currency: string;
  locale: string;
  timezone: string;
}
