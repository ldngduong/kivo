import { describe, expect, it } from 'vitest';
import {
  buildSnapshotFromMarkdown,
  extractArticleFromHtml,
} from './article-extractor.js';

describe('article-extractor', () => {
  it('extracts clean markdown and strips scripts/nav from article HTML', () => {
    const html = `
      <html>
        <body>
          <nav><a href="/home">Ignore nav</a></nav>
          <script>alert('xss')</script>
          <article>
            <h1>Distributed Systems Guide</h1>
            <p>Read the <a href="/docs/raft">Raft paper</a> carefully to understand consensus in replicated state machines.</p>
            <pre>const ok = true;</pre>
          </article>
          <footer>Copyright footer</footer>
        </body>
      </html>
    `;

    const snapshot = extractArticleFromHtml(html, 'https://example.com');
    expect(snapshot).not.toBeNull();
    expect(snapshot?.markdownContent).toContain('# Distributed Systems Guide');
    expect(snapshot?.markdownContent).toContain(
      '[Raft paper](https://example.com/docs/raft)',
    );
    expect(snapshot?.markdownContent).not.toContain('Ignore nav');
    expect(snapshot?.markdownContent).not.toContain('alert(');
    expect(snapshot?.wordCount).toBeGreaterThan(10);
    expect(snapshot?.readingMinutes).toBe(1);
  });

  it('builds plain searchable text and word count from Markdown', () => {
    const snap = buildSnapshotFromMarkdown(
      '# Hello World\n\nThis is a **markdown** paragraph with a [link](https://example.com) and enough text for indexing.',
    );
    expect(snap).not.toBeNull();
    expect(snap?.contentText).not.toContain('**');
    expect(snap?.contentText).toContain('Hello World');
    expect(snap?.contentText).toContain('link');
  });
});
