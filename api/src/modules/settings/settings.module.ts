import { Module } from '@nestjs/common';
import { EmailModule } from '../../infrastructure/email/email.module.js';
import { TelegramModule } from '../../infrastructure/telegram/telegram.module.js';
import { FirecrawlModule } from '../../infrastructure/firecrawl/firecrawl.module.js';
import { ProviderConfigService } from './provider-config.service.js';
import { ProviderSettingsService } from './provider-settings.service.js';
import { ProviderSettingsController } from './provider-settings.controller.js';

/**
 * Per-account delivery provider credentials. `ProviderConfigService` is
 * exported because the notification dispatchers resolve credentials through it.
 */
@Module({
  imports: [EmailModule, TelegramModule, FirecrawlModule],
  controllers: [ProviderSettingsController],
  providers: [ProviderConfigService, ProviderSettingsService],
  exports: [ProviderConfigService],
})
export class SettingsModule {}
