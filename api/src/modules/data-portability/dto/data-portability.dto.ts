import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class ExportQueryDto {
  @ApiPropertyOptional({
    enum: ['json', 'markdown-zip'],
    default: 'json',
  })
  @IsOptional()
  @IsIn(['json', 'markdown-zip'])
  format?: 'json' | 'markdown-zip';
}

export class ImportBookmarksDto {
  @ApiProperty({
    enum: ['html', 'csv'],
    description: 'Netscape HTML (Chrome/Firefox) or Raindrop/Pocket CSV',
  })
  @IsIn(['html', 'csv'])
  format!: 'html' | 'csv';

  @ApiProperty({
    description: 'Raw HTML or CSV text content (max 5 MB)',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(5_000_000)
  content!: string;
}

export class UpdateBackupSettingsDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  enabled!: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 365, default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  keepLast?: number;
}
