import { load } from 'cheerio';

const MAX_MARKDOWN_CHARS = 500_000;
const MAX_PLAIN_TEXT_CHARS = 300_000;
const WORDS_PER_MINUTE = 220;

export interface ExtractedArticleSnapshot {
  markdownContent: string;
  contentText: string;
  wordCount: number;
  readingMinutes: number;
}

/**
 * Strips common Markdown syntax to produce clean searchable plain text for
 * PostgreSQL full-text search and word-count estimation.
 */
export function markdownToPlainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, (block) =>
      block.replace(/```[a-zA-Z0-9_-]*\n?/g, ''),
    )
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/[*_~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_PLAIN_TEXT_CHARS);
}

export function buildSnapshotFromMarkdown(
  rawMarkdown: string,
): ExtractedArticleSnapshot | null {
  const markdownContent = rawMarkdown.trim().slice(0, MAX_MARKDOWN_CHARS);
  if (!markdownContent) {
    return null;
  }
  const contentText = markdownToPlainText(markdownContent);
  if (contentText.length < 20) {
    return null;
  }
  const words = contentText.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / WORDS_PER_MINUTE));
  return {
    markdownContent,
    contentText,
    wordCount,
    readingMinutes,
  };
}

/**
 * Lightweight HTML-to-Markdown readable content extractor built on cheerio.
 * Strips chrome (nav/footer/script/style/aside) and converts main article
 * blocks into clean Markdown for offline Reader View + PostgreSQL FTS.
 */
export function extractArticleFromHtml(
  html: string,
  baseUrl?: string,
): ExtractedArticleSnapshot | null {
  if (!html || html.trim().length < 50) {
    return null;
  }

  const $ = load(html);
  $(
    'script, style, noscript, iframe, svg, canvas, nav, footer, header, aside, form, button, [role="navigation"], [aria-hidden="true"]',
  ).remove();

  const root =
    $('article').first().length > 0
      ? $('article').first()
      : $('main').first().length > 0
        ? $('main').first()
        : $('[role="main"]').first().length > 0
          ? $('[role="main"]').first()
          : $('body');

  const lines: string[] = [];

  const resolveHref = (href?: string): string | null => {
    if (!href) return null;
    try {
      const resolved = baseUrl ? new URL(href, baseUrl) : new URL(href);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        return resolved.toString();
      }
      return null;
    } catch {
      return null;
    }
  };

  root.find('h1, h2, h3, h4, p, li, blockquote, pre').each((_, el) => {
    const tag = el.tagName?.toLowerCase();
    const $el = $(el);

    // Skip nested blocks inside already-processed containers (e.g. p inside blockquote or li).
    if (tag === 'p' && $el.parents('blockquote, li').length > 0) {
      return;
    }

    if (tag === 'pre') {
      const code = $el.text().replace(/\r\n/g, '\n').trim();
      if (code) {
        lines.push('```\n' + code + '\n```');
      }
      return;
    }

    // Inline link preservation for paragraphs and list items.
    const clone = $el.clone();
    clone.find('a[href]').each((__, anchor) => {
      const $a = $(anchor);
      const label = $a.text().trim();
      const href = resolveHref($a.attr('href'));
      if (label && href) {
        $a.replaceWith(`[${label}](${href})`);
      }
    });

    const text = clone.text().replace(/\s+/g, ' ').trim();
    if (!text) {
      return;
    }

    switch (tag) {
      case 'h1':
        lines.push(`# ${text}`);
        break;
      case 'h2':
        lines.push(`## ${text}`);
        break;
      case 'h3':
        lines.push(`### ${text}`);
        break;
      case 'h4':
        lines.push(`#### ${text}`);
        break;
      case 'li':
        lines.push(`- ${text}`);
        break;
      case 'blockquote':
        lines.push(`> ${text}`);
        break;
      default:
        lines.push(text);
        break;
    }
  });

  if (lines.length === 0) {
    const fallback = root.text().replace(/\s+/g, ' ').trim();
    if (fallback.length < 40) {
      return null;
    }
    return buildSnapshotFromMarkdown(fallback);
  }

  return buildSnapshotFromMarkdown(lines.join('\n\n'));
}
