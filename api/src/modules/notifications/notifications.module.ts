import { Module } from '@nestjs/common';
import { EmailModule } from '../../infrastructure/email/email.module.js';
import { TelegramModule } from '../../infrastructure/telegram/telegram.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { NotificationChannelsController } from './notification-channels.controller.js';
import { NotificationChannelsRepository } from './notification-channels.repository.js';
import { NotificationChannelsService } from './notification-channels.service.js';
import { NotificationDispatcher } from './dispatchers/notification-dispatcher.service.js';
import { TelegramDispatcher } from './dispatchers/telegram.dispatcher.js';
import { EmailDispatcher } from './dispatchers/email.dispatcher.js';

@Module({
  imports: [EmailModule, TelegramModule, SettingsModule],
  controllers: [NotificationChannelsController],
  providers: [
    NotificationChannelsService,
    NotificationChannelsRepository,
    NotificationDispatcher,
    TelegramDispatcher,
    EmailDispatcher,
  ],
  exports: [NotificationChannelsService, NotificationDispatcher],
})
export class NotificationsModule {}
