import { Injectable, Logger } from '@nestjs/common';
import type { UserProviderSettings } from '../../generated/prisma/client.js';
import { AppConfigService } from '../../config/configuration.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { open, seal } from '../../common/utils/secret-box.js';
import { describeError } from '../../common/utils/redact.js';
import { cleanText } from '../../common/utils/text.js';

export type ProviderSource = 'user' | 'instance';

export interface EmailProviderConfig {
  apiKey: string;
  from: string;
  notificationEmail?: string | null;
  source: ProviderSource;
}

export interface TelegramProviderConfig {
  botToken: string;
  source: ProviderSource;
}

export interface R2ProviderConfig {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicBaseUrl?: string;
  source: ProviderSource;
}

export interface FirecrawlProviderConfig {
  apiKey: string;
  apiUrl: string;
  source: ProviderSource;
}

export interface AiProviderConfig {
  provider: 'openai' | 'anthropic' | 'ollama' | 'openai-compatible';
  apiKey: string | null;
  baseUrl: string;
  model: string;
  enabled: boolean;
}

export interface ProviderStatus {
  configured: boolean;
  /** Last characters of the secret, never the secret itself. */
  hint: string | null;
  source: ProviderSource | 'none';
}

export interface EmailProviderStatus extends ProviderStatus {
  from: string | null;
  notificationEmail: string | null;
}

export interface R2ProviderStatus extends ProviderStatus {
  bucket: string | null;
  accountIdHint: string | null;
  accessKeyIdHint: string | null;
  publicBaseUrl: string | null;
}

export interface FirecrawlProviderStatus extends ProviderStatus {
  apiUrl: string | null;
}

export interface AiProviderStatus extends ProviderStatus {
  enabled: boolean;
  provider: string | null;
  baseUrl: string | null;
  model: string | null;
}

export interface ProviderSettingsStatus {
  email: EmailProviderStatus;
  telegram: ProviderStatus;
  r2: R2ProviderStatus;
  firecrawl: FirecrawlProviderStatus;
  ai: AiProviderStatus;
}

export interface UpdateProviderInput {
  email?: { apiKey?: string; from?: string; notificationEmail?: string | null };
  telegram?: { botToken?: string };
  r2?: {
    accountId?: string;
    accessKeyId?: string;
    secretAccessKey?: string;
    bucket?: string;
    publicBaseUrl?: string;
  };
  firecrawl?: {
    apiKey?: string;
    apiUrl?: string;
  };
  ai?: {
    provider?: 'openai' | 'anthropic' | 'ollama' | 'openai-compatible';
    apiKey?: string;
    baseUrl?: string;
    model?: string;
    enabled?: boolean;
  };
}

const HINT_VISIBLE_CHARS = 4;

/**
 * Resolves the Resend and Telegram credentials a user's notifications may use.
 *
 * A user can store their own credentials from Settings (encrypted with
 * AES-256-GCM). When they have not, the instance-wide environment values act as
 * a fallback for self-hosters who prefer a single configuration. Secrets are
 * never returned by the API: only a "configured" flag and a short hint.
 */
@Injectable()
export class ProviderConfigService {
  private readonly logger = new Logger(ProviderConfigService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
  ) {}

  async getEmail(userId: string): Promise<EmailProviderConfig | null> {
    const row = await this.readRow(userId);
    const userKey = this.decrypt(row?.resendApiKeyEncrypted, 'Resend API key');
    if (userKey) {
      return {
        apiKey: userKey,
        from: row?.mailFrom ?? this.config.mailFrom,
        notificationEmail: row?.notificationEmail ?? null,
        source: 'user',
      };
    }
    const instanceKey = this.config.resendApiKey;
    if (!instanceKey) {
      return null;
    }
    return {
      apiKey: instanceKey,
      from: row?.mailFrom ?? this.config.mailFrom,
      notificationEmail: row?.notificationEmail ?? null,
      source: 'instance',
    };
  }

  async getNotificationEmail(userId: string): Promise<string | null> {
    const row = await this.readRow(userId);
    return row?.notificationEmail ?? null;
  }

  async getTelegram(userId: string): Promise<TelegramProviderConfig | null> {
    const row = await this.readRow(userId);
    const userToken = this.decrypt(
      row?.telegramBotTokenEncrypted,
      'Telegram bot token',
    );
    if (userToken) {
      return { botToken: userToken, source: 'user' };
    }
    const instanceToken = this.config.telegramBotToken;
    return instanceToken
      ? { botToken: instanceToken, source: 'instance' }
      : null;
  }

  async getR2(userId: string): Promise<R2ProviderConfig | null> {
    const row = await this.readRow(userId);
    const userAccountId = this.decrypt(
      row?.r2AccountIdEncrypted,
      'R2 Account ID',
    );
    const userAccessKeyId = this.decrypt(
      row?.r2AccessKeyIdEncrypted,
      'R2 Access Key ID',
    );
    const userSecretAccessKey = this.decrypt(
      row?.r2SecretAccessKeyEncrypted,
      'R2 Secret Access Key',
    );
    const userBucket = row?.r2Bucket;
    const userPublicBaseUrl = row?.r2PublicBaseUrl;

    if (userAccountId && userAccessKeyId && userSecretAccessKey && userBucket) {
      return {
        accountId: userAccountId,
        accessKeyId: userAccessKeyId,
        secretAccessKey: userSecretAccessKey,
        bucket: userBucket,
        publicBaseUrl: userPublicBaseUrl ?? this.config.r2PublicBaseUrl,
        source: 'user',
      };
    }

    if (
      this.config.r2AccountId &&
      this.config.r2AccessKeyId &&
      this.config.r2SecretAccessKey &&
      this.config.r2Bucket
    ) {
      return {
        accountId: this.config.r2AccountId,
        accessKeyId: this.config.r2AccessKeyId,
        secretAccessKey: this.config.r2SecretAccessKey,
        bucket: this.config.r2Bucket,
        publicBaseUrl: this.config.r2PublicBaseUrl,
        source: 'instance',
      };
    }

    return null;
  }

  async getFirecrawl(userId: string): Promise<FirecrawlProviderConfig | null> {
    const row = await this.readRow(userId);
    const userApiKey = this.decrypt(
      row?.firecrawlApiKeyEncrypted,
      'Firecrawl API key',
    );
    if (userApiKey) {
      return {
        apiKey: userApiKey,
        apiUrl: row?.firecrawlApiUrl || this.config.firecrawlApiUrl,
        source: 'user',
      };
    }
    const instanceApiKey = this.config.firecrawlApiKey;
    if (instanceApiKey) {
      // Never send the instance-wide Firecrawl secret to a user-supplied custom URL.
      return {
        apiKey: instanceApiKey,
        apiUrl: this.config.firecrawlApiUrl,
        source: 'instance',
      };
    }
    return null;
  }

  async getAi(userId: string): Promise<AiProviderConfig | null> {
    const row = await this.readRow(userId);
    if (!row || !row.aiEnabled || !row.aiProvider) {
      return null;
    }
    const provider = row.aiProvider as AiProviderConfig['provider'];
    const apiKey = this.decrypt(row.aiApiKeyEncrypted, 'AI API key');
    if (provider !== 'ollama' && !apiKey) {
      return null;
    }
    const defaultBaseByProvider: Record<AiProviderConfig['provider'], string> =
      {
        openai: 'https://api.openai.com/v1',
        anthropic: 'https://api.anthropic.com/v1',
        ollama: 'http://127.0.0.1:11434',
        'openai-compatible': 'https://api.openai.com/v1',
      };
    const defaultModelByProvider: Record<AiProviderConfig['provider'], string> =
      {
        openai: 'gpt-4o-mini',
        anthropic: 'claude-3-5-haiku-latest',
        ollama: 'llama3.2',
        'openai-compatible': 'gpt-4o-mini',
      };
    return {
      provider,
      apiKey,
      baseUrl: row.aiBaseUrl || defaultBaseByProvider[provider],
      model: row.aiModel || defaultModelByProvider[provider],
      enabled: row.aiEnabled,
    };
  }

  async describe(userId: string): Promise<ProviderSettingsStatus> {
    const row = await this.readRow(userId);

    const userEmailKey = this.decrypt(
      row?.resendApiKeyEncrypted,
      'Resend API key',
    );
    const instanceEmailKey = this.config.resendApiKey;
    const emailSource: ProviderSource | 'none' = userEmailKey
      ? 'user'
      : instanceEmailKey
        ? 'instance'
        : 'none';
    const emailKey = userEmailKey ?? instanceEmailKey ?? null;

    const userTelegramToken = this.decrypt(
      row?.telegramBotTokenEncrypted,
      'Telegram bot token',
    );
    const instanceTelegramToken = this.config.telegramBotToken;
    const telegramSource: ProviderSource | 'none' = userTelegramToken
      ? 'user'
      : instanceTelegramToken
        ? 'instance'
        : 'none';
    const telegramToken = userTelegramToken ?? instanceTelegramToken ?? null;

    // R2 Settings
    const userR2Secret = this.decrypt(
      row?.r2SecretAccessKeyEncrypted,
      'R2 Secret',
    );
    const userR2AccountId = this.decrypt(
      row?.r2AccountIdEncrypted,
      'R2 Account ID',
    );
    const userR2AccessKeyId = this.decrypt(
      row?.r2AccessKeyIdEncrypted,
      'R2 Access Key ID',
    );
    const instanceR2Configured = Boolean(
      this.config.r2AccountId &&
      this.config.r2AccessKeyId &&
      this.config.r2SecretAccessKey &&
      this.config.r2Bucket,
    );
    const userR2Configured = Boolean(
      userR2AccountId && userR2AccessKeyId && userR2Secret && row?.r2Bucket,
    );
    const r2Source: ProviderSource | 'none' = userR2Configured
      ? 'user'
      : instanceR2Configured
        ? 'instance'
        : 'none';
    const r2Configured = userR2Configured || instanceR2Configured;

    // Firecrawl Settings
    const userFirecrawlKey = this.decrypt(
      row?.firecrawlApiKeyEncrypted,
      'Firecrawl API key',
    );
    const instanceFirecrawlKey = this.config.firecrawlApiKey;
    const firecrawlSource: ProviderSource | 'none' = userFirecrawlKey
      ? 'user'
      : instanceFirecrawlKey
        ? 'instance'
        : 'none';
    const firecrawlKey = userFirecrawlKey ?? instanceFirecrawlKey ?? null;

    return {
      email: {
        configured: emailKey !== null,
        hint: hintOf(emailKey),
        source: emailSource,
        from: emailKey ? (row?.mailFrom ?? this.config.mailFrom) : null,
        notificationEmail: row?.notificationEmail ?? null,
      },
      telegram: {
        configured: telegramToken !== null,
        hint: hintOf(telegramToken),
        source: telegramSource,
      },
      r2: {
        configured: r2Configured,
        hint: hintOf(
          (userR2Configured ? userR2Secret : this.config.r2SecretAccessKey) ??
            null,
        ),
        source: r2Source,
        bucket:
          (userR2Configured ? row?.r2Bucket : this.config.r2Bucket) ?? null,
        accountIdHint: hintOf(
          (userR2Configured ? userR2AccountId : this.config.r2AccountId) ??
            null,
        ),
        accessKeyIdHint: hintOf(
          (userR2Configured ? userR2AccessKeyId : this.config.r2AccessKeyId) ??
            null,
        ),
        publicBaseUrl:
          (userR2Configured
            ? row?.r2PublicBaseUrl
            : this.config.r2PublicBaseUrl) ?? null,
      },
      firecrawl: {
        configured: firecrawlKey !== null,
        hint: hintOf(firecrawlKey),
        source: firecrawlSource,
        apiUrl:
          (userFirecrawlKey
            ? row?.firecrawlApiUrl || this.config.firecrawlApiUrl
            : this.config.firecrawlApiUrl) ?? null,
      },
      ai: (() => {
        const aiKey = this.decrypt(row?.aiApiKeyEncrypted, 'AI API key');
        const configured = Boolean(
          row?.aiProvider && (row.aiProvider === 'ollama' || aiKey),
        );
        return {
          configured,
          enabled: Boolean(row?.aiEnabled && configured),
          hint: hintOf(aiKey),
          source: configured ? ('user' as const) : ('none' as const),
          provider: row?.aiProvider ?? null,
          baseUrl: row?.aiBaseUrl ?? null,
          model: row?.aiModel ?? null,
        };
      })(),
    };
  }

  /** Stores the provided credentials; omitted fields keep their current value. */
  async update(userId: string, input: UpdateProviderInput): Promise<void> {
    const data: {
      resendApiKeyEncrypted?: string;
      mailFrom?: string;
      notificationEmail?: string | null;
      telegramBotTokenEncrypted?: string;
      r2AccountIdEncrypted?: string;
      r2AccessKeyIdEncrypted?: string;
      r2SecretAccessKeyEncrypted?: string;
      r2Bucket?: string;
      r2PublicBaseUrl?: string;
      firecrawlApiKeyEncrypted?: string;
      firecrawlApiUrl?: string;
      aiProvider?: string | null;
      aiApiKeyEncrypted?: string | null;
      aiBaseUrl?: string | null;
      aiModel?: string | null;
      aiEnabled?: boolean;
    } = {};

    if (input.email?.apiKey !== undefined) {
      data.resendApiKeyEncrypted = seal(
        input.email.apiKey,
        this.config.encryptionKey,
      );
    }
    if (input.email?.from !== undefined) {
      data.mailFrom = cleanText(input.email.from, 200);
    }
    if (input.email?.notificationEmail !== undefined) {
      data.notificationEmail = input.email.notificationEmail
        ? cleanText(input.email.notificationEmail, 200).toLowerCase()
        : null;
    }
    if (input.telegram?.botToken !== undefined) {
      data.telegramBotTokenEncrypted = seal(
        input.telegram.botToken,
        this.config.encryptionKey,
      );
    }
    if (input.r2?.accountId !== undefined) {
      data.r2AccountIdEncrypted = seal(
        input.r2.accountId,
        this.config.encryptionKey,
      );
    }
    if (input.r2?.accessKeyId !== undefined) {
      data.r2AccessKeyIdEncrypted = seal(
        input.r2.accessKeyId,
        this.config.encryptionKey,
      );
    }
    if (input.r2?.secretAccessKey !== undefined) {
      data.r2SecretAccessKeyEncrypted = seal(
        input.r2.secretAccessKey,
        this.config.encryptionKey,
      );
    }
    if (input.r2?.bucket !== undefined) {
      data.r2Bucket = cleanText(input.r2.bucket, 100);
    }
    if (input.r2?.publicBaseUrl !== undefined) {
      data.r2PublicBaseUrl = cleanText(input.r2.publicBaseUrl, 500);
    }
    if (input.firecrawl?.apiKey !== undefined) {
      data.firecrawlApiKeyEncrypted = seal(
        input.firecrawl.apiKey,
        this.config.encryptionKey,
      );
    }
    if (input.firecrawl?.apiUrl !== undefined) {
      data.firecrawlApiUrl = cleanText(input.firecrawl.apiUrl, 500);
    }
    if (input.ai?.provider !== undefined) {
      data.aiProvider = input.ai.provider;
    }
    if (input.ai?.apiKey !== undefined && input.ai.apiKey.trim() !== '') {
      data.aiApiKeyEncrypted = seal(
        input.ai.apiKey.trim(),
        this.config.encryptionKey,
      );
    }
    if (input.ai?.baseUrl !== undefined) {
      data.aiBaseUrl = input.ai.baseUrl.trim()
        ? cleanText(input.ai.baseUrl, 500)
        : null;
    }
    if (input.ai?.model !== undefined) {
      data.aiModel = input.ai.model.trim()
        ? cleanText(input.ai.model, 120)
        : null;
    }
    if (input.ai?.enabled !== undefined) {
      data.aiEnabled = input.ai.enabled;
    }

    if (Object.keys(data).length === 0) {
      return;
    }

    await this.prisma.userProviderSettings.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
  }

  async clear(
    userId: string,
    provider: 'email' | 'telegram' | 'r2' | 'firecrawl' | 'ai',
  ): Promise<void> {
    const existing = await this.readRow(userId);
    if (!existing) {
      return;
    }
    let data = {};
    if (provider === 'email') {
      data = {
        resendApiKeyEncrypted: null,
        mailFrom: null,
        notificationEmail: null,
      };
    } else if (provider === 'telegram') {
      data = { telegramBotTokenEncrypted: null };
    } else if (provider === 'r2') {
      data = {
        r2AccountIdEncrypted: null,
        r2AccessKeyIdEncrypted: null,
        r2SecretAccessKeyEncrypted: null,
        r2Bucket: null,
        r2PublicBaseUrl: null,
      };
    } else if (provider === 'firecrawl') {
      data = {
        firecrawlApiKeyEncrypted: null,
        firecrawlApiUrl: null,
      };
    } else if (provider === 'ai') {
      data = {
        aiProvider: null,
        aiApiKeyEncrypted: null,
        aiBaseUrl: null,
        aiModel: null,
        aiEnabled: false,
      };
    }
    await this.prisma.userProviderSettings.update({
      where: { userId },
      data,
    });
  }

  private readRow(userId: string): Promise<UserProviderSettings | null> {
    if (!userId) {
      return Promise.resolve(null);
    }
    return this.prisma.userProviderSettings.findUnique({ where: { userId } });
  }

  private decrypt(
    value: string | null | undefined,
    label: string,
  ): string | null {
    if (!value) {
      return null;
    }
    try {
      return open(value, this.config.encryptionKey);
    } catch (error) {
      this.logger.error(
        `${label} cannot be decrypted, ignoring the stored value: ${describeError(error)}`,
      );
      return null;
    }
  }
}

function hintOf(secret: string | null): string | null {
  if (!secret) {
    return null;
  }
  const visible = secret.slice(-HINT_VISIBLE_CHARS);
  return `••••${visible}`;
}
