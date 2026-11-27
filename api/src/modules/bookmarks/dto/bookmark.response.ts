import { ApiProperty } from '@nestjs/swagger';
import type {
  Bookmark,
  BookmarkTag,
  Tag,
} from '../../../generated/prisma/client.js';

export type BookmarkWithRelations = Bookmark & {
  tags: (BookmarkTag & { tag: Tag })[];
  tasks: { taskId: string }[];
};

export class BookmarkResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'https://example.com/article' })
  url!: string;

  @ApiProperty({ nullable: true, example: 'An article worth keeping' })
  title!: string | null;

  @ApiProperty({ nullable: true })
  description!: string | null;

  @ApiProperty({ nullable: true })
  imageUrl!: string | null;

  @ApiProperty({ nullable: true })
  faviconUrl!: string | null;

  @ApiProperty({ enum: ['PENDING', 'READY', 'FAILED', 'MANUAL'] })
  previewStatus!: string;

  @ApiProperty({
    nullable: true,
    description: 'Redacted reason the preview failed',
  })
  previewError!: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  collectionId!: string | null;

  @ApiProperty({ type: [String], example: ['reference'] })
  tags!: string[];

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'Linked task ids',
  })
  taskIds!: string[];

  @ApiProperty({ format: 'date-time', nullable: true })
  lastPreviewAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export function toBookmarkResponse(
  bookmark: BookmarkWithRelations,
): BookmarkResponseDto {
  return {
    id: bookmark.id,
    url: bookmark.url,
    title: bookmark.title,
    description: bookmark.description,
    imageUrl: bookmark.imageUrl,
    faviconUrl: bookmark.faviconUrl,
    previewStatus: bookmark.previewStatus,
    previewError: bookmark.previewError,
    collectionId: bookmark.collectionId,
    tags: [...bookmark.tags]
      .map((link) => link.tag.name)
      .sort((left, right) => left.localeCompare(right)),
    taskIds: bookmark.tasks.map((link) => link.taskId),
    lastPreviewAt: bookmark.lastPreviewAt?.toISOString() ?? null,
    createdAt: bookmark.createdAt.toISOString(),
    updatedAt: bookmark.updatedAt.toISOString(),
  };
}
