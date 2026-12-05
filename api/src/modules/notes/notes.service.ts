import { Injectable, Optional } from '@nestjs/common';
import { conflict, notFound } from '../../common/errors/app-exception.js';
import {
  paginated,
  type PaginatedResult,
} from '../../common/utils/pagination.js';
import { cleanText } from '../../common/utils/text.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RealtimeEventsService } from '../events/realtime-events.service.js';
import type {
  CreateNoteDto,
  ListNotesQueryDto,
  UpdateNoteDto,
} from './dto/note.dto.js';
import { toNoteResponse, type NoteResponseDto } from './dto/note.response.js';
import {
  NoteVersionConflictError,
  NotesRepository,
} from './notes.repository.js';

@Injectable()
export class NotesService {
  constructor(
    private readonly notesRepository: NotesRepository,
    private readonly prisma: PrismaService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {}

  async list(
    workspaceId: string,
    query: ListNotesQueryDto,
  ): Promise<PaginatedResult<NoteResponseDto>> {
    const { items, total } = await this.notesRepository.list(
      workspaceId,
      query,
    );
    return paginated(
      items.map(toNoteResponse),
      total,
      query.page ?? 1,
      query.limit ?? 50,
    );
  }

  async get(workspaceId: string, id: string): Promise<NoteResponseDto> {
    const note = await this.notesRepository.findById(workspaceId, id);
    if (!note) {
      throw notFound('Note not found');
    }
    return toNoteResponse(note);
  }

  async create(
    workspaceId: string,
    dto: CreateNoteDto,
  ): Promise<NoteResponseDto> {
    const taskIds = [...new Set(dto.taskIds ?? [])];
    const bookmarkIds = [...new Set(dto.bookmarkIds ?? [])];
    await this.assertLinksExist(workspaceId, taskIds, bookmarkIds);

    const note = await this.notesRepository.create(workspaceId, {
      title: cleanText(dto.title, 200),
      content: dto.content ?? '',
      isPinned: dto.isPinned ?? false,
      tags: normalizeTags(dto.tags ?? []),
      taskIds,
      bookmarkIds,
    });
    if (!note) {
      throw notFound('Note not found');
    }
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'note',
      id: note.id,
      action: 'created',
    });
    return toNoteResponse(note);
  }

  async update(
    workspaceId: string,
    id: string,
    dto: UpdateNoteDto,
  ): Promise<NoteResponseDto> {
    const existing = await this.notesRepository.findById(workspaceId, id);
    if (!existing) {
      throw notFound('Note not found');
    }

    let expectedDate: Date | undefined;
    if (dto.expectedUpdatedAt) {
      expectedDate = new Date(dto.expectedUpdatedAt);
      if (
        Number.isNaN(expectedDate.getTime()) ||
        existing.updatedAt.toISOString() !== dto.expectedUpdatedAt
      ) {
        throw conflict(
          'This note was modified in another session. Reload to view the latest version.',
        );
      }
    }

    const taskIds =
      dto.taskIds !== undefined ? [...new Set(dto.taskIds)] : undefined;
    const bookmarkIds =
      dto.bookmarkIds !== undefined ? [...new Set(dto.bookmarkIds)] : undefined;
    await this.assertLinksExist(workspaceId, taskIds ?? [], bookmarkIds ?? []);

    let updated;
    try {
      updated = await this.notesRepository.update(workspaceId, id, {
        title: dto.title !== undefined ? cleanText(dto.title, 200) : undefined,
        content: dto.content,
        isPinned: dto.isPinned,
        tags: dto.tags !== undefined ? normalizeTags(dto.tags) : undefined,
        taskIds,
        bookmarkIds,
        expectedUpdatedAt: expectedDate,
      });
    } catch (err) {
      if (err instanceof NoteVersionConflictError) {
        throw conflict(
          'This note was modified in another session. Reload to view the latest version.',
        );
      }
      throw err;
    }
    if (!updated) {
      throw notFound('Note not found');
    }
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'note',
      id: updated.id,
      action: 'updated',
    });
    return toNoteResponse(updated);
  }

  async archive(workspaceId: string, id: string): Promise<NoteResponseDto> {
    const note = await this.notesRepository.archive(workspaceId, id);
    if (!note) {
      throw notFound('Note not found');
    }
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'note',
      id: note.id,
      action: 'updated',
    });
    return toNoteResponse(note);
  }

  async restore(workspaceId: string, id: string): Promise<NoteResponseDto> {
    const note = await this.notesRepository.restore(workspaceId, id);
    if (!note) {
      throw notFound('Note not found');
    }
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'note',
      id: note.id,
      action: 'updated',
    });
    return toNoteResponse(note);
  }

  async remove(workspaceId: string, id: string): Promise<void> {
    const deleted = await this.notesRepository.delete(workspaceId, id);
    if (!deleted) {
      throw notFound('Note not found');
    }
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'note',
      id,
      action: 'deleted',
    });
  }

  private async assertLinksExist(
    workspaceId: string,
    taskIds: readonly string[],
    bookmarkIds: readonly string[],
  ): Promise<void> {
    if (taskIds.length > 0) {
      const found = await this.prisma.task.findMany({
        where: { workspaceId, id: { in: [...taskIds] } },
        select: { id: true },
      });
      if (found.length !== taskIds.length) {
        throw notFound('One or more linked tasks were not found');
      }
    }
    if (bookmarkIds.length > 0) {
      const found = await this.prisma.bookmark.findMany({
        where: { workspaceId, id: { in: [...bookmarkIds] } },
        select: { id: true },
      });
      if (found.length !== bookmarkIds.length) {
        throw notFound('One or more linked bookmarks were not found');
      }
    }
  }
}

function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of tags) {
    const clean = cleanText(tag, 32).toLowerCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 20) break;
  }
  return out;
}
