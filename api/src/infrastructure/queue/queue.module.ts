import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { AppConfigService } from '../../config/configuration.js';
import {
  QUEUE_BOOKMARK_METADATA,
  QUEUE_PREFIX,
  QUEUE_REMINDERS,
} from './queue.constants.js';

/** Options BullMQ needs, parsed from the shared Redis URL. */
export function redisConnectionOptions(redisUrl: string): {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db: number;
  tls?: Record<string, never>;
  maxRetriesPerRequest: null;
} {
  const url = new URL(redisUrl);
  const db = url.pathname.replace('/', '');
  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : 6379,
    username: url.username || undefined,
    password: url.password || undefined,
    db: db ? Number(db) : 0,
    ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
    // BullMQ requires blocking connections that never abort a retry.
    maxRetriesPerRequest: null,
  };
}

/**
 * BullMQ wiring shared by producers (`src/jobs`) and processors (feature
 * modules). Jobs are at-least-once: handlers are idempotent and re-read the
 * database before acting.
 */
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        prefix: QUEUE_PREFIX,
        connection: redisConnectionOptions(config.redisUrl),
        defaultJobOptions: {
          removeOnComplete: { age: 24 * 60 * 60, count: 1_000 },
          removeOnFail: { age: 7 * 24 * 60 * 60, count: 1_000 },
        },
      }),
    }),
    BullModule.registerQueue(
      { name: QUEUE_BOOKMARK_METADATA },
      { name: QUEUE_REMINDERS },
    ),
  ],
  exports: [BullModule],
})
export class QueueModule {}
