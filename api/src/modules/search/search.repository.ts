import { Injectable } from '@nestjs/common';
import type {
  Bookmark,
  Note,
  Reminder,
  Task,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

@Injectable()
export class SearchRepository {
  constructor(private readonly prisma: PrismaService) {}

  searchTasks(
    workspaceId: string,
    term: string,
    limit: number,
    includeArchived = false,
  ): Promise<Task[]> {
    return this.prisma.task.findMany({
      where: {
        workspaceId,
        ...(includeArchived ? {} : { archivedAt: null }),
        OR: [
          { title: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
          {
            checklist: {
              some: { text: { contains: term, mode: 'insensitive' } },
            },
          },
          {
            labels: {
              some: {
                label: { name: { contains: term, mode: 'insensitive' } },
              },
            },
          },
        ],
      },
      orderBy: [
        { completedAt: { sort: 'asc', nulls: 'first' } },
        { updatedAt: 'desc' },
      ],
      take: limit,
    });
  }

  async searchBookmarks(
    workspaceId: string,
    term: string,
    limit: number,
  ): Promise<Array<Bookmark & { snippetOverride?: string | null }>> {
    const direct = await this.prisma.bookmark.findMany({
      where: {
        workspaceId,
        OR: [
          { title: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
          { url: { contains: term, mode: 'insensitive' } },
          {
            tags: {
              some: { tag: { name: { contains: term, mode: 'insensitive' } } },
            },
          },
        ],
      },
      orderBy: [{ createdAt: 'desc' }],
      take: limit,
    });

    // Full-text search over archived BookmarkSnapshot content using PostgreSQL FTS.
    const ftsRows = await this.prisma.$queryRaw<
      Array<{ bookmarkId: string; headline: string }>
    >`
      SELECT s."bookmarkId",
             ts_headline('simple', coalesce(s."contentText", ''), websearch_to_tsquery('simple', ${term}), 'MaxWords=24, MinWords=8, StartSel=, StopSel=') AS headline
      FROM "BookmarkSnapshot" s
      INNER JOIN "Bookmark" b ON b."id" = s."bookmarkId"
      WHERE b."workspaceId" = ${workspaceId}::uuid
        AND to_tsvector('simple', coalesce(s."contentText", '')) @@ websearch_to_tsquery('simple', ${term})
      ORDER BY ts_rank(to_tsvector('simple', coalesce(s."contentText", '')), websearch_to_tsquery('simple', ${term})) DESC
      LIMIT ${limit}
    `;

    if (ftsRows.length === 0) {
      return direct;
    }

    const headlineById = new Map(
      ftsRows.map((row) => [row.bookmarkId, row.headline]),
    );
    const seen = new Set(direct.map((item) => item.id));
    const merged: Array<Bookmark & { snippetOverride?: string | null }> =
      direct.map((item) => ({
        ...item,
        snippetOverride: headlineById.get(item.id) ?? null,
      }));

    const missingIds = ftsRows
      .map((row) => row.bookmarkId)
      .filter((id) => !seen.has(id));
    if (missingIds.length > 0 && merged.length < limit) {
      const extra = await this.prisma.bookmark.findMany({
        where: { workspaceId, id: { in: missingIds } },
      });
      const extraById = new Map(extra.map((b) => [b.id, b]));
      for (const id of missingIds) {
        const b = extraById.get(id);
        if (b && merged.length < limit) {
          merged.push({ ...b, snippetOverride: headlineById.get(id) ?? null });
        }
      }
    }

    return merged.slice(0, limit);
  }

  searchReminders(
    workspaceId: string,
    term: string,
    limit: number,
  ): Promise<Reminder[]> {
    return this.prisma.reminder.findMany({
      where: {
        workspaceId,
        title: { contains: term, mode: 'insensitive' },
      },
      orderBy: [{ scheduledAt: 'desc' }],
      take: limit,
    });
  }

  searchNotes(
    workspaceId: string,
    term: string,
    limit: number,
    includeArchived = false,
  ): Promise<Note[]> {
    return this.prisma.note.findMany({
      where: {
        workspaceId,
        ...(includeArchived ? {} : { archivedAt: null }),
        OR: [
          { title: { contains: term, mode: 'insensitive' } },
          { content: { contains: term, mode: 'insensitive' } },
          {
            tags: {
              some: { tag: { name: { contains: term, mode: 'insensitive' } } },
            },
          },
        ],
      },
      orderBy: [{ isPinned: 'desc' }, { updatedAt: 'desc' }],
      take: limit,
    });
  }
}
