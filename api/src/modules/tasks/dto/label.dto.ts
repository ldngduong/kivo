import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { LABEL_COLOR_PATTERN } from '../task.constants.js';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateLabelDto {
  @ApiProperty({ example: 'Deep work', maxLength: 40 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  name!: string;

  @ApiProperty({ example: '#4f46e5', description: 'Hex color (#RRGGBB)' })
  @IsString()
  @Matches(LABEL_COLOR_PATTERN, {
    message: 'color must be a hex color (#RRGGBB)',
  })
  color!: string;
}

export class UpdateLabelDto {
  @ApiPropertyOptional({ maxLength: 40 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  name?: string;

  @ApiPropertyOptional({ example: '#0ea5e9' })
  @IsOptional()
  @IsString()
  @Matches(LABEL_COLOR_PATTERN, {
    message: 'color must be a hex color (#RRGGBB)',
  })
  color?: string;
}
