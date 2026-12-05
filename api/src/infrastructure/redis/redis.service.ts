import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { AppConfigService } from '../../config/configuration.js';
import { describeError } from '../../common/utils/redact.js';

/**
 * Redis client shared by the session store, idempotency keys and the queue
 * module. BullMQ opens its own connections from the same URL.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  readonly client: Redis;

  constructor(config: AppConfigService) {
    this.client = new Redis(config.redisUrl, {
      maxRetriesPerRequest: 3,
      enableOfflineQueue: true,
      retryStrategy: (attempt) => Math.min(attempt * 200, 5_000),
    });
    this.client.on('error', (error: Error) => {
      // Log once per error event; ioredis keeps retrying in the background.
      this.logger.warn(`Redis error: ${describeError(error)}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit().catch(() => this.client.disconnect());
  }

  get isReady(): boolean {
    return this.client.status === 'ready';
  }

  async ping(): Promise<void> {
    const result = await this.client.ping();
    if (result !== 'PONG') {
      throw new Error('Unexpected Redis PING response');
    }
  }

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string, ttlMs: number): Promise<void> {
    await this.client.set(key, value, 'PX', Math.max(1, Math.floor(ttlMs)));
  }

  async delete(key: string): Promise<void> {
    await this.client.del(key);
  }

  /** Deletes a key and reports whether this caller removed it (atomic claim). */
  async deleteCount(key: string): Promise<number> {
    return this.client.del(key);
  }
}
