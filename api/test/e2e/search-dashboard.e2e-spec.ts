import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import type { RedisService } from '../../src/infrastructure/redis/redis.service.js';
import type { TestApplication } from '../utils/test-app.js';
import { createTestApplication } from '../utils/test-app.js';
import { resetDatabase, resetRedis } from '../utils/database.js';
import {
  apiClient,
  createSyntheticUser,
  provisionOwner,
  type OwnerFixture,
} from '../utils/fixtures.js';

describe('Global search', () => {
  let context: TestApplication;
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let owner: OwnerFixture;

  beforeAll(async () => {
    context = await createTestApplication();
    app = context.app;
    prisma = context.prisma;
    redis = context.redis;
  });

  afterAll(async () => {
    await context.close();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await resetRedis(redis);
    owner = await provisionOwner(app);
  });

  const client = () => apiClient(app, owner.cookie);

  const createTask = async (body: Record<string, unknown>) => {
    const response = await client()
      .post('/api/v1/tasks')
      .send({ boardId: owner.boardId, columnId: owner.columns[0].id, ...body });
    expect(response.status).toBe(201);
    return response.body as { id: string };
  };

  it('searches tasks and bookmarks, and honours the type filter', async () => {
    await createTask({ title: 'Prepare the RELEASE checklist' });
    await createTask({ title: 'Unrelated work' });
    await client().post('/api/v1/bookmarks').send({
      url: 'https://example.com/release-notes',
      title: 'Release notes template',
    });

    const all = await client().get('/api/v1/search?q=release');
    expect(all.status).toBe(200);
    expect(all.body.query).toBe('release');
    expect(all.body.tasks).toHaveLength(1);
    expect(all.body.bookmarks).toHaveLength(1);
    expect(all.body.tasks[0].title).toContain('RELEASE');
    expect(all.body.bookmarks[0].url).toContain('release-notes');

    const tasksOnly = await client().get('/api/v1/search?q=release&type=tasks');
    expect(tasksOnly.body.bookmarks).toEqual([]);
    expect(tasksOnly.body.tasks).toHaveLength(1);

    const bookmarksOnly = await client().get(
      '/api/v1/search?q=release&type=bookmarks',
    );
    expect(bookmarksOnly.body.tasks).toEqual([]);
    expect(bookmarksOnly.body.bookmarks).toHaveLength(1);

    const limited = await client().get(
      '/api/v1/search?q=release&type=all&limit=1',
    );
    expect(
      limited.body.tasks.length + limited.body.bookmarks.length,
    ).toBeLessThanOrEqual(2);

    const empty = await client().get('/api/v1/search?q=nothing-matches-this');
    expect(empty.body).toEqual({
      query: 'nothing-matches-this',
      tasks: [],
      bookmarks: [],
      reminders: [],
      notes: [],
    });
  });

  it('scopes search results to the authenticated workspace (IDOR)', async () => {
    await createTask({ title: 'Owner topsecret task' });
    await client().post('/api/v1/bookmarks').send({
      url: 'https://example.com/owner-topsecret',
      title: 'Owner topsecret bookmark',
    });

    const intruder = await createSyntheticUser(
      prisma,
      context.sessions,
      'intruder',
    );
    const intruderApi = apiClient(app, intruder.cookie);

    const search = await intruderApi.get('/api/v1/search?q=topsecret');
    expect(search.status).toBe(200);
    expect(search.body.tasks).toEqual([]);
    expect(search.body.bookmarks).toEqual([]);
  });

  it('validates the search term', async () => {
    expect((await client().get('/api/v1/search')).status).toBe(400);
    expect((await client().get('/api/v1/search?q=')).status).toBe(400);
    expect((await client().get('/api/v1/search?q=x&type=invalid')).status).toBe(
      400,
    );
  });
});
