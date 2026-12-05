import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateBookmarkDto {
  @ApiProperty({
    example: 'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API',
    maxLength: 2048,
    description: 'Absolute http(s) URL',
  })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2048)
  url!: string;

  @ApiPropertyOptional({
    maxLength: 300,
    description: 'Manual title; leaves the preview untouched when omitted',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  title?: string;

  @ApiPropertyOptional({ maxLength: 1_000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1_000)
  description?: string;

  @ApiPropertyOptional({
    maxLength: 2048,
    nullable: true,
    description: 'Optional cover/OG image URL (http/https)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  imageUrl?: string | null;

  @ApiPropertyOptional({
    maxLength: 2048,
    nullable: true,
    description: 'Optional favicon URL (http/https)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  faviconUrl?: string | null;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  collectionId?: string;

  @ApiPropertyOptional({
    type: [String],
    maxItems: 20,
    example: ['reference', 'javascript'],
    description: 'Tag names; created on demand',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(32, { each: true })
  tags?: string[];
}
