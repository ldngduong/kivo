import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export const AI_PROVIDERS = [
  'openai',
  'anthropic',
  'ollama',
  'openai-compatible',
] as const;
export type AiProviderKind = (typeof AI_PROVIDERS)[number];

/** `Name <user@example.com>` or a bare address. */
const MAIL_FROM_PATTERN =
  /^(?:[^<>\r\n]{1,120}<\s*[^\s@<>]+@[^\s@<>]+\s*>|[^\s@<>]+@[^\s@<>]+)$/;
const TELEGRAM_TOKEN_PATTERN = /^\d{6,}:[A-Za-z0-9_-]{20,}$/;
const R2_ACCOUNT_ID_PATTERN = /^[a-f0-9]{32}$/i;
const HTTP_URL_PATTERN = /^https?:\/\/[^\s]+$/i;

export class EmailProviderDto {
  @ApiPropertyOptional({
    description:
      'Resend API key (starts with `re_`). Stored encrypted; never returned again.',
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(200)
  apiKey?: string;

  @ApiPropertyOptional({
    example: 'MyWorkspace <no-reply@example.com>',
    description:
      'Sender address. Its domain must be verified in Resend for real recipients.',
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @Matches(MAIL_FROM_PATTERN, {
    message: 'from must be "Name <email>" or an email address',
  })
  @MaxLength(200)
  from?: string;

  @ApiPropertyOptional({
    example: 'user@example.com',
    description:
      'Recipient email address for reminders and alerts. Defaults to account email if omitted or empty.',
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @ValidateIf(
    (_, value: unknown) => typeof value === 'string' && value.trim() !== '',
  )
  @IsEmail()
  @MaxLength(200)
  notificationEmail?: string;
}

export class TelegramProviderDto {
  @ApiPropertyOptional({
    description:
      'Bot token from @BotFather (`123456789:AA…`). Stored encrypted; never returned again.',
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @Matches(TELEGRAM_TOKEN_PATTERN, {
    message: 'botToken must look like 123456789:AA… from @BotFather',
  })
  @MaxLength(200)
  botToken?: string;
}

export class R2ProviderDto {
  @ApiPropertyOptional({ description: 'Cloudflare Account ID', maxLength: 32 })
  @IsOptional()
  @IsString()
  @Matches(R2_ACCOUNT_ID_PATTERN, {
    message:
      'accountId must be a 32-character hexadecimal Cloudflare Account ID',
  })
  accountId?: string;

  @ApiPropertyOptional({ description: 'R2 Access Key ID', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  accessKeyId?: string;

  @ApiPropertyOptional({ description: 'R2 Secret Access Key', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  secretAccessKey?: string;

  @ApiPropertyOptional({ description: 'R2 Bucket name', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  bucket?: string;

  @ApiPropertyOptional({
    description: 'Public base URL (optional)',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @ValidateIf(
    (_, value: unknown) => typeof value === 'string' && value.trim() !== '',
  )
  @Matches(HTTP_URL_PATTERN, {
    message: 'publicBaseUrl must be an absolute http(s) URL',
  })
  @MaxLength(500)
  publicBaseUrl?: string;
}

export class FirecrawlProviderDto {
  @ApiPropertyOptional({
    description: 'Firecrawl API Key (fc-...)',
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  apiKey?: string;

  @ApiPropertyOptional({
    description: 'Firecrawl API base URL (default: https://api.firecrawl.dev)',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @ValidateIf(
    (_, value: unknown) => typeof value === 'string' && value.trim() !== '',
  )
  @Matches(HTTP_URL_PATTERN, {
    message: 'apiUrl must be an absolute http(s) URL',
  })
  @MaxLength(500)
  apiUrl?: string;
}

export class AiProviderDto {
  @ApiPropertyOptional({ enum: AI_PROVIDERS, example: 'openai' })
  @IsOptional()
  @IsIn(AI_PROVIDERS)
  provider?: AiProviderKind;

  @ApiPropertyOptional({
    description:
      'Provider API key (optional for local Ollama). Stored encrypted.',
    maxLength: 300,
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  apiKey?: string;

  @ApiPropertyOptional({
    description:
      'Custom API base URL (e.g. https://api.openai.com/v1 or http://127.0.0.1:11434)',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @ValidateIf(
    (_, value: unknown) => typeof value === 'string' && value.trim() !== '',
  )
  @Matches(HTTP_URL_PATTERN, {
    message: 'baseUrl must be an absolute http(s) URL',
  })
  @MaxLength(500)
  baseUrl?: string;

  @ApiPropertyOptional({
    example: 'gpt-4o-mini',
    maxLength: 120,
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateProviderSettingsDto {
  @ApiPropertyOptional({ type: EmailProviderDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => EmailProviderDto)
  email?: EmailProviderDto;

  @ApiPropertyOptional({ type: TelegramProviderDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => TelegramProviderDto)
  telegram?: TelegramProviderDto;

  @ApiPropertyOptional({ type: R2ProviderDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => R2ProviderDto)
  r2?: R2ProviderDto;

  @ApiPropertyOptional({ type: FirecrawlProviderDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => FirecrawlProviderDto)
  firecrawl?: FirecrawlProviderDto;

  @ApiPropertyOptional({ type: AiProviderDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AiProviderDto)
  ai?: AiProviderDto;
}

export class TelegramTestDto {
  @ApiProperty({
    example: '-1001234567890',
    description: 'Chat to send a test message to',
  })
  @IsString()
  @Matches(/^-?\d{1,20}$/, {
    message: 'chatId must be a numeric Telegram chat id',
  })
  chatId!: string;
}

export class FirecrawlTestDto {
  @ApiPropertyOptional({
    example: 'https://example.com',
    description: 'URL to test scrape with Firecrawl',
  })
  @IsOptional()
  @IsString()
  @ValidateIf(
    (_, value: unknown) => typeof value === 'string' && value.trim() !== '',
  )
  @Matches(HTTP_URL_PATTERN, {
    message: 'url must be an absolute http(s) URL',
  })
  @MaxLength(2048)
  url?: string;
}
