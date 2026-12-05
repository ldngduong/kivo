import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AiEnrichmentService } from '../ai/ai-enrichment.service.js';
import type { SearchQueryDto } from './dto/search-query.dto.js';
import {
  toBookmarkSearchResult,
  toNoteSearchResult,
  toReminderSearchResult,
  toTaskSearchResult,
  type SearchResponseDto,
} from './dto/search-response.dto.js';
import { SearchRepository } from './search.repository.js';

const DEFAULT_LIMIT = 20;
const SEMANTIC_BUDGET_MS = 1_500;
const EMPTY_SEMANTIC = {
  taskIds: [] as string[],
  bookmarkIds: [] as string[],
  noteIds: [] as string[],
};

function withSemanticBudget<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), SEMANTIC_BUDGET_MS);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

@Injectable()
export class SearchService {
  constructor(
    private readonly searchRepository: SearchRepository,
    @Optional() private readonly aiEnrichment?: AiEnrichmentService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  async search(
    workspaceId: string,
    query: SearchQueryDto,
    userId?: string,
  ): Promise<SearchResponseDto> {
    const term = query.q.trim();
    const limit = query.limit ?? DEFAULT_LIMIT;
    const type = query.type ?? 'all';
    const includeArchived = Boolean(query.includeArchived);

    const [tasks, bookmarks, reminders, notes, semantic] = await Promise.all([
      type === 'all' || type === 'tasks'
        ? this.searchRepository.searchTasks(
            workspaceId,
            term,
            limit,
            includeArchived,
          )
        : Promise.resolve([]),
      type === 'all' || type === 'bookmarks'
        ? this.searchRepository.searchBookmarks(workspaceId, term, limit)
        : Promise.resolve([]),
      type === 'all' || type === 'reminders'
        ? this.searchRepository.searchReminders(workspaceId, term, limit)
        : Promise.resolve([]),
      type === 'all' || type === 'notes'
        ? this.searchRepository.searchNotes(
            workspaceId,
            term,
            limit,
            includeArchived,
          )
        : Promise.resolve([]),
      userId && this.aiEnrichment
        ? withSemanticBudget(
            this.aiEnrichment.findSemanticMatches(
              workspaceId,
              userId,
              term,
              limit,
            ),
            EMPTY_SEMANTIC,
          )
        : Promise.resolve(EMPTY_SEMANTIC),
    ]);

    const mergedTasks = tasks.map(toTaskSearchResult);
    const mergedBookmarks = bookmarks.map(toBookmarkSearchResult);
    const mergedNotes = notes.map(toNoteSearchResult);

    // Hybrid boost: append top semantic matches that keyword search missed.
    if (
      this.prisma &&
      semantic.taskIds.length > 0 &&
      (type === 'all' || type === 'tasks')
    ) {
      const seen = new Set(mergedTasks.map((t) => t.id));
      const missingIds = semantic.taskIds
        .filter((id) => !seen.has(id))
        .slice(0, Math.max(0, limit - mergedTasks.length));
      if (missingIds.length > 0) {
        const extra = await this.prisma.task.findMany({
          where: {
            workspaceId,
            id: { in: missingIds },
            ...(includeArchived ? {} : { archivedAt: null }),
          },
        });
        for (const row of extra) {
          mergedTasks.push(toTaskSearchResult(row));
        }
      }
    }

    if (
      this.prisma &&
      semantic.bookmarkIds.length > 0 &&
      (type === 'all' || type === 'bookmarks')
    ) {
      const seen = new Set(mergedBookmarks.map((b) => b.id));
      const missingIds = semantic.bookmarkIds
        .filter((id) => !seen.has(id))
        .slice(0, Math.max(0, limit - mergedBookmarks.length));
      if (missingIds.length > 0) {
        const extra = await this.prisma.bookmark.findMany({
          where: { workspaceId, id: { in: missingIds } },
        });
        for (const row of extra) {
          mergedBookmarks.push(toBookmarkSearchResult(row));
        }
      }
    }

    if (
      this.prisma &&
      semantic.noteIds.length > 0 &&
      (type === 'all' || type === 'notes')
    ) {
      const seen = new Set(mergedNotes.map((n) => n.id));
      const missingIds = semantic.noteIds
        .filter((id) => !seen.has(id))
        .slice(0, Math.max(0, limit - mergedNotes.length));
      if (missingIds.length > 0) {
        const extra = await this.prisma.note.findMany({
          where: {
            workspaceId,
            id: { in: missingIds },
            ...(includeArchived ? {} : { archivedAt: null }),
          },
        });
        for (const row of extra) {
          mergedNotes.push(toNoteSearchResult(row));
        }
      }
    }

    return {
      query: term,
      tasks: mergedTasks,
      bookmarks: mergedBookmarks,
      reminders: reminders.map(toReminderSearchResult),
      notes: mergedNotes,
    };
  }
}
