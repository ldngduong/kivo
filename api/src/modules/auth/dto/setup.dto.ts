import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

const normalizeEmail = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** First-run install: creates the one and only owner account. */
export class SetupDto {
  @ApiProperty({
    example: 'owner@example.com',
    description: 'Login email for the owner account',
  })
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({
    example: 'correct horse battery staple',
    minLength: 12,
    maxLength: 128,
    description: 'At least 12 characters; stored as a scrypt hash',
  })
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;

  @ApiProperty({ example: 'Workspace owner', maxLength: 80 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  displayName!: string;

  @ApiPropertyOptional({
    example: 'Asia/Bangkok',
    description: 'IANA timezone; defaults to UTC',
    maxLength: 64,
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({
    description:
      'One-time install token matching INSTALL_TOKEN when configured on the server',
    maxLength: 256,
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(256)
  setupToken?: string;
}
