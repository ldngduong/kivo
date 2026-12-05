import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  SNOOZE_PRESETS,
  type SnoozePreset,
} from '../../../common/utils/recurrence.js';
import { LOCAL_DATE_TIME_PATTERN } from '../reminder.constants.js';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class SnoozeReminderDto {
  @ApiProperty({ enum: SNOOZE_PRESETS, example: '1h' })
  @IsIn(SNOOZE_PRESETS)
  preset!: SnoozePreset;

  @ApiPropertyOptional({
    example: '2026-02-02T09:00',
    description: 'Required when preset is custom',
  })
  @IsOptional()
  @Matches(LOCAL_DATE_TIME_PATTERN, {
    message: 'scheduledAtLocal must look like 2026-02-01T09:30',
  })
  scheduledAtLocal?: string;

  @ApiPropertyOptional({
    example: 'Asia/Bangkok',
    description:
      'Optional IANA timezone override (defaults to reminder timezone)',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(64)
  timezone?: string;
}
