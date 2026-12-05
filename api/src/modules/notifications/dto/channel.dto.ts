import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

export const CHANNEL_TYPES = ['TELEGRAM', 'EMAIL'] as const;
export type ChannelTypeValue = (typeof CHANNEL_TYPES)[number];

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateNotificationChannelDto {
  @ApiProperty({ enum: CHANNEL_TYPES })
  @IsIn(CHANNEL_TYPES)
  type!: ChannelTypeValue;

  @ApiPropertyOptional({
    example: '-1001234567890',
    description:
      'Telegram chat id (required for TELEGRAM). The bot sends a verification code to this chat; the channel only becomes active once you confirm it.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(/^-?\d{1,20}$/, {
    message: 'chatId must be a numeric Telegram chat id',
  })
  chatId?: string;

  @ApiPropertyOptional({
    example: 'owner@example.com',
    description:
      'EMAIL channels target the account address of the owner; omit to use it.',
  })
  @IsOptional()
  @Transform(trim)
  @IsEmail()
  email?: string;
}

export class UpdateNotificationChannelDto {
  @ApiPropertyOptional({ description: 'Enable or pause delivery' })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({
    description:
      'New Telegram chat id. Changing it requires verifying the new chat again.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(/^-?\d{1,20}$/, {
    message: 'chatId must be a numeric Telegram chat id',
  })
  chatId?: string;
}

export class VerifyNotificationChannelDto {
  @ApiProperty({ example: '483920', description: 'Code sent to the chat' })
  @Transform(trim)
  @IsString()
  @Matches(/^\d{6}$/, { message: 'code must be 6 digits' })
  code!: string;
}
