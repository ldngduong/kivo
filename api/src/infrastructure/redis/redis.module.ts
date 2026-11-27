import { Global, Module } from '@nestjs/common';
import { RedisService } from './redis.service.js';

/** Exported globally: sessions, throttling and queues all need Redis. */
@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
