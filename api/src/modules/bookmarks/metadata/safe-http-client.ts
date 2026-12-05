import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { IncomingMessage } from 'node:http';
import { promises as dns } from 'node:dns';
import {
  isPublicIpAddress,
  parseSafeHttpUrl,
  resolvePublicAddresses,
  UnsafeUrlError,
} from './url-safety.js';

export type MetadataErrorCode =
  | 'invalid_url'
  | 'blocked'
  | 'unreachable'
  | 'unsupported_content'
  | 'too_large'
  | 'timeout'
  | 'redirect_limit';

export class MetadataFetchError extends Error {
  constructor(
    message: string,
    readonly code: MetadataErrorCode,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'MetadataFetchError';
  }
}

export interface SafeFetchOptions {
  timeoutMs: number;
  maxBytes: number;
  maxRedirects: number;
  userAgent: string;
}

export interface SafeFetchResult {
  finalUrl: string;
  statusCode: number;
  contentType: string;
  html: string;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Node `lookup` hook that refuses to connect to a non-public address. Because
 * the resolver runs at connect time, a DNS rebinding attacker cannot swap the
 * record between our validation and the socket.
 *
 * Node may call the hook with `all: true` (happy eyeballs), in which case the
 * callback receives every allowed address instead of one.
 */
function guardedLookup(
  hostname: string,
  options: unknown,
  callback: (
    error: Error | null,
    addressOrAddresses: string | Array<{ address: string; family: number }>,
    family?: number,
  ) => void,
): void {
  const wantsAll =
    typeof options === 'object' &&
    options !== null &&
    (options as { all?: boolean }).all === true;

  dns
    .lookup(hostname, { all: true, verbatim: true })
    .then((records) => {
      const allowed = records.filter((record) =>
        isPublicIpAddress(record.address),
      );
      if (allowed.length === 0) {
        callback(
          new UnsafeUrlError(
            `Refusing to connect to a private address for ${hostname}`,
          ),
          '',
          0,
        );
        return;
      }
      if (wantsAll) {
        callback(
          null,
          allowed.map((record) => ({
            address: record.address,
            family: record.family,
          })),
        );
        return;
      }
      callback(null, allowed[0].address, allowed[0].family);
    })
    .catch((error: Error) => callback(error, '', 0));
}

function decodeBody(buffer: Buffer, contentType: string): string {
  const charset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(charset, { fatal: false }).decode(buffer);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  }
}

function requestOnce(
  url: URL,
  options: SafeFetchOptions,
): Promise<{ response: IncomingMessage; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? httpsRequest : httpRequest;
    let settled = false;

    const fail = (error: Error): void => {
      if (settled) {
        return;
      }
      settled = true;
      reject(error);
    };

    const request = transport(
      url,
      {
        method: 'GET',
        headers: {
          accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          'accept-encoding': 'identity',
          'user-agent': options.userAgent,
          connection: 'close',
        },
        lookup: guardedLookup as never,
        signal: AbortSignal.timeout(options.timeoutMs),
      },
      (response) => {
        const statusCode = response.statusCode ?? 0;

        // Redirects are followed by the caller, one validated hop at a time.
        if (REDIRECT_STATUSES.has(statusCode)) {
          response.resume();
          if (!settled) {
            settled = true;
            resolve({ response, body: Buffer.alloc(0) });
          }
          return;
        }

        const contentEncoding = String(
          response.headers['content-encoding'] ?? 'identity',
        )
          .trim()
          .toLowerCase();
        if (contentEncoding !== '' && contentEncoding !== 'identity') {
          response.resume();
          fail(
            new MetadataFetchError(
              'The server sent a compressed response that cannot be inspected safely',
              'unsupported_content',
              false,
            ),
          );
          return;
        }

        if (statusCode >= 200 && statusCode < 300) {
          const contentType = String(response.headers['content-type'] ?? '');
          if (!/text\/html|application\/xhtml\+xml/i.test(contentType)) {
            response.resume();
            fail(
              new MetadataFetchError(
                'The URL does not point to an HTML page',
                'unsupported_content',
                false,
              ),
            );
            return;
          }
        }

        const chunks: Buffer[] = [];
        let received = 0;
        response.on('data', (chunk: Buffer) => {
          received += chunk.length;
          if (received > options.maxBytes) {
            response.destroy();
            fail(
              new MetadataFetchError(
                'The page is larger than the allowed preview size',
                'too_large',
                false,
              ),
            );
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () => {
          if (!settled) {
            settled = true;
            resolve({ response, body: Buffer.concat(chunks) });
          }
        });
        response.on('error', (error: Error) =>
          fail(
            new MetadataFetchError(
              `Reading the page failed: ${error.message}`,
              'unreachable',
              true,
            ),
          ),
        );
      },
    );

    request.on('timeout', () => {
      request.destroy();
      fail(
        new MetadataFetchError(
          'The page took too long to respond',
          'timeout',
          true,
        ),
      );
    });
    request.on('error', (error: Error & { code?: string }) => {
      if (error.name === 'AbortError' || error.code === 'ABORT_ERR') {
        fail(
          new MetadataFetchError(
            'The page took too long to respond',
            'timeout',
            true,
          ),
        );
        return;
      }
      if (error instanceof UnsafeUrlError) {
        fail(new MetadataFetchError(error.message, 'blocked', false));
        return;
      }
      // A name that does not resolve will not start resolving on a retry.
      const permanent =
        error.code === 'ENOTFOUND' ||
        error.code === 'EAI_NONAME' ||
        error.code === 'ENODATA';
      fail(
        new MetadataFetchError(
          permanent
            ? 'The domain does not resolve to any address'
            : `The page could not be reached: ${error.message}`,
          'unreachable',
          !permanent,
        ),
      );
    });

    request.end();
  });
}

/**
 * Validates the destination before connecting.
 *
 * `net.connect` skips the `lookup` hook when the host is already an IP literal,
 * so an attacker could otherwise reach `http://127.0.0.1/` without DNS. This
 * check resolves (or parses) the host and refuses anything that is not a public
 * address; `guardedLookup` repeats the check at connect time for names.
 */
async function assertHostIsPublic(url: URL): Promise<void> {
  let addresses: string[];
  try {
    addresses = await resolvePublicAddresses(url.hostname);
  } catch {
    throw new MetadataFetchError(
      'The domain does not resolve to any address',
      'unreachable',
      false,
    );
  }
  if (addresses.length === 0) {
    throw new MetadataFetchError(
      `Refusing to connect to a non-public address for ${url.hostname}`,
      'blocked',
      false,
    );
  }
}

/**
 * Fetches an HTML page with every SSRF-relevant limit applied: HTTP(S) only,
 * public addresses only (checked before connecting *and* at connect time),
 * bounded redirects that are re-validated per hop, no protocol downgrade, a
 * total timeout, a byte cap and HTML-only content.
 */
export async function fetchHtml(
  rawUrl: string,
  options: SafeFetchOptions,
): Promise<SafeFetchResult> {
  let current = parseSafeHttpUrl(rawUrl);
  const deadline = Date.now() + options.timeoutMs;

  for (let hop = 0; hop <= options.maxRedirects; hop += 1) {
    const remainingBeforeDns = deadline - Date.now();
    if (remainingBeforeDns <= 0) {
      throw new MetadataFetchError(
        'The page took too long to respond',
        'timeout',
        true,
      );
    }
    await assertHostIsPublic(current);

    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new MetadataFetchError(
        'The page took too long to respond',
        'timeout',
        true,
      );
    }

    let result: { response: IncomingMessage; body: Buffer };
    try {
      result = await requestOnce(current, {
        ...options,
        timeoutMs: remainingMs,
      });
    } catch (error) {
      if (error instanceof MetadataFetchError) {
        throw error;
      }
      throw new MetadataFetchError(
        'The page could not be reached',
        'unreachable',
        true,
      );
    }

    const statusCode = result.response.statusCode ?? 0;
    const location = result.response.headers.location;

    if (REDIRECT_STATUSES.has(statusCode) && typeof location === 'string') {
      if (hop === options.maxRedirects) {
        throw new MetadataFetchError(
          'The page redirected too many times',
          'redirect_limit',
          false,
        );
      }
      let next: URL;
      try {
        next = new URL(location, current);
      } catch {
        throw new MetadataFetchError(
          'The page redirected to an invalid URL',
          'invalid_url',
          false,
        );
      }
      if (current.protocol === 'https:' && next.protocol !== 'https:') {
        throw new MetadataFetchError(
          'The page redirected from HTTPS to an insecure URL',
          'blocked',
          false,
        );
      }
      current = parseSafeHttpUrl(next.toString());
      continue;
    }

    if (statusCode < 200 || statusCode >= 300) {
      throw new MetadataFetchError(
        `The page answered with HTTP ${statusCode}`,
        'unreachable',
        statusCode === 429 || statusCode >= 500,
      );
    }

    const contentType = String(result.response.headers['content-type'] ?? '');
    if (!/text\/html|application\/xhtml\+xml/i.test(contentType)) {
      throw new MetadataFetchError(
        'The URL does not point to an HTML page',
        'unsupported_content',
        false,
      );
    }

    return {
      finalUrl: current.toString(),
      statusCode,
      contentType,
      html: decodeBody(result.body, contentType),
    };
  }

  throw new MetadataFetchError(
    'The page redirected too many times',
    'redirect_limit',
    false,
  );
}
