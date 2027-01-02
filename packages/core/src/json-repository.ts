import {
  createMutex,
  matchesOrderQuery,
  type Collection,
  type OrderCollection,
  type OrderQuery,
  type Repository,
} from './repository';
import type {
  Ingredient,
  Category,
  Customer,
  MenuItem,
  ModifierGroup,
  Order,
  Settings,
  Shift,
  Staff,
  StockMovement,
} from './types';

/** Minimal async string store: AsyncStorage, localStorage, a file, or a Map. */
export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export class MemoryStore implements KeyValueStore {
  private map = new Map<string, string>();
  async getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  async setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  async removeItem(key: string) {
    this.map.delete(key);
  }
}

class JsonCollection<T extends { id: string }> implements Collection<T> {
  protected cache: Map<string, T> | null = null;
  private writing: Promise<void> = Promise.resolve();

  constructor(
    protected store: KeyValueStore,
    private key: string,
  ) {}

  protected async load(): Promise<Map<string, T>> {
    if (!this.cache) {
      const raw = await this.store.getItem(this.key);
      let parsed: T[];
      try {
        parsed = raw ? (JSON.parse(raw) as T[]) : [];
      } catch {
        parsed = []; // Corrupt blob: start clean instead of bricking the app.
      }
      // A write may have finished while this was reading; its result is newer.
      this.cache ??= new Map(parsed.map((v) => [v.id, v]));
    }
    return this.cache;
  }

  /** Stores the change first and keeps it only if that worked, so a failed write leaves no trace. */
  private change(apply: (next: Map<string, T>) => void): Promise<void> {
    return this.queue(async () => {
      const next = new Map(await this.load());
      apply(next);
      await this.store.setItem(this.key, JSON.stringify([...next.values()]));
      this.cache = next;
    });
  }

  private queue(job: () => Promise<void>): Promise<void> {
    const write = this.writing.then(job);
    // The caller hears about a failed write; the queue moves on so later writes still happen.
    this.writing = write.catch(() => undefined);
    return write;
  }

  async all() {
    return [...(await this.load()).values()].map((v) => structuredCloneJson(v));
  }
  async get(id: string) {
    const v = (await this.load()).get(id);
    return v ? structuredCloneJson(v) : undefined;
  }
  async put(value: T) {
    const copy = structuredCloneJson(value);
    await this.change((next) => next.set(copy.id, copy));
  }
  async remove(id: string) {
    await this.change((next) => next.delete(id));
  }
  async clear() {
    // Removing, unlike writing an empty list, also works when the device store is full.
    await this.queue(async () => {
      await this.store.removeItem(this.key);
      this.cache = new Map();
    });
  }
}

class JsonOrderCollection extends JsonCollection<Order> implements OrderCollection {
  async query(q: OrderQuery) {
    const all = [...(await this.load()).values()]
      .filter((o) => matchesOrderQuery(o, q))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return all.slice(0, q.limit ?? all.length).map((o) => structuredCloneJson(o));
  }
}

function structuredCloneJson<V>(value: V): V {
  return JSON.parse(JSON.stringify(value)) as V;
}

/** Repository persisted through any KeyValueStore. Used by the mobile/web app and tests. */
export class JsonStoreRepository implements Repository {
  categories;
  items;
  modifierGroups;
  orders;
  staff;
  shifts;
  customers;
  stockMovements;
  ingredients;
  private run = createMutex();
  private counters: Record<string, number> | null = null;
  private all: { clear(): Promise<void> }[];

  constructor(
    private store: KeyValueStore,
    private prefix = 'mockpos',
  ) {
    const k = (name: string) => `${prefix}:${name}`;
    this.categories = new JsonCollection<Category>(store, k('categories'));
    this.items = new JsonCollection<MenuItem>(store, k('items'));
    this.modifierGroups = new JsonCollection<ModifierGroup>(store, k('modifierGroups'));
    this.orders = new JsonOrderCollection(store, k('orders'));
    this.staff = new JsonCollection<Staff>(store, k('staff'));
    this.shifts = new JsonCollection<Shift>(store, k('shifts'));
    this.customers = new JsonCollection<Customer>(store, k('customers'));
    this.stockMovements = new JsonCollection<StockMovement>(store, k('stockMovements'));
    this.ingredients = new JsonCollection<Ingredient>(store, k('ingredients'));
    this.all = [
      this.categories,
      this.items,
      this.modifierGroups,
      this.orders,
      this.staff,
      this.shifts,
      this.customers,
      this.stockMovements,
      this.ingredients,
    ];
  }

  async getSettings() {
    const raw = await this.store.getItem(`${this.prefix}:settings`);
    return raw ? (JSON.parse(raw) as Settings) : undefined;
  }

  async setSettings(settings: Settings) {
    await this.store.setItem(`${this.prefix}:settings`, JSON.stringify(settings));
  }

  async nextCounter(name: string) {
    if (!this.counters) {
      const raw = await this.store.getItem(`${this.prefix}:counters`);
      this.counters = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    }
    const next = (this.counters[name] ?? 0) + 1;
    this.counters[name] = next;
    await this.store.setItem(`${this.prefix}:counters`, JSON.stringify(this.counters));
    return next;
  }

  transaction<T>(fn: () => Promise<T>) {
    return this.run(fn);
  }

  async clear() {
    await Promise.all(this.all.map((c) => c.clear()));
    await this.store.removeItem(`${this.prefix}:settings`);
    await this.store.removeItem(`${this.prefix}:counters`);
    this.counters = {};
  }
}

export class MemoryRepository extends JsonStoreRepository {
  constructor() {
    super(new MemoryStore());
  }
}
