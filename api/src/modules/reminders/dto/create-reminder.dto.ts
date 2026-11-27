import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  LOCAL_DATE_TIME_PATTERN,
  REMINDER_TARGET_TYPES,
  type ReminderTargetTypeValue,
} from '../reminder.constants.js';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateReminderDto {
  @ApiProperty({ example: 'Submit the application', maxLength: 160 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title!: string;

  @ApiProperty({
    enum: REMINDER_TARGET_TYPES,
    description: 'STANDALONE reminders have no targetId',
  })
  @IsIn(REMINDER_TARGET_TYPES)
  targetType!: ReminderTargetTypeValue;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Required when targetType is TASK or BOOKMARK',
  })
  @IsOptional()
  @IsUUID('4')
  targetId?: string;

  @ApiProperty({
    example: '2026-02-01T09:30',
    description: 'Local date/time in the chosen timezone (no offset)',
  })
  @Matches(LOCAL_DATE_TIME_PATTERN, {
    message: 'scheduledAtLocal must look like 2026-02-01T09:30',
  })
  scheduledAtLocal!: string;

  @ApiProperty({
    example: 'Asia/Bangkok',
    description: 'IANA timezone the local time is expressed in',
    maxLength: 64,
  })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  timezone!: string;
}
