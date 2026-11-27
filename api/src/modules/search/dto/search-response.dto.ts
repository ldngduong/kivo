import { ApiProperty } from '@nestjs/swagger';
import type { Bookmark, Task } from '../../../generated/prisma/client.js';

export class TaskSearchResultDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Write the release notes' })
  title!: string;

  @ApiProperty({ format: 'uuid' })
  boardId!: string;

  @ApiProperty({ format: 'uuid' })
  columnId!: string;

  @ApiProperty({ example: false })
  isCompleted!: boolean;

  @ApiProperty({ format: 'date-time', nullable: true })
  dueAt!: string | null;

  @ApiProperty({
    nullable: true,
    description: 'First 160 characters of the description',
  })
  snippet!: string | null;
}

export class BookmarkSearchResultDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ nullable: true })
  title!: string | null;

  @ApiProperty({ example: 'https://example.com/article' })
  url!: string;

  @ApiProperty({ nullable: true })
  faviconUrl!: string | null;

  @ApiProperty({
    nullable: true,
    description: 'First 160 characters of the description',
  })
  snippet!: string | null;
}

export class SearchResponseDto {
  @ApiProperty({ example: 'release' })
  query!: string;

  @ApiProperty({ type: [TaskSearchResultDto] })
  tasks!: TaskSearchResultDto[];

  @ApiProperty({ type: [BookmarkSearchResultDto] })
  bookmarks!: BookmarkSearchResultDto[];
}

const snippet = (value: string | null): string | null =>
  value ? value.slice(0, 160) : null;

export function toTaskSearchResult(task: Task): TaskSearchResultDto {
  return {
    id: task.id,
    title: task.title,
    boardId: task.boardId,
    columnId: task.columnId,
    isCompleted: task.completedAt !== null,
    dueAt: task.dueAt?.toISOString() ?? null,
    snippet: snippet(task.description),
  };
}

export function toBookmarkSearchResult(
  bookmark: Bookmark,
): BookmarkSearchResultDto {
  return {
    id: bookmark.id,
    title: bookmark.title,
    url: bookmark.url,
    faviconUrl: bookmark.faviconUrl,
    snippet: snippet(bookmark.description),
  };
}
