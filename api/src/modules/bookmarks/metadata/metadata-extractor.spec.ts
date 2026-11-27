import { describe, expect, it } from 'vitest';
import { extractMetadata } from './metadata-extractor.js';

const page = (head: string): string =>
  `<!doctype html><html><head>${head}</head><body><h1>Body</h1></body></html>`;

describe('extractMetadata', () => {
  it('prefers Open Graph tags', () => {
    const metadata = extractMetadata(
      page(`
        <title>Plain title</title>
        <meta property="og:title" content="OG title" />
        <meta property="og:description" content="OG description" />
        <meta property="og:image" content="https://cdn.example.com/og.png" />
        <link rel="icon" href="/favicon-32.png" />
      `),
      'https://example.com/articles/one',
    );

    expect(metadata).toEqual({
      title: 'OG title',
      description: 'OG description',
      imageUrl: 'https://cdn.example.com/og.png',
      faviconUrl: 'https://example.com/favicon-32.png',
    });
  });

  it('falls back to <title>, description and the default favicon', () => {
    const metadata = extractMetadata(
      page(`
        <title>Fallback title</title>
        <meta name="description" content="Meta description" />
      `),
      'https://example.com/page',
    );

    expect(metadata.title).toBe('Fallback title');
    expect(metadata.description).toBe('Meta description');
    expect(metadata.imageUrl).toBeNull();
    expect(metadata.faviconUrl).toBe('https://example.com/favicon.ico');
  });

  it('resolves relative image URLs against the final page URL', () => {
    const metadata = extractMetadata(
      page('<meta name="twitter:image" content="../img/preview.png" />'),
      'https://example.com/blog/post',
    );
    expect(metadata.imageUrl).toBe('https://example.com/img/preview.png');
  });

  it('rejects non-http image URLs', () => {
    const metadata = extractMetadata(
      page('<meta property="og:image" content="javascript:alert(1)" />'),
      'https://example.com/',
    );
    expect(metadata.imageUrl).toBeNull();
  });

  it('never executes or keeps scripts', () => {
    const metadata = extractMetadata(
      page('<script>document.title = "hacked"</script><title>Real</title>'),
      'https://example.com/',
    );
    expect(metadata.title).toBe('Real');
  });

  it('normalises whitespace, strips control characters and truncates', () => {
    const metadata = extractMetadata(
      page(`<title>  ${'word '.repeat(100)} \u0000 </title>`),
      'https://example.com/',
    );
    expect(metadata.title?.length).toBeLessThanOrEqual(300);
    expect(metadata.title).not.toContain('\u0000');
    expect(metadata.title?.startsWith('word word')).toBe(true);
  });

  it('returns nulls for a page with no metadata', () => {
    const metadata = extractMetadata(
      '<html><body>Nothing</body></html>',
      'https://example.com/x',
    );
    expect(metadata.title).toBeNull();
    expect(metadata.description).toBeNull();
    expect(metadata.imageUrl).toBeNull();
    expect(metadata.faviconUrl).toBe('https://example.com/favicon.ico');
  });

  it('tolerates malformed HTML', () => {
    const metadata = extractMetadata(
      '<html><head><title>Broken</title><meta property="og:description" content="still parsed"></head><body><p>unclosed paragraph',
      'https://example.com/',
    );
    expect(metadata.title).toBe('Broken');
    expect(metadata.description).toBe('still parsed');
  });
});
