import type { CardDetails, CardEntry, Cents } from '@mockpos/core';

/**
 * Pure simulation of a card terminal. No network, no real cards: just the behaviours a cashier
 * has to handle (contactless limits, PIN entry, and the usual decline reasons).
 */

export type Scenario = 'approve' | 'nofunds' | 'declined' | 'expired' | 'stolen' | 'timeout';

export interface TestCard {
  id: string;
  label: string;
  brand: string;
  last4: string;
  scenario: Scenario;
  /** What the trainee should learn from this card. */
  hint: string;
}

export const TEST_CARDS: TestCard[] = [
  {
    id: 'visa',
    label: 'Visa ...4242',
    brand: 'VISA',
    last4: '4242',
    scenario: 'approve',
    hint: 'Always approves.',
  },
  {
    id: 'mastercard',
    label: 'Mastercard ...4444',
    brand: 'MASTERCARD',
    last4: '4444',
    scenario: 'approve',
    hint: 'Always approves.',
  },
  {
    id: 'amex',
    label: 'Amex ...0005',
    brand: 'AMEX',
    last4: '0005',
    scenario: 'approve',
    hint: 'Always approves.',
  },
  {
    id: 'nofunds',
    label: 'Insufficient funds',
    brand: 'VISA',
    last4: '9995',
    scenario: 'nofunds',
    hint: 'Declined: ask for another card or cash.',
  },
  {
    id: 'declined',
    label: 'Generic decline',
    brand: 'MASTERCARD',
    last4: '0002',
    scenario: 'declined',
    hint: 'Declined: the bank will not say why.',
  },
  {
    id: 'expired',
    label: 'Expired card',
    brand: 'VISA',
    last4: '0069',
    scenario: 'expired',
    hint: 'Declined: the card is out of date.',
  },
  {
    id: 'stolen',
    label: 'Reported stolen',
    brand: 'VISA',
    last4: '9979',
    scenario: 'stolen',
    hint: 'Do not argue; follow venue policy.',
  },
  {
    id: 'timeout',
    label: 'Bank not responding',
    brand: 'VISA',
    last4: '3220',
    scenario: 'timeout',
    hint: 'Terminal times out: retry or use another method.',
  },
];

/** Contactless payments above this need the card inserted and a PIN. */
export const CONTACTLESS_LIMIT: Cents = 10000;
/** PIN accepted by every test card. */
export const TEST_PIN = '1234';
export const MAX_PIN_ATTEMPTS = 3;

export interface TerminalInput {
  amount: Cents;
  entry: CardEntry;
  card: TestCard;
  /** PIN typed so far (omit on the first call). */
  pin?: string;
  /** Wrong PIN attempts already made. */
  pinAttempts?: number;
  terminalId?: string;
  rand?: () => number;
}

export interface TerminalStep {
  label: string;
}

export type TerminalResult =
  | { status: 'needs_pin'; steps: TerminalStep[]; reason: string }
  | { status: 'approved'; steps: TerminalStep[]; card: CardDetails }
  | {
      status: 'declined';
      steps: TerminalStep[];
      code: string;
      message: string;
      /** What the cashier should do next. */
      advice: string;
      /** Worth trying again with the same card (e.g. insert instead of tap). */
      retryable: boolean;
      pinAttempts?: number;
    };

const ALNUM = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';

function authCode(rand: () => number): string {
  return Array.from({ length: 6 }, () => ALNUM[Math.floor(rand() * ALNUM.length)]).join('');
}

function rrn(rand: () => number): string {
  return Array.from({ length: 12 }, () => Math.floor(rand() * 10)).join('');
}

export function pinRequired(input: Pick<TerminalInput, 'amount' | 'entry'>): boolean {
  return input.entry === 'chip' && input.amount > CONTACTLESS_LIMIT;
}

export function runTerminal(input: TerminalInput): TerminalResult {
  const rand = input.rand ?? Math.random;
  const steps: TerminalStep[] = [{ label: 'Present card' }, { label: 'Reading card' }];
  const decline = (
    code: string,
    message: string,
    advice: string,
    retryable = false,
    pinAttempts?: number,
  ): TerminalResult => ({
    status: 'declined',
    steps: [...steps, { label: message }],
    code,
    message,
    advice,
    retryable,
    pinAttempts,
  });

  if (input.card.scenario === 'timeout') {
    steps.push({ label: 'Contacting bank' });
    return decline(
      '91',
      'No response from the bank',
      'Try again, or ask for another payment method.',
      true,
    );
  }
  if (input.entry === 'tap' && input.amount > CONTACTLESS_LIMIT) {
    return decline(
      '1A',
      'Contactless limit exceeded',
      'Ask the customer to insert or swipe the card instead.',
      true,
    );
  }
  if (input.card.scenario === 'expired') {
    return decline('54', 'Expired card', 'Ask for a different card or another payment method.');
  }

  if (pinRequired(input)) {
    if (input.pin === undefined) {
      return {
        status: 'needs_pin',
        steps: [...steps, { label: 'Enter PIN' }],
        reason: 'PIN required for this amount',
      };
    }
    steps.push({ label: 'Checking PIN' });
    if (input.pin !== TEST_PIN) {
      const attempts = (input.pinAttempts ?? 0) + 1;
      if (attempts >= MAX_PIN_ATTEMPTS) {
        return decline(
          '75',
          'PIN tries exceeded',
          'The card is blocked for PIN use. Use another card or cash.',
          false,
          attempts,
        );
      }
      return decline(
        '55',
        'Incorrect PIN',
        `${MAX_PIN_ATTEMPTS - attempts} ${MAX_PIN_ATTEMPTS - attempts === 1 ? 'try' : 'tries'} left. Let the customer re-enter.`,
        true,
        attempts,
      );
    }
  }

  steps.push({ label: 'Contacting bank' });
  switch (input.card.scenario) {
    case 'nofunds':
      return decline(
        '51',
        'Insufficient funds',
        'Offer another card or cash. Do not say how much is on the card.',
      );
    case 'declined':
      return decline(
        '05',
        'Declined by bank',
        'Ask the customer to contact their bank or use another method.',
      );
    case 'stolen':
      return decline(
        '43',
        'Card reported lost or stolen',
        'Stay calm, do not accuse anyone, and follow your venue policy.',
      );
    default:
      break;
  }

  steps.push({ label: 'Approved' });
  return {
    status: 'approved',
    steps,
    card: {
      brand: input.card.brand,
      last4: input.card.last4,
      entry: input.entry,
      authCode: authCode(rand),
      rrn: rrn(rand),
      terminalId: input.terminalId ?? 'T-001',
      pinVerified: pinRequired(input),
    },
  };
}
