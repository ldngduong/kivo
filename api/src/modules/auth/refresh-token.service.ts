import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from '../../config/configuration.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';

const REFRESH_KEY_PREFIX = 'myworkspace:refresh:';
const USED_KEY_PREFIX = 'myworkspace:refresh-used:';
export const REVOKED_FAMILY_PREFIX = 'myworkspace:refresh-family-revoked:';
export const USER_REVOKED_BEFORE_PREFIX = 'myworkspace:user-revoked-before:';

/**
 * Two parallel requests may both present the same (still valid) refresh cookie,
 * for example after a page reload. The loser of the atomic claim gets a 401 but
 * does not nuke the family; a replay after this window is treated as theft.
 */
const CONCURRENT_GRACE_MS = 10_000;

const hashToken = (token: string): string =>
  createHash('sha256').update(token, 'utf8').digest('hex');

interface StoredRefreshToken {
  userId: string;
  familyId: string;
  issuedAt?: number;
  expiresAt: string;
  /** Hard cap for the whole rotation chain, independent of rotations. */
  familyExpiresAt: string;
}

interface UsedRefreshToken {
  familyId: string;
  usedAt: number;
}

export interface IssuedRefreshToken {
  token: string;
  familyId: string;
  expiresAt: Date;
}

export interface ConsumedRefreshToken {
  userId: string;
  familyId: string;
  familyExpiresAt: number;
}

/** Raised when an already-rotated token is presented again (token theft). */
export class RefreshTokenReuseError extends Error {
  constructor() {
    super('A rotated refresh token was replayed');
    this.name = 'RefreshTokenReuseError';
  }
}

/**
 * Opaque, rotating refresh tokens.
 *
 * - The cookie carries 256 random bits; Redis stores only their SHA-256 hash.
 * - Every use rotates the token within the same family and revokes the previous
 *   one (atomically removed, then tombstoned for reuse detection).
 * - Replaying an old token revokes the whole family, so a stolen token cannot
 *   outlive the legitimate rotation.
 * - A family has a hard expiry, so rotation never extends a session forever.
 */
@Injectable()
export class RefreshTokenService {
  private readonly logger = new Logger(RefreshTokenService.name);

  constructor(
    private readonly redis: RedisService,
    private readonly config: AppConfigService,
  ) {}

  async issue(
    userId: string,
    family?: { familyId: string; familyExpiresAt: number },
  ): Promise<IssuedRefreshToken> {
    const token = randomBytes(32).toString('base64url');
    const id = hashToken(token);
    const now = Date.now();
    const familyExpiresAt =
      family?.familyExpiresAt ?? now + this.config.refreshTokenTtlMs;
    const expiresAt = Math.min(
      now + this.config.refreshTokenTtlMs,
      familyExpiresAt,
    );
    const familyId = family?.familyId ?? randomUUID();

    if (expiresAt <= now) {
      throw new Error('The refresh token family has expired');
    }

    const record: StoredRefreshToken = {
      userId,
      familyId,
      issuedAt: now,
      expiresAt: new Date(expiresAt).toISOString(),
      familyExpiresAt: new Date(familyExpiresAt).toISOString(),
    };

    await this.redis.set(
      REFRESH_KEY_PREFIX + id,
      JSON.stringify(record),
      expiresAt - now,
    );

    return { token, familyId, expiresAt: new Date(expiresAt) };
  }

  /**
   * Atomically claims (and invalidates) a refresh token.
   *
   * Returns `null` for an unknown, expired, revoked or concurrently-used token;
   * throws `RefreshTokenReuseError` when an old token is replayed after the
   * concurrency grace window.
   */
  async consume(token: string): Promise<ConsumedRefreshToken | null> {
    const id = hashToken(token);

    const usedRaw = await this.redis.get(USED_KEY_PREFIX + id);
    if (usedRaw) {
      const used = this.parseUsed(usedRaw);
      if (used && Date.now() - used.usedAt <= CONCURRENT_GRACE_MS) {
        return null;
      }
      if (used) {
        this.logger.warn(
          `Refresh token replay detected, revoking family ${used.familyId}`,
        );
        await this.revokeFamily(used.familyId);
        throw new RefreshTokenReuseError();
      }
      return null;
    }

    const raw = await this.redis.get(REFRESH_KEY_PREFIX + id);
    if (!raw) {
      return null;
    }
    const record = this.parseRecord(raw);
    if (!record) {
      await this.redis.delete(REFRESH_KEY_PREFIX + id);
      return null;
    }

    if (await this.redis.get(REVOKED_FAMILY_PREFIX + record.familyId)) {
      await this.redis.delete(REFRESH_KEY_PREFIX + id);
      return null;
    }

    const revokedBeforeRaw = await this.redis.get(
      USER_REVOKED_BEFORE_PREFIX + record.userId,
    );
    if (revokedBeforeRaw && (record.issuedAt ?? 0) < Number(revokedBeforeRaw)) {
      await this.redis.delete(REFRESH_KEY_PREFIX + id);
      return null;
    }

    // Only one caller can delete the key; that caller owns the rotation.
    const claimed = await this.redis.deleteCount(REFRESH_KEY_PREFIX + id);
    if (claimed === 0) {
      return null;
    }

    const remaining = Math.max(
      1_000,
      Date.parse(record.expiresAt) - Date.now(),
    );
    await this.redis.set(
      USED_KEY_PREFIX + id,
      JSON.stringify({
        familyId: record.familyId,
        usedAt: Date.now(),
      } satisfies UsedRefreshToken),
      remaining,
    );

    if (Date.parse(record.familyExpiresAt) <= Date.now()) {
      return null;
    }

    return {
      userId: record.userId,
      familyId: record.familyId,
      familyExpiresAt: Date.parse(record.familyExpiresAt),
    };
  }

  /** Returns true when `token` was just rotated within the concurrency grace window. */
  async isInConcurrentGraceWindow(token: string): Promise<boolean> {
    const usedRaw = await this.redis.get(USED_KEY_PREFIX + hashToken(token));
    if (!usedRaw) {
      return false;
    }
    const used = this.parseUsed(usedRaw);
    return Boolean(used && Date.now() - used.usedAt <= CONCURRENT_GRACE_MS);
  }

  /** Revokes all sessions and refresh tokens issued before `timestampMs` for a user. */
  async revokeUserBefore(userId: string, timestampMs: number): Promise<void> {
    await this.redis.set(
      USER_REVOKED_BEFORE_PREFIX + userId,
      String(timestampMs),
      this.config.refreshTokenTtlMs,
    );
  }

  /** Revokes the token's whole family (logout, replay detection). */
  async revoke(token: string): Promise<void> {
    const id = hashToken(token);

    const raw = await this.redis.get(REFRESH_KEY_PREFIX + id);
    if (raw) {
      const record = this.parseRecord(raw);
      await this.redis.delete(REFRESH_KEY_PREFIX + id);
      if (record) {
        await this.revokeFamily(record.familyId);
      }
      return;
    }

    const usedRaw = await this.redis.get(USED_KEY_PREFIX + id);
    const used = usedRaw ? this.parseUsed(usedRaw) : null;
    if (used) {
      await this.revokeFamily(used.familyId);
    }
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.redis.set(
      REVOKED_FAMILY_PREFIX + familyId,
      '1',
      this.config.refreshTokenTtlMs,
    );
  }

  private parseRecord(raw: string): StoredRefreshToken | null {
    try {
      const parsed = JSON.parse(raw) as StoredRefreshToken;
      if (
        typeof parsed.userId !== 'string' ||
        typeof parsed.familyId !== 'string' ||
        typeof parsed.expiresAt !== 'string' ||
        typeof parsed.familyExpiresAt !== 'string'
      ) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  private parseUsed(raw: string): UsedRefreshToken | null {
    try {
      const parsed = JSON.parse(raw) as UsedRefreshToken;
      if (
        typeof parsed.familyId !== 'string' ||
        typeof parsed.usedAt !== 'number'
      ) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }
}
