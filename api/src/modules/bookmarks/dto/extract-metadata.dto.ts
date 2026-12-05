import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class ExtractMetadataDto {
  @ApiProperty({
    example: 'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API',
    maxLength: 2048,
    description: 'URL to extract metadata from',
  })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2048)
  url!: string;
}

export class ExtractMetadataResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty({ nullable: true, example: 'Fetch API - Web APIs | MDN' })
  title!: string | null;

  @ApiProperty({
    nullable: true,
    example: 'The Fetch API provides a JavaScript interface...',
  })
  description!: string | null;

  @ApiProperty({
    nullable: true,
    example: 'https://developer.mozilla.org/mdn-social-share.png',
  })
  imageUrl!: string | null;

  @ApiProperty({
    nullable: true,
    example: 'https://developer.mozilla.org/favicon.ico',
  })
  faviconUrl!: string | null;

  @ApiPropertyOptional({
    nullable: true,
    example: 'Không thể trích xuất nội dung từ Facebook.',
  })
  error?: string | null;
}
