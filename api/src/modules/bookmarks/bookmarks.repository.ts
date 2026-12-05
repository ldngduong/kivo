import { Injectable } from '@nestjs/common';
import type {
  BookmarkCollection,
  Prisma,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { newId } from '../../common/utils/id.js';
import type { BookmarkWithRelations } from './dto/bookmark.response.js';

const bookmarkInclude = {
  tags: { include: { tag: true } },
  tasks: { select: { taskId: true } },
  snapshot: { select: { bookmarkId: true } },
} satisfies Prisma.BookmarkInclude;

export interface BookmarkListFilters {
  collectionId?: string;
  uncategorized?: boolean;
  tag?: string;
  search?: string;
  previewStatus?: 'PENDING' | 'READY' | 'FAILED' | 'MANUAL';
  isRead?: boolean;
  isFavorite?: boolean;
  page?: number;
  limit?: number;
}

export interface CreateBookmarkInput {
  url: string;
  title?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  faviconUrl?: string | null;
  collectionId?: string | null;
  previewStatus?: 'PENDING' | 'MANUAL';
  tags: string[];
}

export interface UpdateBookmarkInput {
  url?: string;
  title?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  faviconUrl?: string | null;
  collectionId?: string | null;
  previewStatus?: 'PENDING' | 'READY' | 'FAILED' | 'MANUAL';
  previewError?: string | null;
  lastPreviewAt?: Date | null;
  isRead?: boolean;
  isFavorite?: boolean;
  aiSummary?: string | null;
  clearSnapshot?: boolean;
  tags?: string[];
}

export interface PreviewMetadata {
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  faviconUrl: string | null;
}

@Injectable()
export class BookmarksRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    workspaceId: string,
    filters: BookmarkListFilters,
  ): Promise<{ items: BookmarkWithRelations[]; total: number }> {
    const where: Prisma.BookmarkWhereInput = { workspaceId };
    if (filters.uncategorized) {
      where.collectionId = null;
    } else if (filters.collectionId) {
      where.collectionId = filters.collectionId;
    }
    if (filters.tag) {
      where.tags = {
        some: {
          tag: { name: { equals: filters.tag, mode: 'insensitive' } },
        },
      };
    }
    if (filters.previewStatus) {
      where.previewStatus = filters.previewStatus;
    }
    if (filters.isRead !== undefined) {
      where.isRead = filters.isRead;
    }
    if (filters.isFavorite !== undefined) {
      where.isFavorite = filters.isFavorite;
    }
    const search = filters.search?.trim();
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { url: { contains: search, mode: 'insensitive' } },
      ];
    }

    const page = filters.page ?? 1;
    const limit = filters.limit ?? 50;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.bookmark.findMany({
        where,
        include: bookmarkInclude,
        orderBy: [{ createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.bookmark.count({ where }),
    ]);

    return { items, total };
  }

  findById(
    workspaceId: string,
    id: string,
  ): Promise<BookmarkWithRelations | null> {
    return this.prisma.bookmark.findFirst({
      where: { id, workspaceId },
      include: bookmarkInclude,
    });
  }

  findForPreview(
    workspaceId: string,
    id: string,
  ): Promise<{ id: string; url: string; previewStatus: string } | null> {
    return this.prisma.bookmark.findFirst({
      where: { id, workspaceId },
      select: { id: true, url: true, previewStatus: true },
    });
  }

  async create(
    workspaceId: string,
    input: CreateBookmarkInput,
  ): Promise<BookmarkWithRelations | null> {
    const bookmarkId = newId();

    await this.prisma.$transaction(async (tx) => {
      await tx.bookmark.create({
        data: {
          id: bookmarkId,
          workspaceId,
          url: input.url,
          title: input.title ?? null,
          description: input.description ?? null,
          imageUrl: input.imageUrl ?? null,
          faviconUrl: input.faviconUrl ?? null,
          collectionId: input.collectionId ?? null,
          previewStatus: input.previewStatus ?? 'PENDING',
        },
      });
      await this.replaceTags(tx, bookmarkId, workspaceId, input.tags);
    });

    return this.findById(workspaceId, bookmarkId);
  }

  async update(
    workspaceId: string,
    id: string,
    input: UpdateBookmarkInput,
  ): Promise<BookmarkWithRelations | null> {
    const existing = await this.prisma.bookmark.findFirst({
      where: { id, workspaceId },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    await this.prisma.$transaction(async (tx) => {
      const data: Prisma.BookmarkUncheckedUpdateInput = {};
      if (input.url !== undefined) data.url = input.url;
      if (input.title !== undefined) data.title = input.title;
      if (input.description !== undefined) data.description = input.description;
      if (input.imageUrl !== undefined) data.imageUrl = input.imageUrl;
      if (input.faviconUrl !== undefined) data.faviconUrl = input.faviconUrl;
      if (input.collectionId !== undefined)
        data.collectionId = input.collectionId;
      if (input.previewStatus !== undefined)
        data.previewStatus = input.previewStatus;
      if (input.previewError !== undefined)
        data.previewError = input.previewError;
      if (input.lastPreviewAt !== undefined)
        data.lastPreviewAt = input.lastPreviewAt;
      if (input.isRead !== undefined) data.isRead = input.isRead;
      if (input.isFavorite !== undefined) data.isFavorite = input.isFavorite;
      if (input.aiSummary !== undefined) data.aiSummary = input.aiSummary;

      if (Object.keys(data).length > 0) {
        await tx.bookmark.update({ where: { id }, data });
      }
      if (input.clearSnapshot) {
        await tx.bookmarkSnapshot.deleteMany({ where: { bookmarkId: id } });
      }
      if (input.tags !== undefined) {
        await this.replaceTags(tx, id, workspaceId, input.tags);
      }
    });

    return this.findById(workspaceId, id);
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    const existing = await this.prisma.bookmark.findFirst({
      where: { id, workspaceId },
      select: { id: true },
    });
    if (!existing) {
      return false;
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.reminder.updateMany({
        where: {
          workspaceId,
          targetType: 'BOOKMARK',
          targetId: id,
          status: { in: ['PENDING', 'PROCESSING'] },
        },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
      await tx.bookmark.deleteMany({ where: { id, workspaceId } });
    });
    return true;
  }

  async markPreviewPending(workspaceId: string, id: string): Promise<void> {
    await this.prisma.bookmark.updateMany({
      where: { id, workspaceId },
      data: { previewStatus: 'PENDING', previewError: null },
    });
  }

  /**
   * Writes extracted metadata only if the bookmark is still pending and still
   * points at the URL that was fetched, so a manual edit or a URL change that
   * happened in the meantime is never overwritten.
   */
  async applyPreview(
    workspaceId: string,
    id: string,
    expectedUrl: string,
    metadata: PreviewMetadata,
  ): Promise<boolean> {
    const data: Prisma.BookmarkUpdateManyMutationInput = {
      previewStatus: 'READY',
      previewError: null,
      lastPreviewAt: new Date(),
    };
    if (metadata.title) data.title = metadata.title;
    if (metadata.description) data.description = metadata.description;
    if (metadata.imageUrl) data.imageUrl = metadata.imageUrl;
    if (metadata.faviconUrl) data.faviconUrl = metadata.faviconUrl;

    const result = await this.prisma.bookmark.updateMany({
      where: { id, workspaceId, previewStatus: 'PENDING', url: expectedUrl },
      data,
    });
    return result.count > 0;
  }

  async markPreviewFailed(
    workspaceId: string,
    id: string,
    expectedUrl: string,
    reason: string,
  ): Promise<boolean> {
    const result = await this.prisma.bookmark.updateMany({
      where: { id, workspaceId, previewStatus: 'PENDING', url: expectedUrl },
      data: {
        previewStatus: 'FAILED',
        previewError: reason,
        lastPreviewAt: new Date(),
      },
    });
    return result.count > 0;
  }

  async findExistingIds(
    workspaceId: string,
    ids: readonly string[],
  ): Promise<string[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.prisma.bookmark.findMany({
      where: { workspaceId, id: { in: [...ids] } },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  // -------------------------------------------------------------- collections

  listCollections(
    workspaceId: string,
  ): Promise<(BookmarkCollection & { _count: { bookmarks: number } })[]> {
    return this.prisma.bookmarkCollection.findMany({
      where: { workspaceId },
      include: { _count: { select: { bookmarks: true } } },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    });
  }

  findCollection(
    workspaceId: string,
    id: string,
  ): Promise<(BookmarkCollection & { _count: { bookmarks: number } }) | null> {
    return this.prisma.bookmarkCollection.findFirst({
      where: { id, workspaceId },
      include: { _count: { select: { bookmarks: true } } },
    });
  }

  async createCollection(
    workspaceId: string,
    name: string,
    position?: number,
  ): Promise<BookmarkCollection & { _count: { bookmarks: number } }> {
    const aggregate =
      position === undefined
        ? await this.prisma.bookmarkCollection.aggregate({
            where: { workspaceId },
            _max: { position: true },
          })
        : null;

    return this.prisma.bookmarkCollection.create({
      data: {
        id: newId(),
        workspaceId,
        name,
        position: position ?? (aggregate?._max.position ?? -1) + 1,
      },
      include: { _count: { select: { bookmarks: true } } },
    });
  }

  async updateCollection(
    workspaceId: string,
    id: string,
    changes: { name?: string; position?: number },
  ): Promise<(BookmarkCollection & { _count: { bookmarks: number } }) | null> {
    const existing = await this.findCollection(workspaceId, id);
    if (!existing) {
      return null;
    }
    return this.prisma.bookmarkCollection.update({
      where: { id },
      data: changes,
      include: { _count: { select: { bookmarks: true } } },
    });
  }

  async deleteCollection(workspaceId: string, id: string): Promise<boolean> {
    const existing = await this.findCollection(workspaceId, id);
    if (!existing) {
      return false;
    }
    // Bookmarks survive; their collection reference is set to null.
    await this.prisma.bookmarkCollection.delete({ where: { id } });
    return true;
  }

  findReaderSnapshot(workspaceId: string, bookmarkId: string) {
    return this.prisma.bookmark.findFirst({
      where: { id: bookmarkId, workspaceId },
      select: {
        id: true,
        title: true,
        url: true,
        aiSummary: true,
        snapshot: true,
      },
    });
  }

  async upsertSnapshot(
    bookmarkId: string,
    snapshot: {
      markdownContent: string;
      contentText: string;
      wordCount: number;
      readingMinutes: number;
    },
  ): Promise<void> {
    await this.prisma.bookmarkSnapshot.upsert({
      where: { bookmarkId },
      create: {
        bookmarkId,
        markdownContent: snapshot.markdownContent,
        contentText: snapshot.contentText,
        wordCount: snapshot.wordCount,
        readingMinutes: snapshot.readingMinutes,
        capturedAt: new Date(),
      },
      update: {
        markdownContent: snapshot.markdownContent,
        contentText: snapshot.contentText,
        wordCount: snapshot.wordCount,
        readingMinutes: snapshot.readingMinutes,
        capturedAt: new Date(),
      },
    });
  }

  findByUrl(
    workspaceId: string,
    url: string,
  ): Promise<BookmarkWithRelations | null> {
    return this.prisma.bookmark.findFirst({
      where: { workspaceId, url },
      include: bookmarkInclude,
    });
  }

  listTags(workspaceId: string) {
    return this.prisma.tag.findMany({
      where: {
        workspaceId,
        bookmarks: { some: {} },
      },
      include: {
        _count: { select: { bookmarks: true } },
      },
      orderBy: [{ bookmarks: { _count: 'desc' } }, { name: 'asc' }],
    });
  }

  // ------------------------------------------------------------------ helpers

  private async replaceTags(
    tx: Prisma.TransactionClient,
    bookmarkId: string,
    workspaceId: string,
    tags: readonly string[],
  ): Promise<void> {
    await tx.bookmarkTag.deleteMany({ where: { bookmarkId } });
    if (tags.length === 0) {
      return;
    }

    await tx.tag.createMany({
      data: tags.map((name) => ({ id: newId(), workspaceId, name })),
      skipDuplicates: true,
    });
    const rows = await tx.tag.findMany({
      where: { workspaceId, name: { in: [...tags] } },
      select: { id: true },
    });

    await tx.bookmarkTag.createMany({
      data: rows.map((row) => ({ bookmarkId, tagId: row.id })),
      skipDuplicates: true,
    });
  }
}
