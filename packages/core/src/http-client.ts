import type { ChangeHandlers, OrderFilter, PosApi, PrintJob, PrinterJob, PrintResult } from './api';
import { PosError, type PosErrorCode } from './errors';
import { newId } from './ids';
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
  PublicStaff,
  Session,
  Settings,
  Shift,
  StockMovement,
  ZReport,
} from './types';

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

interface Envelope<T> {
  success: boolean;
  data: T | null;
  errors: { code: PosErrorCode; field?: string; message: string }[] | null;
}

export interface HttpPosApiOptions {
  baseUrl: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  /** Called when the server rejects the token (expired session). */
  onUnauthorized?: () => void;
}

const V1 = '/api/v1';

interface RequestOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** PosApi implementation that talks to the MockPOS server over HTTPS/JSON. */
export class HttpPosApi implements PosApi {
  private session: Session | null = null;
  private baseUrl: string;
  private fetchImpl: FetchLike;
  private timeoutMs: number;
  private onUnauthorized?: () => void;

  constructor(opts: HttpPosApiOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, '');
    this.fetchImpl = opts.fetchImpl ?? ((url, init) => fetch(url, init));
    this.timeoutMs = opts.timeoutMs ?? 10_000;
    this.onUnauthorized = opts.onUnauthorized;
  }

  /**
   * Mutating calls carry an Idempotency-Key and are retried on network failures, so a flaky
   * connection can never create a duplicate order or payment.
   */
  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    opts: RequestOptions = {},
  ): Promise<T> {
    const mutating = method !== 'GET' && path !== '/auth/login';
    const key = mutating ? newId('idem') : undefined;
    const maxRetries = mutating ? 2 : 0;
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.send<T>(method, path, body, key, opts);
      } catch (err) {
        const retryable = err instanceof PosError && err.code === 'NETWORK_ERROR';
        if (!retryable || attempt >= maxRetries || opts.signal?.aborted) throw err;
        await sleep(400 * 3 ** attempt);
      }
    }
  }

  private async send<T>(
    method: string,
    path: string,
    body: unknown,
    idempotencyKey: string | undefined,
    opts: RequestOptions,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? this.timeoutMs);
    const onAbort = () => controller.abort();
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${V1}${path}`, {
        method,
        signal: controller.signal,
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          Accept: 'application/json',
          ...(this.session?.token ? { Authorization: `Bearer ${this.session.token}` } : {}),
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new PosError('NETWORK_ERROR', `Cannot reach the server at ${this.baseUrl}`);
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onAbort);
    }

    let envelope: Envelope<T>;
    try {
      envelope = (await res.json()) as Envelope<T>;
    } catch {
      throw new PosError('INTERNAL_ERROR', `Unexpected server response (${res.status})`);
    }
    if (!res.ok || !envelope.success) {
      const first = envelope.errors?.[0];
      if (res.status === 401 && this.session && path !== '/auth/login') {
        this.session = null;
        this.onUnauthorized?.();
      }
      throw new PosError(
        first?.code ?? 'INTERNAL_ERROR',
        first?.message ?? `Request failed (${res.status})`,
        first?.field,
      );
    }
    return envelope.data as T;
  }

  /** Unauthenticated health probe, used by the connection settings screen. */
  async health(): Promise<{ status: string; version: string; environment: string }> {
    return this.request('GET', '/health');
  }

  async login(pin: string): Promise<Session> {
    const result = await this.request<Session>('POST', '/auth/login', { pin });
    this.session = result;
    return result;
  }
  async logout() {
    this.session = null;
  }

  /**
   * Long-polls the server's change feed. `onChange` fires when anything changed (including after
   * a reconnect, since changes may have been missed). Returns a function that stops watching.
   */
  watchChanges(handlers: ChangeHandlers): () => void {
    const stop = new AbortController();
    let seq: number | null = null;
    let online = true;
    let backoff = 1000;

    const loop = async () => {
      while (!stop.signal.aborted) {
        try {
          const path = seq === null ? '/changes' : `/changes?since=${seq}&wait=25`;
          const res = await this.request<{ seq: number }>('GET', path, undefined, {
            timeoutMs: 35_000,
            signal: stop.signal,
          });
          if (stop.signal.aborted) return;
          const recovered = !online;
          online = true;
          backoff = 1000;
          handlers.onStatus?.(true);
          if (recovered || (seq !== null && res.seq !== seq)) handlers.onChange();
          seq = res.seq;
        } catch (err) {
          if (stop.signal.aborted) return;
          if (err instanceof PosError && err.code === 'UNAUTHORIZED') return;
          if (online) handlers.onStatus?.(false);
          online = false;
          await sleep(backoff);
          backoff = Math.min(backoff * 2, 15_000);
        }
      }
    };
    void loop();
    return () => stop.abort();
  }
  getSession() {
    return this.session;
  }

  getCatalog() {
    return this.request<Catalog>('GET', '/catalog');
  }
  upsertCategory(input: CategoryInput) {
    return input.id
      ? this.request<Category>('PUT', `/categories/${input.id}`, input)
      : this.request<Category>('POST', '/categories', input);
  }
  async deleteCategory(id: string) {
    await this.request('DELETE', `/categories/${id}`);
  }
  upsertItem(input: ItemInput) {
    return input.id
      ? this.request<MenuItem>('PUT', `/items/${input.id}`, input)
      : this.request<MenuItem>('POST', '/items', input);
  }
  setItemAvailability(id: string, available: boolean) {
    return this.request<MenuItem>('PATCH', `/items/${id}/availability`, { available });
  }
  async deleteItem(id: string) {
    await this.request('DELETE', `/items/${id}`);
  }
  upsertModifierGroup(input: ModifierGroupInput) {
    return input.id
      ? this.request<ModifierGroup>('PUT', `/modifier-groups/${input.id}`, input)
      : this.request<ModifierGroup>('POST', '/modifier-groups', input);
  }
  async deleteModifierGroup(id: string) {
    await this.request('DELETE', `/modifier-groups/${id}`);
  }

  getSettings() {
    return this.request<Settings>('GET', '/settings');
  }
  updateSettings(patch: SettingsPatch) {
    return this.request<Settings>('PATCH', '/settings', patch);
  }
  listStaff() {
    return this.request<PublicStaff[]>('GET', '/staff');
  }
  upsertStaff(input: StaffInput) {
    return input.id
      ? this.request<PublicStaff>('PUT', `/staff/${input.id}`, input)
      : this.request<PublicStaff>('POST', '/staff', input);
  }

  saveOrder(input: OrderInput) {
    return input.id
      ? this.request<Order>('PUT', `/orders/${input.id}`, input)
      : this.request<Order>('POST', '/orders', input);
  }
  getOrder(id: string) {
    return this.request<Order>('GET', `/orders/${id}`);
  }
  listOrders(filter: OrderFilter = {}) {
    const q = new URLSearchParams();
    if (filter.businessDate) q.set('businessDate', filter.businessDate);
    if (filter.statuses?.length) q.set('status', filter.statuses.join(','));
    if (filter.fulfillments?.length) q.set('fulfillment', filter.fulfillments.join(','));
    if (filter.limit) q.set('limit', String(filter.limit));
    const qs = q.toString();
    return this.request<Order[]>('GET', `/orders${qs ? `?${qs}` : ''}`);
  }
  payOrder(id: string, payment: PaymentInput) {
    return this.request<Order>('POST', `/orders/${id}/payments`, payment);
  }
  setFulfillment(id: string, fulfillment: Fulfillment) {
    return this.request<Order>('PATCH', `/orders/${id}/fulfillment`, { fulfillment });
  }
  voidOrder(id: string, reason: string) {
    return this.request<Order>('POST', `/orders/${id}/void`, { reason });
  }
  refundOrder(id: string, input: string | RefundInput) {
    const body = typeof input === 'string' ? { reason: input } : input;
    return this.request<Order>('POST', `/orders/${id}/refund`, body);
  }
  getInvoice(id: string) {
    return this.request<Invoice>('GET', `/orders/${id}/invoice`);
  }
  getCreditNote(id: string, refundId: string) {
    return this.request<Invoice>('GET', `/orders/${id}/refunds/${refundId}/credit-note`);
  }
  getCompliance(id: string, refundId?: string) {
    const q = refundId ? `?refundId=${encodeURIComponent(refundId)}` : '';
    return this.request<ComplianceReport>('GET', `/orders/${id}/compliance${q}`);
  }

  listCustomers(search = '') {
    const q = search ? `?search=${encodeURIComponent(search)}` : '';
    return this.request<Customer[]>('GET', `/customers${q}`);
  }
  upsertCustomer(input: CustomerInput) {
    return input.id
      ? this.request<Customer>('PUT', `/customers/${input.id}`, input)
      : this.request<Customer>('POST', '/customers', input);
  }

  getIngredients() {
    return this.request<Ingredient[]>('GET', '/ingredients');
  }
  upsertIngredient(input: IngredientInput) {
    return input.id
      ? this.request<Ingredient>('PUT', `/ingredients/${input.id}`, input)
      : this.request<Ingredient>('POST', '/ingredients', input);
  }
  async deleteIngredient(id: string) {
    await this.request('DELETE', `/ingredients/${id}`);
  }
  getInventory() {
    return this.request<InventoryView>('GET', '/inventory');
  }
  adjustStock(input: StockAdjustInput) {
    return this.request<StockMovement>('POST', '/inventory/adjustments', input);
  }

  getPickupBoard() {
    return this.request<PickupBoard>('GET', '/pickup-board');
  }

  getCurrentShift() {
    return this.request<Shift | null>('GET', '/shifts/current');
  }
  openShift(openingFloat: number) {
    return this.request<Shift>('POST', '/shifts/open', { openingFloat });
  }
  closeShift(countedCash: number, note = '') {
    return this.request<Shift>('POST', '/shifts/close', { countedCash, note });
  }
  listShifts(limit = 30) {
    return this.request<Shift[]>('GET', `/shifts?limit=${limit}`);
  }

  getDailyReport(date?: string) {
    return this.request<DailyReport>('GET', `/reports/daily${date ? `?date=${date}` : ''}`);
  }
  getZReport(date?: string) {
    return this.request<ZReport>('GET', `/reports/z${date ? `?date=${date}` : ''}`);
  }

  printDocument(job: PrintJob) {
    return this.request<PrintResult>('POST', '/print', job);
  }
  listPrinterJobs() {
    return this.request<PrinterJob[]>('GET', '/printer/jobs');
  }
}
