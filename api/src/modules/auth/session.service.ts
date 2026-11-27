import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../config/configuration.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import type { SessionRecord } from '../../common/types/request-context.js';

const SESSION_KEY_PREFIX = 'myworkspace:session:';

/** Refresh the sliding expiry at most once a minute, to avoid a write per request. */
const TOUCH_INTERVAL_MS = 60_000;

const hashToken = (token: string): string =>
  createHash('sha256').update(token, 'utf8').digest('hex');

export interface CreateSessionMeta {
  ip?: string;
  userAgent?: string;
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
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.userAgent ? { userAgent: meta.userAgent.slice(0, 255) } : {}),
    };

    await this.redis.set(
      SESSION_KEY_PREFIX + session.id,
      JSON.stringify(session),
      this.ttlFor(session, now),
    );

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
    await this.redis.delete(SESSION_KEY_PREFIX + hashToken(token));
  }

  /** Revokes by stored id (the SHA-256 hash), used by logout. */
  async revokeById(sessionId: string): Promise<void> {
    await this.redis.delete(SESSION_KEY_PREFIX + sessionId);
  }

  private ttlFor(session: SessionRecord, now: number): number {
    return Math.max(1, Date.parse(session.idleExpiresAt) - now);
  }
}
