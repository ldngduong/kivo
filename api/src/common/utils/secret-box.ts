import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const VERSION = 'v1';

/**
 * Authenticated encryption for small, structured values (notification channel
 * configuration). The key is supplied by configuration and never stored next to
 * the ciphertext, so a database dump alone does not reveal destinations.
 */
export function seal(plaintext: string, key: Buffer): string {
  if (key.length !== 32) {
    throw new Error('Encryption key must be 32 bytes');
  }
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString('base64url'),
    ciphertext.toString('base64url'),
    authTag.toString('base64url'),
  ].join('.');
}

export function open(sealed: string, key: Buffer): string {
  if (key.length !== 32) {
    throw new Error('Encryption key must be 32 bytes');
  }
  const parts = sealed.split('.');
  if (parts.length !== 4) {
    throw new Error('Unsupported encrypted payload');
  }
  const [version, ivPart, ciphertextPart, tagPart] = parts;
  if (
    version !== VERSION ||
    !ivPart ||
    ciphertextPart === undefined ||
    !tagPart
  ) {
    throw new Error('Unsupported encrypted payload');
  }
  const iv = Buffer.from(ivPart, 'base64url');
  if (iv.length !== IV_BYTES) {
    throw new Error('Unsupported encrypted payload');
  }
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextPart, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
