import type { INestApplication } from '@nestjs/common';
import type { AppConfigService } from './config/configuration.js';
import { requestIdMiddleware } from './common/middleware/request-id.middleware.js';
import { setupSwagger } from './common/openapi/swagger.js';
import { createValidationPipe } from './common/pipes/validation.pipe.js';

/**
 * Everything that must be configured identically for the real server and the
 * integration tests. Called before `app.init()` / `app.listen()`.
 *
 * Order matters:
 * 1. request id middleware, before the body parser, so parse errors carry one;
 * 2. validation, prefix;
 * 3. security headers and CSRF protection (installed as a request hook);
 * 4. CORS for the origins in `FRONTEND_URL`;
 * 5. OpenAPI.
 *
 * The API is called cross-origin in development (frontend on 5179, API on 3002)
 * and same-origin in production behind Nginx; both are supported by the same
 * `FRONTEND_URL` list.
 */
export function setupApplication(
  app: INestApplication,
  config: AppConfigService,
): void {
  app.use(requestIdMiddleware);

  if (config.trustProxy > 0) {
    app.getHttpAdapter().getInstance().set('trust proxy', config.trustProxy);
  }

  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(createValidationPipe());

  app.useSecurityHeaders();
  // One list drives both mechanisms: CORS answers the browser's preflight, CSRF
  // allows state-changing requests whose Origin is in the list.
  app.enableCsrfProtection({ trustedOrigins: config.frontendOrigins });
  app.enableCors({
    origin: config.frontendOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'content-type',
      'authorization',
      'x-request-id',
      'x-workspace-id',
      'accept-language',
    ],
    maxAge: 600,
  });

  if (!config.isProduction || process.env.ENABLE_SWAGGER === 'true') {
    setupSwagger(app, config);
  }
}
