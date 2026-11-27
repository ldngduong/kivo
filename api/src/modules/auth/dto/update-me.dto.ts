import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/** Account settings the owner may change. Email and identity come from Google. */
export class UpdateMeDto {
  @ApiPropertyOptional({ example: 'Nguyen Van A', maxLength: 80 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  displayName?: string;

  @ApiPropertyOptional({
    example: 'Asia/Bangkok',
    description: 'IANA timezone used for dates and reminder defaults',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}
