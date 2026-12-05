import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../config/configuration.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import type { SessionRecord } from '../../common/types/request-context.js';
import {
  REVOKED_FAMILY_PREFIX,
  USER_REVOKED_BEFORE_PREFIX,
} from './refresh-token.service.js';

const SESSION_KEY_PREFIX = 'myworkspace:session:';
const USER_SESSIONS_PREFIX = 'myworkspace:user-sessions:';

/** Refresh the sliding expiry at most once a minute, to avoid a write per request. */
const TOUCH_INTERVAL_MS = 60_000;

const hashToken = (token: string): string =>
  createHash('sha256').update(token, 'utf8').digest('hex');

export interface CreateSessionMeta {
  ip?: string;
  userAgent?: string;
  familyId?: string;
}

export interface CreatedSession {
  token: string;
  session: SessionRecord;
}

/**
 * Opaque, Redis-backed sessions. The cookie carries a random 256-bit token; the
 * store keeps only its SHA-256 hash, plus the idle and absolute expiry, so a
 * Redis dump cannot be replayed as browser cookies.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly redis: RedisService,
    private readonly config: AppConfigService,
  ) {}

  async create(
    userId: string,
    meta: CreateSessionMeta = {},
  ): Promise<CreatedSession> {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    const idleExpiresAt = new Date(now + this.config.sessionIdleTtlMs);
    const absoluteExpiresAt = new Date(now + this.config.sessionAbsoluteTtlMs);

    const session: SessionRecord = {
      id: hashToken(token),
      userId,
      createdAt: new Date(now).toISOString(),
      lastActiveAt: new Date(now).toISOString(),
      idleExpiresAt: idleExpiresAt.toISOString(),
      absoluteExpiresAt: absoluteExpiresAt.toISOString(),
      ...(meta.familyId ? { familyId: meta.familyId } : {}),
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.userAgent ? { userAgent: meta.userAgent.slice(0, 255) } : {}),
    };

    await this.redis.set(
      SESSION_KEY_PREFIX + session.id,
      JSON.stringify(session),
      this.ttlFor(session, now),
    );
    await this.trackUserSession(userId, session.id);

    return { token, session };
  }

  async validate(token: string): Promise<SessionRecord | null> {
    const key = SESSION_KEY_PREFIX + hashToken(token);
    const raw = await this.redis.get(key);
    if (!raw) {
      return null;
    }

    let session: SessionRecord;
    try {
      session = JSON.parse(raw) as SessionRecord;
    } catch {
      await this.redis.delete(key);
      return null;
    }

    const now = Date.now();
    if (
      !session.userId ||
      Date.parse(session.absoluteExpiresAt) <= now ||
      Date.parse(session.idleExpiresAt) <= now
    ) {
      await this.redis.delete(key);
      return null;
    }

    if (
      session.familyId &&
      (await this.redis.get(REVOKED_FAMILY_PREFIX + session.familyId))
    ) {
      await this.redis.delete(key);
      return null;
    }

    const revokedBeforeRaw = await this.redis.get(
      USER_REVOKED_BEFORE_PREFIX + session.userId,
    );
    if (
      revokedBeforeRaw &&
      Date.parse(session.createdAt) < Number(revokedBeforeRaw)
    ) {
      await this.redis.delete(key);
      return null;
    }

    if (now - Date.parse(session.lastActiveAt) >= TOUCH_INTERVAL_MS) {
      session.lastActiveAt = new Date(now).toISOString();
      session.idleExpiresAt = new Date(
        Math.min(
          now + this.config.sessionIdleTtlMs,
          Date.parse(session.absoluteExpiresAt),
        ),
      ).toISOString();
      await this.redis.set(
        key,
        JSON.stringify(session),
        this.ttlFor(session, now),
      );
    }

    return session;
  }

  async revoke(token: string): Promise<void> {
    await this.revokeById(hashToken(token));
  }

  /** Revokes by stored id (the SHA-256 hash), used by logout. */
  async revokeById(sessionId: string): Promise<void> {
    const raw = await this.redis.get(SESSION_KEY_PREFIX + sessionId);
    await this.redis.delete(SESSION_KEY_PREFIX + sessionId);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as SessionRecord;
        if (parsed.userId) {
          await this.untrackUserSession(parsed.userId, sessionId);
        }
      } catch {
        // ignore malformed record
      }
    }
  }

  async listActiveForUser(
    userId: string,
    currentSessionId?: string,
  ): Promise<
    Array<{
      id: string;
      createdAt: string;
      lastActiveAt: string;
      ip: string | null;
      userAgent: string | null;
      isCurrent: boolean;
    }>
  > {
    const client = this.redis.client;
    if (!client || typeof client.smembers !== 'function') {
      return [];
    }

    const indexKey = USER_SESSIONS_PREFIX + userId;
    const ids = await client.smembers(indexKey);
    if (ids.length === 0) {
      return [];
    }

    const revokedBeforeRaw = await this.redis.get(
      USER_REVOKED_BEFORE_PREFIX + userId,
    );
    const revokedBefore = revokedBeforeRaw ? Number(revokedBeforeRaw) : 0;
    const now = Date.now();
    const active: Array<{
      id: string;
      createdAt: string;
      lastActiveAt: string;
      ip: string | null;
      userAgent: string | null;
      isCurrent: boolean;
      familyId?: string;
    }> = [];
    const staleIds: string[] = [];

    const keys = ids.map((id) => SESSION_KEY_PREFIX + id);
    const values: Array<string | null> =
      typeof client.mget === 'function' && keys.length > 0
        ? await client.mget(...keys)
        : await Promise.all(keys.map((k) => this.redis.get(k)));

    for (let i = 0; i < ids.length; i += 1) {
      const id = ids[i]!;
      const raw = values[i];
      if (!raw) {
        staleIds.push(id);
        continue;
      }
      try {
        const rec = JSON.parse(raw) as SessionRecord;
        const familyRevoked = rec.familyId
          ? Boolean(await this.redis.get(REVOKED_FAMILY_PREFIX + rec.familyId))
          : false;
        if (
          rec.userId !== userId ||
          familyRevoked ||
          Date.parse(rec.absoluteExpiresAt) <= now ||
          Date.parse(rec.idleExpiresAt) <= now ||
          (revokedBefore > 0 && Date.parse(rec.createdAt) < revokedBefore)
        ) {
          staleIds.push(id);
          await this.redis.delete(SESSION_KEY_PREFIX + id);
          continue;
        }
        active.push({
          id: rec.id,
          createdAt: rec.createdAt,
          lastActiveAt: rec.lastActiveAt,
          ip: rec.ip ?? null,
          userAgent: rec.userAgent ?? null,
          isCurrent: rec.id === currentSessionId,
          familyId: rec.familyId,
        });
      } catch {
        staleIds.push(id);
      }
    }

    if (staleIds.length > 0 && typeof client.srem === 'function') {
      await client.srem(indexKey, ...staleIds).catch(() => undefined);
    }

    return active
      .sort((a, b) => Date.parse(b.lastActiveAt) - Date.parse(a.lastActiveAt))
      .map(({ familyId: _familyId, ...pub }) => {
        void _familyId;
        return pub;
      });
  }

  async revokeUserSession(
    userId: string,
    targetSessionId: string,
  ): Promise<boolean> {
    const raw = await this.redis.get(SESSION_KEY_PREFIX + targetSessionId);
    if (!raw) {
      await this.untrackUserSession(userId, targetSessionId);
      return false;
    }
    let familyId: string | undefined;
    try {
      const rec = JSON.parse(raw) as SessionRecord;
      if (rec.userId !== userId) {
        return false;
      }
      familyId = rec.familyId;
    } catch {
      return false;
    }
    await this.redis.delete(SESSION_KEY_PREFIX + targetSessionId);
    await this.untrackUserSession(userId, targetSessionId);
    if (familyId) {
      await this.redis.set(
        REVOKED_FAMILY_PREFIX + familyId,
        '1',
        this.config.refreshTokenTtlMs,
      );
    }
    return true;
  }

  async revokeOtherSessions(
    userId: string,
    keepSessionId?: string,
  ): Promise<number> {
    const active = await this.listActiveForUser(userId, keepSessionId);
    let count = 0;
    for (const s of active) {
      if (s.id === keepSessionId) continue;
      const revoked = await this.revokeUserSession(userId, s.id);
      if (revoked) {
        count += 1;
      }
    }
    return count;
  }

  private async trackUserSession(
    userId: string,
    sessionId: string,
  ): Promise<void> {
    const client = this.redis.client;
    if (!client || typeof client.sadd !== 'function') {
      return;
    }
    const indexKey = USER_SESSIONS_PREFIX + userId;
    await client.sadd(indexKey, sessionId).catch(() => undefined);
    await client
      .pexpire(indexKey, Math.max(1, this.config.sessionAbsoluteTtlMs))
      .catch(() => undefined);
  }

  private async untrackUserSession(
    userId: string,
    sessionId: string,
  ): Promise<void> {
    const client = this.redis.client;
    if (!client || typeof client.srem !== 'function') {
      return;
    }
    await client
      .srem(USER_SESSIONS_PREFIX + userId, sessionId)
      .catch(() => undefined);
  }

  private ttlFor(session: SessionRecord, now: number): number {
    return Math.max(1, Date.parse(session.idleExpiresAt) - now);
  }
}
