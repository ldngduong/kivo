import { ApiProperty } from '@nestjs/swagger';

export class AiBookmarkSummaryResponseDto {
  @ApiProperty({ format: 'uuid' })
  bookmarkId!: string;

  @ApiProperty()
  summary!: string;

  @ApiProperty({ type: [String] })
  suggestedTags!: string[];
}

export class AiChecklistSuggestionResponseDto {
  @ApiProperty({ format: 'uuid' })
  taskId!: string;

  @ApiProperty({ type: [String] })
  suggestions!: string[];
}

export class AiReindexResponseDto {
  @ApiProperty({ example: 24 })
  indexed!: number;

  @ApiProperty({ example: 12 })
  skippedUnchanged!: number;
}
