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
  provisionOwner,
  type OwnerFixture,
} from '../utils/fixtures.js';

describe('Kivo Roadmap Upgrades (Phase 1–3)', () => {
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

  it('lists workspace bookmark tags and filters by read/favorite', async () => {
    const created = await client()
      .post('/api/v1/bookmarks')
      .send({
        url: 'https://example.com/guide',
        title: 'Kivo Guide',
        tags: ['dev', 'guide'],
      });
    expect(created.status).toBe(201);
    const id = created.body.id as string;

    const tags = await client().get('/api/v1/tags');
    expect(tags.status).toBe(200);
    expect(tags.body).toHaveLength(2);

    const starred = await client()
      .patch(`/api/v1/bookmarks/${id}`)
      .send({ isFavorite: true, isRead: true });
    expect(starred.status).toBe(200);
    expect(starred.body.isFavorite).toBe(true);
    expect(starred.body.isRead).toBe(true);

    const favOnly = await client().get('/api/v1/bookmarks?isFavorite=true');
    expect(favOnly.status).toBe(200);
    expect(favOnly.body.data).toHaveLength(1);

    const unreadOnly = await client().get('/api/v1/bookmarks?isRead=false');
    expect(unreadOnly.status).toBe(200);
    expect(unreadOnly.body.data).toHaveLength(0);
  });

  it('spawns the next recurring task instance when completed', async () => {
    const due = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const created = await client().post('/api/v1/tasks').send({
      boardId: owner.boardId,
      columnId: owner.columns[0].id,
      title: 'Weekly Review',
      dueAt: due,
      recurrenceRule: 'FREQ=WEEKLY',
    });
    expect(created.status).toBe(201);
    const taskId = created.body.id as string;

    await client()
      .post(`/api/v1/tasks/${taskId}/checklist`)
      .send({ text: 'Check metrics' });

    const done = await client()
      .patch(`/api/v1/tasks/${taskId}`)
      .send({ isCompleted: true });
    expect(done.status).toBe(200);
    expect(done.body.isCompleted).toBe(true);
    expect(done.body.recurrenceRule).toBeNull();

    const list = await client().get(`/api/v1/tasks?boardId=${owner.boardId}`);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(2);
    const nextTask = list.body.data.find(
      (t: { id: string }) => t.id !== taskId,
    );
    expect(nextTask).toBeDefined();
    expect(nextTask.title).toBe('Weekly Review');
    expect(nextTask.isCompleted).toBe(false);
    expect(nextTask.recurrenceRule).toContain('FREQ=WEEKLY');
    expect(nextTask.checklist).toHaveLength(1);
    expect(nextTask.checklist[0].completed).toBe(false);
  });

  it('supports Markdown notes CRUD, conflict detection, and Inbox conversion', async () => {
    const noteRes = await client()
      .post('/api/v1/notes')
      .send({
        title: 'Sprint Plan',
        content: 'Focus on **reliability** and search.',
        tags: ['planning'],
      });
    expect(noteRes.status).toBe(201);
    const noteId = noteRes.body.id as string;

    // Stale expectedUpdatedAt must reject with 409 Conflict
    const conflictRes = await client().patch(`/api/v1/notes/${noteId}`).send({
      title: 'Stale write',
      expectedUpdatedAt: '2020-01-01T00:00:00.000Z',
    });
    expect(conflictRes.status).toBe(409);

    const searchNotes = await client().get(
      '/api/v1/search?q=reliability&type=notes',
    );
    expect(searchNotes.status).toBe(200);
    expect(searchNotes.body.notes).toHaveLength(1);

    // Quick-Capture Inbox -> Convert to Task
    const inboxRes = await client().post('/api/v1/inbox').send({
      content: 'Draft release changelog https://example.com/changelog',
    });
    expect(inboxRes.status).toBe(201);
    const converted = await client()
      .post(`/api/v1/inbox/${inboxRes.body.id}/convert`)
      .send({ target: 'TASK' });
    expect(converted.status).toBe(200);
    expect(converted.body.convertedType).toBe('TASK');
    expect(converted.body.convertedId).toBeTruthy();
  });

  it('serves cross-workspace agenda and private .ics calendar feed lifecycle', async () => {
    const todayDue = new Date(Date.now() + 3_600_000).toISOString();
    await client().post('/api/v1/tasks').send({
      boardId: owner.boardId,
      columnId: owner.columns[0].id,
      title: 'Today priority task',
      dueAt: todayDue,
    });

    const agenda = await client().get('/api/v1/agenda');
    expect(agenda.status).toBe(200);
    expect(agenda.body.workspaces.length).toBeGreaterThanOrEqual(1);
    expect(
      agenda.body.todayTasks.length + agenda.body.upcomingTasks.length,
    ).toBeGreaterThanOrEqual(1);

    // Generate .ics feed token and fetch unauthenticated
    const gen = await client().post('/api/v1/calendar/feed-token');
    expect(gen.status).toBe(200);
    expect(gen.body.feedPath).toMatch(/^\/api\/v1\/calendar\/.+\.ics$/);

    const feed = await request(app.getHttpServer()).get(gen.body.feedPath);
    expect(feed.status).toBe(200);
    expect(feed.headers['content-type']).toContain('text/calendar');
    expect(feed.text).toContain('BEGIN:VCALENDAR');
    expect(feed.text).toContain('Today priority task');

    // Revoke token -> 404
    const revoked = await client().delete('/api/v1/calendar/feed-token');
    expect(revoked.status).toBe(204);

    const afterRevoke = await request(app.getHttpServer()).get(
      gen.body.feedPath,
    );
    expect(afterRevoke.status).toBe(404);
  });

  it('snoozes a pending reminder via preset', async () => {
    const future = new Date(Date.now() + 2 * 3_600_000);
    const localIso = future.toISOString().slice(0, 16);
    const rem = await client().post('/api/v1/reminders').send({
      title: 'Follow up invoice',
      targetType: 'STANDALONE',
      scheduledAtLocal: localIso,
      timezone: 'UTC',
      recurrenceRule: 'FREQ=MONTHLY',
    });
    expect(rem.status).toBe(201);
    expect(rem.body.recurrenceRule).toContain('FREQ=MONTHLY');

    const snoozed = await client()
      .post(`/api/v1/reminders/${rem.body.id}/snooze`)
      .send({ preset: '1h' });
    expect(snoozed.status).toBe(200);
    expect(snoozed.body.status).toBe('PENDING');
  });

  it('authenticates Personal Access Tokens with scopes and deduplicates bookmark capture', async () => {
    const createdPat = await client()
      .post('/api/v1/auth/tokens')
      .send({
        name: 'Clipper Test',
        scopes: ['capture', 'read'],
      });
    expect(createdPat.status).toBe(201);
    const rawToken = createdPat.body.token as string;
    expect(rawToken.startsWith('kivo_')).toBe(true);

    // Capture bookmark with Bearer PAT
    const first = await request(app.getHttpServer())
      .post('/api/v1/capture/bookmark')
      .set('Authorization', `Bearer ${rawToken}`)
      .send({
        url: 'https://example.com/clip-me',
        title: 'Clipped Article',
        tags: ['clipper'],
      });
    expect(first.status).toBe(200);
    expect(first.body.deduplicated).toBe(false);

    // Second capture of same URL deduplicates & merges tags
    const second = await request(app.getHttpServer())
      .post('/api/v1/capture/bookmark')
      .set('Authorization', `Bearer ${rawToken}`)
      .send({
        url: 'https://example.com/clip-me',
        tags: ['reading'],
      });
    expect(second.status).toBe(200);
    expect(second.body.deduplicated).toBe(true);
    expect(second.body.bookmark.tags).toEqual(
      expect.arrayContaining(['clipper', 'reading']),
    );

    // Cross-origin stateless PAT capture (bookmarklet / browser extension) succeeds with CORS header
    const crossOriginCapture = await request(app.getHttpServer())
      .post('/api/v1/capture/bookmark')
      .set('Origin', 'https://news.ycombinator.com')
      .set('Authorization', `Bearer ${rawToken}`)
      .send({
        url: 'https://example.com/clip-cross-origin',
        title: 'Cross Origin Clip',
      });
    expect(crossOriginCapture.status).toBe(200);
    expect(crossOriginCapture.headers['access-control-allow-origin']).toBe(
      'https://news.ycombinator.com',
    );
    expect(
      crossOriginCapture.headers['access-control-allow-credentials'],
    ).toBeUndefined();

    // PAT cannot access account token management or exports (even with uppercase path)
    const forbiddenTokens = await request(app.getHttpServer())
      .get('/api/v1/Auth/Tokens')
      .set('Authorization', `Bearer ${rawToken}`);
    expect(forbiddenTokens.status).toBe(403);

    const forbiddenExport = await request(app.getHttpServer())
      .get('/api/v1/export')
      .set('Authorization', `Bearer ${rawToken}`);
    expect(forbiddenExport.status).toBe(403);

    // PAT without write scope cannot create tasks (403)
    const forbiddenWrite = await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${rawToken}`)
      .send({
        boardId: owner.boardId,
        columnId: owner.columns[0].id,
        title: 'Blocked',
      });
    expect(forbiddenWrite.status).toBe(403);
  });

  it('lists active sessions, exports JSON/ZIP, imports bookmarks, and stores BYOK AI config safely', async () => {
    const sessions = await client().get('/api/v1/auth/sessions');
    expect(sessions.status).toBe(200);
    expect(sessions.body.length).toBeGreaterThanOrEqual(1);
    expect(sessions.body.some((s: { isCurrent: boolean }) => s.isCurrent)).toBe(
      true,
    );

    // Import Chrome Netscape HTML bookmarks
    const html = `
      <!DOCTYPE NETSCAPE-Bookmark-file-1>
      <DL><p>
        <DT><H3>Engineering</H3>
        <DL><p>
          <DT><A HREF="https://nestjs.com" TAGS="backend,ts">NestJS Docs</A>
          <DT><A HREF="https://vuejs.org">Vue Docs</A>
        </DL><p>
      </DL><p>
    `;
    const imp = await client().post('/api/v1/import/bookmarks').send({
      format: 'html',
      content: html,
    });
    expect(imp.status).toBe(200);
    expect(imp.body.imported).toBe(2);
    expect(imp.body.collectionsCreated).toBe(1);

    // Export JSON (must never leak passwordHash)
    const expJson = await client().get('/api/v1/export?format=json');
    expect(expJson.status).toBe(200);
    expect(expJson.text).not.toContain('passwordHash');
    expect(expJson.text).toContain('NestJS Docs');

    // Export Markdown ZIP
    const expZip = await client().get('/api/v1/export?format=markdown-zip');
    expect(expZip.status).toBe(200);
    expect(expZip.headers['content-type']).toContain('application/zip');

    // Configure BYOK AI provider (key never returned in plaintext)
    const aiUpdate = await client()
      .put('/api/v1/settings/providers')
      .send({
        ai: {
          provider: 'openai',
          apiKey: 'sk-test-super-secret-key-9999',
          model: 'gpt-4o-mini',
          enabled: true,
        },
      });
    expect(aiUpdate.status).toBe(200);
    expect(aiUpdate.body.ai.enabled).toBe(true);
    expect(aiUpdate.body.ai.hint).toBe('••••9999');
    expect(JSON.stringify(aiUpdate.body)).not.toContain('sk-test-super-secret');

    const aiClear = await client().delete('/api/v1/settings/providers/ai');
    expect(aiClear.status).toBe(200);
    expect(aiClear.body.ai.configured).toBe(false);
  });
});
