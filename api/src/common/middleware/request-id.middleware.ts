import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Assigns a request id before any parser runs, so even a malformed JSON body or
 * a rejected cross-origin request carries one. The id is echoed in the
 * `x-request-id` response header and in every log line and error envelope.
 *
 * Registered with `app.use()` before the Nest body parser, and reused by
 * `pino-http` through `genReqId`.
 */
export function requestIdMiddleware(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  const incoming = request.headers['x-request-id'];
  const requestId =
    typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming)
      ? incoming
      : randomUUID();

  (request as Request & { id?: string }).id = requestId;
  response.setHeader('x-request-id', requestId);
  next();
}
