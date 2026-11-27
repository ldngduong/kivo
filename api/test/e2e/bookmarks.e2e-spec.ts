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

interface BookmarkBody {
  id: string;
  url: string;
  title: string | null;
  description: string | null;
  previewStatus: string;
  previewError: string | null;
  collectionId: string | null;
  tags: string[];
  taskIds: string[];
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Bookmarks, previews (SSRF) and collections', () => {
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

  const waitForPreview = async (
    id: string,
    timeoutMs = 15_000,
  ): Promise<BookmarkBody> => {
    const deadline = Date.now() + timeoutMs;
    let current = (await client().get(`/api/v1/bookmarks/${id}`))
      .body as BookmarkBody;
    while (current.previewStatus === 'PENDING' && Date.now() < deadline) {
      await sleep(250);
      current = (await client().get(`/api/v1/bookmarks/${id}`))
        .body as BookmarkBody;
    }
    return current;
  };

  it.each([
    ['javascript:alert(1)', 'non-http protocol'],
    ['ftp://example.com/file', 'ftp is not fetched'],
    ['/relative/path', 'relative URL'],
    ['http://user:secret@example.com/', 'embedded credentials'],
    ['not a url at all', 'garbage'],
  ])('rejects %s (%s)', async (url) => {
    const response = await client().post('/api/v1/bookmarks').send({ url });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('BAD_REQUEST');
  });

  it('blocks previews of loopback and metadata addresses', async () => {
    const api = client();
    const loopback = await api
      .post('/api/v1/bookmarks')
      .send({ url: 'http://127.0.0.1:9/' });
    expect(loopback.status).toBe(201);

    const metadata = await api
      .post('/api/v1/bookmarks')
      .send({ url: 'http://169.254.169.254/latest/meta-data/' });
    expect(metadata.status).toBe(201);

    const loopbackResult = await waitForPreview(loopback.body.id);
    expect(loopbackResult.previewStatus).toBe('FAILED');
    expect(loopbackResult.previewError).toMatch(
      /private address|Refusing|not reachable from the server/i,
    );

    const metadataResult = await waitForPreview(metadata.body.id);
    expect(metadataResult.previewStatus).toBe('FAILED');
    expect(metadataResult.previewError).toMatch(
      /private address|Refusing|not reachable from the server/i,
    );
  });

  it('fails a preview for a domain that does not resolve', async () => {
    const api = client();
    const created = await api
      .post('/api/v1/bookmarks')
      .send({ url: 'http://this-domain-does-not-exist.invalid/' });
    expect(created.status).toBe(201);

    const result = await waitForPreview(created.body.id);
    expect(result.previewStatus).toBe('FAILED');
    expect(result.previewError).toMatch(/domain does not resolve/i);
  });

  it('treats user-supplied metadata as a manual override', async () => {
    const api = client();
    const created = await api.post('/api/v1/bookmarks').send({
      url: 'https://example.com/manual',
      title: 'My own title',
      description: 'My own description',
    });

    expect(created.status).toBe(201);
    expect(created.body.previewStatus).toBe('MANUAL');
    expect(created.body.title).toBe('My own title');

    // A refresh resets it to pending, and manual edits win again afterwards.
    const refreshed = await api.post(
      `/api/v1/bookmarks/${created.body.id}/refresh-preview`,
    );
    expect(refreshed.status).toBe(202);
    expect(refreshed.body.previewStatus).toBe('PENDING');

    const edited = await api
      .patch(`/api/v1/bookmarks/${created.body.id}`)
      .send({ title: 'Edited again' });
    expect(edited.body.previewStatus).toBe('MANUAL');
    expect(edited.body.title).toBe('Edited again');
  });

  it('normalises and deduplicates tags', async () => {
    const api = client();
    const created = await api.post('/api/v1/bookmarks').send({
      url: 'https://example.com/tags',
      title: 'Tagged',
      tags: ['  reference ', 'Reference', 'reference', 'vue'],
    });

    expect(created.body.tags).toEqual(['reference', 'vue']);

    const filtered = await api.get('/api/v1/bookmarks?tag=reference');
    expect(filtered.body.meta.total).toBe(1);

    const updated = await api
      .patch(`/api/v1/bookmarks/${created.body.id}`)
      .send({ tags: ['only-this'] });
    expect(updated.body.tags).toEqual(['only-this']);
  });

  it('changes the URL and re-runs the preview', async () => {
    const api = client();
    const created = await api.post('/api/v1/bookmarks').send({
      url: 'https://example.com/first',
      title: 'Manual',
    });
    expect(created.body.previewStatus).toBe('MANUAL');

    const moved = await api
      .patch(`/api/v1/bookmarks/${created.body.id}`)
      .send({ url: 'http://127.0.0.1:9/second' });

    expect(moved.body.url).toBe('http://127.0.0.1:9/second');
    expect(moved.body.previewStatus).toBe('PENDING');

    const failed = await waitForPreview(created.body.id);
    expect(failed.previewStatus).toBe('FAILED');
  });

  it('manages collections and keeps bookmarks when one is deleted', async () => {
    const api = client();
    const collection = await api
      .post('/api/v1/bookmark-collections')
      .send({ name: 'Reading list' });
    expect(collection.status).toBe(201);

    const duplicate = await api
      .post('/api/v1/bookmark-collections')
      .send({ name: 'Reading list' });
    expect(duplicate.status).toBe(409);

    const bookmark = await api.post('/api/v1/bookmarks').send({
      url: 'https://example.com/collected',
      title: 'Collected',
      collectionId: collection.body.id,
    });
    expect(bookmark.body.collectionId).toBe(collection.body.id);

    const inCollection = await api.get(
      `/api/v1/bookmarks?collectionId=${collection.body.id}`,
    );
    expect(inCollection.body.meta.total).toBe(1);

    const removed = await api.delete(
      `/api/v1/bookmark-collections/${collection.body.id}`,
    );
    expect(removed.status).toBe(204);

    const afterDelete = await api.get(`/api/v1/bookmarks/${bookmark.body.id}`);
    expect(afterDelete.status).toBe(200);
    expect(afterDelete.body.collectionId).toBeNull();
  });

  it('links bookmarks to tasks and exposes the ids on both sides', async () => {
    const api = client();
    const bookmark = await api.post('/api/v1/bookmarks').send({
      url: 'https://example.com/linked',
      title: 'Linked',
    });
    const task = await api.post('/api/v1/tasks').send({
      boardId: owner.boardId,
      columnId: owner.columns[0].id,
      title: 'Read it',
      bookmarkIds: [bookmark.body.id],
    });
    expect(task.status).toBe(201);
    expect(task.body.bookmarkIds).toEqual([bookmark.body.id]);

    const bookmarkDetail = await api.get(
      `/api/v1/bookmarks/${bookmark.body.id}`,
    );
    expect(bookmarkDetail.body.taskIds).toEqual([task.body.id]);

    const unknown = await api.post('/api/v1/tasks').send({
      boardId: owner.boardId,
      columnId: owner.columns[0].id,
      title: 'Bad link',
      bookmarkIds: ['00000000-0000-4000-8000-000000000000'],
    });
    expect(unknown.status).toBe(404);
  });

  it('scopes bookmarks to the authenticated workspace (IDOR)', async () => {
    const api = client();
    const bookmark = await api.post('/api/v1/bookmarks').send({
      url: 'https://example.com/private',
      title: 'Private',
    });

    const intruder = await createSyntheticUser(
      prisma,
      context.sessions,
      'intruder',
    );
    const intruderApi = apiClient(app, intruder.cookie);

    expect(
      (await intruderApi.get(`/api/v1/bookmarks/${bookmark.body.id}`)).status,
    ).toBe(404);
    expect(
      (
        await intruderApi
          .patch(`/api/v1/bookmarks/${bookmark.body.id}`)
          .send({ title: 'pwned' })
      ).status,
    ).toBe(404);
    expect(
      (await intruderApi.delete(`/api/v1/bookmarks/${bookmark.body.id}`))
        .status,
    ).toBe(404);
    expect(
      (
        await intruderApi.post(
          `/api/v1/bookmarks/${bookmark.body.id}/refresh-preview`,
        )
      ).status,
    ).toBe(404);

    const listed = await intruderApi.get('/api/v1/bookmarks');
    expect(listed.body.data.map((item: BookmarkBody) => item.id)).not.toContain(
      bookmark.body.id,
    );

    // The intruder cannot link the victim's bookmark to their own task either.
    const crossLink = await intruderApi.post('/api/v1/tasks').send({
      boardId: intruder.boardId,
      columnId: (
        await prisma.boardColumn.findFirstOrThrow({
          where: { boardId: intruder.boardId },
        })
      ).id,
      title: 'Steal',
      bookmarkIds: [bookmark.body.id],
    });
    expect(crossLink.status).toBe(404);
  });

  it('filters and paginates the bookmark list', async () => {
    const api = client();
    for (const [title, url] of [
      ['Alpha', 'https://example.com/alpha'],
      ['Beta', 'https://example.com/beta'],
      ['Gamma', 'https://example.com/gamma'],
    ] as const) {
      await api.post('/api/v1/bookmarks').send({ url, title });
    }

    const page = await api.get('/api/v1/bookmarks?page=1&limit=2');
    expect(page.body.data).toHaveLength(2);
    expect(page.body.meta).toMatchObject({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });

    const search = await api.get('/api/v1/bookmarks?search=beta');
    expect(search.body.meta.total).toBe(1);
    expect(search.body.data[0].title).toBe('Beta');

    const manual = await api.get('/api/v1/bookmarks?previewStatus=MANUAL');
    expect(manual.body.meta.total).toBe(3);
  });
});
