import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsISO8601, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  REMINDER_STATUSES,
  REMINDER_TARGET_TYPES,
  type ReminderStatusValue,
  type ReminderTargetTypeValue,
} from '../reminder.constants.js';

export class ListRemindersQueryDto {
  @ApiPropertyOptional({ enum: REMINDER_STATUSES })
  @IsOptional()
  @IsIn(REMINDER_STATUSES)
  status?: ReminderStatusValue;

  @ApiPropertyOptional({ enum: REMINDER_TARGET_TYPES })
  @IsOptional()
  @IsIn(REMINDER_TARGET_TYPES)
  targetType?: ReminderTargetTypeValue;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'scheduledAt >= from',
  })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'scheduledAt <= to',
  })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
