import { describe, expect, it } from 'vitest'
import { renderMarkdown } from './markdown'

describe('renderMarkdown', () => {
  it('renders Markdown with safe external links', () => {
    const html = renderMarkdown('Check [Kivo](https://kivo.duongle.dev) now.')
    expect(html).toContain('href="https://kivo.duongle.dev"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })

  it('sanitizes raw HTML scripts and refuses javascript link tags', () => {
    const html = renderMarkdown(
      '<script>alert(1)</script> [click](javascript:alert(2))',
    )
    expect(html).not.toContain('<script')
    expect(html).not.toContain('<a ')
  })
})
