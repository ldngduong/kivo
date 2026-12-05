import { ApiProperty } from '@nestjs/swagger';
import type { Note, NoteTag, Tag } from '../../../generated/prisma/client.js';

export type NoteWithRelations = Note & {
  tags: (NoteTag & { tag: Tag })[];
  tasks: { taskId: string }[];
  bookmarks: { bookmarkId: string }[];
};

export class NoteResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Architecture Decisions' })
  title!: string;

  @ApiProperty()
  content!: string;

  @ApiProperty({ example: false })
  isPinned!: boolean;

  @ApiProperty({ format: 'date-time', nullable: true })
  archivedAt!: string | null;

  @ApiProperty({ example: false })
  isArchived!: boolean;

  @ApiProperty({ type: [String] })
  tags!: string[];

  @ApiProperty({ type: [String], format: 'uuid' })
  taskIds!: string[];

  @ApiProperty({ type: [String], format: 'uuid' })
  bookmarkIds!: string[];

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export function toNoteResponse(note: NoteWithRelations): NoteResponseDto {
  return {
    id: note.id,
    title: note.title,
    content: note.content,
    isPinned: note.isPinned,
    archivedAt: note.archivedAt?.toISOString() ?? null,
    isArchived: note.archivedAt !== null,
    tags: [...note.tags]
      .map((entry) => entry.tag.name)
      .sort((a, b) => a.localeCompare(b)),
    taskIds: note.tasks.map((entry) => entry.taskId),
    bookmarkIds: note.bookmarks.map((entry) => entry.bookmarkId),
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
  };
}
