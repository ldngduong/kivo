import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../config/configuration.js';
import { DeliveryError } from '../../common/errors/delivery-error.js';
import { describeError, redactSecrets } from '../../common/utils/redact.js';
import type { TelegramApiResponse } from './telegram.types.js';

const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Thin Telegram Bot API client. The bot token is supplied per call so each
 * account can use its own bot (Settings) while the instance environment value
 * remains a fallback. Tokens never appear in logs or error messages.
 */
@Injectable()
export class TelegramService {
  private readonly baseUrl: string;

  constructor(config: AppConfigService) {
    this.baseUrl = config.telegramApiBaseUrl.replace(/\/+$/, '');
  }

  async sendMessage(
    chatId: string,
    text: string,
    botToken: string,
  ): Promise<void> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new DeliveryError(
        `Telegram request failed: ${describeError(error)}`,
        false,
      );
    }

    const payload = (await response.json().catch(() => undefined)) as
      TelegramApiResponse<unknown> | undefined;

    if (!response.ok || payload?.ok !== true) {
      const description = redactSecrets(
        payload?.description ?? `HTTP ${response.status}`,
      );
      // 400/403/404 mean the destination or the bot is unusable; retrying
      // cannot fix that. 429 and 5xx are transient.
      const permanent =
        response.status === 400 ||
        response.status === 403 ||
        response.status === 404;
      const retryAfterSeconds = payload?.parameters?.retry_after;
      throw new DeliveryError(
        `Telegram rejected the message: ${description}`,
        permanent,
        retryAfterSeconds ? retryAfterSeconds * 1_000 : undefined,
      );
    }
  }
}
