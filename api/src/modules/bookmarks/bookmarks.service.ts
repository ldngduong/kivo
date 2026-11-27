import { Injectable, Logger } from '@nestjs/common';
import {
  badRequest,
  conflict,
  ErrorCode,
  notFound,
} from '../../common/errors/app-exception.js';
import { isUniqueConstraintViolation } from '../../common/utils/prisma-errors.js';
import {
  paginated,
  type PaginatedResult,
} from '../../common/utils/pagination.js';
import { describeError } from '../../common/utils/redact.js';
import { cleanText } from '../../common/utils/text.js';
import type { SupportedLocale } from '../../common/i18n/locale.helper.js';
import { translate } from '../../common/i18n/messages.js';
import { MetadataQueue } from '../../jobs/metadata.queue.js';
import { BookmarksRepository } from './bookmarks.repository.js';
import type { CreateBookmarkDto } from './dto/create-bookmark.dto.js';
import type { UpdateBookmarkDto } from './dto/update-bookmark.dto.js';
import type { ListBookmarksQueryDto } from './dto/list-bookmarks-query.dto.js';
import {
  type BookmarkResponseDto,
  toBookmarkResponse,
} from './dto/bookmark.response.js';
import type {
  CreateBookmarkCollectionDto,
  UpdateBookmarkCollectionDto,
} from './dto/collection.dto.js';
import {
  type BookmarkCollectionResponseDto,
  toCollectionResponse,
} from './dto/collection.response.js';
import { ExtractMetadataResponseDto } from './dto/extract-metadata.dto.js';
import { FirecrawlService } from '../../infrastructure/firecrawl/firecrawl.service.js';
import { ProviderConfigService } from '../settings/provider-config.service.js';
import { BookmarkMetadataFetcher } from './metadata/metadata-fetcher.service.js';

const MAX_TAG_LENGTH = 32;
const MAX_TAGS = 20;

@Injectable()
export class BookmarksService {
  private readonly logger = new Logger(BookmarksService.name);

  constructor(
    private readonly bookmarksRepository: BookmarksRepository,
    private readonly metadataQueue: MetadataQueue,
    private readonly firecrawl: FirecrawlService,
    private readonly providers: ProviderConfigService,
    private readonly fetcher: BookmarkMetadataFetcher,
  ) {}

  async list(
    workspaceId: string,
    query: ListBookmarksQueryDto,
  ): Promise<PaginatedResult<BookmarkResponseDto>> {
    const { items, total } = await this.bookmarksRepository.list(
      workspaceId,
      query,
    );
    return paginated(
      items.map(toBookmarkResponse),
      total,
      query.page ?? 1,
      query.limit ?? 50,
    );
  }

  /**
   * Extracts metadata from a URL using Firecrawl (or falls back to local fetcher).
   * Does not throw HTTP errors on scrape failures so the frontend can display
   * user-friendly error banners and let the user continue filling the form.
   */
  async extractMetadata(
    userId: string,
    rawUrl: string,
    locale: SupportedLocale = 'vi',
  ): Promise<ExtractMetadataResponseDto> {
    let url: string;
    try {
      url = normalizeHttpUrl(rawUrl);
    } catch (err) {
      return {
        success: false,
        title: null,
        description: null,
        imageUrl: null,
        faviconUrl: null,
        error: describeError(err),
      };
    }

    const credentials = await this.providers.getFirecrawl(userId);

    // Ưu tiên sử dụng Firecrawl khi đã cấu hình
    if (credentials) {
      try {
        const result = await this.firecrawl.scrape(url, credentials, locale);
        return {
          success: true,
          title: result.title,
          description: result.description,
          imageUrl: result.imageUrl,
          faviconUrl: result.faviconUrl,
        };
      } catch (error) {
        return {
          success: false,
          title: null,
          description: null,
          imageUrl: null,
          faviconUrl: null,
          error: describeError(error),
        };
      }
    }

    // Fallback: khi chưa có Firecrawl, thử bóc tách bằng fetcher cơ bản
    try {
      const page = await this.fetcher.fetch(url);
      return {
        success: true,
        title: page.title,
        description: page.description,
        imageUrl: page.imageUrl,
        faviconUrl: page.faviconUrl,
      };
    } catch {
      return {
        success: false,
        title: null,
        description: null,
        imageUrl: null,
        faviconUrl: null,
        error: translate('bookmarks.extractFallbackError', locale),
      };
    }
  }

  async get(workspaceId: string, id: string): Promise<BookmarkResponseDto> {
    const bookmark = await this.bookmarksRepository.findById(workspaceId, id);
    if (!bookmark) {
      throw notFound('Bookmark not found');
    }
    return toBookmarkResponse(bookmark);
  }

  async create(
    workspaceId: string,
    dto: CreateBookmarkDto,
  ): Promise<BookmarkResponseDto> {
    const url = normalizeHttpUrl(dto.url);
    const tags = normalizeTags(dto.tags ?? []);
    const hasManualMetadata =
      (dto.title !== undefined && dto.title !== '') ||
      (dto.description !== undefined && dto.description !== '');

    const bookmark = await this.bookmarksRepository.create(workspaceId, {
      url,
      title: dto.title ? cleanText(dto.title, 300) : null,
      description: dto.description ? cleanText(dto.description, 1_000) : null,
      collectionId: dto.collectionId ?? null,
      tags,
    });
    if (!bookmark) {
      throw notFound('Bookmark not found');
    }

    if (hasManualMetadata) {
      // The owner supplied the metadata: never let extraction overwrite it.
      const marked = await this.bookmarksRepository.update(
        workspaceId,
        bookmark.id,
        {
          previewStatus: 'MANUAL',
        },
      );
      return toBookmarkResponse(marked ?? bookmark);
    }

    await this.enqueuePreview(workspaceId, bookmark.id, url);
    return toBookmarkResponse(bookmark);
  }

  async update(
    workspaceId: string,
    id: string,
    dto: UpdateBookmarkDto,
  ): Promise<BookmarkResponseDto> {
    const existing = await this.bookmarksRepository.findById(workspaceId, id);
    if (!existing) {
      throw notFound('Bookmark not found');
    }

    const url = dto.url !== undefined ? normalizeHttpUrl(dto.url) : undefined;
    const urlChanged = url !== undefined && url !== existing.url;

    const manualEdit =
      dto.title !== undefined ||
      dto.description !== undefined ||
      dto.imageUrl !== undefined ||
      dto.faviconUrl !== undefined;

    const previewStatus = urlChanged
      ? ('PENDING' as const)
      : manualEdit
        ? ('MANUAL' as const)
        : undefined;

    const bookmark = await this.bookmarksRepository.update(workspaceId, id, {
      url,
      title:
        dto.title === undefined
          ? undefined
          : dto.title
            ? cleanText(dto.title, 300)
            : null,
      description:
        dto.description === undefined
          ? undefined
          : dto.description
            ? cleanText(dto.description, 1_000)
            : null,
      imageUrl:
        dto.imageUrl === undefined
          ? undefined
          : sanitizeOptionalHttpUrl(dto.imageUrl),
      faviconUrl:
        dto.faviconUrl === undefined
          ? undefined
          : sanitizeOptionalHttpUrl(dto.faviconUrl),
      collectionId: dto.collectionId,
      previewStatus,
      ...(urlChanged ? { previewError: null } : {}),
      tags: dto.tags === undefined ? undefined : normalizeTags(dto.tags),
    });
    if (!bookmark) {
      throw notFound('Bookmark not found');
    }

    if (urlChanged) {
      await this.enqueuePreview(workspaceId, id, url);
    }

    return toBookmarkResponse(bookmark);
  }

  async remove(workspaceId: string, id: string): Promise<void> {
    const deleted = await this.bookmarksRepository.delete(workspaceId, id);
    if (!deleted) {
      throw notFound('Bookmark not found');
    }
  }

  /** Re-queues extraction; the response is 202 with the reset bookmark. */
  async refreshPreview(
    workspaceId: string,
    id: string,
  ): Promise<BookmarkResponseDto> {
    const bookmark = await this.bookmarksRepository.findById(workspaceId, id);
    if (!bookmark) {
      throw notFound('Bookmark not found');
    }
    await this.bookmarksRepository.markPreviewPending(workspaceId, id);
    await this.enqueuePreview(workspaceId, id, bookmark.url);
    return this.get(workspaceId, id);
  }

  /** Used by tasks when linking bookmarks; unknown ids are a client error. */
  async assertAllExist(
    workspaceId: string,
    ids: readonly string[],
  ): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    const existing = new Set(
      await this.bookmarksRepository.findExistingIds(workspaceId, ids),
    );
    const missing = ids.filter((id) => !existing.has(id));
    if (missing.length > 0) {
      throw notFound(`Unknown bookmark ids: ${missing.join(', ')}`);
    }
  }

  // --------------------------------------------------------------- collections

  async listCollections(
    workspaceId: string,
  ): Promise<BookmarkCollectionResponseDto[]> {
    const collections =
      await this.bookmarksRepository.listCollections(workspaceId);
    return collections.map(toCollectionResponse);
  }

  async createCollection(
    workspaceId: string,
    dto: CreateBookmarkCollectionDto,
  ): Promise<BookmarkCollectionResponseDto> {
    try {
      const collection = await this.bookmarksRepository.createCollection(
        workspaceId,
        dto.name,
        dto.position,
      );
      return toCollectionResponse(collection);
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw conflict(
          'A collection with this name already exists',
          ErrorCode.DuplicateResource,
        );
      }
      throw error;
    }
  }

  async updateCollection(
    workspaceId: string,
    id: string,
    dto: UpdateBookmarkCollectionDto,
  ): Promise<BookmarkCollectionResponseDto> {
    try {
      const collection = await this.bookmarksRepository.updateCollection(
        workspaceId,
        id,
        dto,
      );
      if (!collection) {
        throw notFound('Collection not found');
      }
      return toCollectionResponse(collection);
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw conflict(
          'A collection with this name already exists',
          ErrorCode.DuplicateResource,
        );
      }
      throw error;
    }
  }

  async deleteCollection(workspaceId: string, id: string): Promise<void> {
    const deleted = await this.bookmarksRepository.deleteCollection(
      workspaceId,
      id,
    );
    if (!deleted) {
      throw notFound('Collection not found');
    }
  }

  // ------------------------------------------------------------------ helpers

  private async enqueuePreview(
    workspaceId: string,
    bookmarkId: string,
    url: string,
  ): Promise<void> {
    try {
      await this.metadataQueue.enqueue({ workspaceId, bookmarkId, url });
    } catch (error) {
      // The bookmark is saved; the preview can be retried from the UI.
      this.logger.warn(
        `Could not queue preview for bookmark ${bookmarkId}: ${describeError(error)}`,
      );
    }
  }
}

/**
 * Validates the shape of a bookmark URL. DNS/IP restrictions belong to preview
 * fetching (`url-safety.ts`), not to storing a link: an unreachable or private
 * URL is still a valid bookmark, its preview just fails with a clear status.
 */
export function normalizeHttpUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw badRequest('url must be an absolute http(s) URL', [
      { field: 'url', message: 'invalid URL' },
    ]);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw badRequest('Only http:// and https:// URLs are supported', [
      { field: 'url', message: 'unsupported protocol' },
    ]);
  }
  if (url.username || url.password) {
    throw badRequest('URLs with embedded credentials are not allowed', [
      { field: 'url', message: 'credentials in URL' },
    ]);
  }
  return url.toString();
}

function sanitizeOptionalHttpUrl(value: string | null): string | null {
  if (!value) {
    return null;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.toString().slice(0, 2_048)
      : null;
  } catch {
    return null;
  }
}

function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const tag of tags) {
    const name = cleanText(tag, MAX_TAG_LENGTH);
    if (name.length === 0) {
      continue;
    }
    const key = name.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    normalized.push(name);
    if (normalized.length >= MAX_TAGS) {
      break;
    }
  }
  return normalized;
}
