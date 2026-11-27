import { describe, expect, it } from 'vitest';
import type { AppConfigService } from '../../config/configuration.js';
import type { RedisService } from '../../infrastructure/redis/redis.service.js';
import {
  RefreshTokenReuseError,
  RefreshTokenService,
} from './refresh-token.service.js';

interface Entry {
  value: string;
  expiresAt: number;
}

class FakeRedis {
  private readonly store = new Map<string, Entry>();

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

  deleteCount(key: string): Promise<number> {
    const existed = this.store.delete(key);
    return Promise.resolve(existed ? 1 : 0);
  }

  keys(): string[] {
    return [...this.store.keys()];
  }

  raw(key: string): string | undefined {
    return this.store.get(key)?.value;
  }

  put(key: string, value: string, ttlMs = 60_000): void {
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }
}

const config = { refreshTokenTtlMs: 60_000 } as unknown as AppConfigService;

const build = (): { service: RefreshTokenService; redis: FakeRedis } => {
  const redis = new FakeRedis();
  const service = new RefreshTokenService(
    redis as unknown as RedisService,
    config,
  );
  return { service, redis };
};

describe('RefreshTokenService', () => {
  it('stores only a hash of the token and consumes it once', async () => {
    const { service, redis } = build();
    const issued = await service.issue('user-1');

    expect(redis.keys()).toHaveLength(1);
    expect(redis.keys()[0]).toMatch(/^myworkspace:refresh:/);
    expect(redis.keys()[0]).not.toContain(issued.token);

    const consumed = await service.consume(issued.token);
    expect(consumed).toMatchObject({
      userId: 'user-1',
      familyId: issued.familyId,
    });
  });

  it('rejects a second consume within the concurrency grace window', async () => {
    const { service } = build();
    const issued = await service.issue('user-1');

    expect(await service.consume(issued.token)).not.toBeNull();
    expect(await service.consume(issued.token)).toBeNull();
  });

  it('treats a replay after the grace window as theft and revokes the family', async () => {
    const { service, redis } = build();
    const issued = await service.issue('user-1');
    await service.consume(issued.token);

    const usedKey = redis
      .keys()
      .find((key) => key.startsWith('myworkspace:refresh-used:'));
    expect(usedKey).toBeDefined();
    const used = JSON.parse(redis.raw(usedKey as string) as string) as {
      familyId: string;
      usedAt: number;
    };
    used.usedAt = Date.now() - 60_000;
    redis.put(usedKey as string, JSON.stringify(used));

    await expect(service.consume(issued.token)).rejects.toBeInstanceOf(
      RefreshTokenReuseError,
    );
    expect(
      redis.raw(`myworkspace:refresh-family-revoked:${issued.familyId}`),
    ).toBe('1');
  });

  it('rotates inside the same family', async () => {
    const { service } = build();
    const first = await service.issue('user-1');
    const consumed = await service.consume(first.token);
    expect(consumed).not.toBeNull();

    const second = await service.issue('user-1', {
      familyId: consumed!.familyId,
      familyExpiresAt: consumed!.familyExpiresAt,
    });

    expect(second.familyId).toBe(first.familyId);
    expect(second.token).not.toBe(first.token);
    expect(second.expiresAt.getTime()).toBeLessThanOrEqual(
      consumed!.familyExpiresAt,
    );
  });

  it('does not rotate past the family hard expiry', async () => {
    const { service, redis } = build();
    const issued = await service.issue('user-1');

    const key = redis.keys()[0];
    const record = JSON.parse(redis.raw(key) as string) as {
      familyExpiresAt: string;
    };
    record.familyExpiresAt = new Date(Date.now() - 1_000).toISOString();
    redis.put(key, JSON.stringify(record));

    expect(await service.consume(issued.token)).toBeNull();
  });

  it('revokes the whole family on logout', async () => {
    const { service, redis } = build();
    const issued = await service.issue('user-1');

    await service.revoke(issued.token);

    expect(await service.consume(issued.token)).toBeNull();
    expect(
      redis.raw(`myworkspace:refresh-family-revoked:${issued.familyId}`),
    ).toBe('1');
  });

  it('rejects unknown tokens', async () => {
    const { service } = build();
    expect(await service.consume('not-a-token')).toBeNull();
  });
});
