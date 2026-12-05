import type { INestApplication } from '@nestjs/common';
import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface.js';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request } from 'express';
import type { AppConfigService } from './config/configuration.js';
import { requestIdMiddleware } from './common/middleware/request-id.middleware.js';
import { setupSwagger } from './common/openapi/swagger.js';
import { createValidationPipe } from './common/pipes/validation.pipe.js';
import {
  readCookie,
  refreshCookieName,
  sessionCookieName,
} from './modules/auth/session-cookie.js';

const PAT_BEARER_REGEX = /^Bearer\s+kivo_[A-Za-z0-9._~+/=-]+$/i;
const CAPTURE_CORS_PREFIXES = ['/api/v1/capture/', '/api/v1/inbox'];

const ALLOWED_METHODS = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'];
const ALLOWED_HEADERS = [
  'content-type',
  'authorization',
  'x-request-id',
  'x-workspace-id',
  'accept-language',
];

function isStatelessPatRequest(
  req: Request,
  config: AppConfigService,
): boolean {
  const authHeader = req.headers.authorization;
  if (
    typeof authHeader !== 'string' ||
    !PAT_BEARER_REGEX.test(authHeader.trim())
  ) {
    return false;
  }
  // Never exempt requests that carry browser session or refresh cookies.
  if (
    readCookie(req, sessionCookieName(config)) ||
    readCookie(req, refreshCookieName(config))
  ) {
    return false;
  }
  return true;
}

function isCaptureCorsPath(req: Request): boolean {
  const raw = (req.originalUrl ?? req.url ?? '').split('?')[0].toLowerCase();
  return CAPTURE_CORS_PREFIXES.some(
    (prefix) => raw === prefix.replace(/\/$/, '') || raw.startsWith(prefix),
  );
}

/**
 * Everything that must be configured identically for the real server and the
 * integration tests. Called before `app.init()` / `app.listen()`.
 *
 * Order matters:
 * 1. request id middleware, before the body parser, so parse errors carry one;
 * 2. body parser limit (6 MB for bookmark HTML/CSV imports & large Markdown notes);
 * 3. validation, prefix;
 * 4. security headers and CSRF protection (installed as a request hook);
 * 5. CORS for `FRONTEND_URL` (plus credential-less Bearer PAT capture for browser clipper/bookmarklet);
 * 6. OpenAPI.
 */
export function setupApplication(
  app: INestApplication,
  config: AppConfigService,
): void {
  app.use(requestIdMiddleware);

  const expressApp = app as Partial<NestExpressApplication>;
  if (typeof expressApp.useBodyParser === 'function') {
    expressApp.useBodyParser('json', { limit: '6mb' });
  }

  if (config.trustProxy > 0) {
    app.getHttpAdapter().getInstance().set('trust proxy', config.trustProxy);
  }

  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(createValidationPipe());

  app.useSecurityHeaders();
  // One list drives both mechanisms: CORS answers the browser's preflight, CSRF
  // allows state-changing requests whose Origin is in the list (or stateless
  // Bearer PAT requests with no browser session cookies).
  app.enableCsrfProtection({
    trustedOrigins: config.frontendOrigins,
    exclude: (req: Request) => isStatelessPatRequest(req, config),
  });

  const trustedOrigins = new Set(config.frontendOrigins);
  app.enableCors(
    (
      req: Request,
      callback: (err: Error | null, options?: CorsOptions) => void,
    ) => {
      const origin = req.headers.origin;
      if (origin && trustedOrigins.has(origin)) {
        callback(null, {
          origin: true,
          credentials: true,
          methods: ALLOWED_METHODS,
          allowedHeaders: ALLOWED_HEADERS,
          maxAge: 600,
        });
        return;
      }

      // Allow credential-less cross-origin Bearer PAT capture (Browser Clipper & 1-click Bookmarklet).
      if (
        origin &&
        isCaptureCorsPath(req) &&
        (req.method.toUpperCase() === 'OPTIONS' ||
          isStatelessPatRequest(req, config))
      ) {
        callback(null, {
          origin: true,
          credentials: false,
          methods: ['POST', 'OPTIONS'],
          allowedHeaders: ['content-type', 'authorization', 'x-workspace-id'],
          maxAge: 600,
        });
        return;
      }

      callback(null, {
        origin: config.frontendOrigins,
        credentials: true,
        methods: ALLOWED_METHODS,
        allowedHeaders: ALLOWED_HEADERS,
        maxAge: 600,
      });
    },
  );

  if (!config.isProduction || process.env.ENABLE_SWAGGER === 'true') {
    setupSwagger(app, config);
  }
}
