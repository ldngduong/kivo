import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const IMAGE_URL_PATTERN =
  /^(https?:\/\/[^\s]+|\/api\/v1\/storage\/file\/[^\s]+)$/i;

export class CreateChecklistItemDto {
  @ApiProperty({ example: 'Draft the outline', maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  text!: string;

  @ApiPropertyOptional({
    example: 'https://r2.example.com/item.png',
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

  @ApiPropertyOptional({
    minimum: 0,
    description: 'Insert index; defaults to the end',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  position?: number;
}

export class UpdateChecklistItemDto {
  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  text?: string;

  @ApiPropertyOptional({
    example: 'https://r2.example.com/item.png',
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

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  completed?: boolean;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  position?: number;
}
