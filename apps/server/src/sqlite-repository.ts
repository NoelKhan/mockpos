import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import {
  createMutex,
  type Category,
  type Collection,
  type Customer,
  type Ingredient,
  type MenuItem,
  type ModifierGroup,
  type Order,
  type OrderCollection,
  type OrderQuery,
  type Repository,
  type Settings,
  type Shift,
  type Staff,
  type StockMovement,
} from '@mockpos/core';

type Row = { json: string };

/** Document-style table: each record is stored as JSON, with optional indexed columns. */
class SqliteCollection<T extends { id: string }> implements Collection<T> {
  constructor(
    protected db: DatabaseSync,
    protected table: string,
  ) {}

  async all() {
    const rows = this.db.prepare(`SELECT json FROM ${this.table}`).all() as Row[];
    return rows.map((r) => JSON.parse(r.json) as T);
  }

  async get(id: string) {
    const row = this.db.prepare(`SELECT json FROM ${this.table} WHERE id = ?`).get(id) as
      Row | undefined;
    return row ? (JSON.parse(row.json) as T) : undefined;
  }

  async put(value: T) {
    this.db
      .prepare(
        `INSERT INTO ${this.table} (id, json) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json`,
      )
      .run(value.id, JSON.stringify(value));
  }

  async remove(id: string) {
    this.db.prepare(`DELETE FROM ${this.table} WHERE id = ?`).run(id);
  }
}

class SqliteOrderCollection extends SqliteCollection<Order> implements OrderCollection {
  override async put(o: Order) {
    this.db
      .prepare(
        `INSERT INTO orders (id, business_date, paid_date, status, fulfillment, created_at, refund_dates, json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET business_date = excluded.business_date, paid_date = excluded.paid_date,
           status = excluded.status, fulfillment = excluded.fulfillment, refund_dates = excluded.refund_dates,
           json = excluded.json`,
      )
      .run(
        o.id,
        o.businessDate,
        o.paidDate,
        o.status,
        o.fulfillment,
        o.createdAt,
        // Pipe-delimited so a date can be matched with LIKE '%|2026-10-09|%'.
        o.refundDates?.length ? `|${o.refundDates.join('|')}|` : '',
        JSON.stringify(o),
      );
  }

  async query(q: OrderQuery) {
    const where: string[] = [];
    const params: SQLInputValue[] = [];
    if (q.businessDate) {
      where.push('business_date = ?');
      params.push(q.businessDate);
    }
    if (q.paidDate) {
      where.push('paid_date = ?');
      params.push(q.paidDate);
    }
    if (q.refundDate) {
      where.push('refund_dates LIKE ?');
      params.push(`%|${q.refundDate.replace(/[^0-9-]/g, '')}|%`);
    }
    if (q.statuses?.length) {
      where.push(`status IN (${q.statuses.map(() => '?').join(',')})`);
      params.push(...q.statuses);
    }
    if (q.fulfillments?.length) {
      where.push(`fulfillment IN (${q.fulfillments.map(() => '?').join(',')})`);
      params.push(...q.fulfillments);
    }
    const sql = `SELECT json FROM orders ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
                 ORDER BY created_at DESC LIMIT ?`;
    const rows = this.db.prepare(sql).all(...params, q.limit ?? 1000) as Row[];
    return rows.map((r) => JSON.parse(r.json) as Order);
  }
}

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS categories (id TEXT PRIMARY KEY, json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS modifier_groups (id TEXT PRIMARY KEY, json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS staff (id TEXT PRIMARY KEY, json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS shifts (id TEXT PRIMARY KEY, json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    business_date TEXT NOT NULL,
    paid_date TEXT,
    status TEXT NOT NULL,
    fulfillment TEXT NOT NULL,
    created_at TEXT NOT NULL,
    refund_dates TEXT NOT NULL DEFAULT '',
    json TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_orders_business_date ON orders (business_date);
  CREATE INDEX IF NOT EXISTS idx_orders_paid_date ON orders (paid_date);
  CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status, fulfillment);
  CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS stock_movements (id TEXT PRIMARY KEY, json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS ingredients (id TEXT PRIMARY KEY, json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
`;

export class SqliteRepository implements Repository {
  readonly db: DatabaseSync;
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

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(SCHEMA);
    this.migrate();
    this.categories = new SqliteCollection<Category>(this.db, 'categories');
    this.items = new SqliteCollection<MenuItem>(this.db, 'items');
    this.modifierGroups = new SqliteCollection<ModifierGroup>(this.db, 'modifier_groups');
    this.orders = new SqliteOrderCollection(this.db, 'orders');
    this.staff = new SqliteCollection<Staff>(this.db, 'staff');
    this.customers = new SqliteCollection<Customer>(this.db, 'customers');
    this.stockMovements = new SqliteCollection<StockMovement>(this.db, 'stock_movements');
    this.shifts = new SqliteCollection<Shift>(this.db, 'shifts');
    this.ingredients = new SqliteCollection<Ingredient>(this.db, 'ingredients');
  }

  /** In-place upgrades for databases created by earlier versions. */
  private migrate() {
    const columns = this.db.prepare('PRAGMA table_info(orders)').all() as { name: string }[];
    if (!columns.some((c) => c.name === 'refund_dates')) {
      this.db.exec("ALTER TABLE orders ADD COLUMN refund_dates TEXT NOT NULL DEFAULT ''");
      // v0.2 stored one refund per order under "refund".
      this.db
        .exec(`UPDATE orders SET refund_dates = '|' || substr(json_extract(json, '$.refund.at'), 1, 10) || '|'
                    WHERE json_extract(json, '$.refund.at') IS NOT NULL`);
    }
  }

  async getSettings() {
    const row = this.db.prepare('SELECT json FROM settings WHERE id = 1').get() as Row | undefined;
    return row ? (JSON.parse(row.json) as Settings) : undefined;
  }

  async setSettings(settings: Settings) {
    this.db
      .prepare(
        'INSERT INTO settings (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json',
      )
      .run(JSON.stringify(settings));
  }

  async nextCounter(name: string) {
    const row = this.db
      .prepare(
        `INSERT INTO counters (name, value) VALUES (?, 1)
         ON CONFLICT(name) DO UPDATE SET value = value + 1 RETURNING value`,
      )
      .get(name) as { value: number };
    return row.value;
  }

  /** Mutex + SQL transaction: concurrent requests queue up and each commit is all-or-nothing. */
  transaction<T>(fn: () => Promise<T>) {
    return this.run(async () => {
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn();
        this.db.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          this.db.exec('ROLLBACK');
        } catch {
          // SQLite already rolled back by itself (e.g. disk full); the first error matters.
        }
        throw err;
      }
    });
  }

  async clear() {
    for (const t of [
      'categories',
      'items',
      'modifier_groups',
      'staff',
      'shifts',
      'orders',
      'customers',
      'stock_movements',
      'ingredients',
      'settings',
      'counters',
    ]) {
      this.db.exec(`DELETE FROM ${t}`);
    }
  }

  close() {
    this.db.close();
  }
}
