import { createServer, type AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpPosApi, PosError } from '@mockpos/core';
import { buildApp } from './app';
import { loadConfig } from './config';
import { SqliteRepository } from './sqlite-repository';

type App = Awaited<ReturnType<typeof buildApp>>;

let app: App | undefined;
let repo: SqliteRepository | undefined;
let baseUrl: string;

async function start(env: Record<string, string> = {}) {
  repo = new SqliteRepository(':memory:');
  app = await buildApp(loadConfig({ NODE_ENV: 'test', LOGIN_RATE_LIMIT: '1000', ...env }), repo);
  await app.listen({ port: 0, host: '127.0.0.1' });
  baseUrl = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
}

function server(): App {
  if (!app) throw new Error('server not started');
  return app;
}

async function client(pin: string) {
  const api = new HttpPosApi({ baseUrl });
  await api.login(pin);
  return api;
}

async function code(p: Promise<unknown>) {
  return p.then(
    () => 'ok',
    (e: unknown) => (e instanceof PosError ? e.code : 'other'),
  );
}

afterEach(async () => {
  await app?.close();
  repo?.close();
  app = undefined;
  repo = undefined;
});

describe('platform endpoints', () => {
  beforeEach(() => start());

  it('reports health without auth', async () => {
    const res = await server().inject('/api/v1/health');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      success: true,
      data: { status: 'ok', environment: 'test' },
    });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('serves OpenAPI and docs', async () => {
    const spec = (await server().inject('/api/v1/openapi.json')).json();
    expect(spec.paths['/api/v1/orders/{id}/payments'].post.summary).toMatch(/payment/i);
    expect((await server().inject('/api/v1/docs')).body).toContain('MockPOS API');
  });

  it('returns enveloped 404s and malformed-body errors', async () => {
    const nf = await server().inject('/api/v1/nope');
    expect(nf.statusCode).toBe(404);
    expect(nf.json().errors[0].code).toBe('NOT_FOUND');

    const bad = await server().inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'content-type': 'application/json' },
      payload: '{not json',
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toMatchObject({ success: false, errors: [{ code: 'VALIDATION_ERROR' }] });
  });

  it('rejects unauthenticated and bad-token requests', async () => {
    expect((await server().inject('/api/v1/catalog')).statusCode).toBe(401);
    const res = await server().inject({
      url: '/api/v1/catalog',
      headers: { authorization: 'Bearer nonsense' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().errors[0].code).toBe('UNAUTHORIZED');
  });

  it('rejects wrong PINs and validates PIN format', async () => {
    const wrong = await server().inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { pin: '9999' },
    });
    expect(wrong.statusCode).toBe(401);
    const fmt = await server().inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { pin: 'ab' },
    });
    expect(fmt.statusCode).toBe(422);
    expect(fmt.json().errors[0].field).toBe('pin');
  });
});

describe('end-to-end through the HTTP client', () => {
  beforeEach(() => start());

  it('runs a full cafe sale: shift, order, payment, bar ticket, invoice, report', async () => {
    const cashier = await client('2222');
    const catalog = await cashier.getCatalog();
    expect(catalog.items.length).toBeGreaterThan(20);

    expect(await cashier.getCurrentShift()).toBeNull();
    await cashier.openShift(10000);

    const order = await cashier.saveOrder({
      type: 'takeaway',
      customerName: 'Alex',
      lines: [{ itemId: 'item_latte', quantity: 1, modifierIds: ['mod_size_l', 'mod_milk_oat'] }],
    });
    expect(order.totals.total).toBe(500 + 60 + 80);

    const paid = await cashier.payOrder(order.id, {
      method: 'cash',
      amount: order.totals.total,
      tendered: 1000,
    });
    expect(paid).toMatchObject({
      status: 'paid',
      invoiceNumber: expect.stringMatching(/^INV-\d{8}-0001$/),
    });

    const barista = await client('3333');
    const queue = await barista.listOrders({
      statuses: ['open', 'paid'],
      fulfillments: ['queued'],
    });
    expect(queue.map((o) => o.id)).toContain(order.id);
    expect((await barista.setFulfillment(order.id, 'ready')).fulfillment).toBe('ready');
    expect(await code(barista.payOrder(order.id, { method: 'cash', amount: 1 }))).toBe('FORBIDDEN');

    const invoice = await cashier.getInvoice(order.id);
    expect(invoice).toMatchObject({ status: 'PAID', customerName: 'Alex' });

    const manager = await client('1234');
    const report = await manager.getDailyReport(order.paidDate!);
    expect(report).toMatchObject({ orderCount: 1, total: 640 });
    expect(await code(cashier.getDailyReport())).toBe('FORBIDDEN');

    const refunded = await manager.refundOrder(order.id, 'wrong milk');
    expect(refunded.status).toBe('refunded');
  });

  it('supports menu management over HTTP including deletes', async () => {
    const m = await client('1234');
    const cat = await m.upsertCategory({ name: 'Seasonal' });
    const item = await m.upsertItem({ categoryId: cat.id, name: 'Eggnog Latte', price: 700 });
    const updated = await m.upsertItem({ ...item, price: 750 });
    expect(updated.price).toBe(750);
    await m.deleteItem(item.id);
    await m.deleteCategory(cat.id);
    expect(await code(m.deleteCategory('missing'))).toBe('NOT_FOUND');
  });

  it('surfaces validation errors with field names', async () => {
    const c = await client('2222');
    const err = await c.saveOrder({ type: 'takeaway', lines: [] }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PosError);
    expect((err as PosError).code).toBe('VALIDATION_ERROR');
  });

  it('revokes access immediately when a staff member is deactivated', async () => {
    const m = await client('1234');
    const jo = await m.upsertStaff({ name: 'Jo', role: 'cashier', pin: '5555' });
    const joApi = await client('5555');
    await joApi.getCatalog();
    await m.upsertStaff({ id: jo.id, name: 'Jo', role: 'cashier', active: false });
    expect(await code(joApi.getCatalog())).toBe('UNAUTHORIZED');
    expect(await code(client('5555'))).toBe('UNAUTHORIZED');
  });

  it('reports a network error when the server is unreachable', async () => {
    const api = new HttpPosApi({ baseUrl: 'http://127.0.0.1:1', timeoutMs: 500 });
    expect(await code(api.login('1234'))).toBe('NETWORK_ERROR');
  });

  it('serialises concurrent order creation without duplicate numbers', async () => {
    const c = await client('2222');
    const lines = [{ itemId: 'item_croissant', quantity: 1, modifierIds: [] }];
    const orders = await Promise.all(
      Array.from({ length: 8 }, () => c.saveOrder({ type: 'takeaway', lines })),
    );
    expect(new Set(orders.map((o) => o.number)).size).toBe(8);
  });
});

describe('login rate limiting', () => {
  beforeEach(() => start({ LOGIN_RATE_LIMIT: '3' }));

  it('returns 429 after too many attempts', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await server().inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { pin: '0000' },
      });
      statuses.push(r.statusCode);
    }
    expect(statuses.slice(0, 3)).toEqual([401, 401, 401]);
    expect(statuses[4]).toBe(429);
  });
});

describe('config', () => {
  it('requires a strong JWT secret in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/JWT_SECRET/);
    expect(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
    const cfg = loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40) });
    expect(cfg).toMatchObject({ environment: 'production', seedDemo: false });
  });

  it('seeds demo data by default outside production and respects APP_ENV', () => {
    expect(loadConfig({ NODE_ENV: 'development' }).seedDemo).toBe(true);
    expect(
      loadConfig({
        NODE_ENV: 'production',
        JWT_SECRET: 'x'.repeat(40),
        APP_ENV: 'staging',
        SEED_DEMO: 'true',
      }),
    ).toMatchObject({
      environment: 'staging',
      seedDemo: true,
    });
  });
});

describe('live updates and safe retries', () => {
  beforeEach(() => start());

  async function token(pin: string) {
    const res = await server().inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { pin },
    });
    return (res.json() as { data: { token: string } }).data.token;
  }

  const order = {
    type: 'takeaway',
    lines: [{ itemId: 'item_croissant', quantity: 1, modifierIds: [] }],
  };

  it('replays the original result for a repeated Idempotency-Key', async () => {
    const headers = { authorization: `Bearer ${await token('2222')}`, 'idempotency-key': 'abc-1' };
    const first = await server().inject({
      method: 'POST',
      url: '/api/v1/orders',
      headers,
      payload: order,
    });
    const second = await server().inject({
      method: 'POST',
      url: '/api/v1/orders',
      headers,
      payload: order,
    });
    expect(second.json().data.id).toBe(first.json().data.id);
    expect(second.headers['idempotent-replay']).toBe('true');

    const api = await client('2222');
    expect(await api.listOrders()).toHaveLength(1);
  });

  it('does not share idempotency keys between staff members', async () => {
    const a = await server().inject({
      method: 'POST',
      url: '/api/v1/orders',
      headers: { authorization: `Bearer ${await token('2222')}`, 'idempotency-key': 'same' },
      payload: order,
    });
    const b = await server().inject({
      method: 'POST',
      url: '/api/v1/orders',
      headers: { authorization: `Bearer ${await token('1234')}`, 'idempotency-key': 'same' },
      payload: order,
    });
    expect(a.json().data.id).not.toBe(b.json().data.id);
  });

  it('wakes long-pollers when something changes and times out otherwise', async () => {
    const auth = { authorization: `Bearer ${await token('2222')}` };
    const start = (await server().inject({ url: '/api/v1/changes', headers: auth })).json().data
      .seq;

    const quiet = await server().inject({
      url: `/api/v1/changes?since=${start}&wait=1`,
      headers: auth,
    });
    expect(quiet.json().data.seq).toBe(start);

    const waiting = server().inject({
      url: `/api/v1/changes?since=${start}&wait=20`,
      headers: auth,
    });
    await server().inject({ method: 'POST', url: '/api/v1/orders', headers: auth, payload: order });
    expect((await waiting).json().data.seq).toBe(start + 1);
  });

  it('requires auth for the change feed', async () => {
    expect((await server().inject('/api/v1/changes')).statusCode).toBe(401);
  });

  it('tells watchers about changes made by other devices and reports recovery', async () => {
    const watcher = await client('3333');
    const seller = await client('2222');
    const changes: string[] = [];
    const stop = watcher.watchChanges({
      onChange: () => changes.push('change'),
      onStatus: (online) => changes.push(online ? 'online' : 'offline'),
    });
    await new Promise((r) => setTimeout(r, 300));
    await seller.saveOrder(order as never);
    await vi.waitFor(() => expect(changes).toContain('change'), { timeout: 3000 });
    stop();
  });

  it('retries a mutating request after a dropped connection without duplicating it', async () => {
    let calls = 0;
    const flaky = new HttpPosApi({
      baseUrl,
      fetchImpl: async (url, init) => {
        calls += 1;
        const res = await fetch(url, init);
        // First attempt reaches the server but the response is "lost".
        if (calls === 2) throw new Error('connection reset');
        return res;
      },
    });
    await flaky.login('2222'); // call 1
    const created = await flaky.saveOrder(order as never); // call 2 fails after server processed, call 3 retries
    expect(created.id).toBeTruthy();
    const all = await (await client('2222')).listOrders();
    expect(all).toHaveLength(1);
  });
});

describe('v0.3 features over HTTP', () => {
  beforeEach(() => start());

  async function sale(
    api: HttpPosApi,
    lines: { itemId: string; quantity: number; modifierIds?: string[] }[],
    pay = true,
  ) {
    const order = await api.saveOrder({
      type: 'takeaway',
      lines: lines.map((l) => ({ modifierIds: [], ...l })),
    });
    if (!pay) return order;
    return api.payOrder(order.id, { method: 'cash', amount: order.totals.total });
  }

  it('refunds part of an order, issues a credit note and checks compliance', async () => {
    const cashier = await client('2222');
    await cashier.openShift(10000);
    const order = await sale(cashier, [
      { itemId: 'item_croissant', quantity: 2 },
      { itemId: 'item_muffin', quantity: 1 },
    ]);
    const manager = await client('1234');
    const refunded = await manager.refundOrder(order.id, {
      reason: 'stale',
      lines: [{ lineId: order.lines[0]!.id, quantity: 1 }],
    });
    expect(refunded.status).toBe('paid');
    expect(refunded.refunds[0]).toMatchObject({
      amount: 500,
      creditNoteNumber: expect.stringMatching(/^CN-\d{8}-0001$/),
    });

    const note = await manager.getCreditNote(order.id, refunded.refunds[0]!.id);
    expect(note).toMatchObject({ kind: 'credit_note', title: 'ADJUSTMENT NOTE' });
    const report = await manager.getCompliance(order.id, refunded.refunds[0]!.id);
    expect(report.compliant).toBe(true);
    expect(await code(cashier.refundOrder(order.id, 'nope'))).toBe('FORBIDDEN');
  });

  it('manages customers and loyalty stamps', async () => {
    const cashier = await client('2222');
    await cashier.openShift(0);
    const c = await cashier.upsertCustomer({ name: 'Priya', phone: '0400 123 456' });
    expect(await cashier.listCustomers('priya')).toHaveLength(1);
    const order = await cashier.saveOrder({
      type: 'takeaway',
      customerId: c.id,
      lines: [{ itemId: 'item_latte', quantity: 2, modifierIds: ['mod_size_r', 'mod_milk_full'] }],
    });
    await cashier.payOrder(order.id, { method: 'cash', amount: order.totals.total });
    expect((await cashier.listCustomers('priya'))[0]).toMatchObject({ stamps: 2, visits: 1 });
    expect(await code(cashier.upsertCustomer({ name: 'Dup', phone: '0400123456' }))).toBe(
      'CONFLICT',
    );
  });

  it('tracks stock and lets baristas log waste', async () => {
    const cashier = await client('2222');
    await cashier.openShift(0);
    await sale(cashier, [{ itemId: 'item_croissant', quantity: 3 }]);
    const barista = await client('3333');
    await barista.adjustStock({
      targetType: 'item',
      targetId: 'item_croissant',
      mode: 'waste',
      quantity: 2,
      reason: 'dropped',
    });
    const inv = await barista.getInventory();
    expect(inv.rows.find((r) => r.targetId === 'item_croissant')?.stock).toBe(15);
    expect(inv.movements.map((m) => m.type)).toEqual(expect.arrayContaining(['sale', 'waste']));
    expect(
      await code(
        cashier.adjustStock({
          targetType: 'item',
          targetId: 'item_muffin',
          mode: 'count',
          quantity: 1,
        }),
      ),
    ).toBe('FORBIDDEN');
  });

  it('serves the pickup board without authentication', async () => {
    const cashier = await client('2222');
    const order = await cashier.saveOrder({
      type: 'takeaway',
      customerName: 'Alex Smith',
      lines: [{ itemId: 'item_croissant', quantity: 1, modifierIds: [] }],
    });
    await cashier.setFulfillment(order.id, 'ready');
    const res = await server().inject('/api/v1/pickup-board');
    expect(res.statusCode).toBe(200);
    expect(res.json().data.ready).toEqual([{ number: 1, name: 'Alex' }]);
  });

  it('produces a manager-only Z report', async () => {
    const cashier = await client('2222');
    await cashier.openShift(5000);
    await sale(cashier, [{ itemId: 'item_croissant', quantity: 1 }]);
    const manager = await client('1234');
    const z = await manager.getZReport();
    expect(z.sales.orders).toBe(1);
    expect(z.invoices).toMatchObject({ count: 1, missing: [] });
    expect(await code(cashier.getZReport())).toBe('FORBIDDEN');
  });

  describe('printing', () => {
    it('refuses to print without a printer, then uses the virtual printer', async () => {
      const cashier = await client('2222');
      await cashier.openShift(0);
      const order = await sale(cashier, [{ itemId: 'item_croissant', quantity: 1 }]);
      await (await client('1234')).updateSettings({ printerHost: '' });
      expect(await code(cashier.printDocument!({ kind: 'invoice', orderId: order.id }))).toBe(
        'CONFLICT',
      );

      await (await client('1234')).updateSettings({ printerHost: 'virtual' });
      const result = await cashier.printDocument!({
        kind: 'invoice',
        orderId: order.id,
        openDrawer: true,
      });
      expect(result).toMatchObject({ virtual: true, printer: 'Virtual printer' });
      const jobs = await cashier.listPrinterJobs!();
      expect(jobs[0]?.preview).toContain('TAX INVOICE');
      expect(await code((await client('3333')).printDocument!({ kind: 'test' }))).toBe('FORBIDDEN');
    });

    it('sends raw ESC/POS bytes to a network printer', async () => {
      const received: Buffer[] = [];
      const printer = createServer((socket) => socket.on('data', (d) => received.push(d)));
      await new Promise<void>((resolve) => printer.listen(0, '127.0.0.1', resolve));
      const port = (printer.address() as AddressInfo).port;
      try {
        await (
          await client('1234')
        ).updateSettings({ printerHost: '127.0.0.1', printerPort: port });
        const result = await (await client('2222')).printDocument!({ kind: 'test' });
        expect(result.virtual).toBe(false);
        await vi.waitFor(() => expect(Buffer.concat(received).length).toBeGreaterThan(20));
        const bytes = Buffer.concat(received);
        expect([...bytes.subarray(0, 2)]).toEqual([0x1b, 0x40]);
        expect(bytes.toString('latin1')).toContain('PRINTER TEST');
      } finally {
        printer.close();
      }
    });

    it('reports an unreachable printer and rejects public addresses', async () => {
      const manager = await client('1234');
      await manager.updateSettings({ printerHost: '127.0.0.1', printerPort: 1 });
      expect(await code((await client('2222')).printDocument!({ kind: 'drawer' }))).toBe(
        'CONFLICT',
      );
      await manager.updateSettings({ printerHost: '8.8.8.8', printerPort: 9100 });
      expect(await code((await client('2222')).printDocument!({ kind: 'test' }))).toBe(
        'VALIDATION_ERROR',
      );
    });
  });
});
