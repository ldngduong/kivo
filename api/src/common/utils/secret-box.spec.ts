import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { open, seal } from './secret-box.js';

describe('secret-box (AES-256-GCM)', () => {
  const key = randomBytes(32);

  it('round-trips a payload', () => {
    const sealed = seal(JSON.stringify({ chatId: '-100123' }), key);
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(open(sealed, key)).toBe('{"chatId":"-100123"}');
  });

  it('produces a different ciphertext each time (random IV)', () => {
    const first = seal('same', key);
    const second = seal('same', key);
    expect(first).not.toBe(second);
    expect(open(first, key)).toBe('same');
    expect(open(second, key)).toBe('same');
  });

  it('rejects a tampered payload', () => {
    const sealed = seal('secret', key);
    const parts = sealed.split('.');
    const tamperedCipher = Buffer.from(parts[2], 'base64url');
    tamperedCipher[0] ^= 0xff;
    const tampered = [
      parts[0],
      parts[1],
      tamperedCipher.toString('base64url'),
      parts[3],
    ].join('.');

    expect(() => open(tampered, key)).toThrow();
  });

  it('rejects the wrong key', () => {
    const sealed = seal('secret', key);
    expect(() => open(sealed, randomBytes(32))).toThrow();
  });

  it('rejects malformed input and wrong key sizes', () => {
    expect(() => open('not-a-sealed-value', key)).toThrow(/Unsupported/);
    expect(() => seal('x', randomBytes(16))).toThrow(/32 bytes/);
  });
});
