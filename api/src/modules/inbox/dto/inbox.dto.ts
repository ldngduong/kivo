import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export const INBOX_SOURCES = ['WEB', 'CLIPPER', 'API'] as const;
export type InboxSourceValue = (typeof INBOX_SOURCES)[number];

export const INBOX_CONVERT_TARGETS = ['TASK', 'BOOKMARK', 'NOTE'] as const;
export type InboxConvertTargetValue = (typeof INBOX_CONVERT_TARGETS)[number];

export class ListInboxQueryDto {
  @ApiPropertyOptional({
    enum: ['unprocessed', 'processed', 'all'],
    default: 'unprocessed',
  })
  @IsOptional()
  @IsIn(['unprocessed', 'processed', 'all'])
  status?: 'unprocessed' | 'processed' | 'all';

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

export class CreateInboxItemDto {
  @ApiProperty({
    example: 'Review PR #42 and check deploy metrics',
    maxLength: 4000,
  })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  content!: string;

  @ApiPropertyOptional({
    example: 'https://github.com/org/repo/pull/42',
    maxLength: 2048,
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2048)
  url?: string;

  @ApiPropertyOptional({ enum: INBOX_SOURCES, default: 'WEB' })
  @IsOptional()
  @IsIn(INBOX_SOURCES)
  source?: InboxSourceValue;
}

export class ConvertInboxItemDto {
  @ApiProperty({ enum: INBOX_CONVERT_TARGETS })
  @IsIn(INBOX_CONVERT_TARGETS)
  target!: InboxConvertTargetValue;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  boardId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  columnId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  collectionId?: string;

  @ApiPropertyOptional({ type: [String], maxItems: 20 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(32, { each: true })
  tags?: string[];
}
