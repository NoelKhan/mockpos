import { formatDateTime } from './time';
import { formatMoney } from './money';
import { documentTitle } from './regions';
import type { Invoice, Order, Refund, Settings } from './types';

const METHOD_LABEL = { cash: 'Cash', card: 'Card', other: 'Other' } as const;

function invoiceStatus(order: Order): Invoice['status'] {
  if (order.status === 'void') return 'VOID';
  if (order.status === 'refunded') return 'REFUNDED';
  if (order.status === 'paid') return order.refundedTotal > 0 ? 'PART REFUNDED' : 'PAID';
  return 'UNPAID';
}

function businessBlock(settings: Settings): Invoice['business'] {
  return {
    name: settings.businessName,
    address: settings.address,
    phone: settings.phone,
    taxId: settings.taxId,
  };
}

export function buildInvoice(order: Order, settings: Settings): Invoice {
  const d = order.discount;
  const rewardNote =
    order.loyalty.redeemed && order.loyalty.rewardValue > 0 ? 'Loyalty reward' : '';
  const promoNote = order.promo ? `Happy hour: ${order.promo.name}` : '';
  const discountLabel =
    !d && !rewardNote && !promoNote
      ? ''
      : `Discount${d && d.type === 'percent' ? ` (${d.value}%)` : ''}${
          d?.reason
            ? ` - ${d.reason}`
            : rewardNote || promoNote
              ? ` - ${rewardNote || promoNote}`
              : ''
        }`;

  return {
    kind: 'invoice',
    number: order.invoiceNumber ?? `${settings.invoicePrefix}-DRAFT-${order.number}`,
    relatesTo: null,
    title: documentTitle(settings.region, 'invoice', order.totals.tax > 0),
    status: invoiceStatus(order),
    region: settings.region,
    buyer: order.buyer,
    issuedAt: order.paidAt ?? order.createdAt,
    orderNumber: order.number,
    orderType: order.type,
    customerName: order.customerName,
    tableLabel: order.tableLabel,
    staffName: order.staffName,
    business: businessBlock(settings),
    lines: order.lines.map((l) => ({
      description: l.name,
      modifiers: l.modifiers.map((m) => m.name),
      note: l.note,
      quantity: l.quantity,
      unitPrice: l.lineTotal / l.quantity,
      total: l.lineTotal,
    })),
    totals: order.totals,
    discountLabel,
    taxName: settings.taxName,
    tipTotal: order.tipTotal,
    grandTotal: order.totals.total + order.tipTotal,
    payments: order.payments.map((p) => ({
      label: p.reference ? `${METHOD_LABEL[p.method]} (${p.reference})` : METHOD_LABEL[p.method],
      amount: p.amount,
      tip: p.tip,
      tendered: p.tendered,
      change: p.change,
      reference: p.reference,
      card: p.card,
    })),
    balanceDue: order.balanceDue,
    footer: settings.receiptFooter,
    currency: settings.currency,
    locale: settings.locale,
    timezone: settings.timezone,
  };
}

/** The adjustment / credit note issued for one refund. */
export function buildCreditNote(order: Order, refund: Refund, settings: Settings): Invoice {
  const exclusive = order.totals.taxMode === 'exclusive';
  const shown = (amount: number, tax: number) => (exclusive ? amount - tax : amount);
  const lines =
    refund.lines.length > 0
      ? refund.lines.map((l) => ({
          description: l.name,
          modifiers: [],
          note: '',
          quantity: l.quantity,
          unitPrice: shown(l.amount, l.tax) / l.quantity,
          total: shown(l.amount, l.tax),
        }))
      : [
          {
            description: 'Cancelled order',
            modifiers: [],
            note: '',
            quantity: 1,
            unitPrice: shown(refund.amount, refund.tax),
            total: shown(refund.amount, refund.tax),
          },
        ];
  const subtotal = lines.reduce((t, l) => t + l.total, 0);

  return {
    kind: 'credit_note',
    number: refund.creditNoteNumber ?? `CN-DRAFT-${order.number}`,
    relatesTo: order.invoiceNumber,
    title: documentTitle(settings.region, 'credit_note', refund.tax > 0),
    status: 'REFUNDED',
    region: settings.region,
    buyer: order.buyer,
    issuedAt: refund.at,
    orderNumber: order.number,
    orderType: order.type,
    customerName: order.customerName,
    tableLabel: order.tableLabel,
    staffName: order.staffName,
    business: businessBlock(settings),
    lines,
    totals: {
      subtotal,
      discount: 0,
      tax: refund.tax,
      total: refund.amount,
      taxMode: order.totals.taxMode,
      taxRate: order.totals.taxRate,
    },
    discountLabel: '',
    taxName: settings.taxName,
    tipTotal: refund.tip,
    grandTotal: refund.amount + refund.tip,
    payments: [
      {
        label: `Refunded to ${METHOD_LABEL[refund.method].toLowerCase()}`,
        amount: refund.amount,
        tip: refund.tip,
        tendered: 0,
        change: 0,
        reference: refund.reason,
      },
    ],
    balanceDue: 0,
    footer: settings.receiptFooter,
    currency: settings.currency,
    locale: settings.locale,
    timezone: settings.timezone,
  };
}

export function taxLabel(inv: Pick<Invoice, 'taxName' | 'totals'>): string {
  const rate = `${inv.totals.taxRate}%`;
  return inv.totals.taxMode === 'inclusive'
    ? `Includes ${inv.taxName} (${rate})`
    : `${inv.taxName} (${rate})`;
}

const ORDER_TYPE_LABEL = { dine_in: 'Dine-in', takeaway: 'Takeaway' } as const;

export function orderTypeLabel(type: Invoice['orderType']): string {
  return ORDER_TYPE_LABEL[type];
}

function pad(n: number, len: number): string {
  return String(n).padStart(len, '0');
}

export function formatOrderNumber(n: number): string {
  return `#${pad(n, 3)}`;
}

/** Fixed-width receipt, suitable for thermal printers or sharing as plain text. */
export function renderInvoiceText(inv: Invoice, width = 42): string {
  const money = (c: number) => formatMoney(c, inv.currency, inv.locale);
  const out: string[] = [];
  const center = (s: string) =>
    s.length >= width ? s : ' '.repeat(Math.floor((width - s.length) / 2)) + s;
  const row = (left: string, right: string) => {
    const room = width - right.length - 1;
    const l = left.length > room ? `${left.slice(0, Math.max(0, room - 2))}..` : left;
    return l + ' '.repeat(Math.max(1, width - l.length - right.length)) + right;
  };
  const rule = (ch = '-') => ch.repeat(width);
  const wrap = (s: string, w = width): string[] => {
    const lines: string[] = [];
    let cur = '';
    for (const word of s.split(/\s+/).filter(Boolean)) {
      if (cur && cur.length + 1 + word.length > w) {
        lines.push(cur);
        cur = word;
      } else {
        cur = cur ? `${cur} ${word}` : word;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  };

  out.push(center(inv.business.name));
  if (inv.business.address) out.push(center(inv.business.address));
  if (inv.business.phone) out.push(center(`Tel ${inv.business.phone}`));
  if (inv.business.taxId) out.push(center(inv.business.taxId));
  out.push('', center(inv.title), '');
  out.push(row(inv.kind === 'credit_note' ? 'Credit note' : 'Invoice', inv.number));
  if (inv.relatesTo) out.push(row('Original invoice', inv.relatesTo));
  out.push(row('Order', `${formatOrderNumber(inv.orderNumber)} ${orderTypeLabel(inv.orderType)}`));
  if (inv.tableLabel) out.push(row('Table', inv.tableLabel));
  if (inv.customerName) out.push(row('Customer', inv.customerName));
  out.push(row('Date', formatDateTime(inv.issuedAt, inv.locale, inv.timezone)));
  out.push(row('Served by', inv.staffName));
  if (inv.buyer.name || inv.buyer.taxId || inv.buyer.address) {
    out.push(rule(), 'Bill to:');
    if (inv.buyer.name) out.push(`  ${inv.buyer.name}`);
    if (inv.buyer.taxId) out.push(`  ${inv.buyer.taxId}`);
    if (inv.buyer.address) out.push(...wrap(inv.buyer.address, width - 2).map((x) => `  ${x}`));
  }
  out.push(rule());

  for (const l of inv.lines) {
    out.push(row(`${l.quantity} x ${l.description}`, money(l.total)));
    if (l.modifiers.length)
      out.push(...wrap(l.modifiers.join(', '), width - 3).map((x) => `   ${x}`));
    if (l.note) out.push(...wrap(`Note: ${l.note}`, width - 3).map((x) => `   ${x}`));
  }
  out.push(rule());
  out.push(row('Subtotal', money(inv.totals.subtotal)));
  if (inv.totals.discount > 0)
    out.push(row(inv.discountLabel || 'Discount', `-${money(inv.totals.discount)}`));
  if (inv.totals.taxMode === 'exclusive' && inv.totals.tax > 0) {
    out.push(row(taxLabel(inv), money(inv.totals.tax)));
  }
  out.push(row('TOTAL', money(inv.totals.total)));
  if (inv.totals.taxMode === 'inclusive' && inv.totals.tax > 0) {
    out.push(row(`  ${taxLabel(inv)}`, money(inv.totals.tax)));
  }
  if (inv.tipTotal > 0) {
    out.push(row('Tip', money(inv.tipTotal)), row('Total charged', money(inv.grandTotal)));
  }
  if (inv.payments.length) {
    out.push(rule());
    for (const p of inv.payments) {
      out.push(row(p.label, money(p.amount + p.tip)));
      if (p.card) {
        out.push(
          `  ${p.card.brand} ****${p.card.last4} ${p.card.entry.toUpperCase()}${
            p.card.pinVerified ? ' PIN' : ''
          }`,
          `  Auth ${p.card.authCode}  RRN ${p.card.rrn}`,
        );
      }
      if (p.tendered > 0) out.push(row('  Tendered', money(p.tendered)));
      if (p.change > 0) out.push(row('  Change', money(p.change)));
    }
  }
  if (inv.balanceDue > 0 && inv.status !== 'VOID')
    out.push(row('BALANCE DUE', money(inv.balanceDue)));
  out.push(rule());
  out.push(center(`*** ${inv.status} ***`));
  if (inv.footer) out.push('', ...wrap(inv.footer).map(center));
  return out.join('\n');
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Printable HTML (used for PDF export and browser print). All user text is escaped. */
export function renderInvoiceHtml(inv: Invoice): string {
  const money = (c: number) => escapeHtml(formatMoney(c, inv.currency, inv.locale));
  const e = escapeHtml;
  const rows = inv.lines
    .map(
      (l) =>
        `<tr><td>${l.quantity} &times; ${e(l.description)}${
          l.modifiers.length ? `<div class="sub">${e(l.modifiers.join(', '))}</div>` : ''
        }${l.note ? `<div class="sub">Note: ${e(l.note)}</div>` : ''}</td><td class="r">${money(l.total)}</td></tr>`,
    )
    .join('');
  const payments = inv.payments
    .map(
      (p) =>
        `<tr><td>${e(p.label)}${
          p.card
            ? `<div class="sub">${e(p.card.brand)} ****${e(p.card.last4)} ${e(p.card.entry.toUpperCase())}${
                p.card.pinVerified ? ' PIN' : ''
              } &middot; Auth ${e(p.card.authCode)} &middot; RRN ${e(p.card.rrn)}</div>`
            : ''
        }</td><td class="r">${money(p.amount + p.tip)}</td></tr>`,
    )
    .join('');
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(inv.number)}</title>
<style>
  body{font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#222;max-width:420px;margin:24px auto;padding:0 16px}
  h1{font-size:20px;margin:0;text-align:center} h2{font-size:14px;letter-spacing:2px;text-align:center;margin:16px 0 8px}
  .c{text-align:center;color:#555;font-size:13px} table{width:100%;border-collapse:collapse;font-size:14px}
  td{padding:4px 0;vertical-align:top} .r{text-align:right;white-space:nowrap} .sub{color:#666;font-size:12px;padding-left:12px}
  hr{border:0;border-top:1px dashed #999;margin:10px 0} .total td{font-weight:700;font-size:16px}
  .stamp{text-align:center;font-weight:700;letter-spacing:3px;margin-top:12px}
</style></head><body>
<h1>${e(inv.business.name)}</h1>
<div class="c">${e(inv.business.address)}<br>${e(inv.business.phone)}<br>${e(inv.business.taxId)}</div>
<h2>${e(inv.title)}</h2>
<table>
<tr><td>${inv.kind === 'credit_note' ? 'Credit note' : 'Invoice'}</td><td class="r">${e(inv.number)}</td></tr>
${inv.relatesTo ? `<tr><td>Original invoice</td><td class="r">${e(inv.relatesTo)}</td></tr>` : ''}
<tr><td>Order</td><td class="r">${e(formatOrderNumber(inv.orderNumber))} ${e(orderTypeLabel(inv.orderType))}</td></tr>
${inv.tableLabel ? `<tr><td>Table</td><td class="r">${e(inv.tableLabel)}</td></tr>` : ''}
${inv.customerName ? `<tr><td>Customer</td><td class="r">${e(inv.customerName)}</td></tr>` : ''}
<tr><td>Date</td><td class="r">${e(formatDateTime(inv.issuedAt, inv.locale, inv.timezone))}</td></tr>
<tr><td>Served by</td><td class="r">${e(inv.staffName)}</td></tr>
</table>${
    inv.buyer.name || inv.buyer.taxId || inv.buyer.address
      ? `<hr><div><strong>Bill to</strong><br>${e(inv.buyer.name)}${
          inv.buyer.taxId ? `<br>${e(inv.buyer.taxId)}` : ''
        }${inv.buyer.address ? `<br>${e(inv.buyer.address)}` : ''}</div>`
      : ''
  }<hr><table>${rows}</table><hr><table>
<tr><td>Subtotal</td><td class="r">${money(inv.totals.subtotal)}</td></tr>
${inv.totals.discount > 0 ? `<tr><td>${e(inv.discountLabel || 'Discount')}</td><td class="r">-${money(inv.totals.discount)}</td></tr>` : ''}
${inv.totals.taxMode === 'exclusive' && inv.totals.tax > 0 ? `<tr><td>${e(taxLabel(inv))}</td><td class="r">${money(inv.totals.tax)}</td></tr>` : ''}
<tr class="total"><td>Total</td><td class="r">${money(inv.totals.total)}</td></tr>
${inv.totals.taxMode === 'inclusive' && inv.totals.tax > 0 ? `<tr><td class="sub">${e(taxLabel(inv))}</td><td class="r sub">${money(inv.totals.tax)}</td></tr>` : ''}
${inv.tipTotal > 0 ? `<tr><td>Tip</td><td class="r">${money(inv.tipTotal)}</td></tr><tr class="total"><td>Total charged</td><td class="r">${money(inv.grandTotal)}</td></tr>` : ''}
</table>${payments ? `<hr><table>${payments}</table>` : ''}
${inv.balanceDue > 0 && inv.status !== 'VOID' ? `<table><tr class="total"><td>Balance due</td><td class="r">${money(inv.balanceDue)}</td></tr></table>` : ''}
<hr><div class="stamp">${e(inv.status)}</div>
<p class="c">${e(inv.footer)}</p>
</body></html>`;
}
