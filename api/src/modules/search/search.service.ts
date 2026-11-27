import { Injectable } from '@nestjs/common';
import type { SearchQueryDto } from './dto/search-query.dto.js';
import {
  toBookmarkSearchResult,
  toTaskSearchResult,
  type SearchResponseDto,
} from './dto/search-response.dto.js';
import { SearchRepository } from './search.repository.js';

const DEFAULT_LIMIT = 20;

@Injectable()
export class SearchService {
  constructor(private readonly searchRepository: SearchRepository) {}

  async search(
    workspaceId: string,
    query: SearchQueryDto,
  ): Promise<SearchResponseDto> {
    const term = query.q.trim();
    const limit = query.limit ?? DEFAULT_LIMIT;
    const type = query.type ?? 'all';

    const [tasks, bookmarks] = await Promise.all([
      type === 'bookmarks'
        ? Promise.resolve([])
        : this.searchRepository.searchTasks(workspaceId, term, limit),
      type === 'tasks'
        ? Promise.resolve([])
        : this.searchRepository.searchBookmarks(workspaceId, term, limit),
    ]);

    return {
      query: term,
      tasks: tasks.map(toTaskSearchResult),
      bookmarks: bookmarks.map(toBookmarkSearchResult),
    };
  }
}
