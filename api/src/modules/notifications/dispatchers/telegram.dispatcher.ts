import { Injectable } from '@nestjs/common';
import { TelegramService } from '../../../infrastructure/telegram/telegram.service.js';
import { formatInZone } from '../../../common/utils/time-zone.js';
import type { ReminderNotification } from './notification.types.js';

/** Formats reminder and control messages for Telegram. */
@Injectable()
export class TelegramDispatcher {
  constructor(private readonly telegram: TelegramService) {}

  async send(
    botToken: string,
    chatId: string,
    notification: ReminderNotification,
  ): Promise<void> {
    const due = formatInZone(notification.scheduledAt, notification.timezone);
    const lines = [
      `Reminder: ${notification.title}`,
      notification.body ? notification.body : '',
      `Due ${due} (${notification.timezone})`,
    ].filter((line) => line.length > 0);

    await this.telegram.sendMessage(chatId, lines.join('\n'), botToken);
  }

  async sendVerification(
    botToken: string,
    chatId: string,
    code: string,
  ): Promise<void> {
    await this.telegram.sendMessage(
      chatId,
      [
        'MyWorkspace chat verification',
        `Your code is ${code}. It expires in 10 minutes.`,
        'If you did not request this, ignore this message.',
      ].join('\n'),
      botToken,
    );
  }

  async sendTest(botToken: string, chatId: string): Promise<void> {
    await this.telegram.sendMessage(
      chatId,
      'MyWorkspace test notification: Telegram delivery works.',
      botToken,
    );
  }
}
