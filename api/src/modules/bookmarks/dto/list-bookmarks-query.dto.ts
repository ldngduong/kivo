import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const BOOKMARK_PREVIEW_STATUSES = [
  'PENDING',
  'READY',
  'FAILED',
  'MANUAL',
] as const;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class ListBookmarksQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  collectionId?: string;

  @ApiPropertyOptional({ maxLength: 32, description: 'Exact tag name' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(32)
  tag?: string;

  @ApiPropertyOptional({
    maxLength: 200,
    description: 'Matches title, description and URL',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({ enum: BOOKMARK_PREVIEW_STATUSES })
  @IsOptional()
  @IsIn(BOOKMARK_PREVIEW_STATUSES)
  previewStatus?: (typeof BOOKMARK_PREVIEW_STATUSES)[number];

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
