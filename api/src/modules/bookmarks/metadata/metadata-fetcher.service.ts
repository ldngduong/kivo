import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../../config/configuration.js';
import {
  extractArticleFromHtml,
  type ExtractedArticleSnapshot,
} from './article-extractor.js';
import {
  extractMetadata,
  type ExtractedMetadata,
} from './metadata-extractor.js';
import { fetchHtml, MetadataFetchError } from './safe-http-client.js';

const USER_AGENT =
  'MyWorkspaceLinkPreview/1.0 (+https://github.com/myworkspace)';

export interface FetchedMetadata extends ExtractedMetadata {
  finalUrl: string;
  snapshot: ExtractedArticleSnapshot | null;
}

/**
 * Fetch + parse pipeline for bookmark previews. All network policy comes from
 * configuration so a slow or hostile site cannot pin a worker.
 */
@Injectable()
export class BookmarkMetadataFetcher {
  private readonly options;

  constructor(config: AppConfigService) {
    this.options = {
      timeoutMs: config.bookmarkFetchTimeoutMs,
      maxBytes: config.bookmarkFetchMaxBytes,
      maxRedirects: config.bookmarkFetchMaxRedirects,
      userAgent: USER_AGENT,
    } as const;
  }

  async fetch(url: string): Promise<FetchedMetadata> {
    const page = await fetchHtml(url, this.options);
    const metadata = extractMetadata(page.html, page.finalUrl);
    const snapshot = extractArticleFromHtml(page.html, page.finalUrl);
    return { ...metadata, finalUrl: page.finalUrl, snapshot };
  }
}

export { MetadataFetchError };
