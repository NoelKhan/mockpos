import { z } from 'zod';

const id = z.string().min(1).max(80);
const money = z.number().int().min(0).max(100_000_000);
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Must be a hex colour like #8B5E3C');

export const LoginSchema = z.object({
  pin: z.string().regex(/^\d{4,8}$/, 'PIN must be 4-8 digits'),
});

export const CategoryInputSchema = z.object({
  id: id.optional(),
  name: z.string().trim().min(1, 'Name is required').max(40),
  color: hexColor.default('#8B5E3C'),
  sortOrder: z.number().int().optional(),
});

export const RecipeLineSchema = z.object({
  ingredientId: id,
  quantity: z.number().positive().max(100_000),
});

export const IngredientInputSchema = z.object({
  id: id.optional(),
  name: z.string().trim().min(1, 'Name is required').max(40),
  unit: z.string().trim().min(1, 'Unit is required').max(10),
  stock: z.number().int().min(0).max(10_000_000).default(0),
  parLevel: z.number().int().min(0).max(10_000_000).default(0),
});

export const ModifierInputSchema = z.object({
  id: id.optional(),
  name: z.string().trim().min(1, 'Option name is required').max(40),
  priceDelta: z.number().int().min(-100_000).max(100_000).default(0),
  isDefault: z.boolean().default(false),
  available: z.boolean().default(true),
  stock: z.number().int().min(0).max(100_000).nullable().default(null),
  parLevel: z.number().int().min(0).max(100_000).default(0),
  recipe: z.array(RecipeLineSchema).max(20).default([]),
});

export const ModifierGroupInputSchema = z.object({
  id: id.optional(),
  name: z.string().trim().min(1, 'Name is required').max(40),
  selection: z.enum(['single', 'multiple']).default('single'),
  required: z.boolean().default(false),
  maxSelect: z.number().int().min(0).max(20).default(0),
  modifiers: z.array(ModifierInputSchema).max(40),
  sortOrder: z.number().int().optional(),
});

export const ItemInputSchema = z.object({
  id: id.optional(),
  categoryId: id,
  name: z.string().trim().min(1, 'Name is required').max(60),
  description: z.string().trim().max(200).default(''),
  icon: z.string().max(8).default('☕'),
  price: money,
  modifierGroupIds: z.array(id).max(20).default([]),
  available: z.boolean().default(true),
  taxable: z.boolean().default(true),
  station: z.enum(['bar', 'kitchen']).default('bar'),
  sortOrder: z.number().int().optional(),
  stock: z.number().int().min(0).max(100_000).nullable().default(null),
  parLevel: z.number().int().min(0).max(100_000).default(0),
  loyaltyStamp: z.boolean().default(false),
  recipe: z.array(RecipeLineSchema).max(20).default([]),
});

export const DiscountSchema = z.object({
  type: z.enum(['percent', 'amount']),
  value: z.number().int().min(0).max(100_000_000),
  reason: z.string().trim().max(80).default(''),
});

export const OrderInputSchema = z.object({
  id: id.optional(),
  customerId: id.nullable().default(null),
  redeemReward: z.boolean().default(false),
  type: z.enum(['dine_in', 'takeaway']).default('takeaway'),
  customerName: z.string().trim().max(60).default(''),
  tableLabel: z.string().trim().max(20).default(''),
  note: z.string().trim().max(200).default(''),
  discount: DiscountSchema.nullable().default(null),
  lines: z
    .array(
      z.object({
        itemId: id,
        quantity: z.number().int().min(1).max(99),
        modifierIds: z.array(id).max(30).default([]),
        note: z.string().trim().max(120).default(''),
      }),
    )
    .min(1, 'Add at least one item')
    .max(100),
});

export const PaymentInputSchema = z.object({
  method: z.enum(['cash', 'card', 'other']),
  amount: z.number().int().min(0).max(100_000_000),
  tip: money.default(0),
  tendered: money.default(0),
  reference: z.string().trim().max(60).default(''),
  card: z
    .object({
      brand: z.string().max(20),
      last4: z.string().regex(/^\d{4}$/),
      entry: z.enum(['tap', 'chip', 'swipe']),
      authCode: z.string().max(12),
      rrn: z.string().max(16),
      terminalId: z.string().max(16),
      pinVerified: z.boolean(),
    })
    .optional(),
});

export const RefundInputSchema = z.object({
  reason: z.string().trim().min(1, 'Reason is required').max(200),
  method: z.enum(['cash', 'card', 'other']).optional(),
  /** Omit to refund everything that has not been refunded yet. */
  lines: z
    .array(z.object({ lineId: id, quantity: z.number().int().min(1).max(99) }))
    .min(1)
    .optional(),
  /** Return refunded items to stock (only for tracked items). */
  restock: z.boolean().default(false),
});

export const CustomerInputSchema = z.object({
  id: id.optional(),
  name: z.string().trim().min(1, 'Name is required').max(60),
  phone: z.string().trim().max(24).default(''),
  email: z
    .string()
    .trim()
    .max(80)
    .regex(/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email')
    .default(''),
  businessName: z.string().trim().max(80).default(''),
  taxId: z.string().trim().max(40).default(''),
  address: z.string().trim().max(160).default(''),
  notes: z.string().trim().max(200).default(''),
});

export const StockAdjustSchema = z.object({
  targetType: z.enum(['item', 'modifier', 'ingredient']),
  targetId: id,
  /** delivery adds, waste removes, count sets the exact amount. */
  mode: z.enum(['delivery', 'waste', 'count']),
  quantity: z.number().int().min(0).max(10_000_000),
  reason: z.string().trim().max(120).default(''),
});

export const PrinterJobSchema = z.object({ openDrawer: z.boolean().default(false) });

export const ReasonSchema = z.object({
  reason: z.string().trim().min(1, 'Reason is required').max(200),
});

export const SettingsSchema = z.object({
  businessName: z.string().trim().min(1).max(80),
  address: z.string().trim().max(160),
  phone: z.string().trim().max(40),
  taxId: z.string().trim().max(40),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code'),
  locale: z.string().min(2).max(20),
  timezone: z.string().min(1).max(60),
  taxRate: z.number().min(0).max(100),
  taxName: z.string().trim().min(1).max(20),
  taxMode: z.enum(['inclusive', 'exclusive']),
  tipPresets: z.array(z.number().int().min(1).max(100)).max(5),
  invoicePrefix: z.string().trim().min(1).max(8),
  receiptFooter: z.string().trim().max(200),
  requireOpenShift: z.boolean(),
  region: z.enum(['AU', 'NZ', 'UK', 'US', 'EU']),
  tables: z
    .array(
      z.object({ label: z.string().trim().min(1).max(16), seats: z.number().int().min(1).max(30) }),
    )
    .max(60),
  happyHours: z
    .array(
      z.object({
        id: id,
        name: z.string().trim().min(1).max(40),
        days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
        start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:MM'),
        end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:MM'),
        percent: z.number().int().min(1).max(100),
        categoryIds: z.array(id).max(30),
      }),
    )
    .max(10),
  loyaltyEnabled: z.boolean(),
  loyaltyStampsForReward: z.number().int().min(1).max(50),
  printerHost: z.string().trim().max(120),
  printerPort: z.number().int().min(1).max(65535),
});
export const SettingsPatchSchema = SettingsSchema.partial();

export const StaffInputSchema = z.object({
  id: id.optional(),
  name: z.string().trim().min(1, 'Name is required').max(40),
  role: z.enum(['cashier', 'barista', 'manager']),
  pin: z
    .string()
    .regex(/^\d{4,8}$/, 'PIN must be 4-8 digits')
    .optional(),
  active: z.boolean().default(true),
});

export const OpenShiftSchema = z.object({ openingFloat: money });
export const CloseShiftSchema = z.object({
  countedCash: money,
  note: z.string().trim().max(200).default(''),
});
export const FulfillmentSchema = z.object({
  fulfillment: z.enum(['queued', 'preparing', 'ready', 'completed']),
});

export type IngredientInput = z.input<typeof IngredientInputSchema>;
export type RefundInput = z.input<typeof RefundInputSchema>;
export type CustomerInput = z.input<typeof CustomerInputSchema>;
export type StockAdjustInput = z.input<typeof StockAdjustSchema>;
export type CategoryInput = z.input<typeof CategoryInputSchema>;
export type ModifierGroupInput = z.input<typeof ModifierGroupInputSchema>;
export type ItemInput = z.input<typeof ItemInputSchema>;
export type OrderInput = z.input<typeof OrderInputSchema>;
export type PaymentInput = z.input<typeof PaymentInputSchema>;
export type SettingsPatch = z.input<typeof SettingsPatchSchema>;
export type StaffInput = z.input<typeof StaffInputSchema>;
export type DiscountInput = z.input<typeof DiscountSchema>;
