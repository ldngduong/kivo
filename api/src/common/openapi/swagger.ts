import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { AppConfigService } from '../../config/configuration.js';
import { sessionCookieName } from '../../modules/auth/session-cookie.js';
import { applyVietnameseDocumentation } from './swagger.vi.js';

const DOCS_PATH = 'api/v1/docs';
const JSON_PATH = 'api/v1/openapi.json';
/** Alias kept for tooling that expects Nest's default JSON URL. */
const LEGACY_JSON_PATH = 'api/v1/docs-json';

/**
 * Publishes the OpenAPI document the frontend generates its types from.
 *
 * - UI: `/api/v1/docs` (mô tả tiếng Việt, xem `swagger.vi.ts`)
 * - JSON: `/api/v1/openapi.json` (và alias `/api/v1/docs-json`)
 * - `operationId`s are stable and derived from controller + method names.
 */
export function setupSwagger(
  app: INestApplication,
  config: AppConfigService,
): void {
  const builder = new DocumentBuilder()
    .setTitle('MyWorkspace API')
    .setVersion('1.0.0')
    .addCookieAuth(sessionCookieName(config), undefined, 'session')
    .addTag('auth')
    .addTag('workspaces')
    .addTag('boards')
    .addTag('columns')
    .addTag('tasks')
    .addTag('checklists')
    .addTag('labels')
    .addTag('bookmarks')
    .addTag('bookmark-collections')
    .addTag('tags')
    .addTag('reminders')
    .addTag('notification-channels')
    .addTag('settings')
    .addTag('storage')
    .addTag('attachments')
    .addTag('agenda')
    .addTag('calendar')
    .addTag('notes')
    .addTag('inbox')
    .addTag('tokens')
    .addTag('capture')
    .addTag('events')
    .addTag('data-portability')
    .addTag('ai')
    .addTag('search')
    .addTag('health');

  const document = SwaggerModule.createDocument(app, builder.build(), {
    operationIdFactory: (controllerKey: string, methodKey: string) =>
      `${controllerKey.replace(/Controller$/, '')}_${methodKey}`,
  });
  applyVietnameseDocumentation(document);

  SwaggerModule.setup(DOCS_PATH, app, document, {
    jsonDocumentUrl: JSON_PATH,
    customSiteTitle: 'MyWorkspace API',
    swaggerOptions: {
      persistAuthorization: false,
      displayRequestDuration: true,
      tryItOutEnabled: true,
      filter: true,
      tagsSorter: 'alpha',
      operationsSorter: 'method',
    },
  });

  // `SwaggerModule` only serves one JSON URL; expose the default Nest path too so
  // existing tooling (Postman/Insomnia imports) keeps working.
  const express = app.getHttpAdapter().getInstance();
  express.get(
    `/${LEGACY_JSON_PATH}`,
    (_request: unknown, response: { json: (body: unknown) => void }) => {
      response.json(document);
    },
  );
}
