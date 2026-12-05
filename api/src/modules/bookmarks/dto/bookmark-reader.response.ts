import { ApiProperty } from '@nestjs/swagger';

export class BookmarkReaderResponseDto {
  @ApiProperty({ format: 'uuid' })
  bookmarkId!: string;

  @ApiProperty({ nullable: true })
  title!: string | null;

  @ApiProperty()
  url!: string;

  @ApiProperty({ nullable: true })
  markdownContent!: string | null;

  @ApiProperty({ nullable: true })
  contentText!: string | null;

  @ApiProperty({ nullable: true, example: 640 })
  wordCount!: number | null;

  @ApiProperty({ nullable: true, example: 3 })
  readingMinutes!: number | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  capturedAt!: string | null;

  @ApiProperty({ nullable: true })
  aiSummary!: string | null;
}
