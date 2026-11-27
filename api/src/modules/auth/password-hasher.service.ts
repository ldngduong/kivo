import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';
import { Injectable } from '@nestjs/common';

const scrypt = promisify(scryptCallback) as (
  password: string | Buffer,
  salt: Buffer,
  keyLength: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

/**
 * scrypt parameters. N=2^16 uses roughly 64 MiB per hash and takes a few
 * hundred milliseconds, which is a reasonable trade-off for a self-hosted,
 * single-user application. The parameters are stored in every hash so they can
 * be raised later: `needsRehash()` tells the login path to upgrade.
 */
const PARAMS = { N: 1 << 16, r: 8, p: 1 } as const;
const LOG_N = 16;
const KEY_LENGTH = 32;
const SALT_BYTES = 16;
const MAX_MEMORY = 256 * 1024 * 1024;
const SCHEME = 'scrypt';

/** Used to spend the same time when the account does not exist. */
const DUMMY_SALT = Buffer.alloc(SALT_BYTES, 7);

interface ParsedHash {
  N: number;
  r: number;
  p: number;
  salt: Buffer;
  key: Buffer;
}

/**
 * Password hashing with Node's built-in scrypt (memory-hard, no native
 * dependency). Format:
 * `scrypt$ln=16,r=8,p=1$<salt base64url>$<key base64url>`.
 */
@Injectable()
export class PasswordHasher {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    const key = await this.derive(password, salt, PARAMS);
    return [
      SCHEME,
      `ln=${LOG_N},r=${PARAMS.r},p=${PARAMS.p}`,
      salt.toString('base64url'),
      key.toString('base64url'),
    ].join('$');
  }

  async verify(
    password: string,
    stored: string | null | undefined,
  ): Promise<boolean> {
    if (!stored) {
      await this.verifyDummy(password);
      return false;
    }
    const parsed = this.parse(stored);
    if (!parsed) {
      await this.verifyDummy(password);
      return false;
    }

    const candidate = await this.derive(password, parsed.salt, parsed);
    return (
      candidate.length === parsed.key.length &&
      timingSafeEqual(candidate, parsed.key)
    );
  }

  /** True when the stored hash uses weaker parameters than the current ones. */
  needsRehash(stored: string): boolean {
    const parsed = this.parse(stored);
    return (
      parsed === null ||
      parsed.N !== PARAMS.N ||
      parsed.r !== PARAMS.r ||
      parsed.p !== PARAMS.p
    );
  }

  /**
   * Burns the same CPU/memory as a real verification, so an unknown account and
   * a wrong password are indistinguishable by response time.
   */
  async verifyDummy(password: string): Promise<void> {
    await this.derive(password, DUMMY_SALT, PARAMS);
  }

  private async derive(
    password: string,
    salt: Buffer,
    params: { N: number; r: number; p: number },
  ): Promise<Buffer> {
    return scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, {
      ...params,
      maxmem: MAX_MEMORY,
    });
  }

  private parse(stored: string): ParsedHash | null {
    const parts = stored.split('$');
    if (parts.length !== 4 || parts[0] !== SCHEME) {
      return null;
    }
    const match = /^ln=(\d+),r=(\d+),p=(\d+)$/.exec(parts[1]);
    if (!match) {
      return null;
    }
    const [, logN, r, p] = match;
    const N = 2 ** Number(logN);
    if (!Number.isSafeInteger(N) || N <= 1 || N > 2 ** 22) {
      return null;
    }
    const salt = Buffer.from(parts[2], 'base64url');
    const key = Buffer.from(parts[3], 'base64url');
    if (salt.length === 0 || key.length === 0) {
      return null;
    }
    return { N, r: Number(r), p: Number(p), salt, key };
  }
}
