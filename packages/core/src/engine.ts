import type { ZodType } from 'zod';
import type { OrderFilter, PosApi } from './api';
import { PosError } from './errors';
import { defaultPinHasher, timingSafeEqualStr, type PinHasher } from './hash';
import { newId } from './ids';
import { checkCompliance } from './compliance';
import { buildCreditNote, buildInvoice } from './invoice';
import { normalizeGroup, normalizeItem, normalizeOrder, normalizeSettings } from './normalize';
import { CASHIER_MAX_DISCOUNT_PERCENT, can, type Permission } from './permissions';
import { buildOrderLine, computeTotals } from './pricing';
import { activeHappyHour, priceHappyHour } from './promotions';
import { planRefund } from './refunds';
import { buildDailyReport, buildZReport } from './report';
import type { Repository } from './repository';
import {
  CategoryInputSchema,
  CloseShiftSchema,
  CustomerInputSchema,
  FulfillmentSchema,
  IngredientInputSchema,
  ItemInputSchema,
  LoginSchema,
  ModifierGroupInputSchema,
  OpenShiftSchema,
  OrderInputSchema,
  PaymentInputSchema,
  ReasonSchema,
  RefundInputSchema,
  SettingsPatchSchema,
  SettingsSchema,
  StaffInputSchema,
  StockAdjustSchema,
  type CategoryInput,
  type CustomerInput,
  type IngredientInput,
  type ItemInput,
  type ModifierGroupInput,
  type OrderInput,
  type PaymentInput,
  type RefundInput,
  type SettingsPatch,
  type StaffInput,
  type StockAdjustInput,
} from './schemas';
import { DEMO_STAFF, createSeedData } from './seed';
import {
  adjustStock,
  buildInventory,
  deductForOrder,
  restockRefund,
  validateStock,
  type InventoryView,
} from './stock';
import { businessDate } from './time';
import {
  expectedCash,
  type Catalog,
  type Category,
  type Customer,
  type Fulfillment,
  type Ingredient,
  type MenuItem,
  type ModifierGroup,
  type Order,
  type PickupBoard,
  type PublicStaff,
  type Role,
  type Session,
  type Settings,
  type Shift,
  type Staff,
  type StockMovement,
} from './types';

export interface Actor {
  id: string;
  name: string;
  role: Role;
}

export interface EngineOptions {
  repo: Repository;
  hasher?: PinHasher;
  clock?: () => Date;
  /** Identity provider. Servers pass the per-request user; local mode uses the login session. */
  actor?: () => Actor | null;
  defaultTimezone?: string;
}

export interface SeedOptions {
  staff?: readonly { name: string; role: Role; pin: string }[];
  timezone?: string;
}

function parse<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = issue?.path.map(String).join('.') || undefined;
  throw new PosError('VALIDATION_ERROR', issue?.message ?? 'Invalid input', field);
}

const toPublic = (s: Staff): PublicStaff => ({
  id: s.id,
  name: s.name,
  role: s.role,
  active: s.active,
});
const pad = (n: number, len: number) => String(n).padStart(len, '0');
const byOrder = <T extends { sortOrder: number }>(a: T, b: T) => a.sortOrder - b.sortOrder;

export class PosEngine implements PosApi {
  private session: Session | null = null;
  private repo: Repository;
  private hasher: PinHasher;
  private clock: () => Date;
  private actorProvider?: () => Actor | null;
  private defaultTimezone: string;

  constructor(opts: EngineOptions) {
    this.repo = opts.repo;
    this.hasher = opts.hasher ?? defaultPinHasher;
    this.clock = opts.clock ?? (() => new Date());
    this.actorProvider = opts.actor;
    this.defaultTimezone = opts.defaultTimezone ?? 'UTC';
  }

  // ---------- bootstrap ----------

  /** Seeds demo menu, settings and staff on first run. Returns true when it seeded. */
  async seedIfEmpty(options: SeedOptions = {}): Promise<boolean> {
    return this.repo.transaction(async () => {
      const [staff, settings] = await Promise.all([this.repo.staff.all(), this.repo.getSettings()]);
      if (staff.length > 0 || settings) return false;
      await this.seed(options);
      return true;
    });
  }

  /** Wipes all data and re-seeds (local training mode only). */
  async resetDemoData(options: SeedOptions = {}): Promise<void> {
    await this.repo.transaction(async () => {
      await this.repo.clear();
      await this.seed(options);
    });
    this.session = null;
  }

  private async seed(options: SeedOptions) {
    const data = createSeedData(options.timezone ?? this.defaultTimezone);
    for (const c of data.categories) await this.repo.categories.put(c);
    for (const g of data.modifierGroups) await this.repo.modifierGroups.put(g);
    for (const i of data.items) await this.repo.items.put(i);
    // Staff and settings mark a store as set up, so they go last: a seed that fails before them
    // can simply run again. The menu has fixed ids, so a second run overwrites the first.
    const added: string[] = [];
    try {
      for (const s of options.staff ?? DEMO_STAFF) {
        const staff = await this.newStaff(s.name, s.role, s.pin);
        await this.repo.staff.put(staff);
        added.push(staff.id);
      }
      await this.repo.setSettings(data.settings);
    } catch (err) {
      for (const id of added) await this.repo.staff.remove(id).catch(() => undefined);
      throw err;
    }
  }

  private async newStaff(name: string, role: Role, pin: string, id?: string): Promise<Staff> {
    const pinSalt = newId('salt');
    return {
      id: id ?? newId('staff'),
      name,
      role,
      pinSalt,
      pinHash: await this.hasher.hash(pin, pinSalt),
      active: true,
      createdAt: this.clock().toISOString(),
    };
  }

  // ---------- auth ----------

  /** Verifies a PIN without creating a session (the HTTP server issues its own token). */
  async authenticate(pin: string): Promise<PublicStaff> {
    const { pin: validPin } = parse(LoginSchema, { pin });
    const staff = (await this.repo.staff.all()).filter((s) => s.active);
    for (const s of staff) {
      const hash = await this.hasher.hash(validPin, s.pinSalt);
      if (timingSafeEqualStr(hash, s.pinHash)) return toPublic(s);
    }
    throw new PosError('UNAUTHORIZED', 'Incorrect PIN');
  }

  async login(pin: string): Promise<Session> {
    const staff = await this.authenticate(pin);
    this.session = { staff };
    return this.session;
  }

  async logout(): Promise<void> {
    this.session = null;
  }

  getSession(): Session | null {
    return this.session;
  }

  private actor(): Actor {
    const actor = this.actorProvider ? this.actorProvider() : this.session?.staff;
    if (!actor) throw new PosError('UNAUTHORIZED', 'Sign in first');
    return actor;
  }

  private require(permission: Permission): Actor {
    const actor = this.actor();
    if (!can(actor.role, permission)) {
      throw new PosError('FORBIDDEN', 'Your role is not allowed to do that');
    }
    return actor;
  }

  /** Throws FORBIDDEN/UNAUTHORIZED unless the current user holds the permission. */
  assertCan(permission: Permission): void {
    this.require(permission);
  }

  // ---------- catalog ----------

  async getCatalog(): Promise<Catalog> {
    this.actor();
    const [categories, items, modifierGroups] = await Promise.all([
      this.repo.categories.all(),
      this.repo.items.all(),
      this.repo.modifierGroups.all(),
    ]);
    return {
      categories: categories.sort(byOrder),
      items: items.map(normalizeItem).sort(byOrder),
      modifierGroups: modifierGroups.map(normalizeGroup).sort(byOrder),
    };
  }

  private async nextSort<T extends { sortOrder: number }>(rows: Promise<T[]>): Promise<number> {
    return (await rows).reduce((m, r) => Math.max(m, r.sortOrder), 0) + 1;
  }

  async upsertCategory(input: CategoryInput): Promise<Category> {
    this.require('menu.edit');
    const data = parse(CategoryInputSchema, input);
    return this.repo.transaction(async () => {
      const existing = data.id ? await this.repo.categories.get(data.id) : undefined;
      if (data.id && !existing) throw new PosError('NOT_FOUND', 'Category not found');
      const category: Category = {
        id: existing?.id ?? newId('cat'),
        name: data.name,
        color: data.color,
        sortOrder:
          data.sortOrder ??
          existing?.sortOrder ??
          (await this.nextSort(this.repo.categories.all())),
      };
      await this.repo.categories.put(category);
      return category;
    });
  }

  async deleteCategory(id: string): Promise<void> {
    this.require('menu.edit');
    await this.repo.transaction(async () => {
      if (!(await this.repo.categories.get(id)))
        throw new PosError('NOT_FOUND', 'Category not found');
      const used = (await this.repo.items.all()).some((i) => i.categoryId === id);
      if (used) throw new PosError('CONFLICT', 'Move or delete the items in this category first');
      await this.repo.categories.remove(id);
    });
  }

  async upsertItem(input: ItemInput): Promise<MenuItem> {
    this.require('menu.edit');
    const data = parse(ItemInputSchema, input);
    return this.repo.transaction(async () => {
      if (!(await this.repo.categories.get(data.categoryId))) {
        throw new PosError('VALIDATION_ERROR', 'Category does not exist', 'categoryId');
      }
      const groupIds = new Set((await this.repo.modifierGroups.all()).map((g) => g.id));
      if (data.modifierGroupIds.some((g) => !groupIds.has(g))) {
        throw new PosError('VALIDATION_ERROR', 'Unknown modifier group', 'modifierGroupIds');
      }
      await this.checkRecipe(data.recipe, 'recipe');
      const existing = data.id ? await this.repo.items.get(data.id) : undefined;
      if (data.id && !existing) throw new PosError('NOT_FOUND', 'Item not found');
      const prior = existing && normalizeItem(existing);
      const given = input as Record<string, unknown>;
      const item: MenuItem = {
        ...data,
        // Older clients don't send stock fields; keep what is already stored.
        stock: 'stock' in given ? data.stock : (prior?.stock ?? null),
        parLevel: 'parLevel' in given ? data.parLevel : (prior?.parLevel ?? 0),
        loyaltyStamp: 'loyaltyStamp' in given ? data.loyaltyStamp : (prior?.loyaltyStamp ?? false),
        recipe: 'recipe' in given ? data.recipe : (prior?.recipe ?? []),
        id: existing?.id ?? newId('item'),
        sortOrder:
          data.sortOrder ?? existing?.sortOrder ?? (await this.nextSort(this.repo.items.all())),
      };
      await this.repo.items.put(item);
      return item;
    });
  }

  async setItemAvailability(id: string, available: boolean): Promise<MenuItem> {
    this.require('menu.availability');
    return this.repo.transaction(async () => {
      const raw = await this.repo.items.get(id);
      if (!raw) throw new PosError('NOT_FOUND', 'Item not found');
      const item = normalizeItem(raw);
      if (available && item.stock !== null && item.stock <= 0) {
        throw new PosError(
          'CONFLICT',
          `${item.name} has no stock. Receive a delivery or do a count first.`,
        );
      }
      const updated = { ...item, available };
      await this.repo.items.put(updated);
      return updated;
    });
  }

  async deleteItem(id: string): Promise<void> {
    this.require('menu.edit');
    await this.repo.transaction(async () => {
      if (!(await this.repo.items.get(id))) throw new PosError('NOT_FOUND', 'Item not found');
      await this.repo.items.remove(id);
    });
  }

  async upsertModifierGroup(input: ModifierGroupInput): Promise<ModifierGroup> {
    this.require('menu.edit');
    const data = parse(ModifierGroupInputSchema, input);
    return this.repo.transaction(async () => {
      const existing = data.id ? await this.repo.modifierGroups.get(data.id) : undefined;
      if (data.id && !existing) throw new PosError('NOT_FOUND', 'Modifier group not found');
      if (data.selection === 'single' && data.modifiers.filter((m) => m.isDefault).length > 1) {
        throw new PosError('VALIDATION_ERROR', 'Only one default option allowed', 'modifiers');
      }
      for (const m of data.modifiers) await this.checkRecipe(m.recipe, 'modifiers');
      const group: ModifierGroup = {
        ...data,
        id: existing?.id ?? newId('grp'),
        sortOrder:
          data.sortOrder ??
          existing?.sortOrder ??
          (await this.nextSort(this.repo.modifierGroups.all())),
        modifiers: data.modifiers.map((m, i) => {
          const given = (input.modifiers?.[i] ?? {}) as Record<string, unknown>;
          const prior = existing?.modifiers.find((x) => x.id === m.id);
          return {
            ...m,
            id: m.id ?? newId('mod'),
            stock: 'stock' in given ? m.stock : (prior?.stock ?? null),
            parLevel: 'parLevel' in given ? m.parLevel : (prior?.parLevel ?? 0),
            recipe: 'recipe' in given ? m.recipe : (prior?.recipe ?? []),
          };
        }),
      };
      await this.repo.modifierGroups.put(group);
      return group;
    });
  }

  async deleteModifierGroup(id: string): Promise<void> {
    this.require('menu.edit');
    await this.repo.transaction(async () => {
      if (!(await this.repo.modifierGroups.get(id)))
        throw new PosError('NOT_FOUND', 'Modifier group not found');
      await this.repo.modifierGroups.remove(id);
      for (const item of await this.repo.items.all()) {
        if (item.modifierGroupIds.includes(id)) {
          await this.repo.items.put({
            ...item,
            modifierGroupIds: item.modifierGroupIds.filter((g) => g !== id),
          });
        }
      }
    });
  }

  // ---------- ingredients ----------

  async getIngredients(): Promise<Ingredient[]> {
    this.actor();
    return (await this.repo.ingredients.all()).sort((a, b) => a.name.localeCompare(b.name));
  }

  async upsertIngredient(input: IngredientInput): Promise<Ingredient> {
    this.require('inventory.manage');
    const data = parse(IngredientInputSchema, input);
    return this.repo.transaction(async () => {
      const existing = data.id ? await this.repo.ingredients.get(data.id) : undefined;
      if (data.id && !existing) throw new PosError('NOT_FOUND', 'Ingredient not found');
      const given = input as Record<string, unknown>;
      const ingredient: Ingredient = {
        ...data,
        id: existing?.id ?? newId('ing'),
        // Stock changes go through deliveries and counts; an edit keeps the count.
        stock: existing && !('stock' in given) ? existing.stock : data.stock,
      };
      await this.repo.ingredients.put(ingredient);
      return ingredient;
    });
  }

  /** Deletes an ingredient and removes it from every recipe that used it. */
  async deleteIngredient(id: string): Promise<void> {
    this.require('inventory.manage');
    await this.repo.transaction(async () => {
      if (!(await this.repo.ingredients.get(id)))
        throw new PosError('NOT_FOUND', 'Ingredient not found');
      await this.repo.ingredients.remove(id);
      const keep = (r: { ingredientId: string }) => r.ingredientId !== id;
      for (const raw of await this.repo.items.all()) {
        const item = normalizeItem(raw);
        if (item.recipe.some((r) => !keep(r))) {
          await this.repo.items.put({ ...item, recipe: item.recipe.filter(keep) });
        }
      }
      for (const raw of await this.repo.modifierGroups.all()) {
        const group = normalizeGroup(raw);
        if (group.modifiers.some((m) => m.recipe.some((r) => !keep(r)))) {
          await this.repo.modifierGroups.put({
            ...group,
            modifiers: group.modifiers.map((m) => ({ ...m, recipe: m.recipe.filter(keep) })),
          });
        }
      }
    });
  }

  private async checkRecipe(recipe: { ingredientId: string }[], field: string) {
    if (recipe.length === 0) return;
    const known = new Set((await this.repo.ingredients.all()).map((g) => g.id));
    if (recipe.some((r) => !known.has(r.ingredientId))) {
      throw new PosError('VALIDATION_ERROR', 'Unknown ingredient in recipe', field);
    }
  }

  // ---------- settings & staff ----------

  async getSettings(): Promise<Settings> {
    this.actor();
    return this.loadSettings();
  }

  async updateSettings(patch: SettingsPatch): Promise<Settings> {
    this.require('settings.edit');
    const partial = parse(SettingsPatchSchema, patch);
    return this.repo.transaction(async () => {
      const current = await this.loadSettings();
      const next = parse(SettingsSchema, { ...current, ...partial });
      await this.repo.setSettings(next);
      return next;
    });
  }

  async listStaff(): Promise<PublicStaff[]> {
    this.require('staff.manage');
    return (await this.repo.staff.all()).map(toPublic).sort((a, b) => a.name.localeCompare(b.name));
  }

  async upsertStaff(input: StaffInput): Promise<PublicStaff> {
    this.require('staff.manage');
    const data = parse(StaffInputSchema, input);
    return this.repo.transaction(async () => {
      const all = await this.repo.staff.all();
      const existing = data.id ? all.find((s) => s.id === data.id) : undefined;
      if (data.id && !existing) throw new PosError('NOT_FOUND', 'Staff member not found');
      if (!existing && !data.pin) throw new PosError('VALIDATION_ERROR', 'PIN is required', 'pin');

      if (data.pin) {
        for (const other of all.filter((s) => s.active && s.id !== existing?.id)) {
          if (timingSafeEqualStr(await this.hasher.hash(data.pin, other.pinSalt), other.pinHash)) {
            throw new PosError('CONFLICT', 'That PIN is already in use', 'pin');
          }
        }
      }
      const managersAfter =
        all.filter((s) => s.active && s.role === 'manager' && s.id !== existing?.id).length +
        (data.active && data.role === 'manager' ? 1 : 0);
      if (managersAfter === 0) throw new PosError('CONFLICT', 'Keep at least one active manager');

      let staff: Staff;
      if (existing) {
        staff = { ...existing, name: data.name, role: data.role, active: data.active };
        if (data.pin) {
          staff.pinSalt = newId('salt');
          staff.pinHash = await this.hasher.hash(data.pin, staff.pinSalt);
        }
      } else {
        staff = await this.newStaff(data.name, data.role, data.pin as string);
        staff.active = data.active;
      }
      await this.repo.staff.put(staff);
      return toPublic(staff);
    });
  }

  // ---------- orders ----------

  private async loadSettings(): Promise<Settings> {
    return normalizeSettings(await this.repo.getSettings(), this.defaultTimezone);
  }

  private async loadOrder(id: string): Promise<Order | undefined> {
    const raw = await this.repo.orders.get(id);
    return raw ? normalizeOrder(raw) : undefined;
  }

  private async mustLoadOrder(id: string): Promise<Order> {
    const order = await this.loadOrder(id);
    if (!order) throw new PosError('NOT_FOUND', 'Order not found');
    return order;
  }

  async saveOrder(input: OrderInput): Promise<Order> {
    const actor = this.require('sale');
    const data = parse(OrderInputSchema, input);

    const discount = data.discount && data.discount.value > 0 ? data.discount : null;
    if (discount) {
      if (discount.type === 'percent' && discount.value > 100) {
        throw new PosError('VALIDATION_ERROR', 'Percent discount cannot exceed 100', 'discount');
      }
      const allowed =
        can(actor.role, 'discount.any') ||
        (discount.type === 'percent' && discount.value <= CASHIER_MAX_DISCOUNT_PERCENT);
      if (!allowed) {
        throw new PosError(
          'FORBIDDEN',
          `Discounts above ${CASHIER_MAX_DISCOUNT_PERCENT}% need a manager`,
          'discount',
        );
      }
    }

    return this.repo.transaction(async () => {
      const [rawItems, categories, rawGroups, settings] = await Promise.all([
        this.repo.items.all(),
        this.repo.categories.all(),
        this.repo.modifierGroups.all(),
        this.loadSettings(),
      ]);
      const catalog: Catalog = {
        items: rawItems.map(normalizeItem),
        categories,
        modifierGroups: rawGroups.map(normalizeGroup),
      };
      const lines = data.lines.map((l) => buildOrderLine(l, catalog));
      await validateStock(this.repo, lines);

      let customer: Customer | undefined;
      if (data.customerId) {
        customer = await this.repo.customers.get(data.customerId);
        if (!customer) throw new PosError('NOT_FOUND', 'Customer not found', 'customerId');
      }

      let reward = 0;
      if (data.redeemReward) {
        const needed = settings.loyaltyStampsForReward;
        if (!settings.loyaltyEnabled) {
          throw new PosError('CONFLICT', 'The loyalty program is switched off', 'redeemReward');
        }
        if (!customer) {
          throw new PosError(
            'VALIDATION_ERROR',
            'Attach a customer to redeem a reward',
            'customerId',
          );
        }
        if (customer.stamps < needed) {
          throw new PosError(
            'CONFLICT',
            `${customer.name} has ${customer.stamps} of ${needed} stamps`,
            'redeemReward',
          );
        }
        const eligible = lines.filter((l) => l.loyaltyStamp);
        if (eligible.length === 0) {
          throw new PosError(
            'VALIDATION_ERROR',
            'Add an eligible drink to use the reward',
            'lines',
          );
        }
        reward = Math.min(...eligible.map((l) => l.lineTotal / l.quantity));
      }

      const now = this.clock().toISOString();

      let base: Order | undefined;
      if (data.id) {
        base = await this.loadOrder(data.id);
        if (!base) throw new PosError('NOT_FOUND', 'Order not found');
        if (base.status !== 'open')
          throw new PosError('CONFLICT', 'Only open orders can be edited');
        if (base.payments.length > 0) {
          throw new PosError('CONFLICT', 'Order has payments; refund them before editing');
        }
      }

      // A tab keeps the happy-hour price from when it was opened.
      const promo = priceHappyHour(
        lines,
        activeHappyHour(settings.happyHours, base?.createdAt ?? now, settings.timezone),
      );
      const totals = computeTotals(lines, discount, settings, reward + (promo?.amount ?? 0));

      const date = base?.businessDate ?? businessDate(now, settings.timezone);
      const order: Order = {
        id: base?.id ?? newId('ord'),
        number: base?.number ?? (await this.repo.nextCounter(`order:${date}`)),
        businessDate: date,
        invoiceNumber: null,
        type: data.type,
        status: 'open',
        fulfillment: base?.fulfillment ?? 'queued',
        customerName: data.customerName || customer?.name || '',
        tableLabel: data.tableLabel,
        note: data.note,
        lines,
        discount,
        totals,
        payments: [],
        tipTotal: 0,
        paidTotal: 0,
        balanceDue: totals.total,
        staffId: base?.staffId ?? actor.id,
        staffName: base?.staffName ?? actor.name,
        voidReason: '',
        refunds: [],
        refundedTotal: 0,
        refundDates: [],
        customerId: customer?.id ?? null,
        buyer: customer
          ? {
              name: customer.businessName || customer.name,
              taxId: customer.taxId,
              email: customer.email,
              address: customer.address,
            }
          : { name: '', taxId: '', email: '', address: '' },
        loyalty: { earned: 0, redeemed: reward > 0, rewardValue: reward },
        promo,
        stockApplied: false,
        createdAt: base?.createdAt ?? now,
        updatedAt: now,
        paidAt: null,
        paidDate: null,
        readyAt: null,
        completedAt: null,
      };
      await this.repo.orders.put(order);
      return order;
    });
  }

  async getOrder(id: string): Promise<Order> {
    this.actor();
    return this.mustLoadOrder(id);
  }

  async listOrders(filter: OrderFilter = {}): Promise<Order[]> {
    this.actor();
    const rows = await this.repo.orders.query({
      ...filter,
      limit: Math.min(filter.limit ?? 200, 500),
    });
    return rows.map(normalizeOrder);
  }

  async payOrder(id: string, payment: PaymentInput): Promise<Order> {
    const actor = this.require('sale');
    const data = parse(PaymentInputSchema, payment);

    return this.repo.transaction(async () => {
      const order = await this.mustLoadOrder(id);
      if (order.status !== 'open')
        throw new PosError('CONFLICT', `Order is already ${order.status}`);

      const settings = await this.loadSettings();
      const shift = await this.findOpenShift();
      if (settings.requireOpenShift && !shift) {
        throw new PosError('CONFLICT', 'Open a shift (cash drawer) before taking payments');
      }

      if (order.balanceDue > 0 && data.amount <= 0) {
        throw new PosError('VALIDATION_ERROR', 'Amount must be greater than zero', 'amount');
      }
      if (data.amount > order.balanceDue) {
        throw new PosError('VALIDATION_ERROR', 'Amount is more than the balance due', 'amount');
      }

      const owed = data.amount + data.tip;
      let tendered = 0;
      let change = 0;
      if (data.method === 'cash') {
        tendered = data.tendered > 0 ? data.tendered : owed;
        if (tendered < owed) {
          throw new PosError(
            'VALIDATION_ERROR',
            'Cash tendered is less than the amount due',
            'tendered',
          );
        }
        change = tendered - owed;
      }

      const now = this.clock();
      const iso = now.toISOString();
      const completes = order.balanceDue - data.amount === 0;

      // Everything that can reject the payment is checked before anything is written.
      let customer: Customer | undefined;
      if (completes && order.customerId) {
        customer = await this.repo.customers.get(order.customerId);
        if (
          customer &&
          order.loyalty.redeemed &&
          customer.stamps < settings.loyaltyStampsForReward
        ) {
          throw new PosError(
            'CONFLICT',
            'The loyalty reward is no longer available; edit the order',
          );
        }
      }
      if (completes) await validateStock(this.repo, order.lines);

      order.payments.push({
        id: newId('pay'),
        method: data.method,
        amount: data.amount,
        tip: data.tip,
        tendered,
        change,
        reference: data.reference,
        ...(data.card ? { card: data.card } : {}),
        staffId: actor.id,
        shiftId: shift?.id ?? null,
        createdAt: iso,
      });
      order.paidTotal += data.amount;
      order.tipTotal += data.tip;
      order.balanceDue = order.totals.total - order.paidTotal;
      order.updatedAt = iso;

      if (completes) {
        const paidDate = businessDate(now, settings.timezone);
        // Gapless per business day: the number is only drawn once the order is fully paid.
        const seq = await this.repo.nextCounter(`invoice:${paidDate}`);
        order.status = 'paid';
        order.paidAt = iso;
        order.paidDate = paidDate;
        order.invoiceNumber = `${settings.invoicePrefix}-${paidDate.replace(/-/g, '')}-${pad(seq, 4)}`;
        await deductForOrder(this.repo, order, actor, iso);

        if (customer) {
          const earned = settings.loyaltyEnabled
            ? order.lines.filter((l) => l.loyaltyStamp).reduce((t, l) => t + l.quantity, 0)
            : 0;
          const spent = order.loyalty.redeemed ? settings.loyaltyStampsForReward : 0;
          order.loyalty.earned = earned;
          await this.repo.customers.put({
            ...customer,
            stamps: Math.max(0, customer.stamps - spent) + earned,
            lifetimeStamps: customer.lifetimeStamps + earned,
            visits: customer.visits + 1,
            spend: customer.spend + order.totals.total,
            updatedAt: iso,
          });
        }
      }

      if (shift) {
        if (data.method === 'cash') {
          shift.cashSales += data.amount;
          shift.cashTips += data.tip;
        } else {
          shift.cardSales += data.amount;
        }
        shift.paymentCount += 1;
        await this.repo.shifts.put(shift);
      }
      await this.repo.orders.put(order);
      return order;
    });
  }

  async setFulfillment(id: string, fulfillment: Fulfillment): Promise<Order> {
    this.require('fulfill');
    const { fulfillment: next } = parse(FulfillmentSchema, { fulfillment });
    return this.repo.transaction(async () => {
      const order = await this.mustLoadOrder(id);
      if (order.status !== 'open' && order.status !== 'paid') {
        throw new PosError('CONFLICT', `Cannot update a ${order.status} order`);
      }
      const iso = this.clock().toISOString();
      order.fulfillment = next;
      order.readyAt = next === 'ready' || next === 'completed' ? (order.readyAt ?? iso) : null;
      order.completedAt = next === 'completed' ? iso : null;
      order.updatedAt = iso;
      await this.repo.orders.put(order);
      return order;
    });
  }

  async voidOrder(id: string, reason: string): Promise<Order> {
    this.require('void');
    const data = parse(ReasonSchema, { reason });
    return this.repo.transaction(async () => {
      const order = await this.mustLoadOrder(id);
      if (order.status !== 'open')
        throw new PosError('CONFLICT', 'Only unpaid orders can be voided; refund instead');
      if (order.payments.length > 0)
        throw new PosError('CONFLICT', 'Order has payments; refund it instead');
      order.status = 'void';
      order.voidReason = data.reason;
      order.updatedAt = this.clock().toISOString();
      await this.repo.orders.put(order);
      return order;
    });
  }

  /**
   * Refunds part or all of an order and issues a credit (adjustment) note for it. A plain reason
   * string refunds everything that is left.
   */
  async refundOrder(id: string, input: string | RefundInput): Promise<Order> {
    const actor = this.require('refund');
    const data = parse(RefundInputSchema, typeof input === 'string' ? { reason: input } : input);

    return this.repo.transaction(async () => {
      const order = await this.mustLoadOrder(id);
      const partiallyPaid = order.status === 'open' && order.payments.length > 0;
      if (order.payments.length === 0 || (order.status !== 'paid' && !partiallyPaid)) {
        throw new PosError('CONFLICT', 'Nothing to refund on this order');
      }

      const settings = await this.loadSettings();
      const now = this.clock();
      const iso = now.toISOString();
      const date = businessDate(now, settings.timezone);
      const shift = await this.findOpenShift();

      let plan;
      let tip: number;
      let final: boolean;
      if (partiallyPaid) {
        // Cancelling an order that was only partly paid returns exactly what was taken.
        const share = order.totals.total > 0 ? order.paidTotal / order.totals.total : 0;
        plan = { lines: [], amount: order.paidTotal, tax: Math.round(order.totals.tax * share) };
        tip = order.tipTotal;
        final = true;
      } else {
        const p = planRefund(order, data.lines);
        plan = p;
        final = p.final;
        tip = final ? order.tipTotal - order.refunds.reduce((t, r) => t + r.tip, 0) : 0;
      }

      const hasCard = order.payments.some((p) => p.method === 'card');
      const method = data.method ?? (hasCard ? 'card' : 'cash');
      const cashAmount = method === 'cash' ? plan.amount + tip : 0;
      const seq = await this.repo.nextCounter(`credit:${date}`);
      const creditNoteNumber = `CN-${date.replace(/-/g, '')}-${pad(seq, 4)}`;

      let restocked = false;
      if (data.restock && !partiallyPaid && order.stockApplied) {
        await restockRefund(this.repo, order, plan.lines, actor, iso);
        restocked = true;
      }

      order.refunds.push({
        id: newId('ref'),
        at: iso,
        byStaffId: actor.id,
        reason: data.reason,
        amount: plan.amount,
        tax: plan.tax,
        tip,
        method,
        cashAmount,
        shiftId: shift?.id ?? null,
        lines: plan.lines,
        creditNoteNumber,
        restocked,
      });
      order.refundedTotal += plan.amount + tip;
      if (!order.refundDates.includes(date)) order.refundDates.push(date);
      order.updatedAt = iso;

      if (final) {
        order.status = 'refunded';
        if (order.customerId && !partiallyPaid) await this.reverseLoyalty(order, settings, iso);
      }
      if (shift && cashAmount > 0) {
        shift.cashRefunds += cashAmount;
        await this.repo.shifts.put(shift);
      }
      await this.repo.orders.put(order);
      return order;
    });
  }

  /** A fully refunded order gives back the stamps it earned and any reward it used. */
  private async reverseLoyalty(order: Order, settings: Settings, iso: string) {
    const customer = order.customerId ? await this.repo.customers.get(order.customerId) : undefined;
    if (!customer) return;
    const returned = order.loyalty.redeemed ? settings.loyaltyStampsForReward : 0;
    await this.repo.customers.put({
      ...customer,
      stamps: Math.max(0, customer.stamps - order.loyalty.earned) + returned,
      lifetimeStamps: Math.max(0, customer.lifetimeStamps - order.loyalty.earned),
      spend: Math.max(0, customer.spend - order.totals.total),
      updatedAt: iso,
    });
  }

  async getInvoice(id: string) {
    const order = await this.getOrder(id);
    return buildInvoice(order, await this.loadSettings());
  }

  async getCreditNote(id: string, refundId: string) {
    const order = await this.getOrder(id);
    const refund = order.refunds.find((r) => r.id === refundId);
    if (!refund) throw new PosError('NOT_FOUND', 'Refund not found');
    return buildCreditNote(order, refund, await this.loadSettings());
  }

  async getCompliance(id: string, refundId?: string) {
    const doc = refundId ? await this.getCreditNote(id, refundId) : await this.getInvoice(id);
    return checkCompliance(doc);
  }

  // ---------- customers & loyalty ----------

  async listCustomers(search = ''): Promise<Customer[]> {
    this.require('sale');
    const q = search.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    const all = await this.repo.customers.all();
    return all
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.businessName.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          (digits.length >= 3 && c.phone.replace(/\D/g, '').includes(digits)),
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 100);
  }

  async upsertCustomer(input: CustomerInput): Promise<Customer> {
    this.require('sale');
    const data = parse(CustomerInputSchema, input);
    return this.repo.transaction(async () => {
      const all = await this.repo.customers.all();
      const existing = data.id ? all.find((c) => c.id === data.id) : undefined;
      if (data.id && !existing) throw new PosError('NOT_FOUND', 'Customer not found');
      const phone = data.phone.replace(/\D/g, '');
      if (phone && all.some((c) => c.id !== existing?.id && c.phone.replace(/\D/g, '') === phone)) {
        throw new PosError('CONFLICT', 'A customer with that phone number already exists', 'phone');
      }
      const iso = this.clock().toISOString();
      const customer: Customer = {
        stamps: 0,
        lifetimeStamps: 0,
        visits: 0,
        spend: 0,
        createdAt: iso,
        ...existing,
        id: existing?.id ?? newId('cus'),
        name: data.name,
        phone: data.phone,
        email: data.email,
        businessName: data.businessName,
        taxId: data.taxId,
        address: data.address,
        notes: data.notes,
        updatedAt: iso,
      };
      await this.repo.customers.put(customer);
      return customer;
    });
  }

  // ---------- inventory ----------

  async getInventory(): Promise<InventoryView> {
    this.actor();
    return buildInventory(this.repo);
  }

  async adjustStock(input: StockAdjustInput): Promise<StockMovement> {
    const actor = this.require('inventory.manage');
    const data = parse(StockAdjustSchema, input);
    return this.repo.transaction(() =>
      adjustStock(this.repo, data, actor, this.clock().toISOString()),
    );
  }

  // ---------- customer-facing display ----------

  /** Deliberately unauthenticated: first names and order numbers only, for the pickup screen. */
  async getPickupBoard(): Promise<PickupBoard> {
    const rows = await this.repo.orders.query({
      statuses: ['open', 'paid'],
      fulfillments: ['preparing', 'ready'],
      limit: 60,
    });
    const entry = (o: Order) => ({
      number: o.number,
      name: (o.customerName.trim().split(/\s+/)[0] ?? '').slice(0, 16),
    });
    const sorted = [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return {
      preparing: sorted.filter((o) => o.fulfillment === 'preparing').map(entry),
      ready: sorted.filter((o) => o.fulfillment === 'ready').map(entry),
      updatedAt: this.clock().toISOString(),
    };
  }

  // ---------- shifts ----------

  private async findOpenShift(): Promise<Shift | undefined> {
    return (await this.repo.shifts.all()).find((s) => s.closedAt === null);
  }

  async getCurrentShift(): Promise<Shift | null> {
    this.actor();
    return (await this.findOpenShift()) ?? null;
  }

  async openShift(openingFloat: number): Promise<Shift> {
    const actor = this.require('shift.manage');
    const data = parse(OpenShiftSchema, { openingFloat });
    return this.repo.transaction(async () => {
      if (await this.findOpenShift()) throw new PosError('CONFLICT', 'A shift is already open');
      const iso = this.clock().toISOString();
      const shift: Shift = {
        id: newId('shift'),
        openedBy: actor.id,
        openedByName: actor.name,
        openedAt: iso,
        openingFloat: data.openingFloat,
        cashSales: 0,
        cashTips: 0,
        cashRefunds: 0,
        cardSales: 0,
        paymentCount: 0,
        closedAt: null,
        closedBy: null,
        countedCash: null,
        expectedCash: null,
        variance: null,
        note: '',
        createdAt: iso,
      };
      await this.repo.shifts.put(shift);
      return shift;
    });
  }

  async closeShift(countedCash: number, note = ''): Promise<Shift> {
    const actor = this.require('shift.manage');
    const data = parse(CloseShiftSchema, { countedCash, note });
    return this.repo.transaction(async () => {
      const shift = await this.findOpenShift();
      if (!shift) throw new PosError('CONFLICT', 'No shift is open');
      const expected = expectedCash(shift);
      shift.closedAt = this.clock().toISOString();
      shift.closedBy = actor.id;
      shift.countedCash = data.countedCash;
      shift.expectedCash = expected;
      shift.variance = data.countedCash - expected;
      shift.note = data.note;
      await this.repo.shifts.put(shift);
      return shift;
    });
  }

  async listShifts(limit = 30): Promise<Shift[]> {
    this.require('shift.manage');
    return (await this.repo.shifts.all())
      .sort((a, b) => b.openedAt.localeCompare(a.openedAt))
      .slice(0, limit);
  }

  // ---------- reports ----------

  private async reportDay(date?: string): Promise<{ day: string; settings: Settings }> {
    const settings = await this.loadSettings();
    const day = date ?? businessDate(this.clock(), settings.timezone);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      throw new PosError('VALIDATION_ERROR', 'Date must be YYYY-MM-DD', 'date');
    }
    return { day, settings };
  }

  async getDailyReport(date?: string) {
    this.require('reports.view');
    const { day, settings } = await this.reportDay(date);
    const [paid, refunded] = await Promise.all([
      this.repo.orders.query({ paidDate: day, statuses: ['paid', 'refunded'] }),
      this.repo.orders.query({ refundDate: day }),
    ]);
    return buildDailyReport(
      day,
      paid.map(normalizeOrder),
      settings.timezone,
      refunded.map(normalizeOrder),
    );
  }

  async getZReport(date?: string) {
    this.require('reports.view');
    const { day, settings } = await this.reportDay(date);
    const [paid, refunded, voided, shifts] = await Promise.all([
      this.repo.orders.query({ paidDate: day, statuses: ['paid', 'refunded'] }),
      this.repo.orders.query({ refundDate: day }),
      this.repo.orders.query({ businessDate: day, statuses: ['void'] }),
      this.repo.shifts.all(),
    ]);
    return buildZReport({
      date: day,
      paidOrders: paid.map(normalizeOrder),
      refundOrders: refunded.map(normalizeOrder),
      voidOrders: voided.map(normalizeOrder),
      shifts,
      settings,
      now: this.clock(),
    });
  }
}
