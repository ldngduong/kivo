import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  TASK_DUE_FILTERS,
  TASK_PRIORITIES,
  TASK_STATUS_FILTERS,
  type TaskDueFilter,
  type TaskPriorityValue,
  type TaskStatusFilter,
} from '../task.constants.js';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class ListTasksQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  boardId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  columnId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Only tasks carrying this label',
  })
  @IsOptional()
  @IsUUID('4')
  labelId?: string;

  @ApiPropertyOptional({
    enum: TASK_STATUS_FILTERS,
    default: 'all',
    description: 'Derived from completedAt',
  })
  @IsOptional()
  @IsIn(TASK_STATUS_FILTERS)
  status?: TaskStatusFilter;

  @ApiPropertyOptional({
    enum: TASK_PRIORITIES,
    description: 'Filter by task priority',
  })
  @IsOptional()
  @IsIn(TASK_PRIORITIES)
  priority?: TaskPriorityValue;

  @ApiPropertyOptional({
    enum: TASK_DUE_FILTERS,
    description: 'Filter by due-date window (overdue, today, upcoming, none)',
  })
  @IsOptional()
  @IsIn(TASK_DUE_FILTERS)
  due?: TaskDueFilter;

  @ApiPropertyOptional({
    description:
      'When true, returns archived tasks; defaults to false (active tasks only)',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return value;
  })
  @IsBoolean()
  archived?: boolean;

  @ApiPropertyOptional({
    maxLength: 200,
    description: 'Case-insensitive match on title and description',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_PAGE_SIZE,
    default: DEFAULT_PAGE_SIZE,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit?: number;
}
