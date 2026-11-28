import { formatMoney } from './money';
import { documentTitle } from './regions';
import { validateTaxId, TAX_ID_LABEL } from './taxid';
import type { ComplianceCheck, ComplianceReport, Invoice, Region } from './types';

/**
 * Training-grade rules modelled on public guidance. They are deliberately simplified and are
 * not legal or tax advice, but they teach what a compliant document must contain.
 */
interface Regime {
  name: string;
  /** Totals at or above this (in cents) need a full tax invoice; below it a receipt is enough. */
  fullInvoiceFrom: number;
  /** Totals above this need the buyer's details on the invoice. */
  buyerRequiredFrom: number;
  buyerNeeds: 'name_or_taxid' | 'name_and_address' | 'name_address_taxid';
  addressRequired: boolean;
  sellerTaxIdRequired: boolean;
}

const REGIMES: Record<Region, Regime> = {
  AU: {
    name: 'Australia: GST tax invoice (ATO guidance)',
    fullInvoiceFrom: 8250,
    buyerRequiredFrom: 100000,
    buyerNeeds: 'name_or_taxid',
    addressRequired: false,
    sellerTaxIdRequired: true,
  },
  NZ: {
    name: 'New Zealand: GST tax invoice (IRD guidance)',
    fullInvoiceFrom: 5000,
    buyerRequiredFrom: 100000,
    buyerNeeds: 'name_and_address',
    addressRequired: true,
    sellerTaxIdRequired: true,
  },
  UK: {
    name: 'United Kingdom: VAT invoice (HMRC guidance)',
    fullInvoiceFrom: 0,
    buyerRequiredFrom: 25000,
    buyerNeeds: 'name_and_address',
    addressRequired: true,
    sellerTaxIdRequired: true,
  },
  US: {
    name: 'United States: sales tax receipt (state rules vary)',
    fullInvoiceFrom: 0,
    buyerRequiredFrom: Number.MAX_SAFE_INTEGER,
    buyerNeeds: 'name_or_taxid',
    addressRequired: true,
    sellerTaxIdRequired: false,
  },
  EU: {
    name: 'European Union: VAT invoice (Directive 2006/112/EC)',
    fullInvoiceFrom: 0,
    buyerRequiredFrom: 40000,
    buyerNeeds: 'name_address_taxid',
    addressRequired: true,
    sellerTaxIdRequired: true,
  },
};

const hasText = (s: string) => s.trim().length > 0;

export function checkCompliance(doc: Invoice): ComplianceReport {
  const regime = REGIMES[doc.region];
  const money = (c: number) => formatMoney(c, doc.currency, doc.locale);
  const checks: ComplianceCheck[] = [];
  const add = (id: string, label: string, status: ComplianceCheck['status'], detail: string) =>
    checks.push({ id, label, status, detail });

  const total = doc.totals.total;
  const hasTax = doc.totals.tax > 0;
  const isCredit = doc.kind === 'credit_note';
  const needsFullInvoice = !isCredit && total >= regime.fullInvoiceFrom;

  add(
    'document-type',
    'Document type',
    'info',
    isCredit
      ? `${doc.title}: issued for a refund or correction.`
      : needsFullInvoice
        ? `Total ${money(total)} needs a full ${doc.title.toLowerCase()} if the customer asks.`
        : `Total ${money(total)} is under ${money(regime.fullInvoiceFrom)}: a simple receipt is enough.`,
  );

  add(
    'seller-name',
    'Supplier name',
    hasText(doc.business.name) ? 'pass' : 'fail',
    hasText(doc.business.name) ? doc.business.name : 'The business name is missing.',
  );

  add(
    'seller-address',
    'Supplier address',
    hasText(doc.business.address) ? 'pass' : regime.addressRequired ? 'fail' : 'warn',
    hasText(doc.business.address)
      ? doc.business.address
      : regime.addressRequired
        ? 'This regime expects the supplier address on the document.'
        : 'Not mandatory here, but customers expect it.',
  );

  const sellerId = validateTaxId(doc.region, doc.business.taxId);
  add(
    'seller-tax-id',
    `Supplier ${TAX_ID_LABEL[doc.region]}`,
    sellerId.valid ? 'pass' : regime.sellerTaxIdRequired ? 'fail' : 'warn',
    sellerId.valid
      ? `${sellerId.formatted}: ${sellerId.reason}`
      : `${doc.business.taxId || 'Missing'}: ${sellerId.reason}`,
  );

  const expectedTitle = documentTitle(doc.region, doc.kind, hasTax);
  const titleOk = doc.title.toUpperCase() === expectedTitle;
  const titleMandatory = isCredit || (hasTax && needsFullInvoice && doc.region !== 'US');
  add(
    'title',
    'Document heading',
    titleOk ? 'pass' : titleMandatory ? 'fail' : 'warn',
    titleOk
      ? `"${doc.title}" is the expected heading for ${doc.region}.`
      : `Expected the heading "${expectedTitle}" but found "${doc.title}".`,
  );

  const numberOk = hasText(doc.number) && !/DRAFT/i.test(doc.number);
  add(
    'number',
    'Unique sequential number',
    numberOk ? 'pass' : 'fail',
    numberOk
      ? `${doc.number}: numbers are issued once, in order, with no gaps.`
      : 'Unpaid orders only have a draft number; a real number is issued at payment.',
  );

  const dateOk = !Number.isNaN(new Date(doc.issuedAt).getTime());
  add('date', 'Date of issue', dateOk ? 'pass' : 'fail', dateOk ? doc.issuedAt : 'Missing date.');

  const linesOk =
    doc.lines.length > 0 && doc.lines.every((l) => hasText(l.description) && l.quantity > 0);
  add(
    'lines',
    'Description, quantity and price of each item',
    linesOk ? 'pass' : 'fail',
    linesOk
      ? `${doc.lines.length} line(s) described.`
      : 'A line is missing its description or quantity.',
  );

  const linesSum = doc.lines.reduce((t, l) => t + l.total, 0);
  const expectedTotal =
    doc.totals.taxMode === 'exclusive'
      ? linesSum - doc.totals.discount + doc.totals.tax
      : linesSum - doc.totals.discount;
  if (!isCredit) {
    add(
      'arithmetic',
      'Lines, discount and tax add up to the total',
      expectedTotal === total ? 'pass' : 'fail',
      expectedTotal === total
        ? `${money(linesSum)} less ${money(doc.totals.discount)} discount${
            doc.totals.taxMode === 'exclusive' ? ` plus ${money(doc.totals.tax)} tax` : ''
          } = ${money(total)}.`
        : `Lines give ${money(expectedTotal)} but the total says ${money(total)}.`,
    );
  }

  if (hasTax) {
    const rate = doc.totals.taxRate / 100;
    const ceiling =
      doc.totals.taxMode === 'inclusive'
        ? (total * rate) / (1 + rate) + 1
        : (total - doc.totals.tax) * rate + 1;
    add(
      'tax-shown',
      `${doc.taxName} amount and rate shown`,
      'pass',
      `${doc.taxName} ${doc.totals.taxRate}%: ${money(doc.totals.tax)} (${
        doc.totals.taxMode === 'inclusive' ? 'included in the price' : 'added to the price'
      }).`,
    );
    add(
      'tax-math',
      `${doc.taxName} amount is plausible`,
      doc.totals.tax <= ceiling ? 'pass' : 'fail',
      doc.totals.tax <= ceiling
        ? `Never more than ${doc.totals.taxRate}% of the taxable value.`
        : `${doc.taxName} of ${money(doc.totals.tax)} is higher than ${doc.totals.taxRate}% allows.`,
    );
  } else if (doc.totals.taxRate > 0 && total > 0) {
    add(
      'tax-shown',
      `${doc.taxName} amount`,
      'warn',
      `No ${doc.taxName} is charged. That is only correct if every item is tax-free or zero-rated.`,
    );
  }

  const buyerGiven = hasText(doc.buyer.name) || hasText(doc.buyer.taxId);
  const buyerFull = hasText(doc.buyer.name) && hasText(doc.buyer.address);
  const buyerNeeded = !isCredit && total >= regime.buyerRequiredFrom;
  if (buyerNeeded) {
    const ok =
      regime.buyerNeeds === 'name_or_taxid'
        ? buyerGiven
        : regime.buyerNeeds === 'name_and_address'
          ? buyerFull
          : buyerFull && hasText(doc.buyer.taxId);
    add(
      'buyer',
      "Buyer's details",
      ok ? 'pass' : 'fail',
      ok
        ? `Billed to ${doc.buyer.name || doc.buyer.taxId}.`
        : `Above ${money(regime.buyerRequiredFrom)} the buyer must be identified (${
            regime.buyerNeeds === 'name_or_taxid'
              ? 'name or tax ID'
              : regime.buyerNeeds === 'name_and_address'
                ? 'name and address'
                : 'name, address and VAT ID'
          }). Attach a customer to the order.`,
    );
  } else {
    add(
      'buyer',
      "Buyer's details",
      'info',
      hasText(doc.buyer.name)
        ? `Billed to ${doc.buyer.name}.`
        : `Not required below ${money(Math.min(regime.buyerRequiredFrom, 99999999))}.`,
    );
  }

  if (hasText(doc.buyer.taxId)) {
    const buyerId = validateTaxId(doc.region, doc.buyer.taxId);
    add(
      'buyer-tax-id',
      `Buyer ${TAX_ID_LABEL[doc.region]}`,
      buyerId.valid ? 'pass' : 'fail',
      `${buyerId.valid ? buyerId.formatted : doc.buyer.taxId}: ${buyerId.reason}`,
    );
  }

  if (isCredit) {
    add(
      'credit-reference',
      'Refers to the original invoice',
      doc.relatesTo ? 'pass' : 'fail',
      doc.relatesTo
        ? `Adjusts ${doc.relatesTo}.`
        : 'A credit note must identify the invoice it corrects.',
    );
  }

  if (doc.tipTotal > 0) {
    add(
      'tips',
      'Tips shown separately',
      'info',
      'A voluntary tip is not part of the taxable price, so it is listed after the tax.',
    );
  }

  if (!isCredit && (doc.status === 'UNPAID' || doc.status === 'VOID')) {
    add(
      'status',
      'Payment status',
      'warn',
      `This order is ${doc.status.toLowerCase()}; a tax invoice is normally issued once paid.`,
    );
  }

  const failed = checks.filter((c) => c.status === 'fail').length;
  const warnings = checks.filter((c) => c.status === 'warn').length;
  return {
    region: doc.region,
    regime: regime.name,
    documentType: doc.title,
    checks,
    compliant: failed === 0,
    failed,
    warnings,
  };
}
