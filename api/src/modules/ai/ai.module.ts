import { Global, Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module.js';
import { AiClientService } from './ai-client.service.js';
import { AiController } from './ai.controller.js';
import { AiEnrichmentService } from './ai-enrichment.service.js';

@Global()
@Module({
  imports: [SettingsModule],
  controllers: [AiController],
  providers: [AiClientService, AiEnrichmentService],
  exports: [AiEnrichmentService],
})
export class AiModule {}
