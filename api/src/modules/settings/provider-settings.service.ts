import { Injectable } from '@nestjs/common';
import {
  AppException,
  badRequest,
  ErrorCode,
} from '../../common/errors/app-exception.js';
import { DeliveryError } from '../../common/errors/delivery-error.js';
import { describeError } from '../../common/utils/redact.js';
import { escapeHtml } from '../../common/utils/text.js';
import {
  parseSafeHttpUrl,
  resolvePublicAddresses,
  UnsafeUrlError,
} from '../bookmarks/metadata/url-safety.js';
import type { SessionUser } from '../../common/types/request-context.js';
import type { SupportedLocale } from '../../common/i18n/locale.helper.js';
import { translate } from '../../common/i18n/messages.js';
import { EmailService } from '../../infrastructure/email/email.service.js';
import { FirecrawlService } from '../../infrastructure/firecrawl/firecrawl.service.js';
import { ProviderConfigService } from './provider-config.service.js';
import type { UpdateProviderSettingsDto } from './dto/provider-settings.dto.js';
import {
  toProviderSettingsResponse,
  type ProviderSettingsResponseDto,
  type ProviderTestResponseDto,
} from './dto/provider-settings.response.js';

@Injectable()
export class ProviderSettingsService {
  constructor(
    private readonly providers: ProviderConfigService,
    private readonly email: EmailService,
    private readonly firecrawl: FirecrawlService,
  ) {}

  async get(userId: string): Promise<ProviderSettingsResponseDto> {
    return toProviderSettingsResponse(await this.providers.describe(userId));
  }

  async update(
    userId: string,
    dto: UpdateProviderSettingsDto,
  ): Promise<ProviderSettingsResponseDto> {
    await this.providers.update(userId, {
      email: dto.email
        ? {
            apiKey: dto.email.apiKey,
            from: dto.email.from,
            notificationEmail: dto.email.notificationEmail,
          }
        : undefined,
      telegram: dto.telegram ? { botToken: dto.telegram.botToken } : undefined,
      r2: dto.r2
        ? {
            accountId: dto.r2.accountId,
            accessKeyId: dto.r2.accessKeyId,
            secretAccessKey: dto.r2.secretAccessKey,
            bucket: dto.r2.bucket,
            publicBaseUrl: dto.r2.publicBaseUrl,
          }
        : undefined,
      firecrawl: dto.firecrawl
        ? {
            apiKey: dto.firecrawl.apiKey,
            apiUrl: dto.firecrawl.apiUrl,
          }
        : undefined,
      ai: dto.ai
        ? {
            provider: dto.ai.provider,
            apiKey: dto.ai.apiKey,
            baseUrl: dto.ai.baseUrl,
            model: dto.ai.model,
            enabled: dto.ai.enabled,
          }
        : undefined,
    });
    return this.get(userId);
  }

  async clear(
    userId: string,
    provider: string,
  ): Promise<ProviderSettingsResponseDto> {
    if (
      provider !== 'email' &&
      provider !== 'telegram' &&
      provider !== 'r2' &&
      provider !== 'firecrawl' &&
      provider !== 'ai'
    ) {
      throw badRequest(
        'provider must be "email", "telegram", "r2", "firecrawl", or "ai"',
      );
    }
    await this.providers.clear(
      userId,
      provider as 'email' | 'telegram' | 'r2' | 'firecrawl' | 'ai',
    );
    return this.get(userId);
  }

  /** Sends a test email to the configured notification address (or account email). */
  async testEmail(
    user: SessionUser,
    locale: SupportedLocale = 'vi',
  ): Promise<ProviderTestResponseDto> {
    const credentials = await this.providers.getEmail(user.id);
    if (!credentials) {
      throw new AppException(
        ErrorCode.ChannelNotConfigured,
        translate('email.notConfigured', locale),
        400,
      );
    }
    const targetEmail =
      (await this.providers.getNotificationEmail(user.id)) || user.email;
    try {
      await this.email.send(
        {
          to: targetEmail,
          subject: 'Kivo test notification',
          text: `Email delivery through Resend works. Target: ${targetEmail}`,
          html: `<p>Email delivery through Resend works.</p><p>Recipient: <strong>${escapeHtml(targetEmail)}</strong></p>`,
        },
        credentials,
      );
      const successMsg =
        locale === 'vi'
          ? `Đã gửi email thử nghiệm thành công tới ${targetEmail}!`
          : `Test email sent successfully to ${targetEmail}!`;
      return { delivered: true, message: successMsg };
    } catch (error) {
      return {
        delivered: false,
        message:
          error instanceof DeliveryError ? error.message : describeError(error),
      };
    }
  }

  async testFirecrawl(
    userId: string,
    testUrl?: string,
    locale: SupportedLocale = 'vi',
  ): Promise<ProviderTestResponseDto> {
    const credentials = await this.providers.getFirecrawl(userId);
    if (!credentials) {
      throw new AppException(
        ErrorCode.ChannelNotConfigured,
        translate('firecrawl.notConfigured', locale),
        400,
      );
    }
    const targetUrl = testUrl?.trim() || 'https://example.com';
    try {
      const parsed = parseSafeHttpUrl(targetUrl);
      const addresses = await resolvePublicAddresses(parsed.hostname);
      if (addresses.length === 0) {
        throw new UnsafeUrlError('This host is not reachable from the server');
      }
      await this.firecrawl.scrape(parsed.toString(), credentials, locale);
      return { delivered: true };
    } catch (error) {
      if (error instanceof UnsafeUrlError) {
        throw new AppException(ErrorCode.BlockedUrl, error.message, 400);
      }
      return {
        delivered: false,
        message: describeError(error),
      };
    }
  }
}
