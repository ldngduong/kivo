import { Global, Module } from '@nestjs/common';
import { FirecrawlService } from './firecrawl.service.js';

@Global()
@Module({
  providers: [FirecrawlService],
  exports: [FirecrawlService],
})
export class FirecrawlModule {}
