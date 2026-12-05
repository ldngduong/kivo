import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { newId } from '../../common/utils/id.js';
import type { NoteWithRelations } from './dto/note.response.js';

const noteInclude = {
  tags: { include: { tag: true } },
  tasks: { select: { taskId: true } },
  bookmarks: { select: { bookmarkId: true } },
} satisfies Prisma.NoteInclude;

export interface NoteListFilters {
  search?: string;
  tag?: string;
  pinned?: boolean;
  archived?: boolean;
  page?: number;
  limit?: number;
}

export interface CreateNoteInput {
  title: string;
  content: string;
  isPinned: boolean;
  tags: string[];
  taskIds: string[];
  bookmarkIds: string[];
}

export interface UpdateNoteInput {
  title?: string;
  content?: string;
  isPinned?: boolean;
  tags?: string[];
  taskIds?: string[];
  bookmarkIds?: string[];
  expectedUpdatedAt?: Date;
}

export class NoteVersionConflictError extends Error {
  constructor() {
    super('Note version conflict');
  }
}

@Injectable()
export class NotesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    workspaceId: string,
    filters: NoteListFilters,
  ): Promise<{ items: NoteWithRelations[]; total: number }> {
    const where: Prisma.NoteWhereInput = {
      workspaceId,
      archivedAt: filters.archived ? { not: null } : null,
    };

    if (filters.pinned !== undefined) {
      where.isPinned = filters.pinned;
    }
    if (filters.tag) {
      where.tags = {
        some: { tag: { name: { equals: filters.tag, mode: 'insensitive' } } },
      };
    }
    const search = filters.search?.trim();
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { content: { contains: search, mode: 'insensitive' } },
      ];
    }

    const page = filters.page ?? 1;
    const limit = filters.limit ?? 50;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.note.findMany({
        where,
        include: noteInclude,
        orderBy: [{ isPinned: 'desc' }, { updatedAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.note.count({ where }),
    ]);

    return { items, total };
  }

  findById(workspaceId: string, id: string): Promise<NoteWithRelations | null> {
    return this.prisma.note.findFirst({
      where: { id, workspaceId },
      include: noteInclude,
    });
  }

  async create(
    workspaceId: string,
    input: CreateNoteInput,
  ): Promise<NoteWithRelations | null> {
    const noteId = newId();
    await this.prisma.$transaction(async (tx) => {
      await tx.note.create({
        data: {
          id: noteId,
          workspaceId,
          title: input.title,
          content: input.content,
          isPinned: input.isPinned,
        },
      });
      await this.replaceTags(tx, noteId, workspaceId, input.tags);
      if (input.taskIds.length > 0) {
        await tx.taskNote.createMany({
          data: input.taskIds.map((taskId) => ({ noteId, taskId })),
          skipDuplicates: true,
        });
      }
      if (input.bookmarkIds.length > 0) {
        await tx.noteBookmark.createMany({
          data: input.bookmarkIds.map((bookmarkId) => ({ noteId, bookmarkId })),
          skipDuplicates: true,
        });
      }
    });
    return this.findById(workspaceId, noteId);
  }

  async update(
    workspaceId: string,
    id: string,
    input: UpdateNoteInput,
  ): Promise<NoteWithRelations | null> {
    const existing = await this.prisma.note.findFirst({
      where: { id, workspaceId },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    await this.prisma.$transaction(async (tx) => {
      const data: Prisma.NoteUncheckedUpdateInput = {
        updatedAt: new Date(),
      };
      if (input.title !== undefined) data.title = input.title;
      if (input.content !== undefined) data.content = input.content;
      if (input.isPinned !== undefined) data.isPinned = input.isPinned;

      if (input.expectedUpdatedAt) {
        const res = await tx.note.updateMany({
          where: { id, workspaceId, updatedAt: input.expectedUpdatedAt },
          data,
        });
        if (res.count === 0) {
          throw new NoteVersionConflictError();
        }
      } else {
        await tx.note.update({ where: { id }, data });
      }
      if (input.tags !== undefined) {
        await this.replaceTags(tx, id, workspaceId, input.tags);
      }
      if (input.taskIds !== undefined) {
        await tx.taskNote.deleteMany({ where: { noteId: id } });
        if (input.taskIds.length > 0) {
          await tx.taskNote.createMany({
            data: input.taskIds.map((taskId) => ({ noteId: id, taskId })),
            skipDuplicates: true,
          });
        }
      }
      if (input.bookmarkIds !== undefined) {
        await tx.noteBookmark.deleteMany({ where: { noteId: id } });
        if (input.bookmarkIds.length > 0) {
          await tx.noteBookmark.createMany({
            data: input.bookmarkIds.map((bookmarkId) => ({
              noteId: id,
              bookmarkId,
            })),
            skipDuplicates: true,
          });
        }
      }
    });

    return this.findById(workspaceId, id);
  }

  async archive(
    workspaceId: string,
    id: string,
  ): Promise<NoteWithRelations | null> {
    const result = await this.prisma.note.updateMany({
      where: { id, workspaceId },
      data: { archivedAt: new Date(), isPinned: false },
    });
    if (result.count === 0) return null;
    return this.findById(workspaceId, id);
  }

  async restore(
    workspaceId: string,
    id: string,
  ): Promise<NoteWithRelations | null> {
    const result = await this.prisma.note.updateMany({
      where: { id, workspaceId },
      data: { archivedAt: null },
    });
    if (result.count === 0) return null;
    return this.findById(workspaceId, id);
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    const result = await this.prisma.note.deleteMany({
      where: { id, workspaceId },
    });
    return result.count > 0;
  }

  private async replaceTags(
    tx: Prisma.TransactionClient,
    noteId: string,
    workspaceId: string,
    tags: readonly string[],
  ): Promise<void> {
    await tx.noteTag.deleteMany({ where: { noteId } });
    if (tags.length === 0) return;

    await tx.tag.createMany({
      data: tags.map((name) => ({ id: newId(), workspaceId, name })),
      skipDuplicates: true,
    });
    const rows = await tx.tag.findMany({
      where: { workspaceId, name: { in: [...tags] } },
      select: { id: true },
    });
    await tx.noteTag.createMany({
      data: rows.map((row) => ({ noteId, tagId: row.id })),
      skipDuplicates: true,
    });
  }
}
