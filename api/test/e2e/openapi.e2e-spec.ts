import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RedisService } from '../../src/infrastructure/redis/redis.service.js';
import type { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import {
  OPERATION_DOCS,
  TAG_DESCRIPTIONS,
} from '../../src/common/openapi/swagger.vi.js';
import type { TestApplication } from '../utils/test-app.js';
import { createTestApplication } from '../utils/test-app.js';
import { resetDatabase, resetRedis } from '../utils/database.js';
import { provisionOwner } from '../utils/fixtures.js';

interface OpenApiOperation {
  operationId?: string;
  summary?: string;
  description?: string;
  tags?: string[];
  security?: Array<Record<string, string[]>>;
}

interface OpenApiDocument {
  openapi: string;
  info: { title: string; version: string; description?: string };
  tags?: Array<{ name: string; description?: string }>;
  paths: Record<string, Record<string, OpenApiOperation>>;
  components: {
    securitySchemes?: Record<
      string,
      { type: string; in?: string; name?: string }
    >;
    schemas?: Record<string, unknown>;
  };
}

describe('OpenAPI contract', () => {
  let context: TestApplication;
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let document: OpenApiDocument;

  beforeAll(async () => {
    context = await createTestApplication();
    app = context.app;
    prisma = context.prisma;
    redis = context.redis;

    await resetDatabase(prisma);
    await resetRedis(redis);
    await provisionOwner(app);

    const response = await request(app.getHttpServer()).get(
      '/api/v1/openapi.json',
    );
    expect(response.status).toBe(200);
    document = response.body as OpenApiDocument;
  });

  afterAll(async () => {
    await context.close();
  });

  it('publishes a described document', () => {
    expect(document.openapi).toMatch(/^3\./);
    expect(document.info.title).toBe('MyWorkspace API');
    expect(document.info.version).toBe('1.0.0');
  });

  it('documents the frozen endpoint list', () => {
    const expected: Record<string, string[]> = {
      '/api/v1/auth/setup-status': ['get'],
      '/api/v1/auth/setup': ['post'],
      '/api/v1/auth/login': ['post'],
      '/api/v1/auth/refresh': ['post'],
      '/api/v1/auth/me': ['get', 'patch'],
      '/api/v1/auth/password': ['post'],
      '/api/v1/auth/logout': ['post'],
      '/api/v1/workspaces': ['get', 'post'],
      '/api/v1/workspaces/current': ['get'],
      '/api/v1/workspaces/{id}': ['patch', 'delete'],
      '/api/v1/boards': ['get', 'post'],
      '/api/v1/boards/{id}': ['patch', 'delete'],
      '/api/v1/boards/{id}/columns': ['post'],
      '/api/v1/columns/reorder': ['post'],
      '/api/v1/columns/{id}': ['patch', 'delete'],
      '/api/v1/tasks': ['get', 'post'],
      '/api/v1/tasks/{id}': ['get', 'patch', 'delete'],
      '/api/v1/tasks/{id}/move': ['post'],
      '/api/v1/tasks/{id}/checklist': ['post'],
      '/api/v1/checklist-items/{id}': ['patch', 'delete'],
      '/api/v1/labels': ['get', 'post'],
      '/api/v1/labels/{id}': ['patch', 'delete'],
      '/api/v1/bookmarks': ['get', 'post'],
      '/api/v1/bookmarks/{id}': ['get', 'patch', 'delete'],
      '/api/v1/bookmarks/{id}/refresh-preview': ['post'],
      '/api/v1/bookmark-collections': ['get', 'post'],
      '/api/v1/bookmark-collections/{id}': ['patch', 'delete'],
      '/api/v1/reminders': ['get', 'post'],
      '/api/v1/reminders/{id}': ['patch', 'delete'],
      '/api/v1/reminders/{id}/deliveries': ['get'],
      '/api/v1/notification-channels': ['get', 'post'],
      '/api/v1/notification-channels/{id}': ['patch', 'delete'],
      '/api/v1/notification-channels/{id}/test': ['post'],
      '/api/v1/notification-channels/{id}/verify': ['post'],
      '/api/v1/notification-channels/{id}/verification': ['post'],
      '/api/v1/storage/upload': ['post'],
      '/api/v1/storage/file/{path}': ['get'],
      '/api/v1/storage/file': ['delete'],
      '/api/v1/search': ['get'],
      '/api/v1/health/live': ['get'],
      '/api/v1/health/ready': ['get'],
    };

    for (const [path, methods] of Object.entries(expected)) {
      expect(document.paths[path], `missing path ${path}`).toBeDefined();
      for (const method of methods) {
        expect(
          document.paths[path][method],
          `missing ${method.toUpperCase()} ${path}`,
        ).toBeDefined();
      }
    }
  });

  it('uses unique, stable operation ids', () => {
    const ids = Object.values(document.paths).flatMap((methods) =>
      Object.values(methods).map((operation) => operation.operationId),
    );
    expect(ids.every((id) => typeof id === 'string' && id.length > 0)).toBe(
      true,
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('documents the paginated envelope, validation and cookie auth', () => {
    const listTasks = document.paths['/api/v1/tasks'].get as unknown as {
      responses: Record<
        string,
        { content?: Record<string, { schema?: unknown }> }
      >;
    };
    const schema = JSON.stringify(listTasks.responses['200']);
    expect(schema).toContain('"data"');
    expect(schema).toContain('"meta"');

    const securitySchemes = document.components.securitySchemes ?? {};
    const cookieScheme = Object.values(securitySchemes).find(
      (scheme) => scheme.in === 'cookie',
    );
    expect(cookieScheme).toBeDefined();
    expect(cookieScheme?.name).toBe('myworkspace.sid');

    const schemas = Object.keys(document.components.schemas ?? {});
    expect(schemas).toEqual(
      expect.arrayContaining([
        'TaskResponseDto',
        'BookmarkResponseDto',
        'ReminderResponseDto',
        'NotificationChannelResponseDto',
        'CurrentUserDto',
        'PaginationMetaDto',
      ]),
    );
  });

  it('serves the Swagger UI', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/docs');
    expect(response.status).toBe(200);
    expect(response.text).toContain('swagger');
  });

  it('documents every operation in Vietnamese', () => {
    const operations = Object.values(document.paths).flatMap((methods) =>
      Object.values(methods).filter((operation) => operation.operationId),
    );
    expect(operations.length).toBeGreaterThan(50);

    for (const operation of operations) {
      const id = operation.operationId as string;
      const expected = OPERATION_DOCS[id];
      expect(expected, `thiếu mô tả tiếng Việt cho ${id}`).toBeDefined();
      expect(operation.summary).toBe(expected.summary);
      expect(operation.description).toBe(expected.description);
    }

    expect(document.info.description).toContain('Xác thực');
    expect(document.info.description).toContain('Quy ước chung');
  });

  it('gives every tag a Vietnamese description', () => {
    expect(document.tags?.length).toBeGreaterThan(10);
    for (const tag of document.tags ?? []) {
      expect(
        TAG_DESCRIPTIONS[tag.name],
        `thiếu mô tả tag ${tag.name}`,
      ).toBeDefined();
      expect(tag.description).toBe(TAG_DESCRIPTIONS[tag.name]);
    }
  });

  it('marks the session requirement per operation', () => {
    const publicIds = new Set(
      Object.entries(OPERATION_DOCS)
        .filter(([, doc]) => doc.auth === 'public')
        .map(([id]) => id),
    );
    const operations = Object.values(document.paths).flatMap((methods) =>
      Object.values(methods).filter((operation) => operation.operationId),
    );

    for (const operation of operations) {
      const isPublic = publicIds.has(operation.operationId as string);
      expect(operation.security).toEqual(isPublic ? [] : [{ session: [] }]);
    }

    expect(document.paths['/api/v1/auth/setup'].post.security).toEqual([]);
    expect(document.paths['/api/v1/tasks'].get.security).toEqual([
      { session: [] },
    ]);
  });

  it('serves the JSON document at both URLs', async () => {
    const legacy = await request(app.getHttpServer()).get('/api/v1/docs-json');
    expect(legacy.status).toBe(200);
    expect(legacy.body.info.title).toBe('MyWorkspace API');
    expect(legacy.body.info.description).toContain('Xác thực');
  });
});
