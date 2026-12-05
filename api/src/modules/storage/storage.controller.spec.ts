import { describe, expect, it } from 'vitest';
import { detectRasterImageMime } from './storage.controller.js';

describe('detectRasterImageMime', () => {
  it('recognises JPEG, PNG, GIF, and WEBP magic bytes', () => {
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const gif = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00', 'ascii');
    const webp = Buffer.from('RIFF\x24\x00\x00\x00WEBP', 'ascii');

    expect(detectRasterImageMime(jpeg)).toBe('image/jpeg');
    expect(detectRasterImageMime(png)).toBe('image/png');
    expect(detectRasterImageMime(gif)).toBe('image/gif');
    expect(detectRasterImageMime(webp)).toBe('image/webp');
  });

  it('rejects SVG XML payloads and arbitrary binary data', () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    const text = Buffer.from('hello plain text content');
    const tiny = Buffer.from([0xff, 0xd8]);

    expect(detectRasterImageMime(svg)).toBeNull();
    expect(detectRasterImageMime(text)).toBeNull();
    expect(detectRasterImageMime(tiny)).toBeNull();
  });
});
