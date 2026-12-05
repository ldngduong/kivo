import { ApiProperty } from '@nestjs/swagger';
import type { ProviderSettingsStatus } from '../provider-config.service.js';

export class ProviderStatusDto {
  @ApiProperty({ example: true })
  configured!: boolean;

  @ApiProperty({
    nullable: true,
    example: '••••abcd',
    description: 'Last characters of the stored secret, for recognition only',
  })
  hint!: string | null;

  @ApiProperty({ enum: ['user', 'instance', 'none'] })
  source!: 'user' | 'instance' | 'none';
}

export class EmailProviderStatusDto extends ProviderStatusDto {
  @ApiProperty({
    nullable: true,
    example: 'MyWorkspace <no-reply@example.com>',
  })
  from!: string | null;

  @ApiProperty({
    nullable: true,
    example: 'user@example.com',
    description: 'Custom recipient email for notifications',
  })
  notificationEmail!: string | null;
}

export class R2ProviderStatusDto extends ProviderStatusDto {
  @ApiProperty({ nullable: true, example: 'kivo' })
  bucket!: string | null;

  @ApiProperty({ nullable: true, example: '••••260d' })
  accountIdHint!: string | null;

  @ApiProperty({ nullable: true, example: '••••4f7c' })
  accessKeyIdHint!: string | null;

  @ApiProperty({ nullable: true, example: 'https://pub-xxxx.r2.dev' })
  publicBaseUrl!: string | null;
}

export class FirecrawlProviderStatusDto extends ProviderStatusDto {
  @ApiProperty({ nullable: true, example: 'https://api.firecrawl.dev' })
  apiUrl!: string | null;
}

export class AiProviderStatusDto extends ProviderStatusDto {
  @ApiProperty({ example: false })
  enabled!: boolean;

  @ApiProperty({ nullable: true, example: 'openai' })
  provider!: string | null;

  @ApiProperty({ nullable: true, example: 'https://api.openai.com/v1' })
  baseUrl!: string | null;

  @ApiProperty({ nullable: true, example: 'gpt-4o-mini' })
  model!: string | null;
}

export class ProviderSettingsResponseDto {
  @ApiProperty({ type: EmailProviderStatusDto })
  email!: EmailProviderStatusDto;

  @ApiProperty({ type: ProviderStatusDto })
  telegram!: ProviderStatusDto;

  @ApiProperty({ type: R2ProviderStatusDto })
  r2!: R2ProviderStatusDto;

  @ApiProperty({ type: FirecrawlProviderStatusDto })
  firecrawl!: FirecrawlProviderStatusDto;

  @ApiProperty({ type: AiProviderStatusDto })
  ai!: AiProviderStatusDto;
}

export class ProviderTestResponseDto {
  @ApiProperty({ example: true })
  delivered!: boolean;

  @ApiProperty({ nullable: true, example: 'The API key was rejected' })
  message?: string;
}

export function toProviderSettingsResponse(
  status: ProviderSettingsStatus,
): ProviderSettingsResponseDto {
  return {
    email: {
      configured: status.email.configured,
      hint: status.email.hint,
      source: status.email.source,
      from: status.email.from,
      notificationEmail: status.email.notificationEmail ?? null,
    },
    telegram: status.telegram,
    r2: status.r2,
    firecrawl: status.firecrawl,
    ai: status.ai,
  };
}
