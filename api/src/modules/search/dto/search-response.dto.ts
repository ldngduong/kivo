import { ApiProperty } from '@nestjs/swagger';
import type {
  Bookmark,
  Note,
  Reminder,
  Task,
} from '../../../generated/prisma/client.js';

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
    description: 'First 160 characters of the description or snapshot match',
  })
  snippet!: string | null;
}

export class ReminderSearchResultDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Submit tax report' })
  title!: string;

  @ApiProperty({ enum: ['TASK', 'BOOKMARK', 'STANDALONE'] })
  targetType!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  targetId!: string | null;

  @ApiProperty({ format: 'date-time' })
  scheduledAt!: string;

  @ApiProperty({
    enum: ['PENDING', 'PROCESSING', 'SENT', 'FAILED', 'CANCELLED'],
  })
  status!: string;
}

export class NoteSearchResultDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Architecture meeting notes' })
  title!: string;

  @ApiProperty({ example: false })
  isPinned!: boolean;

  @ApiProperty({ nullable: true })
  snippet!: string | null;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class SearchResponseDto {
  @ApiProperty({ example: 'release' })
  query!: string;

  @ApiProperty({ type: [TaskSearchResultDto] })
  tasks!: TaskSearchResultDto[];

  @ApiProperty({ type: [BookmarkSearchResultDto] })
  bookmarks!: BookmarkSearchResultDto[];

  @ApiProperty({ type: [ReminderSearchResultDto] })
  reminders!: ReminderSearchResultDto[];

  @ApiProperty({ type: [NoteSearchResultDto] })
  notes!: NoteSearchResultDto[];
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
  bookmark: Bookmark & { snippetOverride?: string | null },
): BookmarkSearchResultDto {
  return {
    id: bookmark.id,
    title: bookmark.title,
    url: bookmark.url,
    faviconUrl: bookmark.faviconUrl,
    snippet: bookmark.snippetOverride ?? snippet(bookmark.description),
  };
}

export function toReminderSearchResult(
  reminder: Reminder,
): ReminderSearchResultDto {
  return {
    id: reminder.id,
    title: reminder.title,
    targetType: reminder.targetType,
    targetId: reminder.targetId,
    scheduledAt: reminder.scheduledAt.toISOString(),
    status: reminder.status,
  };
}

export function toNoteSearchResult(note: Note): NoteSearchResultDto {
  return {
    id: note.id,
    title: note.title,
    isPinned: note.isPinned,
    snippet: snippet(note.content || null),
    updatedAt: note.updatedAt.toISOString(),
  };
}
