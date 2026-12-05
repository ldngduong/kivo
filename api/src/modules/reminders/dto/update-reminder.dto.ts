import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { LOCAL_DATE_TIME_PATTERN } from '../reminder.constants.js';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class UpdateReminderDto {
  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title?: string;

  @ApiPropertyOptional({
    example: '2026-02-01T09:30',
    description: 'Reschedule; must be sent together with timezone',
  })
  @IsOptional()
  @Matches(LOCAL_DATE_TIME_PATTERN, {
    message: 'scheduledAtLocal must look like 2026-02-01T09:30',
  })
  scheduledAtLocal?: string;

  @ApiPropertyOptional({
    example: 'Asia/Bangkok',
    description: 'Must be sent together with scheduledAtLocal',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({
    example: 'FREQ=DAILY',
    description: 'Set to null to stop recurring',
    maxLength: 256,
    nullable: true,
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(256)
  recurrenceRule?: string | null;

  @ApiPropertyOptional({
    format: 'date-time',
    nullable: true,
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  recurrenceEndAt?: string | null;
}
