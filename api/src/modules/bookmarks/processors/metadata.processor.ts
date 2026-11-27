import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import {
  JOB_EXTRACT_BOOKMARK_METADATA,
  QUEUE_BOOKMARK_METADATA,
} from '../../../infrastructure/queue/queue.constants.js';
import { describeError } from '../../../common/utils/redact.js';
import { BookmarksRepository } from '../bookmarks.repository.js';
import type { MetadataJobData } from '../../../jobs/metadata.queue.js';
import {
  BookmarkMetadataFetcher,
  MetadataFetchError,
} from '../metadata/metadata-fetcher.service.js';

/**
 * Bookmark preview worker.
 *
 * Idempotent and safe to retry: it re-reads the bookmark first, skips unless the
 * row is still `PENDING` for the same URL, and only writes through a conditional
 * update. Transient network failures are retried with exponential backoff;
 * permanent ones (blocked host, non-HTML, oversized body) fail immediately.
 */
@Processor(QUEUE_BOOKMARK_METADATA, { concurrency: 2 })
export class MetadataProcessor extends WorkerHost {
  private readonly logger = new Logger(MetadataProcessor.name);

  constructor(
    private readonly fetcher: BookmarkMetadataFetcher,
    private readonly bookmarksRepository: BookmarksRepository,
  ) {
    super();
  }

  async process(job: Job<MetadataJobData>): Promise<{ status: string }> {
    if (job.name !== JOB_EXTRACT_BOOKMARK_METADATA) {
      return { status: 'ignored' };
    }

    const { bookmarkId, workspaceId, url } = job.data;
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

    try {
      const metadata = await this.fetcher.fetch(url);
      const applied = await this.bookmarksRepository.applyPreview(
        workspaceId,
        bookmarkId,
        url,
        metadata,
      );
      return { status: applied ? 'ready' : 'skipped' };
    } catch (error) {
      const retryable = error instanceof MetadataFetchError && error.retryable;
      const attempts = job.opts.attempts ?? 1;
      const isLastAttempt = job.attemptsMade + 1 >= attempts;

      if (retryable && !isLastAttempt) {
        // Let BullMQ apply the configured exponential backoff.
        throw error;
      }

      const reason = describeError(error);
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
  }
}
