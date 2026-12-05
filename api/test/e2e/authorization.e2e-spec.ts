import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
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
  TEST_OWNER,
  type OwnerFixture,
  type SyntheticUserFixture,
} from '../utils/fixtures.js';

const MISSING_ID = '00000000-0000-4000-8000-000000000000';
const FRONTEND_URL = 'http://localhost:5179';

interface OwnerResources {
  taskId: string;
  checklistItemId: string;
  labelId: string;
  bookmarkId: string;
  collectionId: string;
  reminderId: string;
  channelId: string;
}

/**
 * Authorization matrix:
 *  - anonymous requests are rejected by the global session guard (fail-closed);
 *  - a valid session from a *different* workspace cannot read or mutate anything
 *    owned by the real owner (404, never 403 that would confirm existence);
 *  - public endpoints stay reachable without a session.
 */
describe('Authorization: session guard and workspace scoping', () => {
  let context: TestApplication;
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let owner: OwnerFixture;
  let resources: OwnerResources;
  let intruder: SyntheticUserFixture;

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
    resources = await createOwnerResources(owner);
    intruder = await createSyntheticUser(prisma, context.sessions, 'intruder');
  });

  const ownerApi = () => apiClient(app, owner.cookie);
  const intruderApi = () => apiClient(app, intruder.cookie);
  const anonymous = () => request(app.getHttpServer());

  async function createOwnerResources(
    fixture: OwnerFixture,
  ): Promise<OwnerResources> {
    const api = apiClient(app, fixture.cookie);

    const task = await api.post('/api/v1/tasks').send({
      boardId: fixture.boardId,
      columnId: fixture.columns[0].id,
      title: 'Owner secret task',
    });
    expect(task.status).toBe(201);

    const checklist = await api
      .post(`/api/v1/tasks/${task.body.id}/checklist`)
      .send({ text: 'Owner secret checklist item' });
    expect(checklist.status).toBe(201);

    const label = await api
      .post('/api/v1/labels')
      .send({ name: `Owner label ${Date.now()}`, color: '#4f46e5' });
    expect(label.status).toBe(201);

    const collection = await api
      .post('/api/v1/bookmark-collections')
      .send({ name: 'Owner private collection' });
    expect(collection.status).toBe(201);

    const bookmark = await api.post('/api/v1/bookmarks').send({
      url: 'https://example.com/owner-secret',
      title: 'Owner secret bookmark',
    });
    expect(bookmark.status).toBe(201);

    const reminder = await api.post('/api/v1/reminders').send({
      title: 'Owner secret reminder',
      scheduledAtLocal: futureLocalTime(),
      timezone: 'UTC',
      targetType: 'STANDALONE',
    });
    expect(reminder.status).toBe(201);

    const channel = await api
      .post('/api/v1/notification-channels')
      .send({ type: 'EMAIL' });
    expect(channel.status).toBe(201);

    return {
      taskId: task.body.id,
      checklistItemId: checklist.body.id,
      labelId: label.body.id,
      bookmarkId: bookmark.body.id,
      collectionId: collection.body.id,
      reminderId: reminder.body.id,
      channelId: channel.body.id,
    };
  }

  it('rejects every private endpoint without a session', async () => {
    type Verb = 'get' | 'post' | 'patch' | 'put' | 'delete';
    const cases: Array<[method: Verb, path: string, body?: unknown]> = [
      ['get', '/api/v1/workspaces/current'],
      ['get', '/api/v1/boards'],
      ['post', '/api/v1/boards', { name: 'x' }],
      ['patch', `/api/v1/boards/${MISSING_ID}`, { name: 'x' }],
      ['delete', `/api/v1/boards/${MISSING_ID}`],
      ['post', `/api/v1/boards/${MISSING_ID}/columns`, { name: 'x' }],
      [
        'post',
        '/api/v1/columns/reorder',
        { boardId: MISSING_ID, columnIds: [] },
      ],
      ['patch', `/api/v1/columns/${MISSING_ID}`, { name: 'x' }],
      ['delete', `/api/v1/columns/${MISSING_ID}`],
      ['get', '/api/v1/tasks'],
      [
        'post',
        '/api/v1/tasks',
        { boardId: MISSING_ID, columnId: MISSING_ID, title: 'x' },
      ],
      ['get', `/api/v1/tasks/${MISSING_ID}`],
      ['patch', `/api/v1/tasks/${MISSING_ID}`, { title: 'x' }],
      ['delete', `/api/v1/tasks/${MISSING_ID}`],
      [
        'post',
        `/api/v1/tasks/${MISSING_ID}/move`,
        { columnId: MISSING_ID, index: 0 },
      ],
      ['post', `/api/v1/tasks/${MISSING_ID}/checklist`, { text: 'x' }],
      ['patch', `/api/v1/checklist-items/${MISSING_ID}`, { text: 'x' }],
      ['delete', `/api/v1/checklist-items/${MISSING_ID}`],
      ['get', '/api/v1/labels'],
      ['post', '/api/v1/labels', { name: 'x', color: '#000000' }],
      ['patch', `/api/v1/labels/${MISSING_ID}`, { name: 'x' }],
      ['delete', `/api/v1/labels/${MISSING_ID}`],
      ['get', '/api/v1/bookmarks'],
      ['post', '/api/v1/bookmarks', { url: 'https://example.com' }],
      ['get', `/api/v1/bookmarks/${MISSING_ID}`],
      ['patch', `/api/v1/bookmarks/${MISSING_ID}`, { title: 'x' }],
      ['delete', `/api/v1/bookmarks/${MISSING_ID}`],
      ['post', `/api/v1/bookmarks/${MISSING_ID}/refresh-preview`],
      ['get', '/api/v1/bookmark-collections'],
      ['post', '/api/v1/bookmark-collections', { name: 'x' }],
      ['patch', `/api/v1/bookmark-collections/${MISSING_ID}`, { name: 'x' }],
      ['delete', `/api/v1/bookmark-collections/${MISSING_ID}`],
      ['get', '/api/v1/reminders'],
      [
        'post',
        '/api/v1/reminders',
        {
          title: 'x',
          scheduledAtLocal: '2030-01-01T09:00',
          timezone: 'UTC',
          targetType: 'STANDALONE',
        },
      ],
      ['patch', `/api/v1/reminders/${MISSING_ID}`, { title: 'x' }],
      ['delete', `/api/v1/reminders/${MISSING_ID}`],
      ['get', `/api/v1/reminders/${MISSING_ID}/deliveries`],
      ['get', '/api/v1/notification-channels'],
      ['post', '/api/v1/notification-channels', { type: 'EMAIL' }],
      [
        'patch',
        `/api/v1/notification-channels/${MISSING_ID}`,
        { enabled: false },
      ],
      ['delete', `/api/v1/notification-channels/${MISSING_ID}`],
      ['post', `/api/v1/notification-channels/${MISSING_ID}/test`],
      ['post', `/api/v1/notification-channels/${MISSING_ID}/verification`],
      [
        'post',
        `/api/v1/notification-channels/${MISSING_ID}/verify`,
        { code: '123456' },
      ],
      ['get', '/api/v1/settings/providers'],
      [
        'put',
        '/api/v1/settings/providers',
        { email: { apiKey: 're_12345678' } },
      ],
      ['delete', '/api/v1/settings/providers/email'],
      ['post', '/api/v1/settings/providers/email/test'],
      ['post', '/api/v1/settings/providers/firecrawl/test', {}],
      ['get', '/api/v1/storage/file/uploads/user-1/sample.png'],
      ['delete', '/api/v1/storage/file?key=uploads/user-1/sample.png'],
      ['get', '/api/v1/workspaces'],
      ['get', '/api/v1/search?q=secret'],
    ];

    const client = request(app.getHttpServer());
    const senders: Record<Verb, (path: string) => request.Test> = {
      get: (path) => client.get(path),
      post: (path) => client.post(path),
      patch: (path) => client.patch(path),
      put: (path) => client.put(path),
      delete: (path) => client.delete(path),
    };

    for (const [method, path, body] of cases) {
      const call = senders[method](path);
      if (body !== undefined) {
        call.send(body as object);
      }
      const response = await call;
      expect(response.status, `${method.toUpperCase()} ${path}`).toBe(401);
      expect(response.body.code, `${method.toUpperCase()} ${path}`).toBe(
        'UNAUTHENTICATED',
      );
    }

    expect(cases.length).toBeGreaterThanOrEqual(48);
    expect(owner.userId).toBeTruthy();
  });

  it('keeps public endpoints reachable and never leaks owner data', async () => {
    expect((await anonymous().get('/api/v1/health/live')).status).toBe(200);
    expect((await anonymous().get('/api/v1/health/ready')).status).toBe(200);

    const status = await anonymous().get('/api/v1/auth/setup-status');
    expect(status.status).toBe(200);
    expect(status.body).toEqual({
      installed: true,
      requiresInstallToken: false,
    });

    const secondInstall = await anonymous().post('/api/v1/auth/setup').send({
      email: 'intruder@example.com',
      password: 'another-password-123',
      displayName: 'Intruder',
    });
    expect(secondInstall.status).toBe(409);
    expect(secondInstall.body.code).toBe('INSTALL_COMPLETED');

    const badLogin = await anonymous()
      .post('/api/v1/auth/login')
      .send({ email: TEST_OWNER.email, password: 'wrong-password-123' });
    // Public route: rejected for credentials, not for a missing session.
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.code).toBe('INVALID_CREDENTIALS');

    const noRefreshCookie = await anonymous().post('/api/v1/auth/refresh');
    expect(noRefreshCookie.status).toBe(401);
    expect(noRefreshCookie.body.code).toBe('UNAUTHENTICATED');

    expect((await anonymous().post('/api/v1/auth/logout')).status).toBe(204);
  });

  it('hides the owner data from a session of another workspace', async () => {
    const intruderApiClient = intruderApi();

    // Lists contain only the intruder's own rows.
    const boards = await intruderApiClient.get('/api/v1/boards');
    expect(boards.status).toBe(200);
    expect(boards.body.map((board: { id: string }) => board.id)).not.toContain(
      owner.boardId,
    );
    expect(boards.body[0].id).toBe(intruder.boardId);

    const tasks = await intruderApiClient.get('/api/v1/tasks');
    expect(
      tasks.body.data.map((task: { id: string }) => task.id),
    ).not.toContain(resources.taskId);
    expect(tasks.body.data[0].id).toBe(intruder.taskId);

    const bookmarks = await intruderApiClient.get('/api/v1/bookmarks');
    expect(
      bookmarks.body.data.map((bookmark: { id: string }) => bookmark.id),
    ).not.toContain(resources.bookmarkId);
    expect(bookmarks.body.data[0].id).toBe(intruder.bookmarkId);

    const reminders = await intruderApiClient.get('/api/v1/reminders');
    expect(reminders.body.meta.total).toBe(0);

    const channels = await intruderApiClient.get(
      '/api/v1/notification-channels',
    );
    expect(channels.body).toEqual([]);

    const search = await intruderApiClient.get(
      '/api/v1/search?q=Owner%20secret',
    );
    expect(search.status).toBe(200);
    expect(search.body.bookmarks).toEqual([]);
    expect(search.body.tasks).toEqual([]);
  });

  it('answers 404 (not 403) for every resource owned by another workspace', async () => {
    const api = intruderApi();

    const attempts: Array<[label: string, call: Promise<{ status: number }>]> =
      [
        [
          'read board',
          api.patch(`/api/v1/boards/${owner.boardId}`).send({ name: 'x' }),
        ],
        ['delete board', api.delete(`/api/v1/boards/${owner.boardId}`)],
        [
          'add column',
          api
            .post(`/api/v1/boards/${owner.boardId}/columns`)
            .send({ name: 'x' }),
        ],
        [
          'reorder columns',
          api
            .post('/api/v1/columns/reorder')
            .send({ boardId: owner.boardId, columnIds: [owner.columns[0].id] }),
        ],
        [
          'update column',
          api
            .patch(`/api/v1/columns/${owner.columns[0].id}`)
            .send({ name: 'x' }),
        ],
        ['delete column', api.delete(`/api/v1/columns/${owner.columns[0].id}`)],
        ['read task', api.get(`/api/v1/tasks/${resources.taskId}`)],
        [
          'update task',
          api
            .patch(`/api/v1/tasks/${resources.taskId}`)
            .send({ title: 'pwned' }),
        ],
        ['delete task', api.delete(`/api/v1/tasks/${resources.taskId}`)],
        [
          'move task',
          api
            .post(`/api/v1/tasks/${resources.taskId}/move`)
            .send({ columnId: intruder.boardId, index: 0 }),
        ],
        [
          'add checklist item',
          api
            .post(`/api/v1/tasks/${resources.taskId}/checklist`)
            .send({ text: 'pwned' }),
        ],
        [
          'update checklist item',
          api
            .patch(`/api/v1/checklist-items/${resources.checklistItemId}`)
            .send({ text: 'pwned' }),
        ],
        [
          'delete checklist item',
          api.delete(`/api/v1/checklist-items/${resources.checklistItemId}`),
        ],
        [
          'update label',
          api
            .patch(`/api/v1/labels/${resources.labelId}`)
            .send({ name: 'pwned' }),
        ],
        ['delete label', api.delete(`/api/v1/labels/${resources.labelId}`)],
        ['read bookmark', api.get(`/api/v1/bookmarks/${resources.bookmarkId}`)],
        [
          'update bookmark',
          api
            .patch(`/api/v1/bookmarks/${resources.bookmarkId}`)
            .send({ title: 'pwned' }),
        ],
        [
          'delete bookmark',
          api.delete(`/api/v1/bookmarks/${resources.bookmarkId}`),
        ],
        [
          'refresh preview',
          api.post(`/api/v1/bookmarks/${resources.bookmarkId}/refresh-preview`),
        ],
        [
          'update collection',
          api
            .patch(`/api/v1/bookmark-collections/${resources.collectionId}`)
            .send({ name: 'pwned' }),
        ],
        [
          'delete collection',
          api.delete(`/api/v1/bookmark-collections/${resources.collectionId}`),
        ],
        [
          'update reminder',
          api
            .patch(`/api/v1/reminders/${resources.reminderId}`)
            .send({ title: 'x' }),
        ],
        [
          'cancel reminder',
          api.delete(`/api/v1/reminders/${resources.reminderId}`),
        ],
        [
          'read deliveries',
          api.get(`/api/v1/reminders/${resources.reminderId}/deliveries`),
        ],
        [
          'update channel',
          api
            .patch(`/api/v1/notification-channels/${resources.channelId}`)
            .send({ enabled: false }),
        ],
        [
          'delete channel',
          api.delete(`/api/v1/notification-channels/${resources.channelId}`),
        ],
        [
          'test channel',
          api.post(`/api/v1/notification-channels/${resources.channelId}/test`),
        ],
        [
          'resend verification',
          api.post(
            `/api/v1/notification-channels/${resources.channelId}/verification`,
          ),
        ],
        [
          'verify channel',
          api
            .post(`/api/v1/notification-channels/${resources.channelId}/verify`)
            .send({ code: '123456' }),
        ],
      ];

    for (const [label, call] of attempts) {
      const response = await call;
      expect(response.status, label).toBe(404);
    }

    // The owner's data is untouched and the intruder's own workspace still works.
    const ownerApiClient = ownerApi();
    expect((await ownerApiClient.get('/api/v1/tasks')).body.meta.total).toBe(1);
    expect(
      (await ownerApiClient.get('/api/v1/bookmarks')).body.meta.total,
    ).toBe(1);
    expect(
      (await ownerApiClient.get('/api/v1/reminders')).body.meta.total,
    ).toBe(1);
    expect((await intruderApi().get('/api/v1/boards')).body[0].id).toBe(
      intruder.boardId,
    );
  });

  it('does not accept a forged or revoked session cookie', async () => {
    const forged = await anonymous()
      .get('/api/v1/boards')
      .set('Cookie', 'myworkspace.sid=forged-token-value');
    expect(forged.status).toBe(401);

    const revoked = await anonymous()
      .get('/api/v1/boards')
      .set(
        'Cookie',
        `myworkspace.sid=${owner.cookie.replace('myworkspace.sid=', '')}`,
      );
    expect(revoked.status).toBe(200);

    const logout = await ownerApi().post('/api/v1/auth/logout');
    expect(logout.status).toBe(204);

    const afterLogout = await anonymous()
      .get('/api/v1/boards')
      .set('Cookie', owner.cookie);
    expect(afterLogout.status).toBe(401);
  });

  it('rejects cross-origin state-changing requests (CSRF) even with a session', async () => {
    const response = await anonymous()
      .patch('/api/v1/auth/me')
      .set('Cookie', owner.cookie)
      .set('Origin', 'https://evil.example')
      .send({ displayName: 'Hijacked' });

    expect(response.status).toBe(403);

    const trustedOrigin = await anonymous()
      .patch('/api/v1/auth/me')
      .set('Cookie', owner.cookie)
      .set('Origin', FRONTEND_URL)
      .send({ displayName: 'Allowed' });
    expect(trustedOrigin.status).toBe(200);
  });

  it('rejects unknown X-Workspace-Id headers with 404 instead of falling back', async () => {
    const res = await anonymous()
      .post('/api/v1/bookmarks')
      .set('Cookie', owner.cookie)
      .set('X-Workspace-Id', MISSING_ID)
      .send({ url: 'https://example.com/stale-tab' });

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('WORKSPACE_NOT_FOUND');
  });

  it('prevents attaching a bookmark to another workspace collection (IDOR)', async () => {
    const col = await intruderApi()
      .post('/api/v1/bookmark-collections')
      .send({ name: 'Intruder collection' });
    expect(col.status).toBe(201);

    const crossAssign = await ownerApi().post('/api/v1/bookmarks').send({
      url: 'https://example.com/cross-workspace',
      collectionId: col.body.id,
    });
    expect(crossAssign.status).toBe(404);
  });

  it('prevents reading or deleting storage files outside the owner prefix', async () => {
    const readOther = await intruderApi().get(
      `/api/v1/storage/file/uploads/${owner.userId}/secret.png`,
    );
    expect(readOther.status).toBe(404);

    const deleteOther = await intruderApi().delete(
      `/api/v1/storage/file?key=uploads/${owner.userId}/secret.png`,
    );
    expect(deleteOther.status).toBe(404);
  });
});

function futureLocalTime(): string {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return date.toISOString().slice(0, 16);
}
