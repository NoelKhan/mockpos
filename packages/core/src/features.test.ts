import { beforeEach, describe, expect, it } from 'vitest';
import { checkCompliance } from './compliance';
import { PosEngine } from './engine';
import { PosError } from './errors';
import { escposFromText, escposOpenDrawer, escposToText } from './escpos';
import { buildInvoice, renderInvoiceText } from './invoice';
import { MemoryRepository } from './json-repository';
import { normalizeOrder } from './normalize';
import { REGION_PRESETS, documentTitle } from './regions';
import { renderZReportText } from './report';
import {
  validateABN,
  validateEIN,
  validateEUVAT,
  validateNZIRD,
  validateTaxId,
  validateUKVAT,
} from './taxid';
import type { Order } from './types';

let now = new Date('2026-10-09T01:30:00Z'); // 12:30 in Sydney
let repo: MemoryRepository;

const engine = () => new PosEngine({ repo, clock: () => now, defaultTimezone: 'Australia/Sydney' });
async function as(pin: string) {
  const e = engine();
  await e.login(pin);
  return e;
}
async function fails(p: Promise<unknown>, code: string, message?: RegExp) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(PosError);
  expect((err as PosError).code).toBe(code);
  if (message) expect((err as PosError).message).toMatch(message);
}

const FW = { itemId: 'item_flat_white', modifierIds: ['mod_size_r', 'mod_milk_full'] };
const CROISSANT = { itemId: 'item_croissant', modifierIds: [] as string[] };
const LATTE = { itemId: 'item_latte', modifierIds: ['mod_size_r', 'mod_milk_full'] };

async function paid(
  e: PosEngine,
  lines: { itemId: string; modifierIds: string[]; quantity?: number }[],
  extra: Parameters<PosEngine['saveOrder']>[0] extends infer T ? Partial<T> : never = {},
  method: 'cash' | 'card' = 'cash',
  tip = 0,
): Promise<Order> {
  const order = await e.saveOrder({
    type: 'takeaway',
    lines: lines.map((l) => ({ quantity: 1, note: '', ...l })),
    ...extra,
  } as never);
  return e.payOrder(order.id, {
    method,
    amount: order.totals.total,
    tip,
    tendered: method === 'cash' ? order.totals.total + tip : 0,
  });
}

beforeEach(async () => {
  now = new Date('2026-10-09T01:30:00Z');
  repo = new MemoryRepository();
  await engine().seedIfEmpty();
  await (await as('2222')).openShift(10000);
});

describe('tax ID validators', () => {
  it('checks ABN checksums', () => {
    expect(validateABN('51 824 753 556')).toMatchObject({
      valid: true,
      formatted: '51 824 753 556',
    });
    expect(validateABN('51 824 753 557').valid).toBe(false);
    expect(validateABN('1234').reason).toMatch(/11 digits/);
  });
  it('checks NZ IRD numbers', () => {
    expect(validateNZIRD('49-091-850')).toMatchObject({ valid: true, formatted: '049-091-850' });
    expect(validateNZIRD('49-091-851').valid).toBe(false);
    expect(validateNZIRD('12345').valid).toBe(false);
  });
  it('checks UK VAT numbers', () => {
    expect(validateUKVAT('GB 980 7806 84').valid).toBe(true);
    expect(validateUKVAT('GB 980 7806 85').valid).toBe(false);
    expect(validateUKVAT('GB12').valid).toBe(false);
  });
  it('checks US EIN and EU VAT formats', () => {
    expect(validateEIN('12-3456789').valid).toBe(true);
    expect(validateEIN('07-1234567').valid).toBe(false);
    expect(validateEUVAT('IE6388047V').valid).toBe(true);
    expect(validateEUVAT('6388047').valid).toBe(false);
  });
  it('dispatches by region and every preset ships a valid sample ID', () => {
    for (const preset of Object.values(REGION_PRESETS)) {
      expect(validateTaxId(preset.region, preset.sampleTaxId).valid, preset.region).toBe(true);
    }
    expect(validateTaxId('AU', '').valid).toBe(false);
  });
  it('titles documents per region', () => {
    expect(documentTitle('AU', 'invoice', true)).toBe('TAX INVOICE');
    expect(documentTitle('AU', 'credit_note', true)).toBe('ADJUSTMENT NOTE');
    expect(documentTitle('UK', 'invoice', true)).toBe('VAT INVOICE');
    expect(documentTitle('US', 'credit_note', true)).toBe('REFUND RECEIPT');
    expect(documentTitle('NZ', 'invoice', false)).toBe('INVOICE');
  });
});

describe('invoice numbering', () => {
  it('is gapless: voided and unpaid orders never consume a number', async () => {
    const c = await as('2222');
    const a = await paid(c, [CROISSANT]);
    const voided = await c.saveOrder({
      type: 'takeaway',
      lines: [{ ...CROISSANT, quantity: 1, note: '' }],
    });
    await c.voidOrder(voided.id, 'changed mind');
    await c.saveOrder({ type: 'takeaway', lines: [{ ...CROISSANT, quantity: 1, note: '' }] }); // left unpaid
    const b = await paid(c, [CROISSANT]);
    expect([a.invoiceNumber, b.invoiceNumber]).toEqual(['INV-20261009-0001', 'INV-20261009-0002']);
    const z = await (await as('1234')).getZReport();
    expect(z.invoices).toMatchObject({ count: 2, missing: [] });
  });
});

describe('compliance validator', () => {
  it('passes a normal Australian receipt and explains the small-sale rule', async () => {
    const e = await as('2222');
    const order = await paid(e, [FW]);
    const report = await e.getCompliance(order.id);
    expect(report.compliant).toBe(true);
    expect(report.checks.find((c) => c.id === 'seller-tax-id')?.status).toBe('pass');
    expect(report.checks.find((c) => c.id === 'document-type')?.detail).toMatch(/simple receipt/);
    expect(report.checks.find((c) => c.id === 'arithmetic')?.status).toBe('pass');
  });

  it('fails when the supplier ABN is wrong', async () => {
    await (await as('1234')).updateSettings({ taxId: 'ABN 51 824 753 557' });
    const e = await as('2222');
    const report = await e.getCompliance((await paid(e, [FW])).id);
    expect(report.compliant).toBe(false);
    expect(report.checks.find((c) => c.id === 'seller-tax-id')).toMatchObject({ status: 'fail' });
  });

  it('requires the buyer on invoices of $1000 or more and validates their ABN', async () => {
    const e = await as('2222');
    const big = [{ itemId: 'item_eggs_toast', modifierIds: ['mod_egg_fried'], quantity: 70 }]; // $1,050
    const anon = await paid(e, big);
    const missing = await e.getCompliance(anon.id);
    expect(missing.checks.find((c) => c.id === 'buyer')).toMatchObject({ status: 'fail' });
    expect(missing.compliant).toBe(false);

    const good = await e.upsertCustomer({
      name: 'Dana',
      businessName: 'Dana Catering',
      taxId: '51 824 753 556',
      phone: '0400 111 222',
    });
    const billed = await paid(e, big, { customerId: good.id });
    const ok = await e.getCompliance(billed.id);
    expect(ok.checks.find((c) => c.id === 'buyer')?.status).toBe('pass');
    expect(ok.checks.find((c) => c.id === 'buyer-tax-id')?.status).toBe('pass');
    expect(ok.compliant).toBe(true);

    const bad = await e.upsertCustomer({
      name: 'Eli',
      taxId: '11 111 111 111',
      phone: '0400 333 444',
    });
    const wrong = await e.getCompliance((await paid(e, big, { customerId: bad.id })).id);
    expect(wrong.checks.find((c) => c.id === 'buyer-tax-id')?.status).toBe('fail');
  });

  it('flags unpaid orders and draft numbers', async () => {
    const e = await as('2222');
    const open = await e.saveOrder({ type: 'takeaway', lines: [{ ...FW, quantity: 1, note: '' }] });
    const report = await e.getCompliance(open.id);
    expect(report.compliant).toBe(false);
    expect(report.checks.find((c) => c.id === 'number')?.status).toBe('fail');
    expect(report.checks.find((c) => c.id === 'status')?.status).toBe('warn');
  });

  it('applies different rules per region', async () => {
    const m = await as('1234');
    const uk = REGION_PRESETS.UK;
    await m.updateSettings({ ...uk.patch, taxId: uk.sampleTaxId, address: '' });
    const e = await as('2222');
    const order = await paid(e, [FW]);
    expect(buildInvoice(await e.getOrder(order.id), await e.getSettings()).title).toBe(
      'VAT INVOICE',
    );
    const report = await e.getCompliance(order.id);
    expect(report.regime).toMatch(/United Kingdom/);
    expect(report.checks.find((c) => c.id === 'seller-address')?.status).toBe('fail');
    expect(report.checks.find((c) => c.id === 'seller-tax-id')?.status).toBe('pass');

    await m.updateSettings({ address: '1 High Street, London' });
    expect((await e.getCompliance(order.id)).compliant).toBe(true);
  });

  it('catches an implausible tax amount', async () => {
    const e = await as('2222');
    const order = await paid(e, [FW]);
    const doc = buildInvoice(await e.getOrder(order.id), await e.getSettings());
    doc.totals = { ...doc.totals, tax: doc.totals.total }; // 100% "tax"
    expect(checkCompliance(doc).checks.find((c) => c.id === 'tax-math')?.status).toBe('fail');
  });
});

describe('partial refunds and credit notes', () => {
  it('refunds by line and reconciles to the exact order total', async () => {
    const e = await as('2222');
    const order = await paid(e, [{ ...FW, quantity: 2 }, CROISSANT]); // 1500, GST 136
    expect(order.totals).toMatchObject({ total: 1500, tax: 136 });
    const manager = await as('1234');
    const fwLine = order.lines.find((l) => l.itemId === 'item_flat_white')!;

    const first = await manager.refundOrder(order.id, {
      reason: 'one drink wrong',
      lines: [{ lineId: fwLine.id, quantity: 1 }],
    });
    expect(first.status).toBe('paid');
    expect(first.refunds[0]).toMatchObject({
      amount: 500,
      tax: 45,
      creditNoteNumber: 'CN-20261009-0001',
    });
    expect(buildInvoice(first, await manager.getSettings()).status).toBe('PART REFUNDED');

    await fails(
      manager.refundOrder(order.id, { reason: 'x', lines: [{ lineId: fwLine.id, quantity: 2 }] }),
      'VALIDATION_ERROR',
      /Only 1 of Flat White/,
    );

    const last = await manager.refundOrder(order.id, 'rest of it');
    expect(last.status).toBe('refunded');
    expect(last.refunds[1]).toMatchObject({
      amount: 1000,
      tax: 91,
      creditNoteNumber: 'CN-20261009-0002',
    });
    expect(last.refundedTotal).toBe(1500);
    await fails(manager.refundOrder(order.id, 'again'), 'CONFLICT');
  });

  it('shares discounts across lines when refunding part of an order', async () => {
    const e = await as('2222');
    const order = await paid(e, [{ ...FW, quantity: 2 }, CROISSANT], {
      discount: { type: 'percent', value: 10, reason: 'staff' },
    }); // 1500 - 150 = 1350, GST 123
    expect(order.totals).toMatchObject({ discount: 150, total: 1350, tax: 123 });
    const manager = await as('1234');
    const croissant = order.lines.find((l) => l.itemId === 'item_croissant')!;
    const part = await manager.refundOrder(order.id, {
      reason: 'cold',
      lines: [{ lineId: croissant.id, quantity: 1 }],
    });
    expect(part.refunds[0]).toMatchObject({ amount: 450, tax: 41 });
    const rest = await manager.refundOrder(order.id, 'all else');
    expect(rest.refunds[1]).toMatchObject({ amount: 900, tax: 82 });
  });

  it('works with tax added on top and keeps cents exact', async () => {
    await (await as('1234')).updateSettings({ taxMode: 'exclusive', taxRate: 8.5 });
    const e = await as('2222');
    const order = await paid(e, [{ ...CROISSANT, quantity: 2 }]); // 1000 + 85 = 1085
    expect(order.totals).toMatchObject({ total: 1085, tax: 85 });
    const manager = await as('1234');
    const line = order.lines[0]!;
    const one = await manager.refundOrder(order.id, {
      reason: 'one',
      lines: [{ lineId: line.id, quantity: 1 }],
    });
    expect(one.refunds[0]).toMatchObject({ amount: 543, tax: 43 });
    const two = await manager.refundOrder(order.id, 'two');
    expect(two.refunds[1]).toMatchObject({ amount: 542, tax: 42 });
    expect(two.refundedTotal).toBe(1085);
  });

  it('refunds the tip only with the final refund and tracks cash vs card', async () => {
    const e = await as('2222');
    const order = await paid(e, [{ ...FW, quantity: 2 }], {}, 'cash', 100);
    const manager = await as('1234');
    const line = order.lines[0]!;
    const part = await manager.refundOrder(order.id, {
      reason: 'one',
      lines: [{ lineId: line.id, quantity: 1 }],
      method: 'cash',
    });
    expect(part.refunds[0]).toMatchObject({ tip: 0, cashAmount: 500 });
    const rest = await manager.refundOrder(order.id, { reason: 'rest', method: 'cash' });
    expect(rest.refunds[1]).toMatchObject({ tip: 100, cashAmount: 600 });
    expect((await manager.getCurrentShift())?.cashRefunds).toBe(1100);

    const cardOrder = await paid(e, [FW], {}, 'card');
    const cardRefund = await manager.refundOrder(cardOrder.id, 'x');
    expect(cardRefund.refunds[0]).toMatchObject({ method: 'card', cashAmount: 0 });
    expect((await manager.getCurrentShift())?.cashRefunds).toBe(1100);
  });

  it('issues a credit note document that references the invoice', async () => {
    const e = await as('2222');
    const order = await paid(e, [FW, CROISSANT]);
    const manager = await as('1234');
    const croissant = order.lines.find((l) => l.itemId === 'item_croissant')!;
    const refunded = await manager.refundOrder(order.id, {
      reason: 'stale',
      lines: [{ lineId: croissant.id, quantity: 1 }],
    });
    const note = await manager.getCreditNote(order.id, refunded.refunds[0]!.id);
    expect(note).toMatchObject({
      kind: 'credit_note',
      title: 'ADJUSTMENT NOTE',
      relatesTo: order.invoiceNumber,
      totals: { total: 500, tax: 45 },
    });
    const text = renderInvoiceText(note);
    expect(text).toContain('ADJUSTMENT NOTE');
    expect(text).toContain('Original invoice');
    expect(text).toContain('1 x Butter Croissant');
    const report = await manager.getCompliance(order.id, refunded.refunds[0]!.id);
    expect(report.compliant).toBe(true);
    expect(report.checks.find((c) => c.id === 'credit-reference')?.status).toBe('pass');
  });

  it('counts refunds on the day they happen in reports', async () => {
    const e = await as('2222');
    const order = await paid(e, [FW, CROISSANT]);
    const manager = await as('1234');
    now = new Date('2026-10-09T03:00:00Z');
    await manager.refundOrder(order.id, {
      reason: 'x',
      lines: [{ lineId: order.lines[1]!.id, quantity: 1 }],
    });
    const report = await manager.getDailyReport();
    expect(report.refunds).toMatchObject({ count: 1, amount: 500, tax: 45 });
    expect(report.afterRefunds.total).toBe(500);
  });

  it('upgrades v0.2 orders that only had a single refund object', () => {
    const legacy = {
      id: 'o1',
      status: 'refunded',
      lines: [{ id: 'l1', quantity: 1 }],
      refund: {
        at: '2026-01-02T03:04:05.000Z',
        byStaffId: 's',
        reason: 'r',
        amount: 500,
        cashAmount: 500,
        shiftId: null,
      },
    } as unknown as Order;
    const n = normalizeOrder(legacy);
    expect(n.refunds).toHaveLength(1);
    expect(n.refundedTotal).toBe(500);
    expect(n.refundDates).toEqual(['2026-01-02']);
    expect(n.buyer.name).toBe('');
    expect(n.loyalty).toEqual({ earned: 0, redeemed: false, rewardValue: 0 });
  });
});

describe('inventory', () => {
  const stockOf = async (e: PosEngine, id: string) =>
    (await e.getInventory()).rows.find((r) => r.targetId === id)?.stock;

  it('deducts stock when an order is paid, not when it is saved', async () => {
    const e = await as('2222');
    const order = await e.saveOrder({
      type: 'takeaway',
      lines: [{ ...CROISSANT, quantity: 3, note: '' }],
    });
    expect(await stockOf(e, 'item_croissant')).toBe(20);
    await e.payOrder(order.id, { method: 'cash', amount: order.totals.total });
    expect(await stockOf(e, 'item_croissant')).toBe(17);
    const move = (await e.getInventory()).movements[0];
    expect(move).toMatchObject({ type: 'sale', delta: -3, balance: 17 });
  });

  it('blocks overselling and auto-marks items sold out at zero', async () => {
    const baristaOrManager = await as('1234');
    await baristaOrManager.adjustStock({
      targetType: 'item',
      targetId: 'item_croissant',
      mode: 'count',
      quantity: 2,
    });
    const e = await as('2222');
    await fails(
      e.saveOrder({ type: 'takeaway', lines: [{ ...CROISSANT, quantity: 3, note: '' }] }),
      'VALIDATION_ERROR',
      /Only 2 Butter Croissant left/,
    );
    await paid(e, [{ ...CROISSANT, quantity: 2 }]);
    const catalog = await e.getCatalog();
    expect(catalog.items.find((i) => i.id === 'item_croissant')).toMatchObject({
      stock: 0,
      available: false,
    });
    await fails(
      baristaOrManager.setItemAvailability('item_croissant', true),
      'CONFLICT',
      /no stock/,
    );
    await baristaOrManager.adjustStock({
      targetType: 'item',
      targetId: 'item_croissant',
      mode: 'delivery',
      quantity: 10,
    });
    expect((await e.getCatalog()).items.find((i) => i.id === 'item_croissant')).toMatchObject({
      stock: 10,
      available: true,
    });
  });

  it('tracks options such as oat milk', async () => {
    const e = await as('2222');
    await paid(e, [
      { itemId: 'item_latte', modifierIds: ['mod_size_r', 'mod_milk_oat'], quantity: 2 },
    ]);
    expect(await stockOf(e, 'mod_milk_oat')).toBe(38);
  });

  it('restocks refunded items only when asked', async () => {
    const e = await as('2222');
    const order = await paid(e, [{ ...CROISSANT, quantity: 2 }]);
    expect(await stockOf(e, 'item_croissant')).toBe(18);
    const manager = await as('1234');
    const line = order.lines[0]!;
    await manager.refundOrder(order.id, {
      reason: 'dropped',
      lines: [{ lineId: line.id, quantity: 1 }],
    });
    expect(await stockOf(e, 'item_croissant')).toBe(18);
    await manager.refundOrder(order.id, { reason: 'returned unopened', restock: true });
    expect(await stockOf(e, 'item_croissant')).toBe(19);
  });

  it('supports waste, counts and starting to track an item', async () => {
    const barista = await as('3333');
    const waste = await barista.adjustStock({
      targetType: 'item',
      targetId: 'item_muffin',
      mode: 'waste',
      quantity: 4,
      reason: 'dropped tray',
    });
    expect(waste).toMatchObject({
      delta: -4,
      balance: 12,
      reason: 'dropped tray',
      staffName: 'Bailey',
    });
    await fails(
      barista.adjustStock({
        targetType: 'item',
        targetId: 'item_oj',
        mode: 'delivery',
        quantity: 5,
      }),
      'CONFLICT',
      /not stock-tracked/,
    );
    await barista.adjustStock({
      targetType: 'item',
      targetId: 'item_oj',
      mode: 'count',
      quantity: 24,
    });
    expect(await stockOf(barista, 'item_oj')).toBe(24);
    await fails(
      (await as('2222')).adjustStock({
        targetType: 'item',
        targetId: 'item_muffin',
        mode: 'count',
        quantity: 1,
      }),
      'FORBIDDEN',
    );
  });

  it('classifies low stock and builds a reorder quantity', async () => {
    const m = await as('1234');
    await m.adjustStock({
      targetType: 'item',
      targetId: 'item_brownie',
      mode: 'count',
      quantity: 3,
    });
    await m.adjustStock({ targetType: 'item', targetId: 'item_anzac', mode: 'count', quantity: 0 });
    const rows = (await m.getInventory()).rows;
    expect(rows[0]).toMatchObject({ targetId: 'item_anzac', status: 'out', reorder: 30 });
    expect(rows.find((r) => r.targetId === 'item_brownie')).toMatchObject({
      status: 'low',
      reorder: 9,
    });
    expect(rows.find((r) => r.targetId === 'item_muffin')?.status).toBe('ok');
  });
});

describe('customers and loyalty', () => {
  it('creates, finds and de-duplicates customers', async () => {
    const e = await as('2222');
    const c = await e.upsertCustomer({
      name: 'Priya Nair',
      phone: '0412 345 678',
      email: 'priya@example.com',
    });
    expect(await e.listCustomers('0412345')).toHaveLength(1);
    expect(await e.listCustomers('nair')).toHaveLength(1);
    expect(await e.listCustomers('zzz')).toHaveLength(0);
    await fails(e.upsertCustomer({ name: 'Other', phone: '0412345678' }), 'CONFLICT', /phone/);
    await fails(e.upsertCustomer({ name: 'Bad', email: 'nope' }), 'VALIDATION_ERROR');
    const renamed = await e.upsertCustomer({ ...c, name: 'Priya N.' });
    expect(renamed.id).toBe(c.id);
    await fails((await as('3333')).listCustomers(), 'FORBIDDEN');
  });

  it('snapshots buyer details on the order and awards stamps on payment', async () => {
    const e = await as('2222');
    const c = await e.upsertCustomer({
      name: 'Priya',
      businessName: 'Priya Pty Ltd',
      taxId: '51 824 753 556',
      address: '1 Bean St',
      phone: '0400 000 001',
    });
    const order = await paid(
      e,
      [
        { ...LATTE, quantity: 3 },
        { itemId: 'item_oj', modifierIds: [] },
      ],
      { customerId: c.id },
    );
    expect(order.buyer).toMatchObject({ name: 'Priya Pty Ltd', taxId: '51 824 753 556' });
    expect(order.customerName).toBe('Priya');
    expect(order.loyalty.earned).toBe(3); // orange juice earns no stamp
    const after = (await e.listCustomers('priya'))[0]!;
    expect(after).toMatchObject({
      stamps: 3,
      visits: 1,
      lifetimeStamps: 3,
      spend: order.totals.total,
    });
    expect(renderInvoiceText(buildInvoice(order, await e.getSettings()))).toContain(
      'Priya Pty Ltd',
    );
  });

  it('redeems a free drink when enough stamps are collected', async () => {
    await (await as('1234')).updateSettings({ loyaltyStampsForReward: 3 });
    const e = await as('2222');
    const c = await e.upsertCustomer({ name: 'Mei', phone: '0400 000 002' });
    await fails(
      e.saveOrder({
        type: 'takeaway',
        customerId: c.id,
        redeemReward: true,
        lines: [{ ...LATTE, quantity: 1, note: '' }],
      }),
      'CONFLICT',
      /0 of 3 stamps/,
    );
    await paid(e, [{ ...LATTE, quantity: 3 }], { customerId: c.id }); // earns 3
    await fails(
      e.saveOrder({
        type: 'takeaway',
        redeemReward: true,
        lines: [{ ...LATTE, quantity: 1, note: '' }],
      }),
      'VALIDATION_ERROR',
      /Attach a customer/,
    );
    const order = await paid(e, [LATTE, CROISSANT], { customerId: c.id, redeemReward: true });
    expect(order.loyalty).toMatchObject({ redeemed: true, rewardValue: 500, earned: 1 });
    expect(order.totals).toMatchObject({ discount: 500, total: 500 });
    expect(buildInvoice(order, await e.getSettings()).discountLabel).toContain('Loyalty reward');
    expect((await e.listCustomers('mei'))[0]).toMatchObject({ stamps: 1 });
  });

  it('reverses stamps on a full refund', async () => {
    const e = await as('2222');
    const c = await e.upsertCustomer({ name: 'Ola', phone: '0400 000 003' });
    const order = await paid(e, [{ ...LATTE, quantity: 2 }], { customerId: c.id });
    expect((await e.listCustomers('ola'))[0]?.stamps).toBe(2);
    await (await as('1234')).refundOrder(order.id, 'wrong order');
    expect((await e.listCustomers('ola'))[0]).toMatchObject({ stamps: 0, spend: 0 });
  });
});

describe('Z report', () => {
  it('summarises takings, tax, refunds, voids, invoice numbers and the drawer', async () => {
    const e = await as('2222');
    const cash = await paid(e, [{ ...FW, quantity: 2 }], {}, 'cash'); // 1000
    await paid(e, [LATTE], {}, 'card', 200); // 500 + tip
    const voided = await e.saveOrder({
      type: 'takeaway',
      lines: [{ ...CROISSANT, quantity: 1, note: '' }],
    });
    await e.voidOrder(voided.id, 'walked off');
    const manager = await as('1234');
    await manager.refundOrder(cash.id, {
      reason: 'one wrong',
      lines: [{ lineId: cash.lines[0]!.id, quantity: 1 }],
      method: 'cash',
    });
    await e.closeShift(10000 + 1000 - 500 - 50, 'short 50c');

    const z = await manager.getZReport();
    expect(z.sales).toMatchObject({ orders: 2, total: 1500, tips: 200 });
    expect(z.refunds).toMatchObject({ count: 1, amount: 500, creditNotes: ['CN-20261009-0001'] });
    expect(z.voids).toEqual({ count: 1, amount: 500 });
    expect(z.net).toMatchObject({ total: 1000 });
    expect(z.invoices).toMatchObject({
      count: 2,
      first: 'INV-20261009-0001',
      last: 'INV-20261009-0002',
      missing: [],
    });
    expect(z.drawer.shifts[0]).toMatchObject({
      openingFloat: 10000,
      cashSales: 1000,
      cashRefunds: 500,
      variance: -50,
    });
    expect(z.drawer.totalVariance).toBe(-50);

    const text = renderZReportText(z);
    expect(text).toContain('END OF DAY REPORT (Z)');
    expect(text).toContain('CN-20261009-0001');
    expect(text).toContain('Gaps in sequence');
    for (const row of text.split('\n')) expect(row.length).toBeLessThanOrEqual(42);
    await fails((await as('2222')).getZReport(), 'FORBIDDEN');
  });
});

describe('pickup board', () => {
  it('shows only preparing and ready orders, first names only, with no sign-in', async () => {
    const e = await as('2222');
    const a = await e.saveOrder({
      type: 'takeaway',
      customerName: 'Alex Johnson',
      lines: [{ ...FW, quantity: 1, note: '' }],
    });
    const b = await e.saveOrder({
      type: 'takeaway',
      customerName: 'Sam',
      lines: [{ ...FW, quantity: 1, note: '' }],
    });
    await e.saveOrder({
      type: 'takeaway',
      customerName: 'Queued',
      lines: [{ ...FW, quantity: 1, note: '' }],
    });
    await e.setFulfillment(a.id, 'preparing');
    await e.setFulfillment(b.id, 'ready');
    const board = await engine().getPickupBoard(); // no login
    expect(board.preparing).toEqual([{ number: 1, name: 'Alex' }]);
    expect(board.ready).toEqual([{ number: 2, name: 'Sam' }]);
    await e.setFulfillment(b.id, 'completed');
    expect((await engine().getPickupBoard()).ready).toEqual([]);
  });
});

describe('card details and receipts', () => {
  it('prints card brand, last four, entry mode and authorisation on the invoice', async () => {
    const e = await as('2222');
    const order = await e.saveOrder({
      type: 'takeaway',
      lines: [{ ...FW, quantity: 1, note: '' }],
    });
    const done = await e.payOrder(order.id, {
      method: 'card',
      amount: order.totals.total,
      reference: 'VISA 4242 Tap',
      card: {
        brand: 'VISA',
        last4: '4242',
        entry: 'tap',
        authCode: 'A1B2C3',
        rrn: '123456789012',
        terminalId: 'T-01',
        pinVerified: false,
      },
    });
    const text = renderInvoiceText(buildInvoice(done, await e.getSettings()));
    expect(text).toContain('VISA ****4242 TAP');
    expect(text).toContain('Auth A1B2C3');
  });
});

describe('settings migration', () => {
  it('fills defaults for settings saved by older versions', async () => {
    await repo.setSettings({
      businessName: 'Old Cafe',
      address: 'x',
      phone: '',
      taxId: '',
      currency: 'AUD',
      locale: 'en-AU',
      timezone: 'Australia/Sydney',
      taxRate: 10,
      taxName: 'GST',
      taxMode: 'inclusive',
      tipPresets: [10],
      invoicePrefix: 'INV',
      receiptFooter: '',
      requireOpenShift: true,
    } as never);
    const s = await (await as('1234')).getSettings();
    expect(s).toMatchObject({ businessName: 'Old Cafe', region: 'AU', loyaltyEnabled: true });
    expect(s.tables.length).toBeGreaterThan(0);
  });

  it('validates tables and printer settings', async () => {
    const m = await as('1234');
    const ok = await m.updateSettings({
      tables: [{ label: 'A1', seats: 2 }],
      printerHost: '192.168.1.50',
      printerPort: 9100,
    });
    expect(ok.tables).toEqual([{ label: 'A1', seats: 2 }]);
    await fails(m.updateSettings({ printerPort: 70000 }), 'VALIDATION_ERROR');
    await fails(m.updateSettings({ tables: [{ label: '', seats: 2 }] }), 'VALIDATION_ERROR');
  });
});

describe('ESC/POS', () => {
  it('initialises, formats, cuts and maps unsupported characters', () => {
    const bytes = escposFromText('Cafe\n2 \u00d7 Caf\u00e9', {
      headlineLines: 1,
      openDrawer: true,
    });
    expect(Array.from(bytes.slice(0, 2))).toEqual([0x1b, 0x40]);
    expect(Array.from(bytes)).toContain(0x56); // GS V (cut)
    expect(Array.from(bytes.slice(-5))).toEqual([0x1b, 0x70, 0x00, 0x19, 0xfa]); // drawer kick
    const preview = escposToText(bytes);
    expect(preview).toBe('Cafe\n2 x Caf?');
  });

  it('round-trips a real invoice and can kick the drawer', async () => {
    const e = await as('2222');
    const order = await paid(e, [FW]);
    const text = renderInvoiceText(buildInvoice(order, await e.getSettings()));
    const preview = escposToText(escposFromText(text, { headlineLines: 2 }));
    expect(preview).toBe(text);
    expect(Array.from(escposOpenDrawer())).toEqual([0x1b, 0x40, 0x1b, 0x70, 0x00, 0x19, 0xfa]);
  });
});
