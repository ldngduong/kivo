import { Injectable, Logger } from '@nestjs/common';
import { describeError, redactSecrets } from '../../common/utils/redact.js';
import { cleanText } from '../../common/utils/text.js';
import type { SupportedLocale } from '../../common/i18n/locale.helper.js';
import { translate } from '../../common/i18n/messages.js';
import {
  parseSafeHttpUrl,
  resolvePublicAddresses,
  UnsafeUrlError,
} from '../../modules/bookmarks/metadata/url-safety.js';
import type {
  FirecrawlCredentials,
  FirecrawlExtractedResult,
  FirecrawlScrapeResponse,
} from './firecrawl.types.js';

const SCRAPE_TIMEOUT_MS = 20_000;

function sanitizeOptionalHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

@Injectable()
export class FirecrawlService {
  private readonly logger = new Logger(FirecrawlService.name);

  /**
   * Scrapes metadata and branding from a target URL using Firecrawl v2 API.
   */
  async scrape(
    url: string,
    credentials: FirecrawlCredentials,
    locale: SupportedLocale = 'vi',
  ): Promise<FirecrawlExtractedResult> {
    const rawUrl = url.trim();
    const safeTarget = parseSafeHttpUrl(rawUrl);
    const targetAddrs = await resolvePublicAddresses(safeTarget.hostname);
    if (targetAddrs.length === 0) {
      throw new UnsafeUrlError('This host is not reachable from the server');
    }

    const isFacebookOrInstagram =
      /^(https?:\/\/)?(www\.)?(facebook\.com|fb\.com|fb\.watch|instagram\.com)\b/i.test(
        rawUrl,
      );

    const baseUrl = (credentials.apiUrl || 'https://api.firecrawl.dev').replace(
      /\/+$/,
      '',
    );
    const safeApiBase = parseSafeHttpUrl(baseUrl);
    const apiBaseAddrs = await resolvePublicAddresses(safeApiBase.hostname);
    if (apiBaseAddrs.length === 0) {
      throw new UnsafeUrlError(
        'Firecrawl API host is not reachable from the server',
      );
    }
    const endpoint = `${safeApiBase.toString().replace(/\/+$/, '')}/v2/scrape`;

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${credentials.apiKey.trim()}`,
        },
        body: JSON.stringify({
          url: safeTarget.toString(),
          formats: ['markdown', 'branding'],
          timeout: 15_000,
        }),
        signal: AbortSignal.timeout(SCRAPE_TIMEOUT_MS),
      });
    } catch (error) {
      if (isFacebookOrInstagram) {
        throw new Error(translate('firecrawl.facebookBlocked', locale));
      }
      throw new Error(
        `${translate('firecrawl.connectFailed', locale)}: ${describeError(error)}`,
      );
    }

    if (!response.ok) {
      const errPayload = (await response.json().catch(() => undefined)) as
        { error?: string; message?: string } | undefined;
      const rawErrorMsg = errPayload?.error || errPayload?.message || '';

      if (response.status === 401) {
        throw new Error(translate('firecrawl.invalidKey', locale));
      }
      if (response.status === 429) {
        throw new Error(translate('firecrawl.rateLimited', locale));
      }
      if (response.status === 408) {
        throw new Error(translate('firecrawl.timeout', locale));
      }
      if (isFacebookOrInstagram) {
        throw new Error(translate('firecrawl.facebookBlocked', locale));
      }

      const errMsg = redactSecrets(
        rawErrorMsg || `Firecrawl HTTP ${response.status}`,
      );
      throw new Error(errMsg);
    }

    const payload = (await response.json()) as FirecrawlScrapeResponse;

    if (!payload.success) {
      if (isFacebookOrInstagram) {
        throw new Error(translate('firecrawl.facebookBlocked', locale));
      }
      throw new Error(
        payload.error || translate('firecrawl.extractFailed', locale),
      );
    }

    const metadata = payload.data?.metadata;
    const branding = payload.data?.branding;

    let title: string | null =
      (metadata?.title as string | undefined) ||
      (metadata?.ogTitle as string | undefined) ||
      null;

    let description: string | null =
      (metadata?.description as string | undefined) ||
      (metadata?.ogDescription as string | undefined) ||
      null;

    let imageUrl: string | null =
      (metadata?.ogImage as string | undefined) ||
      (branding?.images?.ogImage as string | undefined) ||
      null;

    let faviconUrl: string | null =
      (metadata?.favicon as string | undefined) ||
      (branding?.images?.favicon as string | undefined) ||
      null;

    // Kiểm tra nếu là trang đăng nhập chặn (như login wall Facebook)
    if (
      isFacebookOrInstagram ||
      (title &&
        /log\s*in\s*to\s*facebook|đăng\s*nhập\s*facebook|facebook\s*-\s*log\s*in/i.test(
          title,
        ))
    ) {
      if (
        !title ||
        /log\s*in\s*to\s*facebook|đăng\s*nhập\s*facebook|facebook\s*-\s*log\s*in/i.test(
          title,
        )
      ) {
        throw new Error(translate('firecrawl.loginRequired', locale));
      }
    }

    // Fallback favicon từ Google Favicon service nếu trang không trả về
    if (!faviconUrl) {
      try {
        const u = new URL(rawUrl);
        faviconUrl = `https://www.google.com/s2/favicons?domain=${u.hostname}&sz=64`;
      } catch {
        faviconUrl = null;
      }
    }

    const rawMarkdown =
      typeof payload.data?.markdown === 'string'
        ? payload.data.markdown.trim().slice(0, 500_000)
        : null;

    return {
      title: title ? cleanText(title, 300) : null,
      description: description ? cleanText(description, 1000) : null,
      imageUrl: sanitizeOptionalHttpUrl(imageUrl),
      faviconUrl: sanitizeOptionalHttpUrl(faviconUrl),
      markdown: rawMarkdown || null,
    };
  }
}
