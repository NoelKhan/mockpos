/** All money values are integer minor units (cents) to avoid float drift. */
export type Cents = number;

export type Role = 'cashier' | 'barista' | 'manager';
export type Station = 'bar' | 'kitchen';
export type OrderType = 'dine_in' | 'takeaway';
export type OrderStatus = 'open' | 'paid' | 'refunded' | 'void';
export type Fulfillment = 'queued' | 'preparing' | 'ready' | 'completed';
export type PaymentMethod = 'cash' | 'card' | 'other';
export type TaxMode = 'inclusive' | 'exclusive';
export type Region = 'AU' | 'NZ' | 'UK' | 'US' | 'EU';
export type CardEntry = 'tap' | 'chip' | 'swipe';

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

/** An ingredient used by recipes (milk, beans, cups). Stock is in `unit`s. */
export interface Ingredient {
  id: string;
  name: string;
  /** Free text shown next to quantities, e.g. ml, g, each. */
  unit: string;
  stock: number;
  parLevel: number;
}

export interface RecipeLine {
  ingredientId: string;
  /** Amount of the ingredient used per unit sold. */
  quantity: number;
}

export interface Modifier {
  id: string;
  name: string;
  priceDelta: Cents;
  isDefault: boolean;
  available: boolean;
  /** Units left; null means stock is not tracked. */
  stock: number | null;
  parLevel: number;
  /** Ingredients used each time this option is chosen. */
  recipe: RecipeLine[];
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
  /** Units left; null means stock is not tracked. */
  stock: number | null;
  /** Target stock level used to build the reorder list. */
  parLevel: number;
  /** Counts towards the loyalty card (one stamp per unit). */
  loyaltyStamp: boolean;
  /** Ingredients used per unit sold. */
  recipe: RecipeLine[];
}

export interface Catalog {
  categories: Category[];
  items: MenuItem[];
  modifierGroups: ModifierGroup[];
}

export interface HappyHour {
  id: string;
  name: string;
  /** 0 = Sunday ... 6 = Saturday. */
  days: number[];
  /** 24-hour HH:MM at the venue. An end before the start runs past midnight. */
  start: string;
  end: string;
  percent: number;
  /** Empty means every item. */
  categoryIds: string[];
}

export interface OrderPromo {
  name: string;
  percent: number;
  amount: Cents;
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
  /** Decides invoice wording and the compliance rules used by the validator. */
  region: Region;
  tables: { label: string; seats: number }[];
  happyHours: HappyHour[];
  loyaltyEnabled: boolean;
  loyaltyStampsForReward: number;
  /** Network thermal printer (ESC/POS over TCP). Use "virtual" to simulate one. Empty disables. */
  printerHost: string;
  printerPort: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  businessName: string;
  /** ABN / GST number / VAT number to print on tax invoices. */
  taxId: string;
  address: string;
  stamps: number;
  lifetimeStamps: number;
  visits: number;
  spend: Cents;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Buyer {
  name: string;
  taxId: string;
  email: string;
  address: string;
}

export interface CardDetails {
  brand: string;
  last4: string;
  entry: CardEntry;
  authCode: string;
  rrn: string;
  terminalId: string;
  pinVerified: boolean;
}

export type StockTarget = 'item' | 'modifier' | 'ingredient';
export type StockMovementType = 'sale' | 'delivery' | 'count' | 'waste' | 'refund';

export interface StockMovement {
  id: string;
  targetType: StockTarget;
  targetId: string;
  name: string;
  type: StockMovementType;
  delta: number;
  balance: number;
  reason: string;
  staffId: string;
  staffName: string;
  orderId: string | null;
  at: string;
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
  loyaltyStamp: boolean;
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
  /** Present for simulated card terminal payments. */
  card?: CardDetails;
  staffId: string;
  shiftId: string | null;
  createdAt: string;
}

export interface RefundLine {
  lineId: string;
  name: string;
  quantity: number;
  amount: Cents;
  tax: Cents;
}

export interface Refund {
  id: string;
  at: string;
  byStaffId: string;
  reason: string;
  /** Goods + tax refunded (excludes tip). */
  amount: Cents;
  tax: Cents;
  tip: Cents;
  method: PaymentMethod;
  cashAmount: Cents;
  shiftId: string | null;
  lines: RefundLine[];
  /** Credit / adjustment note number issued for this refund. */
  creditNoteNumber: string | null;
  restocked: boolean;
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
  /** Legacy single refund from v0.2 data; normalised into `refunds`. */
  refund?: Refund | null;
  refunds: Refund[];
  /** Total returned to the customer, tip included. */
  refundedTotal: Cents;
  /** Business dates on which refunds were made (for reports). */
  refundDates: string[];
  customerId: string | null;
  buyer: Buyer;
  loyalty: { earned: number; redeemed: boolean; rewardValue: Cents };
  /** Happy-hour discount included in `totals.discount`. */
  promo: OrderPromo | null;
  /** True once stock levels have been reduced for this order. */
  stockApplied: boolean;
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
  /** Refunds made on this date (they may relate to earlier sales). */
  refunds: { count: number; amount: Cents; tax: Cents; tips: Cents };
  /** Sales minus refunds made on the date. */
  afterRefunds: { total: Cents; tax: Cents; exTax: Cents };
  byPayment: Record<PaymentMethod, { count: number; amount: Cents; tips: Cents }>;
  topItems: ReportLineItem[];
  byCategory: ReportLineItem[];
  hourly: { hour: number; orders: number; revenue: Cents }[];
}

export interface ZReportShift {
  openedByName: string;
  openedAt: string;
  closedAt: string | null;
  openingFloat: Cents;
  cashSales: Cents;
  cashTips: Cents;
  cashRefunds: Cents;
  expected: Cents;
  counted: Cents | null;
  variance: Cents | null;
}

/** End-of-day (Z) report: the figures a manager signs off and an accountant files. */
export interface ZReport {
  date: string;
  generatedAt: string;
  business: { name: string; address: string; taxId: string };
  region: Region;
  currency: string;
  locale: string;
  timezone: string;
  taxName: string;
  taxRate: number;
  taxMode: TaxMode;
  sales: {
    orders: number;
    gross: Cents;
    discounts: Cents;
    tax: Cents;
    exTax: Cents;
    total: Cents;
    tips: Cents;
  };
  payments: Record<PaymentMethod, { count: number; amount: Cents; tips: Cents }>;
  refunds: { count: number; amount: Cents; tax: Cents; tips: Cents; creditNotes: string[] };
  voids: { count: number; amount: Cents };
  net: { total: Cents; tax: Cents; exTax: Cents };
  invoices: { first: string | null; last: string | null; count: number; missing: string[] };
  drawer: { shifts: ZReportShift[]; totalVariance: Cents };
  loyalty: { stampsIssued: number; rewardsRedeemed: number };
  topItems: ReportLineItem[];
}

export interface PickupBoard {
  preparing: { number: number; name: string }[];
  ready: { number: number; name: string }[];
  updatedAt: string;
}

export type ComplianceStatus = 'pass' | 'fail' | 'warn' | 'info';

export interface ComplianceCheck {
  id: string;
  label: string;
  status: ComplianceStatus;
  detail: string;
}

export interface ComplianceReport {
  region: Region;
  regime: string;
  documentType: string;
  checks: ComplianceCheck[];
  /** True when nothing failed. Warnings do not block. */
  compliant: boolean;
  failed: number;
  warnings: number;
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
  kind: 'invoice' | 'credit_note';
  number: string;
  /** Original invoice number when this document is a credit note. */
  relatesTo: string | null;
  title: string;
  status: 'PAID' | 'UNPAID' | 'REFUNDED' | 'PART REFUNDED' | 'VOID';
  region: Region;
  buyer: Buyer;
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
    card?: CardDetails;
  }[];
  balanceDue: Cents;
  footer: string;
  currency: string;
  locale: string;
  timezone: string;
}
