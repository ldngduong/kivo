import { ApiProperty } from '@nestjs/swagger';
import type { BookmarkCollection } from '../../../generated/prisma/client.js';

export class BookmarkCollectionResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Reading list' })
  name!: string;

  @ApiProperty({ example: 0 })
  position!: number;

  @ApiProperty({
    example: 12,
    description: 'Number of bookmarks in the collection',
  })
  bookmarkCount!: number;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export function toCollectionResponse(
  collection: BookmarkCollection & { _count?: { bookmarks: number } },
): BookmarkCollectionResponseDto {
  return {
    id: collection.id,
    name: collection.name,
    position: collection.position,
    bookmarkCount: collection._count?.bookmarks ?? 0,
    createdAt: collection.createdAt.toISOString(),
  };
}
