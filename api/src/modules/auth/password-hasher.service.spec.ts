import { describe, expect, it } from 'vitest';
import { PasswordHasher } from './password-hasher.service.js';

const hasher = new PasswordHasher();
const PASSWORD = 'correct horse battery staple';

describe('PasswordHasher (scrypt)', () => {
  it('hashes with the documented format and verifies', async () => {
    const hash = await hasher.hash(PASSWORD);

    expect(hash).toMatch(
      /^scrypt\$ln=16,r=8,p=1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/,
    );
    expect(hash).not.toContain(PASSWORD);
    expect(await hasher.verify(PASSWORD, hash)).toBe(true);
    expect(await hasher.verify('wrong password', hash)).toBe(false);
  });

  it('salts every hash', async () => {
    const first = await hasher.hash(PASSWORD);
    const second = await hasher.hash(PASSWORD);

    expect(first).not.toBe(second);
    expect(await hasher.verify(PASSWORD, first)).toBe(true);
    expect(await hasher.verify(PASSWORD, second)).toBe(true);
  });

  it('rejects empty, unknown and malformed hashes without throwing', async () => {
    expect(await hasher.verify(PASSWORD, null)).toBe(false);
    expect(await hasher.verify(PASSWORD, '')).toBe(false);
    expect(await hasher.verify(PASSWORD, 'bcrypt$whatever')).toBe(false);
    expect(
      await hasher.verify(PASSWORD, 'scrypt$ln=16,r=8,p=1$only3parts'),
    ).toBe(false);
  });

  it('does not need a rehash for current parameters', async () => {
    const hash = await hasher.hash(PASSWORD);
    expect(hasher.needsRehash(hash)).toBe(false);
  });

  it('flags weaker parameters for a rehash', () => {
    expect(hasher.needsRehash('scrypt$ln=14,r=8,p=1$c2FsdA$a2V5')).toBe(true);
    expect(hasher.needsRehash('not-a-hash')).toBe(true);
  });

  it('normalises unicode consistently', async () => {
    const composed = 'pässwörd-with-ünicode-123';
    const decomposed = composed.normalize('NFD');
    const hash = await hasher.hash(composed);

    expect(await hasher.verify(decomposed, hash)).toBe(true);
  });
});
