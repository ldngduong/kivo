import { load, type CheerioAPI } from 'cheerio';
import { cleanText } from '../../../common/utils/text.js';

export interface ExtractedMetadata {
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  faviconUrl: string | null;
}

const TITLE_SELECTORS = [
  'meta[property="og:title"]',
  'meta[name="og:title"]',
  'meta[name="twitter:title"]',
  'meta[property="twitter:title"]',
];

const DESCRIPTION_SELECTORS = [
  'meta[property="og:description"]',
  'meta[name="og:description"]',
  'meta[name="description"]',
  'meta[name="twitter:description"]',
  'meta[property="twitter:description"]',
];

const IMAGE_SELECTORS = [
  'meta[property="og:image"]',
  'meta[property="og:image:url"]',
  'meta[name="og:image"]',
  'meta[name="twitter:image"]',
  'meta[name="twitter:image:src"]',
];

const FAVICON_SELECTORS = [
  'link[rel~="icon"]',
  'link[rel="shortcut icon"]',
  'link[rel="apple-touch-icon"]',
];

function metaContent(
  $: CheerioAPI,
  selectors: readonly string[],
): string | null {
  for (const selector of selectors) {
    const value = $(selector).first().attr('content');
    if (value) {
      return value;
    }
  }
  return null;
}

function linkHref($: CheerioAPI, selectors: readonly string[]): string | null {
  for (const selector of selectors) {
    const value = $(selector).first().attr('href');
    if (value) {
      return value;
    }
  }
  return null;
}

/** Resolves a page-supplied URL against the final page URL; http(s) only. */
function resolveHttpUrl(
  candidate: string | null,
  baseUrl: string,
): string | null {
  if (!candidate) {
    return null;
  }
  try {
    const resolved = new URL(candidate.trim(), baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return null;
    }
    return resolved.toString().slice(0, 2_048);
  } catch {
    return null;
  }
}

/**
 * Extracts the fields the UI shows from HTML. Text is treated as untrusted:
 * control characters are removed, whitespace collapsed and lengths capped. The
 * page is never rendered, so no script can run.
 */
export function extractMetadata(
  html: string,
  finalUrl: string,
): ExtractedMetadata {
  const $ = load(html);

  const rawTitle =
    metaContent($, TITLE_SELECTORS) ?? $('title').first().text() ?? null;
  const title = rawTitle ? cleanText(rawTitle, 300) : null;

  const rawDescription = metaContent($, DESCRIPTION_SELECTORS);
  const description = rawDescription ? cleanText(rawDescription, 1_000) : null;

  const imageUrl = resolveHttpUrl(metaContent($, IMAGE_SELECTORS), finalUrl);

  const declaredIcon = linkHref($, FAVICON_SELECTORS);
  const faviconUrl =
    resolveHttpUrl(declaredIcon, finalUrl) ??
    resolveHttpUrl('/favicon.ico', new URL(finalUrl).origin);

  return {
    title: title && title.length > 0 ? title : null,
    description: description && description.length > 0 ? description : null,
    imageUrl,
    faviconUrl,
  };
}
