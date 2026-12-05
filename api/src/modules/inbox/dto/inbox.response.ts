import { ApiProperty } from '@nestjs/swagger';
import type { InboxItem } from '../../../generated/prisma/client.js';

export class InboxItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  content!: string;

  @ApiProperty({ nullable: true })
  url!: string | null;

  @ApiProperty({ enum: ['WEB', 'CLIPPER', 'API'] })
  source!: string;

  @ApiProperty({ format: 'date-time', nullable: true })
  processedAt!: string | null;

  @ApiProperty({ enum: ['TASK', 'BOOKMARK', 'NOTE'], nullable: true })
  convertedType!: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  convertedId!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export function toInboxItemResponse(item: InboxItem): InboxItemResponseDto {
  return {
    id: item.id,
    content: item.content,
    url: item.url ?? null,
    source: item.source,
    processedAt: item.processedAt?.toISOString() ?? null,
    convertedType: item.convertedType ?? null,
    convertedId: item.convertedId ?? null,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}
