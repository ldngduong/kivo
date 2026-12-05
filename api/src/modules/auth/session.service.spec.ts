import { describe, expect, it } from 'vitest';
import type { AppConfigService } from '../../config/configuration.js';
import type { RedisService } from '../../infrastructure/redis/redis.service.js';
import { SessionService } from './session.service.js';
import { REVOKED_FAMILY_PREFIX } from './refresh-token.service.js';

/** In-memory stand-in for the Redis client, with TTL semantics. */
class FakeRedis {
  private readonly store = new Map<
    string,
    { value: string; expiresAt: number }
  >();

  get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!entry) {
      return Promise.resolve(null);
    }
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return Promise.resolve(null);
    }
    return Promise.resolve(entry.value);
  }

  set(key: string, value: string, ttlMs: number): Promise<void> {
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
    return Promise.resolve();
  }

  delete(key: string): Promise<void> {
    this.store.delete(key);
    return Promise.resolve();
  }

  keys(): string[] {
    return [...this.store.keys()];
  }

  raw(key: string): string | undefined {
    return this.store.get(key)?.value;
  }
}

const config = {
  sessionIdleTtlMs: 60_000,
  sessionAbsoluteTtlMs: 5 * 60_000,
  refreshTokenTtlMs: 10 * 60_000,
} as unknown as AppConfigService;

const build = (): { sessions: SessionService; redis: FakeRedis } => {
  const redis = new FakeRedis();
  const sessions = new SessionService(
    {
      get: redis.get.bind(redis),
      set: redis.set.bind(redis),
      delete: redis.delete.bind(redis),
    } as unknown as RedisService,
    config,
  );
  return { sessions, redis };
};

describe('SessionService', () => {
  it('stores only a hash of the token', async () => {
    const { sessions, redis } = build();
    const { token, session } = await sessions.create('user-1');

    expect(token.length).toBeGreaterThanOrEqual(43);
    expect(redis.keys()).toHaveLength(1);
    expect(redis.keys()[0]).toBe(`myworkspace:session:${session.id}`);
    expect(redis.keys()[0]).not.toContain(token);
    expect(redis.raw(redis.keys()[0])).not.toContain(token);
  });

  it('validates a live session and returns its user', async () => {
    const { sessions } = build();
    const { token } = await sessions.create('user-1', { userAgent: 'vitest' });

    const record = await sessions.validate(token);
    expect(record?.userId).toBe('user-1');
    expect(record?.userAgent).toBe('vitest');
  });

  it('rejects unknown tokens', async () => {
    const { sessions } = build();
    expect(await sessions.validate('not-a-real-token')).toBeNull();
  });

  it('enforces the idle expiry server-side', async () => {
    const { sessions, redis } = build();
    const { token, session } = await sessions.create('user-1');

    const stored = JSON.parse(
      redis.raw(`myworkspace:session:${session.id}`) as string,
    );
    stored.idleExpiresAt = new Date(Date.now() - 1).toISOString();
    await redis.set(
      `myworkspace:session:${session.id}`,
      JSON.stringify(stored),
      60_000,
    );

    expect(await sessions.validate(token)).toBeNull();
    expect(redis.keys()).toHaveLength(0);
  });

  it('enforces the absolute expiry even when active', async () => {
    const { sessions, redis } = build();
    const { token, session } = await sessions.create('user-1');

    const stored = JSON.parse(
      redis.raw(`myworkspace:session:${session.id}`) as string,
    );
    stored.absoluteExpiresAt = new Date(Date.now() - 1).toISOString();
    await redis.set(
      `myworkspace:session:${session.id}`,
      JSON.stringify(stored),
      60_000,
    );

    expect(await sessions.validate(token)).toBeNull();
  });

  it('revokes a session by token and by stored id', async () => {
    const { sessions, redis } = build();
    const first = await sessions.create('user-1');
    const second = await sessions.create('user-1');

    await sessions.revoke(first.token);
    expect(await sessions.validate(first.token)).toBeNull();

    await sessions.revokeById(second.session.id);
    expect(await sessions.validate(second.token)).toBeNull();
    expect(redis.keys()).toHaveLength(0);
  });

  it('deletes a corrupted session record instead of trusting it', async () => {
    const { sessions, redis } = build();
    const { token, session } = await sessions.create('user-1');
    await redis.set(`myworkspace:session:${session.id}`, '{not-json', 60_000);

    expect(await sessions.validate(token)).toBeNull();
    expect(redis.raw(`myworkspace:session:${session.id}`)).toBeUndefined();
  });

  it('marks the refresh family as revoked when revoking a user session', async () => {
    const { sessions, redis } = build();
    const { token, session } = await sessions.create('user-1', {
      familyId: 'fam-123',
    });

    const revoked = await sessions.revokeUserSession('user-1', session.id);
    expect(revoked).toBe(true);
    expect(await sessions.validate(token)).toBeNull();
    expect(redis.raw(`${REVOKED_FAMILY_PREFIX}fam-123`)).toBe('1');
  });
});
