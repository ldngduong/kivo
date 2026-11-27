import { promises as dns } from 'node:dns';
import ipaddr from 'ipaddr.js';

/** Rejected before any network request is made. */
export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeUrlError';
  }
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
  '169.254.169.254',
]);

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa'];

/**
 * Parses and sanity-checks a bookmark URL: HTTP(S) only, no embedded
 * credentials, a hostname that is not a known local/metadata name. DNS and IP
 * checks happen at connect time as well (see `guardedLookup`), which is what
 * closes the DNS-rebinding window.
 */
export function parseSafeHttpUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new UnsafeUrlError('URL is not a valid absolute URL');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UnsafeUrlError('Only http:// and https:// URLs are supported');
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError('URLs with embedded credentials are not allowed');
  }
  if (!url.hostname) {
    throw new UnsafeUrlError('URL has no hostname');
  }
  if (url.href.length > 2_048) {
    throw new UnsafeUrlError('URL is too long');
  }

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    BLOCKED_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    throw new UnsafeUrlError('This host is not reachable from the server');
  }

  return url;
}

/** True only for globally routable unicast addresses. */
export function isPublicIpAddress(address: string): boolean {
  const candidate = address.trim().replace(/^\[|\]$/g, '');
  let parsed: ipaddr.IPv4 | ipaddr.IPv6;
  try {
    parsed = ipaddr.parse(candidate);
  } catch {
    return false;
  }

  if (parsed.kind() === 'ipv6') {
    const ipv6 = parsed as ipaddr.IPv6;
    if (ipv6.isIPv4MappedAddress()) {
      return isPublicIpAddress(ipv6.toIPv4Address().toString());
    }
  }

  return parsed.range() === 'unicast';
}

/**
 * Resolves a hostname and keeps only public addresses. An empty result means
 * every resolved address is private/loopback/link-local/reserved, i.e. the
 * request must be blocked.
 */
export async function resolvePublicAddresses(
  hostname: string,
): Promise<string[]> {
  const literal = hostname.replace(/^\[|\]$/g, '');
  if (ipaddr.isValid(literal)) {
    return isPublicIpAddress(literal) ? [literal] : [];
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(literal, { all: true, verbatim: true });
  } catch {
    throw new UnsafeUrlError(`Could not resolve host "${hostname}"`);
  }

  return records
    .map((record) => record.address)
    .filter((address) => isPublicIpAddress(address));
}
