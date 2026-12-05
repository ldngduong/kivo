import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateBoardDto {
  @ApiProperty({ example: 'My board', maxLength: 80 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['To do', 'In progress', 'Done'],
    description:
      'Initial columns, in order. Defaults to To do / In progress / Done.',
    maxItems: 20,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(60, { each: true })
  columns?: string[];
}

export class UpdateBoardDto {
  @ApiPropertyOptional({ example: 'Work', maxLength: 80 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({
    minimum: 0,
    description: 'New zero-based position among boards',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  position?: number;
}

export class CreateColumnDto {
  @ApiProperty({ example: 'Blocked', maxLength: 60 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @ApiPropertyOptional({
    minimum: 0,
    description: 'Insert index; defaults to the end of the board',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  position?: number;

  @ApiPropertyOptional({
    description:
      'Marks tasks moved into this column as completed automatically',
  })
  @IsOptional()
  @IsBoolean()
  isDoneColumn?: boolean;
}

export class UpdateColumnDto {
  @ApiPropertyOptional({ example: 'Review', maxLength: 60 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  position?: number;

  @ApiPropertyOptional({
    description:
      'Marks tasks moved into this column as completed automatically',
  })
  @IsOptional()
  @IsBoolean()
  isDoneColumn?: boolean;
}
