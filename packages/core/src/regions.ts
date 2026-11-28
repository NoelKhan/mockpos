import type { Region, Settings } from './types';

export interface RegionPreset {
  region: Region;
  label: string;
  patch: Pick<Settings, 'region' | 'currency' | 'locale' | 'taxRate' | 'taxName' | 'taxMode'> &
    Partial<Pick<Settings, 'timezone' | 'taxId'>>;
  /** A valid sample tax ID for demos. */
  sampleTaxId: string;
  /** One-line summary of how tax works in this region. */
  note: string;
}

export const REGION_PRESETS: Record<Region, RegionPreset> = {
  AU: {
    region: 'AU',
    label: 'Australia (GST 10%, tax-inclusive)',
    patch: {
      region: 'AU',
      currency: 'AUD',
      locale: 'en-AU',
      taxRate: 10,
      taxName: 'GST',
      taxMode: 'inclusive',
      timezone: 'Australia/Sydney',
    },
    sampleTaxId: 'ABN 51 824 753 556',
    note: 'Shelf prices include GST. A tax invoice is needed on request above $82.50.',
  },
  NZ: {
    region: 'NZ',
    label: 'New Zealand (GST 15%, tax-inclusive)',
    patch: {
      region: 'NZ',
      currency: 'NZD',
      locale: 'en-NZ',
      taxRate: 15,
      taxName: 'GST',
      taxMode: 'inclusive',
      timezone: 'Pacific/Auckland',
    },
    sampleTaxId: 'GST 49-091-850',
    note: 'Prices include GST. Tax invoices over NZ$50 need the supplier GST number.',
  },
  UK: {
    region: 'UK',
    label: 'United Kingdom (VAT 20%, tax-inclusive)',
    patch: {
      region: 'UK',
      currency: 'GBP',
      locale: 'en-GB',
      taxRate: 20,
      taxName: 'VAT',
      taxMode: 'inclusive',
      timezone: 'Europe/London',
    },
    sampleTaxId: 'VAT GB 980 7806 84',
    note: 'Prices include VAT. Less-detailed VAT invoices are allowed up to £250.',
  },
  US: {
    region: 'US',
    label: 'United States (sales tax added at the till)',
    patch: {
      region: 'US',
      currency: 'USD',
      locale: 'en-US',
      taxRate: 8.875,
      taxName: 'Sales tax',
      taxMode: 'exclusive',
      timezone: 'America/New_York',
    },
    sampleTaxId: 'EIN 12-3456789',
    note: 'Tax is added to the menu price and varies by state and city.',
  },
  EU: {
    region: 'EU',
    label: 'European Union (VAT, tax-inclusive)',
    patch: {
      region: 'EU',
      currency: 'EUR',
      locale: 'en-IE',
      taxRate: 21,
      taxName: 'VAT',
      taxMode: 'inclusive',
      timezone: 'Europe/Dublin',
    },
    sampleTaxId: 'VAT IE6388047V',
    note: 'Prices include VAT; rates differ by country and by product (food vs. drinks).',
  },
};

/** Region-specific document titles. */
export function documentTitle(
  region: Region,
  kind: 'invoice' | 'credit_note',
  hasTax: boolean,
): string {
  if (kind === 'credit_note') {
    return {
      AU: 'ADJUSTMENT NOTE',
      NZ: 'CREDIT NOTE',
      UK: 'VAT CREDIT NOTE',
      US: 'REFUND RECEIPT',
      EU: 'CREDIT NOTE',
    }[region];
  }
  if (!hasTax) return region === 'US' ? 'RECEIPT' : 'INVOICE';
  return { AU: 'TAX INVOICE', NZ: 'TAX INVOICE', UK: 'VAT INVOICE', US: 'RECEIPT', EU: 'INVOICE' }[
    region
  ];
}
