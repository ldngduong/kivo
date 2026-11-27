import { Injectable } from '@nestjs/common';
import {
  HealthIndicatorService,
  type HealthIndicatorResult,
} from '@nestjs/terminus';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import { describeError } from '../../common/utils/redact.js';

const TIMEOUT_MS = 2_000;

/** Readiness check: Redis must answer PING within a couple of seconds. */
@Injectable()
export class RedisHealthIndicator {
  constructor(
    private readonly indicators: HealthIndicatorService,
    private readonly redis: RedisService,
  ) {}

  async check(): Promise<HealthIndicatorResult> {
    const session = this.indicators.check('redis');
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.redis.ping(),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(
            () => reject(new Error('Redis did not answer in time')),
            TIMEOUT_MS,
          );
          timer.unref();
        }),
      ]);
      return session.up();
    } catch (error) {
      return session.down({ message: describeError(error) });
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}
