import type { ZodType } from 'zod';
import type { OrderFilter, PosApi } from './api';
import { PosError } from './errors';
import { defaultPinHasher, timingSafeEqualStr, type PinHasher } from './hash';
import { newId } from './ids';
import { buildInvoice } from './invoice';
import { CASHIER_MAX_DISCOUNT_PERCENT, can, type Permission } from './permissions';
import { buildOrderLine, computeTotals } from './pricing';
import { buildDailyReport } from './report';
import type { Repository } from './repository';
import {
  CategoryInputSchema,
  CloseShiftSchema,
  FulfillmentSchema,
  ItemInputSchema,
  LoginSchema,
  ModifierGroupInputSchema,
  OpenShiftSchema,
  OrderInputSchema,
  PaymentInputSchema,
  ReasonSchema,
  SettingsPatchSchema,
  SettingsSchema,
  StaffInputSchema,
  type CategoryInput,
  type ItemInput,
  type ModifierGroupInput,
  type OrderInput,
  type PaymentInput,
  type SettingsPatch,
  type StaffInput,
} from './schemas';
import { DEMO_STAFF, createSeedData, defaultSettings } from './seed';
import { businessDate } from './time';
import {
  expectedCash,
  type Catalog,
  type Category,
  type Fulfillment,
  type MenuItem,
  type ModifierGroup,
  type Order,
  type PublicStaff,
  type Role,
  type Session,
  type Settings,
  type Shift,
  type Staff,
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
    await this.repo.setSettings(data.settings);
    for (const c of data.categories) await this.repo.categories.put(c);
    for (const g of data.modifierGroups) await this.repo.modifierGroups.put(g);
    for (const i of data.items) await this.repo.items.put(i);
    for (const s of options.staff ?? DEMO_STAFF) {
      await this.repo.staff.put(await this.newStaff(s.name, s.role, s.pin));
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
      items: items.sort(byOrder),
      modifierGroups: modifierGroups.sort(byOrder),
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
      const existing = data.id ? await this.repo.items.get(data.id) : undefined;
      if (data.id && !existing) throw new PosError('NOT_FOUND', 'Item not found');
      const item: MenuItem = {
        ...data,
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
      const item = await this.repo.items.get(id);
      if (!item) throw new PosError('NOT_FOUND', 'Item not found');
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
      const group: ModifierGroup = {
        ...data,
        id: existing?.id ?? newId('grp'),
        sortOrder:
          data.sortOrder ??
          existing?.sortOrder ??
          (await this.nextSort(this.repo.modifierGroups.all())),
        modifiers: data.modifiers.map((m) => ({ ...m, id: m.id ?? newId('mod') })),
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

  // ---------- settings & staff ----------

  async getSettings(): Promise<Settings> {
    this.actor();
    return (await this.repo.getSettings()) ?? defaultSettings(this.defaultTimezone);
  }

  async updateSettings(patch: SettingsPatch): Promise<Settings> {
    this.require('settings.edit');
    const partial = parse(SettingsPatchSchema, patch);
    return this.repo.transaction(async () => {
      const current = (await this.repo.getSettings()) ?? defaultSettings(this.defaultTimezone);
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
    return (await this.repo.getSettings()) ?? defaultSettings(this.defaultTimezone);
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
      const [items, categories, modifierGroups, settings] = await Promise.all([
        this.repo.items.all(),
        this.repo.categories.all(),
        this.repo.modifierGroups.all(),
        this.loadSettings(),
      ]);
      const catalog: Catalog = { items, categories, modifierGroups };
      const lines = data.lines.map((l) => buildOrderLine(l, catalog));
      const totals = computeTotals(lines, discount, settings);
      const now = this.clock().toISOString();

      let base: Order | undefined;
      if (data.id) {
        base = await this.repo.orders.get(data.id);
        if (!base) throw new PosError('NOT_FOUND', 'Order not found');
        if (base.status !== 'open')
          throw new PosError('CONFLICT', 'Only open orders can be edited');
        if (base.payments.length > 0) {
          throw new PosError('CONFLICT', 'Order has payments; refund them before editing');
        }
      }

      const date = base?.businessDate ?? businessDate(now, settings.timezone);
      const order: Order = {
        id: base?.id ?? newId('ord'),
        number: base?.number ?? (await this.repo.nextCounter(`order:${date}`)),
        businessDate: date,
        invoiceNumber: null,
        type: data.type,
        status: 'open',
        fulfillment: base?.fulfillment ?? 'queued',
        customerName: data.customerName,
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
        refund: null,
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
    const order = await this.repo.orders.get(id);
    if (!order) throw new PosError('NOT_FOUND', 'Order not found');
    return order;
  }

  async listOrders(filter: OrderFilter = {}): Promise<Order[]> {
    this.actor();
    return this.repo.orders.query({ ...filter, limit: Math.min(filter.limit ?? 200, 500) });
  }

  async payOrder(id: string, payment: PaymentInput): Promise<Order> {
    const actor = this.require('sale');
    const data = parse(PaymentInputSchema, payment);

    return this.repo.transaction(async () => {
      const order = await this.repo.orders.get(id);
      if (!order) throw new PosError('NOT_FOUND', 'Order not found');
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
      order.payments.push({
        id: newId('pay'),
        method: data.method,
        amount: data.amount,
        tip: data.tip,
        tendered,
        change,
        reference: data.reference,
        staffId: actor.id,
        shiftId: shift?.id ?? null,
        createdAt: iso,
      });
      order.paidTotal += data.amount;
      order.tipTotal += data.tip;
      order.balanceDue = order.totals.total - order.paidTotal;
      order.updatedAt = iso;

      if (order.balanceDue === 0) {
        order.status = 'paid';
        order.paidAt = iso;
        order.paidDate = businessDate(now, settings.timezone);
        order.invoiceNumber = `${settings.invoicePrefix}-${order.businessDate.replace(/-/g, '')}-${pad(order.number, 4)}`;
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
      const order = await this.repo.orders.get(id);
      if (!order) throw new PosError('NOT_FOUND', 'Order not found');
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
      const order = await this.repo.orders.get(id);
      if (!order) throw new PosError('NOT_FOUND', 'Order not found');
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

  async refundOrder(id: string, reason: string): Promise<Order> {
    const actor = this.require('refund');
    const data = parse(ReasonSchema, { reason });
    return this.repo.transaction(async () => {
      const order = await this.repo.orders.get(id);
      if (!order) throw new PosError('NOT_FOUND', 'Order not found');
      if (order.payments.length === 0 || (order.status !== 'paid' && order.status !== 'open')) {
        throw new PosError('CONFLICT', 'Nothing to refund on this order');
      }
      const shift = await this.findOpenShift();
      const cashAmount = order.payments
        .filter((p) => p.method === 'cash')
        .reduce((s, p) => s + p.amount + p.tip, 0);
      const iso = this.clock().toISOString();
      order.refund = {
        at: iso,
        byStaffId: actor.id,
        reason: data.reason,
        amount: order.paidTotal + order.tipTotal,
        cashAmount,
        shiftId: shift?.id ?? null,
      };
      order.status = 'refunded';
      order.updatedAt = iso;
      if (shift) {
        shift.cashRefunds += cashAmount;
        await this.repo.shifts.put(shift);
      }
      await this.repo.orders.put(order);
      return order;
    });
  }

  async getInvoice(id: string) {
    const order = await this.getOrder(id);
    return buildInvoice(order, await this.loadSettings());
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

  async getDailyReport(date?: string) {
    this.require('reports.view');
    const settings = await this.loadSettings();
    const day = date ?? businessDate(this.clock(), settings.timezone);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      throw new PosError('VALIDATION_ERROR', 'Date must be YYYY-MM-DD', 'date');
    }
    const orders = await this.repo.orders.query({ paidDate: day, statuses: ['paid', 'refunded'] });
    return buildDailyReport(day, orders, settings.timezone);
  }
}
