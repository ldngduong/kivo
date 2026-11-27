import { Global, Injectable, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import {
  type EnvironmentVariables,
  LogFormat,
  NodeEnvironment,
  validateEnvironment,
} from './env.schema.js';

export { LogFormat, NodeEnvironment, validateEnvironment };
export type { EnvironmentVariables };

const AES_256_KEY_BYTES = 32;

/**
 * Typed, validated access to configuration. Everything the application reads
 * comes through this service, so a missing or mistyped variable is a startup
 * error rather than a runtime surprise, and no provider needs to parse strings.
 */
@Injectable()
export class AppConfigService {
  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {
    const encryptionKey = Buffer.from(
      this.config.get('APP_ENCRYPTION_KEY', { infer: true }),
      'base64',
    );
    if (encryptionKey.length !== AES_256_KEY_BYTES) {
      throw new Error(
        `APP_ENCRYPTION_KEY must be ${AES_256_KEY_BYTES} bytes encoded as base64 (got ${encryptionKey.length} bytes)`,
      );
    }

    // `SameSite=None` is only honoured by browsers on Secure cookies.
    if (
      this.config.get('COOKIE_SAMESITE', { infer: true }) === 'none' &&
      !this.config.get('COOKIE_SECURE', { infer: true })
    ) {
      throw new Error('COOKIE_SAMESITE=none requires COOKIE_SECURE=true');
    }
  }

  private get<TKey extends keyof EnvironmentVariables>(
    key: TKey,
  ): EnvironmentVariables[TKey] {
    return this.config.get(key, { infer: true });
  }

  // ---------------------------------------------------------------- runtime
  get nodeEnv(): NodeEnvironment {
    return this.get('NODE_ENV');
  }

  get isProduction(): boolean {
    return this.nodeEnv === NodeEnvironment.Production;
  }

  get isTest(): boolean {
    return this.nodeEnv === NodeEnvironment.Test;
  }

  get port(): number {
    return this.get('PORT');
  }

  /**
   * Browser origins allowed to call the API with credentials. The first entry is
   * the primary app; the list doubles as the CORS allowlist and as the CSRF
   * trusted-origin list, so there is one setting to keep in sync.
   */
  get frontendOrigins(): string[] {
    return this.get('FRONTEND_URL');
  }

  get frontendBaseUrl(): string {
    const origins = this.frontendOrigins;
    return origins && origins.length > 0 ? origins[0] : 'http://localhost:5179';
  }

  get trustProxy(): number {
    return this.get('TRUST_PROXY');
  }

  // --------------------------------------------------------------- database
  get databaseUrl(): string {
    return this.get('DATABASE_URL');
  }

  get redisUrl(): string {
    return this.get('REDIS_URL');
  }

  // ---------------------------------------------------------------- secrets
  get encryptionKey(): Buffer {
    return Buffer.from(this.get('APP_ENCRYPTION_KEY'), 'base64');
  }

  get installToken(): string | undefined {
    return this.get('INSTALL_TOKEN');
  }

  // --------------------------------------------------------------- sessions
  get sessionAbsoluteTtlMs(): number {
    return this.get('SESSION_ABSOLUTE_TTL_HOURS') * 60 * 60 * 1000;
  }

  get sessionIdleTtlMs(): number {
    return this.get('SESSION_IDLE_TTL_HOURS') * 60 * 60 * 1000;
  }

  get refreshTokenTtlMs(): number {
    return this.get('REFRESH_TOKEN_TTL_DAYS') * 24 * 60 * 60 * 1000;
  }

  get cookieSecure(): boolean {
    return this.get('COOKIE_SECURE');
  }

  get cookieSameSite(): 'lax' | 'strict' | 'none' {
    return this.get('COOKIE_SAMESITE');
  }

  get cookieDomain(): string | undefined {
    return this.get('COOKIE_DOMAIN');
  }

  // ---------------------------------------------------------------- delivery
  get resendApiKey(): string | undefined {
    return this.get('RESEND_API_KEY');
  }

  get mailFrom(): string {
    return this.get('MAIL_FROM');
  }

  get resendApiBaseUrl(): string {
    return this.get('RESEND_API_BASE_URL');
  }

  get telegramBotToken(): string | undefined {
    return this.get('TELEGRAM_BOT_TOKEN');
  }

  get telegramApiBaseUrl(): string {
    return this.get('TELEGRAM_API_BASE_URL');
  }

  get reminderReconcileIntervalMs(): number {
    return this.get('REMINDER_RECONCILE_INTERVAL_MS');
  }

  get reminderDueGraceSeconds(): number {
    return this.get('REMINDER_DUE_GRACE_SECONDS');
  }

  // ------------------------------------------------------- bookmark fetching
  get bookmarkFetchTimeoutMs(): number {
    return this.get('BOOKMARK_FETCH_TIMEOUT_MS');
  }

  get bookmarkFetchMaxBytes(): number {
    return this.get('BOOKMARK_FETCH_MAX_BYTES');
  }

  get bookmarkFetchMaxRedirects(): number {
    return this.get('BOOKMARK_FETCH_MAX_REDIRECTS');
  }

  // ---------------------------------------------------------------------- r2
  get r2AccountId(): string | undefined {
    return this.get('R2_ACCOUNT_ID');
  }

  get r2AccessKeyId(): string | undefined {
    return this.get('R2_ACCESS_KEY_ID');
  }

  get r2SecretAccessKey(): string | undefined {
    return this.get('R2_SECRET_ACCESS_KEY');
  }

  get r2Bucket(): string | undefined {
    return this.get('R2_BUCKET');
  }

  get r2PublicBaseUrl(): string | undefined {
    return this.get('R2_PUBLIC_BASE_URL');
  }

  get r2SignedUrlExpiresSeconds(): number {
    return this.get('R2_SIGNED_URL_EXPIRES_SECONDS') ?? 900;
  }

  // --------------------------------------------------------------- firecrawl
  get firecrawlApiKey(): string | undefined {
    return this.get('FIRECRAWL_API_KEY');
  }

  get firecrawlApiUrl(): string {
    return this.get('FIRECRAWL_API_URL') ?? 'https://api.firecrawl.dev';
  }

  // ----------------------------------------------------------------- logging
  get logLevel(): string {
    return this.get('LOG_LEVEL');
  }

  get logFormat(): LogFormat {
    return this.get('LOG_FORMAT');
  }
}

/**
 * Loads and validates `.env`, then exposes `AppConfigService` application-wide.
 * Imported once by `AppModule`; `ConfigModule` itself is global.
 */
@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env.local', '.env'],
      validate: validateEnvironment,
    }),
  ],
  providers: [AppConfigService],
  exports: [AppConfigService],
})
export class AppConfigModule {}
