import { Logger, Optional } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import {
  JOB_EXTRACT_BOOKMARK_METADATA,
  QUEUE_BOOKMARK_METADATA,
} from '../../../infrastructure/queue/queue.constants.js';
import { describeError } from '../../../common/utils/redact.js';
import { FirecrawlService } from '../../../infrastructure/firecrawl/firecrawl.service.js';
import { ProviderConfigService } from '../../settings/provider-config.service.js';
import { BookmarksRepository } from '../bookmarks.repository.js';
import type { MetadataJobData } from '../../../jobs/metadata.queue.js';
import {
  BookmarkMetadataFetcher,
  MetadataFetchError,
} from '../metadata/metadata-fetcher.service.js';
import {
  buildSnapshotFromMarkdown,
  type ExtractedArticleSnapshot,
} from '../metadata/article-extractor.js';
import { RealtimeEventsService } from '../../events/realtime-events.service.js';

/**
 * Bookmark preview worker.
 *
 * Strategy:
 * 1. Try the fast, free local SSRF-hardened HTML fetcher first.
 * 2. If local fetch fails or produces sparse metadata (missing title & image)
 *    and the owner configured Firecrawl, fall back to Firecrawl automatically.
 */
@Processor(QUEUE_BOOKMARK_METADATA, { concurrency: 2 })
export class MetadataProcessor extends WorkerHost {
  private readonly logger = new Logger(MetadataProcessor.name);

  constructor(
    private readonly fetcher: BookmarkMetadataFetcher,
    private readonly bookmarksRepository: BookmarksRepository,
    @Optional() private readonly firecrawl?: FirecrawlService,
    @Optional() private readonly providers?: ProviderConfigService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {
    super();
  }

  async process(job: Job<MetadataJobData>): Promise<{ status: string }> {
    if (job.name !== JOB_EXTRACT_BOOKMARK_METADATA) {
      return { status: 'ignored' };
    }

    const { bookmarkId, workspaceId, url, userId } = job.data;
    const bookmark = await this.bookmarksRepository.findForPreview(
      workspaceId,
      bookmarkId,
    );
    if (
      !bookmark ||
      bookmark.previewStatus !== 'PENDING' ||
      bookmark.url !== url
    ) {
      return { status: 'skipped' };
    }

    let localError: unknown = null;
    try {
      const metadata = await this.fetcher.fetch(url);
      if (metadata.title || metadata.imageUrl) {
        const applied = await this.bookmarksRepository.applyPreview(
          workspaceId,
          bookmarkId,
          url,
          metadata,
        );
        if (applied && metadata.snapshot) {
          await this.saveSnapshotSafely(bookmarkId, metadata.snapshot);
        }
        if (applied) {
          void this.realtimeEvents?.publishForWorkspace(workspaceId, {
            entity: 'bookmark',
            id: bookmarkId,
            action: 'updated',
          });
        }
        return { status: applied ? 'ready' : 'skipped' };
      }
      // Sparse local result: try Firecrawl if configured, otherwise apply local result.
      const firecrawlMeta = await this.tryFirecrawl(url, userId);
      const merged = firecrawlMeta
        ? {
            title: firecrawlMeta.title ?? metadata.title,
            description: firecrawlMeta.description ?? metadata.description,
            imageUrl: firecrawlMeta.imageUrl ?? metadata.imageUrl,
            faviconUrl: firecrawlMeta.faviconUrl ?? metadata.faviconUrl,
          }
        : metadata;
      const applied = await this.bookmarksRepository.applyPreview(
        workspaceId,
        bookmarkId,
        url,
        merged,
      );
      if (applied) {
        const snapshot = firecrawlMeta?.snapshot ?? metadata.snapshot;
        if (snapshot) {
          await this.saveSnapshotSafely(bookmarkId, snapshot);
        }
      }
      return { status: applied ? 'ready' : 'skipped' };
    } catch (error) {
      localError = error;
    }

    // Local fetch failed: try Firecrawl fallback if owner has it configured
    // (only for non-SSRF-blocked URLs; FirecrawlService re-validates SSRF too).
    const firecrawlMeta = await this.tryFirecrawl(url, userId);
    if (firecrawlMeta) {
      const applied = await this.bookmarksRepository.applyPreview(
        workspaceId,
        bookmarkId,
        url,
        firecrawlMeta,
      );
      if (applied && firecrawlMeta.snapshot) {
        await this.saveSnapshotSafely(bookmarkId, firecrawlMeta.snapshot);
      }
      return { status: applied ? 'ready' : 'skipped' };
    }

    const retryable =
      localError instanceof MetadataFetchError && localError.retryable;
    const attempts = job.opts.attempts ?? 1;
    const isLastAttempt = job.attemptsMade + 1 >= attempts;

    if (retryable && !isLastAttempt) {
      throw localError;
    }

    const reason = describeError(localError);
    await this.bookmarksRepository.markPreviewFailed(
      workspaceId,
      bookmarkId,
      url,
      reason,
    );
    this.logger.warn(
      `Preview failed for bookmark ${bookmarkId} (${retryable ? 'last attempt' : 'permanent'}): ${reason}`,
    );
    return { status: 'failed' };
  }

  private async tryFirecrawl(url: string, userId?: string) {
    if (!userId || !this.firecrawl || !this.providers) {
      return null;
    }
    try {
      const credentials = await this.providers.getFirecrawl(userId);
      if (!credentials) {
        return null;
      }
      const scraped = await this.firecrawl.scrape(url, credentials);
      const snapshot = scraped.markdown
        ? buildSnapshotFromMarkdown(scraped.markdown)
        : null;
      return {
        title: scraped.title,
        description: scraped.description,
        imageUrl: scraped.imageUrl,
        faviconUrl: scraped.faviconUrl,
        snapshot,
      };
    } catch (err) {
      this.logger.debug(
        `Firecrawl fallback failed for ${url}: ${describeError(err)}`,
      );
      return null;
    }
  }

  private async saveSnapshotSafely(
    bookmarkId: string,
    snapshot: ExtractedArticleSnapshot,
  ): Promise<void> {
    try {
      await this.bookmarksRepository.upsertSnapshot(bookmarkId, snapshot);
    } catch (err) {
      this.logger.debug(
        `Could not store snapshot for bookmark ${bookmarkId}: ${describeError(err)}`,
      );
    }
  }
}
