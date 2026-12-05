import { Injectable } from '@nestjs/common';
import {
  AppException,
  ErrorCode,
} from '../../../common/errors/app-exception.js';
import { ProviderConfigService } from '../../settings/provider-config.service.js';
import type { ReminderNotification } from './notification.types.js';
import { EmailDispatcher } from './email.dispatcher.js';
import { TelegramDispatcher } from './telegram.dispatcher.js';

export type ChannelType = 'TELEGRAM' | 'EMAIL';

export interface ChannelTarget {
  chatId?: string;
  address?: string;
}

/**
 * Routes a notification to the adapter for its channel type, resolving the
 * destination owner's own provider credentials first and falling back to the
 * instance environment values.
 */
@Injectable()
export class NotificationDispatcher {
  constructor(
    private readonly telegram: TelegramDispatcher,
    private readonly email: EmailDispatcher,
    private readonly providers: ProviderConfigService,
  ) {}

  async isConfigured(userId: string, type: ChannelType): Promise<boolean> {
    return type === 'TELEGRAM'
      ? (await this.providers.getTelegram(userId)) !== null
      : (await this.providers.getEmail(userId)) !== null;
  }

  async unavailableReason(userId: string, type: ChannelType): Promise<string> {
    const status = await this.providers.describe(userId);
    if (type === 'TELEGRAM') {
      return status.telegram.configured
        ? 'The Telegram bot token is not usable'
        : 'No Telegram bot token is configured. Add one in Settings.';
    }
    return status.email.configured
      ? 'The Resend API key is not usable'
      : 'No Resend API key is configured. Add one in Settings.';
  }

  async send(
    userId: string,
    type: ChannelType,
    target: ChannelTarget,
    notification: ReminderNotification,
  ): Promise<void> {
    if (type === 'TELEGRAM') {
      const credentials = await this.providers.getTelegram(userId);
      if (!credentials) {
        throw new AppException(
          ErrorCode.ChannelNotConfigured,
          await this.unavailableReason(userId, 'TELEGRAM'),
          400,
        );
      }
      if (!target.chatId) {
        throw new AppException(
          ErrorCode.ChannelNotVerified,
          'This Telegram channel has no destination',
          400,
        );
      }
      await this.telegram.send(
        credentials.botToken,
        target.chatId,
        notification,
      );
      return;
    }

    const credentials = await this.providers.getEmail(userId);
    if (!credentials) {
      throw new AppException(
        ErrorCode.ChannelNotConfigured,
        await this.unavailableReason(userId, 'EMAIL'),
        400,
      );
    }
    const recipientAddress = credentials.notificationEmail || target.address;
    if (!recipientAddress) {
      throw new AppException(
        ErrorCode.ChannelNotVerified,
        'This email channel has no destination',
        400,
      );
    }
    await this.email.send(credentials, recipientAddress, notification);
  }

  async sendTest(
    userId: string,
    type: ChannelType,
    target: ChannelTarget,
  ): Promise<void> {
    if (type === 'TELEGRAM') {
      const credentials = await this.providers.getTelegram(userId);
      if (!credentials || !target.chatId) {
        throw new AppException(
          ErrorCode.ChannelNotConfigured,
          await this.unavailableReason(userId, 'TELEGRAM'),
          400,
        );
      }
      await this.telegram.sendTest(credentials.botToken, target.chatId);
      return;
    }

    const credentials = await this.providers.getEmail(userId);
    const recipientAddress = credentials?.notificationEmail || target.address;
    if (!credentials || !recipientAddress) {
      throw new AppException(
        ErrorCode.ChannelNotConfigured,
        await this.unavailableReason(userId, 'EMAIL'),
        400,
      );
    }
    await this.email.sendTest(credentials, recipientAddress);
  }

  async sendTelegramVerification(
    userId: string,
    chatId: string,
    code: string,
  ): Promise<void> {
    const credentials = await this.providers.getTelegram(userId);
    if (!credentials) {
      throw new AppException(
        ErrorCode.ChannelNotConfigured,
        await this.unavailableReason(userId, 'TELEGRAM'),
        400,
      );
    }
    await this.telegram.sendVerification(credentials.botToken, chatId, code);
  }
}
