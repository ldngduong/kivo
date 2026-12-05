import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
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

export class CreateTaskDto {
  @ApiProperty({ format: 'uuid', description: 'Board the task lives on' })
  @IsUUID('4')
  boardId!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'Column the task starts in; must belong to boardId',
  })
  @IsUUID('4')
  columnId!: string;

  @ApiProperty({ example: 'Write the release notes', maxLength: 160 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title!: string;

  @ApiPropertyOptional({
    maxLength: 5000,
    description: 'Plain text; rendered escaped',
  })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({
    description: 'URL of cover image or attachment in R2',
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
  imageUrl?: string;

  @ApiPropertyOptional({ enum: TASK_PRIORITIES, default: 'MEDIUM' })
  @IsOptional()
  @IsIn(TASK_PRIORITIES)
  priority?: TaskPriorityValue;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Optional start instant for Timeline view (ISO 8601)',
    example: '2026-01-30T09:00:00.000Z',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  startAt?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Due instant (ISO 8601 with offset, or Z)',
    example: '2026-02-01T10:00:00.000Z',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  dueAt?: string;

  @ApiPropertyOptional({
    example: 'FREQ=WEEKLY;BYDAY=MO',
    description: 'Optional RFC 5545 RRULE for recurring tasks',
    maxLength: 256,
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(256)
  recurrenceRule?: string;

  @ApiPropertyOptional({
    enum: RECURRENCE_ANCHORS,
    default: 'DUE_DATE',
    description:
      'Whether next due date is anchored to dueAt or completion time',
  })
  @IsOptional()
  @IsIn(RECURRENCE_ANCHORS)
  recurrenceAnchor?: RecurrenceAnchor;

  @ApiPropertyOptional({ type: [String], format: 'uuid', maxItems: 20 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  labelIds?: string[];

  @ApiPropertyOptional({ type: [String], format: 'uuid', maxItems: 20 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  bookmarkIds?: string[];
}
