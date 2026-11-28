import { beforeEach, describe, expect, it } from 'vitest';
import { PosEngine } from './engine';
import { PosError } from './errors';
import { renderInvoiceHtml, renderInvoiceText } from './invoice';
import { MemoryRepository } from './json-repository';
import type { OrderInput } from './schemas';

const FLAT_WHITE_OAT: OrderInput['lines'] = [
  {
    itemId: 'item_flat_white',
    quantity: 2,
    modifierIds: ['mod_size_r', 'mod_milk_oat', 'mod_shot_1'],
    note: '',
  },
];

let clockNow = new Date('2026-10-09T01:30:00Z'); // 12:30 in Sydney
let repo: MemoryRepository;

function makeEngine() {
  return new PosEngine({ repo, clock: () => clockNow, defaultTimezone: 'Australia/Sydney' });
}

async function as(pin: string) {
  const engine = makeEngine();
  await engine.login(pin);
  return engine;
}

async function expectError(promise: Promise<unknown>, code: string, message?: RegExp) {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(PosError);
  expect((err as PosError).code).toBe(code);
  if (message) expect((err as PosError).message).toMatch(message);
}

beforeEach(async () => {
  clockNow = new Date('2026-10-09T01:30:00Z');
  repo = new MemoryRepository();
  expect(await makeEngine().seedIfEmpty()).toBe(true);
});

describe('seeding and auth', () => {
  it('only seeds once', async () => {
    expect(await makeEngine().seedIfEmpty()).toBe(false);
  });

  it('rejects wrong PINs and unauthenticated access', async () => {
    await expectError(makeEngine().login('9999'), 'UNAUTHORIZED');
    await expectError(makeEngine().getCatalog(), 'UNAUTHORIZED');
    await expectError(makeEngine().login('abc'), 'VALIDATION_ERROR');
  });

  it('logs in with the demo PINs and clears the session on logout', async () => {
    const e = makeEngine();
    const session = await e.login('1234');
    expect(session.staff).toMatchObject({ name: 'Noel', role: 'manager' });
    await e.logout();
    await expectError(e.getCatalog(), 'UNAUTHORIZED');
  });
});

describe('orders', () => {
  it('prices from the catalog and numbers orders per day', async () => {
    const e = await as('2222');
    const a = await e.saveOrder({ type: 'takeaway', lines: FLAT_WHITE_OAT });
    const b = await e.saveOrder({ type: 'dine_in', tableLabel: '4', lines: FLAT_WHITE_OAT });
    expect(a.totals.total).toBe(2 * (500 + 80 + 80));
    expect([a.number, b.number]).toEqual([1, 2]);
    expect(a.businessDate).toBe('2026-10-09');

    clockNow = new Date('2026-10-09T20:00:00Z'); // next day in Sydney
    const c = await e.saveOrder({ type: 'takeaway', lines: FLAT_WHITE_OAT });
    expect(c.number).toBe(1);
    expect(c.businessDate).toBe('2026-10-10');
  });

  it('edits an open order in place', async () => {
    const e = await as('2222');
    const a = await e.saveOrder({ type: 'takeaway', lines: FLAT_WHITE_OAT });
    const edited = await e.saveOrder({
      id: a.id,
      type: 'takeaway',
      lines: [{ itemId: 'item_croissant', quantity: 1, modifierIds: [], note: '' }],
    });
    expect(edited.id).toBe(a.id);
    expect(edited.number).toBe(a.number);
    expect(edited.totals.total).toBe(500);
  });

  it('validates input shape', async () => {
    const e = await as('2222');
    await expectError(e.saveOrder({ type: 'takeaway', lines: [] }), 'VALIDATION_ERROR');
    await expectError(
      e.saveOrder({ type: 'takeaway', lines: [{ itemId: 'nope', quantity: 1, modifierIds: [] }] }),
      'NOT_FOUND',
    );
  });

  it('limits cashier discounts but not manager discounts', async () => {
    const cashier = await as('2222');
    const lines = [{ itemId: 'item_croissant', quantity: 1, modifierIds: [] }];
    const ok = await cashier.saveOrder({
      type: 'takeaway',
      lines,
      discount: { type: 'percent', value: 10, reason: 'staff' },
    });
    expect(ok.totals.discount).toBe(50);
    await expectError(
      cashier.saveOrder({
        type: 'takeaway',
        lines,
        discount: { type: 'percent', value: 50, reason: '' },
      }),
      'FORBIDDEN',
    );
    await expectError(
      cashier.saveOrder({
        type: 'takeaway',
        lines,
        discount: { type: 'amount', value: 100, reason: '' },
      }),
      'FORBIDDEN',
    );
    const manager = await as('1234');
    const big = await manager.saveOrder({
      type: 'takeaway',
      lines,
      discount: { type: 'percent', value: 50, reason: 'owner mate' },
    });
    expect(big.totals.total).toBe(250);
  });

  it('blocks baristas from taking orders', async () => {
    await expectError(
      (await as('3333')).saveOrder({ type: 'takeaway', lines: FLAT_WHITE_OAT }),
      'FORBIDDEN',
    );
  });

  it('refuses to sell sold-out items until restocked', async () => {
    const manager = await as('1234');
    await manager.setItemAvailability('item_croissant', false);
    const cashier = await as('2222');
    await expectError(
      cashier.saveOrder({
        type: 'takeaway',
        lines: [{ itemId: 'item_croissant', quantity: 1, modifierIds: [] }],
      }),
      'VALIDATION_ERROR',
      /sold out/,
    );
    await (await as('3333')).setItemAvailability('item_croissant', true);
    await cashier.saveOrder({
      type: 'takeaway',
      lines: [{ itemId: 'item_croissant', quantity: 1, modifierIds: [] }],
    });
  });
});

describe('payments, invoices and shifts', () => {
  it('requires an open shift to take payment', async () => {
    const e = await as('2222');
    const order = await e.saveOrder({ type: 'takeaway', lines: FLAT_WHITE_OAT });
    await expectError(
      e.payOrder(order.id, { method: 'card', amount: order.totals.total }),
      'CONFLICT',
      /shift/,
    );
  });

  it('takes a cash payment with change, issues an invoice and tracks the drawer', async () => {
    const e = await as('2222');
    await e.openShift(10000);
    const order = await e.saveOrder({ type: 'takeaway', lines: FLAT_WHITE_OAT });
    const paid = await e.payOrder(order.id, {
      method: 'cash',
      amount: order.totals.total,
      tip: 100,
      tendered: 2000,
    });

    expect(paid.status).toBe('paid');
    expect(paid.payments[0]).toMatchObject({ change: 2000 - 1320 - 100, tip: 100 });
    expect(paid.invoiceNumber).toBe('INV-20261009-0001');
    expect(paid.paidDate).toBe('2026-10-09');

    const shift = await e.getCurrentShift();
    expect(shift).toMatchObject({ cashSales: 1320, cashTips: 100, openingFloat: 10000 });

    const closed = await e.closeShift(11420 - 50, 'short 50c');
    expect(closed).toMatchObject({ expectedCash: 11420, variance: -50 });
    expect(await e.getCurrentShift()).toBeNull();
  });

  it('rejects short cash and overpayment', async () => {
    const e = await as('2222');
    await e.openShift(0);
    const order = await e.saveOrder({ type: 'takeaway', lines: FLAT_WHITE_OAT });
    await expectError(
      e.payOrder(order.id, { method: 'cash', amount: 1320, tendered: 1000 }),
      'VALIDATION_ERROR',
    );
    await expectError(e.payOrder(order.id, { method: 'card', amount: 99999 }), 'VALIDATION_ERROR');
  });

  it('supports split payments across methods', async () => {
    const e = await as('2222');
    await e.openShift(0);
    const order = await e.saveOrder({ type: 'dine_in', lines: FLAT_WHITE_OAT });
    const half = order.totals.total / 2;
    const first = await e.payOrder(order.id, {
      method: 'card',
      amount: half,
      reference: 'VISA 4242',
    });
    expect(first).toMatchObject({ status: 'open', balanceDue: half });
    const second = await e.payOrder(order.id, { method: 'cash', amount: half, tendered: 1000 });
    expect(second).toMatchObject({ status: 'paid', balanceDue: 0, paidTotal: order.totals.total });
    await expectError(e.payOrder(order.id, { method: 'cash', amount: 1 }), 'CONFLICT');
  });

  it('does not allow editing an order that has partial payments', async () => {
    const e = await as('2222');
    await e.openShift(0);
    const order = await e.saveOrder({ type: 'dine_in', lines: FLAT_WHITE_OAT });
    await e.payOrder(order.id, { method: 'card', amount: 100 });
    await expectError(
      e.saveOrder({ id: order.id, type: 'dine_in', lines: FLAT_WHITE_OAT }),
      'CONFLICT',
    );
  });

  it('only voids unpaid orders and refunds are manager-only', async () => {
    const cashier = await as('2222');
    await cashier.openShift(0);
    const open = await cashier.saveOrder({ type: 'takeaway', lines: FLAT_WHITE_OAT });
    const voided = await cashier.voidOrder(open.id, 'customer left');
    expect(voided).toMatchObject({ status: 'void', voidReason: 'customer left' });

    const order = await cashier.saveOrder({ type: 'takeaway', lines: FLAT_WHITE_OAT });
    await cashier.payOrder(order.id, {
      method: 'cash',
      amount: order.totals.total,
      tendered: 2000,
    });
    await expectError(cashier.voidOrder(order.id, 'oops'), 'CONFLICT');
    await expectError(cashier.refundOrder(order.id, 'wrong drink'), 'FORBIDDEN');

    const manager = await as('1234');
    const refunded = await manager.refundOrder(order.id, 'wrong drink');
    expect(refunded).toMatchObject({ status: 'refunded' });
    expect(refunded.refunds[0]).toMatchObject({
      cashAmount: order.totals.total,
      method: 'cash',
      creditNoteNumber: 'CN-20261009-0001',
    });
    expect((await manager.getCurrentShift())?.cashRefunds).toBe(order.totals.total);
  });

  it('renders text and HTML invoices, escaping user content', async () => {
    const e = await as('2222');
    await e.openShift(0);
    const order = await e.saveOrder({
      type: 'dine_in',
      customerName: '<script>alert(1)</script>',
      tableLabel: '7',
      lines: [
        {
          itemId: 'item_flat_white',
          quantity: 1,
          modifierIds: ['mod_size_r', 'mod_milk_soy'],
          note: 'extra "hot"',
        },
      ],
    });
    await e.payOrder(order.id, {
      method: 'card',
      amount: order.totals.total,
      tip: 50,
      reference: 'VISA 4242',
    });

    const invoice = await e.getInvoice(order.id);
    expect(invoice).toMatchObject({
      number: 'INV-20261009-0001',
      status: 'PAID',
      title: 'TAX INVOICE',
    });

    const text = renderInvoiceText(invoice);
    expect(text).toContain('TAX INVOICE');
    expect(text).toContain('1 x Flat White');
    expect(text).toContain('Includes GST (10%)');
    expect(text).toContain('*** PAID ***');
    for (const row of text.split('\n')) expect(row.length).toBeLessThanOrEqual(42);

    const html = renderInvoiceHtml(invoice);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});

describe('kitchen / bar flow', () => {
  it('moves tickets through fulfillment and back', async () => {
    const cashier = await as('2222');
    const order = await cashier.saveOrder({ type: 'takeaway', lines: FLAT_WHITE_OAT });
    const barista = await as('3333');
    expect((await barista.setFulfillment(order.id, 'preparing')).fulfillment).toBe('preparing');
    const ready = await barista.setFulfillment(order.id, 'ready');
    expect(ready.readyAt).not.toBeNull();
    const done = await barista.setFulfillment(order.id, 'completed');
    expect(done.completedAt).not.toBeNull();
    const recalled = await barista.setFulfillment(order.id, 'preparing');
    expect(recalled).toMatchObject({ readyAt: null, completedAt: null });

    const active = await barista.listOrders({
      statuses: ['open', 'paid'],
      fulfillments: ['queued', 'preparing', 'ready'],
    });
    expect(active.map((o) => o.id)).toContain(order.id);
  });
});

describe('menu, staff and settings', () => {
  it('lets managers edit the menu but not cashiers', async () => {
    const cashier = await as('2222');
    await expectError(cashier.upsertCategory({ name: 'Specials' }), 'FORBIDDEN');

    const m = await as('1234');
    const cat = await m.upsertCategory({ name: 'Specials', color: '#112233' });
    const item = await m.upsertItem({
      categoryId: cat.id,
      name: 'Pumpkin Spice Latte',
      price: 650,
      modifierGroupIds: ['grp_size'],
    });
    expect(item).toMatchObject({ available: true, taxable: true, station: 'bar' });

    await expectError(m.deleteCategory(cat.id), 'CONFLICT');
    await m.deleteItem(item.id);
    await m.deleteCategory(cat.id);
    await expectError(
      m.upsertItem({ categoryId: 'ghost', name: 'x', price: 1 }),
      'VALIDATION_ERROR',
    );
  });

  it('creates modifier groups and detaches them when deleted', async () => {
    const m = await as('1234');
    const g = await m.upsertModifierGroup({
      name: 'Sweetener',
      modifiers: [
        { name: 'Honey', priceDelta: 30 },
        { name: 'Stevia', priceDelta: 0 },
      ],
    });
    expect(g.modifiers.every((x) => x.id.startsWith('mod_'))).toBe(true);
    const cat = (await m.getCatalog()).categories[0]!;
    const item = await m.upsertItem({
      categoryId: cat.id,
      name: 'Tea',
      price: 400,
      modifierGroupIds: [g.id],
    });
    await m.deleteModifierGroup(g.id);
    expect((await m.getCatalog()).items.find((i) => i.id === item.id)?.modifierGroupIds).toEqual(
      [],
    );
  });

  it('changes tax settings and validates them', async () => {
    const m = await as('1234');
    const s = await m.updateSettings({ taxMode: 'exclusive', taxRate: 8.5 });
    expect(s).toMatchObject({ taxMode: 'exclusive', taxRate: 8.5 });
    await expectError(m.updateSettings({ taxRate: 400 }), 'VALIDATION_ERROR');
    await expectError((await as('2222')).updateSettings({ taxRate: 5 }), 'FORBIDDEN');

    const cashier = await as('2222');
    const o = await cashier.saveOrder({
      type: 'takeaway',
      lines: [{ itemId: 'item_croissant', quantity: 1, modifierIds: [] }],
    });
    expect(o.totals).toMatchObject({ taxMode: 'exclusive', tax: 43, total: 543 });
  });

  it('manages staff PINs safely', async () => {
    const m = await as('1234');
    await expectError(
      m.upsertStaff({ name: 'Dup', role: 'cashier', pin: '2222' }),
      'CONFLICT',
      /PIN/,
    );
    const created = await m.upsertStaff({ name: 'Jo', role: 'barista', pin: '4444' });
    expect((await as('4444')).getSession()?.staff.name).toBe('Jo');
    await m.upsertStaff({ id: created.id, name: 'Jo', role: 'barista', active: false });
    await expectError(makeEngine().login('4444'), 'UNAUTHORIZED');

    const noel = (await m.listStaff()).find((s) => s.role === 'manager')!;
    await expectError(
      m.upsertStaff({ id: noel.id, name: 'Noel', role: 'cashier' }),
      'CONFLICT',
      /manager/,
    );
    await expectError((await as('2222')).listStaff(), 'FORBIDDEN');
  });
});

describe('reports', () => {
  it('summarises a day of sales', async () => {
    const c = await as('2222');
    await c.openShift(0);
    for (let i = 0; i < 2; i++) {
      const o = await c.saveOrder({ type: 'takeaway', lines: FLAT_WHITE_OAT });
      await c.payOrder(o.id, {
        method: i === 0 ? 'cash' : 'card',
        amount: o.totals.total,
        tip: i === 0 ? 0 : 200,
        tendered: 2000,
      });
    }
    const refundMe = await c.saveOrder({
      type: 'takeaway',
      lines: [{ itemId: 'item_croissant', quantity: 1, modifierIds: [] }],
    });
    await c.payOrder(refundMe.id, { method: 'card', amount: 500 });
    await (await as('1234')).refundOrder(refundMe.id, 'dropped');

    const report = await (await as('1234')).getDailyReport();
    expect(report).toMatchObject({
      date: '2026-10-09',
      // Sales include the croissant order that was refunded later the same day.
      orderCount: 3,
      total: 3140,
      tips: 200,
      tax: 285,
      netSales: 2855,
      averageOrder: 1047,
      refunds: { count: 1, amount: 500, tax: 45 },
      afterRefunds: { total: 2640, tax: 240, exTax: 2400 },
    });
    expect(report.byPayment.cash).toMatchObject({ count: 1, amount: 1320 });
    expect(report.byPayment.card).toMatchObject({ count: 2, amount: 1820 });
    expect(report.topItems[0]).toMatchObject({ name: 'Flat White', quantity: 4 });
    expect(report.hourly[12]).toMatchObject({ orders: 3 });
    await expectError((await as('2222')).getDailyReport(), 'FORBIDDEN');
  });
});

describe('resetDemoData', () => {
  it('wipes orders and restores the seed', async () => {
    const m = await as('1234');
    await m.openShift(0);
    await m.saveOrder({ type: 'takeaway', lines: FLAT_WHITE_OAT });
    await m.resetDemoData();
    const fresh = await as('1234');
    expect(await fresh.listOrders()).toHaveLength(0);
    expect(await fresh.getCurrentShift()).toBeNull();
    expect((await fresh.getCatalog()).items.length).toBeGreaterThan(20);
  });
});
