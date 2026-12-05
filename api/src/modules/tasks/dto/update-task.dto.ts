import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { TASK_PRIORITIES, type TaskPriorityValue } from '../task.constants.js';
import {
  RECURRENCE_ANCHORS,
  type RecurrenceAnchor,
} from '../../../common/utils/recurrence.js';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const IMAGE_URL_PATTERN =
  /^(https?:\/\/[^\s]+|\/api\/v1\/storage\/file\/[^\s]+)$/i;

export class UpdateTaskDto {
  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title?: string;

  @ApiPropertyOptional({ maxLength: 5000, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiPropertyOptional({
    description: 'URL of cover image or attachment in R2',
    nullable: true,
    maxLength: 2048,
  })
  @IsOptional()
  @IsString()
  @ValidateIf(
    (_, value: unknown) => typeof value === 'string' && value.trim() !== '',
  )
  @Matches(IMAGE_URL_PATTERN, {
    message: 'imageUrl must be an http(s) URL or a valid storage path',
  })
  @MaxLength(2048)
  imageUrl?: string | null;

  @ApiPropertyOptional({ enum: TASK_PRIORITIES })
  @IsOptional()
  @IsIn(TASK_PRIORITIES)
  priority?: TaskPriorityValue;

  @ApiPropertyOptional({
    description: 'Whether the task is completed',
  })
  @IsOptional()
  @IsBoolean()
  isCompleted?: boolean;

  @ApiPropertyOptional({
    format: 'date-time',
    nullable: true,
    description: 'Set to null to clear the start date',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  startAt?: string | null;

  @ApiPropertyOptional({
    format: 'date-time',
    nullable: true,
    description: 'Set to null to clear the due date',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  dueAt?: string | null;

  @ApiPropertyOptional({
    example: 'FREQ=DAILY',
    nullable: true,
    maxLength: 256,
    description: 'Set to null to disable task recurrence',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(256)
  recurrenceRule?: string | null;

  @ApiPropertyOptional({
    enum: RECURRENCE_ANCHORS,
    nullable: true,
  })
  @IsOptional()
  @IsIn(RECURRENCE_ANCHORS)
  recurrenceAnchor?: RecurrenceAnchor | null;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Move to another column; appends to the end of that column',
  })
  @IsOptional()
  @IsUUID('4')
  columnId?: string;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    maxItems: 20,
    description: 'Replaces the task labels',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  labelIds?: string[];

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    maxItems: 20,
    description: 'Replaces the linked bookmarks',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  bookmarkIds?: string[];
}
