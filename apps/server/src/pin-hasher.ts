import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { PinHasher } from '@mockpos/core';

/** scrypt-based hasher (memory-hard) so a leaked DB can't be brute-forced cheaply. */
export const scryptPinHasher: PinHasher = {
  hash(pin, salt) {
    return new Promise((resolve, reject) => {
      scrypt(pin, salt, 32, (err, key) => (err ? reject(err) : resolve(key.toString('hex'))));
    });
  },
};

export function randomPin(digits = 6): string {
  const max = 10 ** digits;
  const n = randomBytes(6).readUIntBE(0, 6) % max;
  return String(n).padStart(digits, '0');
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
