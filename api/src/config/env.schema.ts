import { plainToInstance, Transform } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  validateSync,
  type ValidationError,
} from 'class-validator';

export enum NodeEnvironment {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

export const COOKIE_SAMESITE_VALUES = ['lax', 'strict', 'none'] as const;
export type CookieSameSite = (typeof COOKIE_SAMESITE_VALUES)[number];

export enum LogFormat {
  Json = 'json',
  Pretty = 'pretty',
}

const toNumber = ({ value }: { value: unknown }): unknown => {
  if (typeof value === 'number') {
    return value;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : value;
};

const toBoolean = ({ value }: { value: unknown }): unknown => {
  if (typeof value === 'boolean') {
    return value;
  }
  const normalized = String(value).trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(normalized)) {
    return true;
  }
  if (['false', '0', 'no', 'off'].includes(normalized)) {
    return false;
  }
  return value;
};

const toOptionalString = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

/** `FRONTEND_URL` accepts one or more serialized origins, comma separated. */
const toOriginList = ({ value }: { value: unknown }): string[] => {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : [];
  return raw
    .map((origin) => String(origin).trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);
};

/**
 * Defaults for optional variables. Merged *before* the environment so that
 * class-transformer runs its conversions for every key, including the ones the
 * operator did not set.
 */
const DEFAULTS = {
  NODE_ENV: NodeEnvironment.Development,
  PORT: 3002,
  COOKIE_SAMESITE: 'lax',
  TRUST_PROXY: 0,
  TELEGRAM_API_BASE_URL: 'https://api.telegram.org',
  RESEND_API_BASE_URL: 'https://api.resend.com',
  MAIL_FROM: 'Kivo Workspace <onboarding@resend.dev>',
  SESSION_ABSOLUTE_TTL_HOURS: 24,
  SESSION_IDLE_TTL_HOURS: 2,
  REFRESH_TOKEN_TTL_DAYS: 30,
  COOKIE_SECURE: true,
  REMINDER_RECONCILE_INTERVAL_MS: 60_000,
  REMINDER_DUE_GRACE_SECONDS: 120,
  BOOKMARK_FETCH_TIMEOUT_MS: 8_000,
  BOOKMARK_FETCH_MAX_BYTES: 262_144,
  BOOKMARK_FETCH_MAX_REDIRECTS: 5,
  LOG_LEVEL: 'info',
  LOG_FORMAT: LogFormat.Json,
  R2_SIGNED_URL_EXPIRES_SECONDS: 900,
  FIRECRAWL_API_URL: 'https://api.firecrawl.dev',
} as const;

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Every environment variable the API understands, validated at startup. A
 * missing or malformed value stops the process here instead of failing on the
 * first request that needs it.
 */
export class EnvironmentVariables {
  @IsEnum(NodeEnvironment)
  NODE_ENV!: NodeEnvironment;

  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(65_535)
  PORT!: number;

  @Transform(toOriginList)
  @IsArray()
  @ArrayMinSize(1, { message: 'FRONTEND_URL must contain at least one origin' })
  @IsString({ each: true })
  @Matches(/^https?:\/\/[^\s/]+$/, {
    each: true,
    message:
      'FRONTEND_URL entries must be serialized origins (scheme://host[:port], no path)',
  })
  FRONTEND_URL!: string[];

  @IsString()
  @Matches(/^postgres(ql)?:\/\/[^\s]+$/, {
    message: 'DATABASE_URL must be a postgres:// connection string',
  })
  DATABASE_URL!: string;

  @IsString()
  @Matches(/^rediss?:\/\/[^\s]+$/, {
    message: 'REDIS_URL must be a redis:// connection string',
  })
  REDIS_URL!: string;

  @IsOptional()
  @IsString()
  TEST_DATABASE_URL?: string;

  @IsOptional()
  @IsString()
  TEST_REDIS_URL?: string;

  @Transform(toNumber)
  @IsInt()
  @Min(0)
  @Max(10)
  TRUST_PROXY!: number;

  @IsString()
  @Matches(BASE64, { message: 'APP_ENCRYPTION_KEY must be base64' })
  APP_ENCRYPTION_KEY!: string;

  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(24 * 365)
  SESSION_ABSOLUTE_TTL_HOURS!: number;

  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(24 * 365)
  SESSION_IDLE_TTL_HOURS!: number;

  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(365)
  REFRESH_TOKEN_TTL_DAYS!: number;

  @Transform(toBoolean)
  @IsBoolean()
  COOKIE_SECURE!: boolean;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsIn(COOKIE_SAMESITE_VALUES)
  COOKIE_SAMESITE!: CookieSameSite;

  @IsOptional()
  @Transform(toOptionalString)
  @IsString()
  COOKIE_DOMAIN?: string;

  @IsOptional()
  @Transform(toOptionalString)
  @IsString()
  RESEND_API_KEY?: string;

  @IsString()
  @IsNotEmpty()
  MAIL_FROM!: string;

  @IsString()
  @Matches(/^https?:\/\/[^\s]+$/, {
    message: 'RESEND_API_BASE_URL must be an absolute http(s) URL',
  })
  RESEND_API_BASE_URL!: string;

  @IsOptional()
  @Transform(toOptionalString)
  @IsString()
  TELEGRAM_BOT_TOKEN?: string;

  @IsString()
  @Matches(/^https?:\/\/[^\s]+$/, {
    message: 'TELEGRAM_API_BASE_URL must be an absolute http(s) URL',
  })
  TELEGRAM_API_BASE_URL!: string;

  @Transform(toNumber)
  @IsInt()
  @Min(5_000)
  @Max(3_600_000)
  REMINDER_RECONCILE_INTERVAL_MS!: number;

  @Transform(toNumber)
  @IsInt()
  @Min(0)
  @Max(86_400)
  REMINDER_DUE_GRACE_SECONDS!: number;

  @Transform(toNumber)
  @IsInt()
  @Min(500)
  @Max(60_000)
  BOOKMARK_FETCH_TIMEOUT_MS!: number;

  @Transform(toNumber)
  @IsInt()
  @Min(1_024)
  @Max(5_242_880)
  BOOKMARK_FETCH_MAX_BYTES!: number;

  @Transform(toNumber)
  @IsInt()
  @Min(0)
  @Max(20)
  BOOKMARK_FETCH_MAX_REDIRECTS!: number;

  @IsString()
  @IsNotEmpty()
  LOG_LEVEL!: string;

  @IsEnum(LogFormat)
  LOG_FORMAT!: LogFormat;

  @IsOptional()
  @Transform(toOptionalString)
  @IsString()
  @Matches(/^[a-f0-9]{32}$/i, {
    message: 'R2_ACCOUNT_ID must be a 32-character hexadecimal account ID',
  })
  R2_ACCOUNT_ID?: string;

  @IsOptional()
  @Transform(toOptionalString)
  @IsString()
  R2_ACCESS_KEY_ID?: string;

  @IsOptional()
  @Transform(toOptionalString)
  @IsString()
  R2_SECRET_ACCESS_KEY?: string;

  @IsOptional()
  @Transform(toOptionalString)
  @IsString()
  R2_BUCKET?: string;

  @IsOptional()
  @Transform(toOptionalString)
  @IsString()
  @Matches(/^https?:\/\/[^\s]+$/i, {
    message: 'R2_PUBLIC_BASE_URL must be an absolute http(s) URL',
  })
  R2_PUBLIC_BASE_URL?: string;

  @IsOptional()
  @Transform(toNumber)
  @IsInt()
  @Min(60)
  @Max(86_400)
  R2_SIGNED_URL_EXPIRES_SECONDS?: number;

  @IsOptional()
  @Transform(toOptionalString)
  @IsString()
  FIRECRAWL_API_KEY?: string;

  @IsOptional()
  @Transform(toOptionalString)
  @IsString()
  @Matches(/^https?:\/\/[^\s]+$/i, {
    message: 'FIRECRAWL_API_URL must be an absolute http(s) URL',
  })
  FIRECRAWL_API_URL?: string;

  @IsOptional()
  @Transform(toOptionalString)
  @IsString()
  INSTALL_TOKEN?: string;
}

const formatErrors = (errors: ValidationError[], parent = ''): string[] =>
  errors.flatMap((error) => {
    const path = parent ? `${parent}.${error.property}` : error.property;
    const own = Object.values(error.constraints ?? {}).map(
      (message) => `${path}: ${message}`,
    );
    return [...own, ...formatErrors(error.children ?? [], path)];
  });

const isBlank = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '');

/**
 * `ConfigModule.forRoot({ validate })` entry point. Returns the validated
 * instance so `ConfigService` serves converted values (numbers, booleans,
 * lists), never raw strings.
 */
export function validateEnvironment(
  environment: Record<string, unknown>,
): EnvironmentVariables {
  const cleaned = Object.fromEntries(
    Object.entries(environment).filter(([, value]) => !isBlank(value)),
  );

  const instance = plainToInstance(
    EnvironmentVariables,
    { ...DEFAULTS, ...cleaned },
    { enableImplicitConversion: false },
  );

  const errors = validateSync(instance, {
    skipMissingProperties: false,
    whitelist: false,
  });

  if (errors.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n  - ${formatErrors(errors).join('\n  - ')}`,
    );
  }

  return instance;
}
