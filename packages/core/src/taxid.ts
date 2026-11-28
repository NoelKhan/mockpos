import type { Region } from './types';

export interface TaxIdResult {
  valid: boolean;
  /** Human-friendly formatting when valid, otherwise the cleaned input. */
  formatted: string;
  /** Short explanation shown to trainees. */
  reason: string;
}

const digitsOf = (value: string) => value.replace(/\D/g, '');

/** Australian Business Number: 11 digits, weighted checksum modulo 89. */
export function validateABN(input: string): TaxIdResult {
  const digits = digitsOf(input);
  if (digits.length !== 11) {
    return { valid: false, formatted: digits, reason: 'An ABN has 11 digits.' };
  }
  const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  const nums = digits.split('').map(Number);
  nums[0] = (nums[0] as number) - 1;
  const sum = nums.reduce((total, d, i) => total + d * (weights[i] as number), 0);
  const valid = sum % 89 === 0;
  const formatted = `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  return {
    valid,
    formatted: valid ? formatted : digits,
    reason: valid ? 'ABN checksum is valid.' : 'ABN checksum failed (a digit is wrong).',
  };
}

/** New Zealand IRD / GST number: 8 or 9 digits with a modulus-11 check digit. */
export function validateNZIRD(input: string): TaxIdResult {
  const digits = digitsOf(input);
  if (digits.length < 8 || digits.length > 9) {
    return { valid: false, formatted: digits, reason: 'An IRD number has 8 or 9 digits.' };
  }
  const padded = digits.padStart(9, '0');
  const value = parseInt(padded, 10);
  if (value < 10_000_000 || value > 150_000_000) {
    return { valid: false, formatted: digits, reason: 'IRD number is outside the issued range.' };
  }
  const nums = padded.split('').map(Number);
  const check = nums[8] as number;
  const compute = (weights: number[]) => {
    const sum = weights.reduce((t, w, i) => t + w * (nums[i] as number), 0);
    const remainder = sum % 11;
    return remainder === 0 ? 0 : 11 - remainder;
  };
  let expected = compute([3, 2, 7, 6, 5, 4, 3, 2]);
  if (expected === 10) expected = compute([7, 4, 3, 2, 5, 2, 7, 6]);
  const valid = expected !== 10 && expected === check;
  const formatted = `${padded.slice(0, 3)}-${padded.slice(3, 6)}-${padded.slice(6)}`;
  return {
    valid,
    formatted: valid ? formatted : digits,
    reason: valid ? 'IRD check digit is valid.' : 'IRD check digit failed.',
  };
}

/** UK VAT registration number (9-digit standard form) with the modulus-97 check. */
export function validateUKVAT(input: string): TaxIdResult {
  const cleaned = input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^VAT/, '')
    .replace(/^GB/, '');
  if (!/^\d{9}$/.test(cleaned)) {
    return {
      valid: false,
      formatted: cleaned,
      reason: 'A UK VAT number is GB followed by 9 digits.',
    };
  }
  const nums = cleaned.split('').map(Number);
  const weighted = nums.slice(0, 7).reduce((t, d, i) => t + d * (8 - i), 0);
  const check = parseInt(cleaned.slice(7), 10);
  // Numbers issued after 2010 use an offset of 55 on the same modulus-97 test.
  const valid = (weighted + check) % 97 === 0 || (weighted + check + 55) % 97 === 0;
  const formatted = `GB ${cleaned.slice(0, 3)} ${cleaned.slice(3, 7)} ${cleaned.slice(7)}`;
  return {
    valid,
    formatted: valid ? formatted : cleaned,
    reason: valid ? 'VAT number check digits are valid.' : 'VAT number check digits failed.',
  };
}

/** US Employer Identification Number: 9 digits written NN-NNNNNNN. */
export function validateEIN(input: string): TaxIdResult {
  const digits = digitsOf(input);
  const valid =
    digits.length === 9 && !/^(00|07|08|09|17|18|19|28|29|49|69|70|78|79|89|96|97)/.test(digits);
  return {
    valid,
    formatted: valid ? `${digits.slice(0, 2)}-${digits.slice(2)}` : digits,
    reason: valid
      ? 'EIN format is valid.'
      : 'An EIN has 9 digits (NN-NNNNNNN). Sales tax permits use state-specific numbers.',
  };
}

/** EU VAT identification number: two-letter country code plus 8-12 alphanumerics (format only). */
export function validateEUVAT(input: string): TaxIdResult {
  const cleaned = input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^VAT/, '');
  const valid = /^[A-Z]{2}[A-Z0-9]{8,12}$/.test(cleaned);
  return {
    valid,
    formatted: cleaned,
    reason: valid
      ? 'VAT ID format is valid (the number is not checked against VIES).'
      : 'An EU VAT ID is a 2-letter country code followed by 8-12 characters.',
  };
}

export function validateTaxId(region: Region, input: string): TaxIdResult {
  if (!input.trim()) return { valid: false, formatted: '', reason: 'No tax ID entered.' };
  switch (region) {
    case 'AU':
      return validateABN(input);
    case 'NZ':
      return validateNZIRD(input);
    case 'UK':
      return validateUKVAT(input);
    case 'US':
      return validateEIN(input);
    case 'EU':
      return validateEUVAT(input);
  }
}

export const TAX_ID_LABEL: Record<Region, string> = {
  AU: 'ABN',
  NZ: 'GST (IRD) number',
  UK: 'VAT number',
  US: 'EIN / tax permit',
  EU: 'VAT ID',
};
