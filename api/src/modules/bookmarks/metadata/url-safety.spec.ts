import { describe, expect, it } from 'vitest';
import {
  isPublicIpAddress,
  parseSafeHttpUrl,
  UnsafeUrlError,
} from './url-safety.js';

describe('isPublicIpAddress', () => {
  it.each([
    ['8.8.8.8', true],
    ['1.1.1.1', true],
    ['203.0.113.5', false], // TEST-NET-3 is reserved
    ['127.0.0.1', false],
    ['127.1.2.3', false],
    ['10.0.0.1', false],
    ['172.16.0.1', false],
    ['172.32.0.1', true],
    ['192.168.1.1', false],
    ['169.254.169.254', false],
    ['0.0.0.0', false],
    ['100.64.0.1', false], // carrier-grade NAT
    ['224.0.0.1', false], // multicast
    ['255.255.255.255', false],
    ['::1', false],
    ['fe80::1', false],
    ['fc00::1', false],
    ['ff02::1', false],
    ['2001:4860:4860::8888', true],
    ['::ffff:127.0.0.1', false], // IPv4-mapped loopback
    ['::ffff:8.8.8.8', true],
    ['not-an-ip', false],
  ])('%s → %s', (address, expected) => {
    expect(isPublicIpAddress(address)).toBe(expected);
  });
});

describe('parseSafeHttpUrl', () => {
  it('accepts a normal URL', () => {
    const url = parseSafeHttpUrl('https://example.com/path?q=1');
    expect(url.hostname).toBe('example.com');
  });

  it.each([
    ['file:///etc/passwd'],
    ['ftp://example.com/file'],
    ['javascript:alert(1)'],
    ['data:text/html,<script>alert(1)</script>'],
    ['/relative/path'],
    ['https://user:pass@example.com/'],
    ['http://localhost/'],
    ['http://app.localhost/'],
    ['http://printer.local/'],
    ['http://metadata.google.internal/computeMetadata/v1/'],
    ['http://169.254.169.254/latest/meta-data/'],
    [`https://example.com/${'a'.repeat(2_100)}`],
  ])('rejects %s', (input) => {
    expect(() => parseSafeHttpUrl(input)).toThrow(UnsafeUrlError);
  });
});
