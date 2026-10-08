import { describe, expect, it } from 'vitest';
import { sha256Hex, defaultPinHasher } from './hash';
import { formatMoney, parseMoney } from './money';
import { addDays, businessDate } from './time';

describe('sha256Hex', () => {
  it('matches NIST vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
  });

  it('handles multi-byte characters', () => {
    expect(sha256Hex('café')).toHaveLength(64);
  });
});

describe('defaultPinHasher', () => {
  it('is deterministic per salt and differs between salts', async () => {
    const a = await defaultPinHasher.hash('1234', 's1');
    expect(await defaultPinHasher.hash('1234', 's1')).toBe(a);
    expect(await defaultPinHasher.hash('1234', 's2')).not.toBe(a);
  });
});

describe('money', () => {
  it('formats and parses', () => {
    expect(formatMoney(1250, 'USD', 'en-US')).toBe('$12.50');
    expect(parseMoney('$12.5')).toBe(1250);
    expect(parseMoney('12')).toBe(1200);
    expect(parseMoney('0.07')).toBe(7);
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('1.2.3')).toBeNull();
  });
});

describe('time', () => {
  it('computes the business date in the venue timezone', () => {
    const instant = '2026-10-08T23:30:00Z';
    expect(businessDate(instant, 'UTC')).toBe('2026-10-08');
    expect(businessDate(instant, 'Australia/Sydney')).toBe('2026-10-09');
    expect(businessDate(instant, 'Not/AZone')).toBe('2026-10-08');
  });

  it('adds days across month boundaries', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});
