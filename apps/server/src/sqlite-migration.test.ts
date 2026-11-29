import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { normalizeOrder, type Order } from '@mockpos/core';
import { SqliteRepository } from './sqlite-repository';

let dir = '';
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

describe('SQLite upgrade from v0.2', () => {
  it('adds refund_dates, back-fills it from legacy refunds and keeps old orders readable', async () => {
    dir = mkdtempSync(join(tmpdir(), 'mockpos-mig-'));
    const path = join(dir, 'old.db');
    const old = new DatabaseSync(path);
    old.exec(`CREATE TABLE orders (id TEXT PRIMARY KEY, business_date TEXT NOT NULL, paid_date TEXT, status TEXT NOT NULL,
      fulfillment TEXT NOT NULL, created_at TEXT NOT NULL, json TEXT NOT NULL);`);
    const legacy = {
      id: 'o1',
      number: 1,
      businessDate: '2026-01-02',
      status: 'refunded',
      fulfillment: 'queued',
      paidDate: '2026-01-02',
      createdAt: '2026-01-02T01:00:00.000Z',
      lines: [],
      totals: { total: 500 },
      refund: {
        at: '2026-01-03T02:00:00.000Z',
        byStaffId: 's',
        reason: 'r',
        amount: 500,
        cashAmount: 500,
        shiftId: null,
      },
    };
    old
      .prepare('INSERT INTO orders VALUES (?,?,?,?,?,?,?)')
      .run(
        'o1',
        '2026-01-02',
        '2026-01-02',
        'refunded',
        'queued',
        legacy.createdAt,
        JSON.stringify(legacy),
      );
    old.close();

    const repo = new SqliteRepository(path);
    const found = await repo.orders.query({ refundDate: '2026-01-03' });
    expect(found).toHaveLength(1);
    expect(normalizeOrder(found[0] as Order).refunds[0]).toMatchObject({
      amount: 500,
      method: 'cash',
    });
    expect(await repo.orders.query({ refundDate: '2026-02-01' })).toHaveLength(0);

    // New writes keep the index column in step.
    const fresh = normalizeOrder({
      ...legacy,
      id: 'o2',
      refund: null,
      refundDates: ['2026-02-01'],
    } as unknown as Order);
    await repo.orders.put(fresh);
    expect(await repo.orders.query({ refundDate: '2026-02-01' })).toHaveLength(1);
    repo.close();
  });
});

describe('SQLite repository', () => {
  it('stores ingredients, and a reset clears every table including customers and stock movements', async () => {
    const repo = new SqliteRepository(':memory:');
    await repo.ingredients.put({
      id: 'ing_milk',
      name: 'Milk',
      unit: 'ml',
      stock: 500,
      parLevel: 1000,
    });
    await repo.customers.put({ id: 'cus_1', name: 'Ava' } as never);
    await repo.stockMovements.put({ id: 'stk_1' } as never);
    expect(await repo.ingredients.get('ing_milk')).toMatchObject({ name: 'Milk', stock: 500 });

    await repo.clear();
    expect(await repo.ingredients.all()).toEqual([]);
    expect(await repo.customers.all()).toEqual([]);
    expect(await repo.stockMovements.all()).toEqual([]);
    repo.close();
  });
});
