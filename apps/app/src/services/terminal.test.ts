import { describe, expect, it } from 'vitest';
import {
  CONTACTLESS_LIMIT,
  MAX_PIN_ATTEMPTS,
  TEST_CARDS,
  TEST_PIN,
  pinRequired,
  runTerminal,
} from './terminal';

const card = (id: string) => TEST_CARDS.find((c) => c.id === id)!;
let seed = 1;
const rand = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

describe('card terminal simulator', () => {
  it('approves a normal tap with an auth code and RRN', () => {
    const r = runTerminal({ amount: 650, entry: 'tap', card: card('visa'), rand });
    expect(r.status).toBe('approved');
    if (r.status !== 'approved') return;
    expect(r.card).toMatchObject({
      brand: 'VISA',
      last4: '4242',
      entry: 'tap',
      pinVerified: false,
    });
    expect(r.card.authCode).toMatch(/^[A-Z0-9]{6}$/);
    expect(r.card.rrn).toMatch(/^\d{12}$/);
    expect(r.steps.map((s) => s.label)).toEqual([
      'Present card',
      'Reading card',
      'Contacting bank',
      'Approved',
    ]);
  });

  it('declines contactless above the limit and says to insert or swipe', () => {
    const r = runTerminal({
      amount: CONTACTLESS_LIMIT + 1,
      entry: 'tap',
      card: card('visa'),
      rand,
    });
    expect(r).toMatchObject({ status: 'declined', code: '1A', retryable: true });
    expect(
      runTerminal({ amount: CONTACTLESS_LIMIT, entry: 'tap', card: card('visa'), rand }).status,
    ).toBe('approved');
  });

  it('asks for a PIN when inserting a card above the limit', () => {
    expect(pinRequired({ amount: CONTACTLESS_LIMIT + 1, entry: 'chip' })).toBe(true);
    expect(pinRequired({ amount: 500, entry: 'chip' })).toBe(false);
    expect(pinRequired({ amount: CONTACTLESS_LIMIT + 1, entry: 'swipe' })).toBe(false);
    const first = runTerminal({ amount: 20000, entry: 'chip', card: card('visa'), rand });
    expect(first.status).toBe('needs_pin');
    const ok = runTerminal({
      amount: 20000,
      entry: 'chip',
      card: card('visa'),
      pin: TEST_PIN,
      rand,
    });
    expect(ok.status === 'approved' && ok.card.pinVerified).toBe(true);
  });

  it('counts wrong PIN attempts and blocks the card after three', () => {
    const base = { amount: 20000, entry: 'chip' as const, card: card('visa'), rand };
    let attempts = 0;
    for (let i = 1; i < MAX_PIN_ATTEMPTS; i++) {
      const r = runTerminal({ ...base, pin: '0000', pinAttempts: attempts });
      expect(r).toMatchObject({ status: 'declined', code: '55', retryable: true, pinAttempts: i });
      attempts = i;
    }
    expect(runTerminal({ ...base, pin: '0000', pinAttempts: attempts })).toMatchObject({
      code: '75',
      retryable: false,
    });
  });

  it.each([
    ['nofunds', '51'],
    ['declined', '05'],
    ['expired', '54'],
    ['stolen', '43'],
    ['timeout', '91'],
  ])('simulates the %s card', (id, code) => {
    const r = runTerminal({ amount: 800, entry: 'chip', card: card(id), rand });
    expect(r).toMatchObject({ status: 'declined', code });
    if (r.status === 'declined') expect(r.advice.length).toBeGreaterThan(10);
  });

  it('only the timeout case is worth retrying as-is', () => {
    const t = runTerminal({ amount: 800, entry: 'chip', card: card('timeout'), rand });
    const n = runTerminal({ amount: 800, entry: 'chip', card: card('nofunds'), rand });
    expect(t.status === 'declined' && t.retryable).toBe(true);
    expect(n.status === 'declined' && n.retryable).toBe(false);
  });
});
