import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type {
  ChecklistItem,
  Label,
  Task,
  TaskLabel,
} from '../../../generated/prisma/client.js';
import {
  ChecklistItemResponseDto,
  toChecklistItemResponse,
} from './checklist-item.response.js';
import { TaskLabelDto } from './label.response.js';

export type TaskWithRelations = Task & {
  checklist: ChecklistItem[];
  labels: (TaskLabel & { label: Label })[];
  bookmarks: { bookmarkId: string }[];
};

export class TaskResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  boardId!: string;

  @ApiProperty({ format: 'uuid' })
  columnId!: string;

  @ApiProperty({ example: 'Write the release notes' })
  title!: string;

  @ApiProperty({ nullable: true, example: 'Notes about the release' })
  description!: string | null;

  @ApiPropertyOptional({
    nullable: true,
    example: 'https://r2.example.com/cover.png',
  })
  imageUrl!: string | null;

  @ApiProperty({ enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] })
  priority!: string;

  @ApiProperty({ example: 0, description: 'Zero-based rank inside its column' })
  position!: number;

  @ApiProperty({ format: 'date-time', nullable: true })
  startAt!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  dueAt!: string | null;

  @ApiProperty({ nullable: true, example: 'FREQ=WEEKLY;BYDAY=MO' })
  recurrenceRule!: string | null;

  @ApiProperty({ nullable: true, enum: ['DUE_DATE', 'COMPLETION_DATE'] })
  recurrenceAnchor!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  completedAt!: string | null;

  @ApiProperty({ example: false })
  isCompleted!: boolean;

  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  archivedAt!: string | null;

  @ApiProperty({ example: false })
  isArchived!: boolean;

  @ApiProperty({ type: [TaskLabelDto] })
  labels!: TaskLabelDto[];

  @ApiProperty({ type: [ChecklistItemResponseDto] })
  checklist!: ChecklistItemResponseDto[];

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'Linked bookmark ids',
  })
  bookmarkIds!: string[];

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export function toTaskResponse(task: TaskWithRelations): TaskResponseDto {
  return {
    id: task.id,
    boardId: task.boardId,
    columnId: task.columnId,
    title: task.title,
    description: task.description,
    imageUrl: task.imageUrl ?? null,
    priority: task.priority,
    position: task.position,
    startAt: task.startAt?.toISOString() ?? null,
    dueAt: task.dueAt?.toISOString() ?? null,
    recurrenceRule: task.recurrenceRule ?? null,
    recurrenceAnchor: task.recurrenceAnchor ?? null,
    completedAt: task.completedAt?.toISOString() ?? null,
    isCompleted: task.completedAt !== null,
    archivedAt: task.archivedAt?.toISOString() ?? null,
    isArchived: task.archivedAt !== null,
    labels: [...task.labels]
      .sort((left, right) => left.label.name.localeCompare(right.label.name))
      .map((link) => ({
        id: link.label.id,
        name: link.label.name,
        color: link.label.color,
      })),
    checklist: [...task.checklist]
      .sort((left, right) => left.position - right.position)
      .map(toChecklistItemResponse),
    bookmarkIds: task.bookmarks.map((link) => link.bookmarkId),
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}
