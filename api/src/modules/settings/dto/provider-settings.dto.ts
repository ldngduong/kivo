import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

/** `Name <user@example.com>` or a bare address. */
const MAIL_FROM_PATTERN =
  /^(?:[^<>\r\n]{1,120}<\s*[^\s@<>]+@[^\s@<>]+\s*>|[^\s@<>]+@[^\s@<>]+)$/;
const TELEGRAM_TOKEN_PATTERN = /^\d{6,}:[A-Za-z0-9_-]{20,}$/;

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
  @ApiPropertyOptional({ description: 'Cloudflare Account ID', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  accountId?: string;

  @ApiPropertyOptional({ description: 'R2 Access Key ID', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  accessKeyId?: string;

  @ApiPropertyOptional({ description: 'R2 Secret Access Key', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  secretAccessKey?: string;

  @ApiPropertyOptional({ description: 'R2 Bucket name', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  bucket?: string;

  @ApiPropertyOptional({ description: 'Public base URL (optional)', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  publicBaseUrl?: string;
}

export class FirecrawlProviderDto {
  @ApiPropertyOptional({ description: 'Firecrawl API Key (fc-...)', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  apiKey?: string;

  @ApiPropertyOptional({ description: 'Firecrawl API base URL (default: https://api.firecrawl.dev)', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  apiUrl?: string;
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
  @MaxLength(2048)
  url?: string;
}
