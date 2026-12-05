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

interface TaskBody {
  id: string;
  boardId: string;
  columnId: string;
  title: string;
  position: number;
  priority: string;
  dueAt: string | null;
  completedAt: string | null;
  isCompleted: boolean;
  labels: Array<{ id: string; name: string }>;
  checklist: Array<{
    id: string;
    text: string;
    completed: boolean;
    position: number;
  }>;
  bookmarkIds: string[];
}

describe('Tasks, columns, checklists and labels', () => {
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

  const createTask = async (
    title: string,
    columnId = owner.columns[0].id,
  ): Promise<TaskBody> => {
    const response = await client()
      .post('/api/v1/tasks')
      .send({ boardId: owner.boardId, columnId, title });
    expect(response.status).toBe(201);
    return response.body as TaskBody;
  };

  const listTasks = async (query = ''): Promise<TaskBody[]> => {
    const response = await client().get(`/api/v1/tasks${query}`);
    expect(response.status).toBe(200);
    return response.body.data as TaskBody[];
  };

  it('creates tasks at the end of a column', async () => {
    const first = await createTask('First');
    const second = await createTask('Second');

    expect(first.position).toBe(0);
    expect(second.position).toBe(1);

    const tasks = await listTasks(`?boardId=${owner.boardId}`);
    expect(tasks.map((task) => task.title)).toEqual(['First', 'Second']);
  });

  it('moves a task within its column and keeps positions dense', async () => {
    const a = await createTask('A');
    const b = await createTask('B');
    const c = await createTask('C');

    const moved = await client()
      .post(`/api/v1/tasks/${c.id}/move`)
      .send({ columnId: owner.columns[0].id, index: 0 });

    expect(moved.status).toBe(200);
    expect(moved.body).toMatchObject({ id: c.id, position: 0 });

    const tasks = await listTasks(`?columnId=${owner.columns[0].id}`);
    expect(tasks.map((task) => task.title)).toEqual(['C', 'A', 'B']);
    expect(tasks.map((task) => task.position)).toEqual([0, 1, 2]);
    expect([a.id, b.id]).toContain(tasks[2].id);
  });

  it('moves a task across columns and reindexes the source column', async () => {
    const a = await createTask('A');
    await createTask('B');
    const c = await createTask('C', owner.columns[1].id);

    const moved = await client()
      .post(`/api/v1/tasks/${a.id}/move`)
      .send({ columnId: owner.columns[1].id, index: 0 });

    expect(moved.status).toBe(200);
    expect(moved.body).toMatchObject({
      columnId: owner.columns[1].id,
      position: 0,
    });

    const target = await listTasks(`?columnId=${owner.columns[1].id}`);
    expect(target.map((task) => task.title)).toEqual(['A', 'C']);
    expect(target.map((task) => task.position)).toEqual([0, 1]);

    const source = await listTasks(`?columnId=${owner.columns[0].id}`);
    expect(source.map((task) => task.title)).toEqual(['B']);
    expect(source[0].position).toBe(0);
    expect(c.id).toBe(target[1].id);
  });

  it('completes and reopens a task, and filters by status', async () => {
    const task = await createTask('Finish me');

    const completed = await client()
      .patch(`/api/v1/tasks/${task.id}`)
      .send({ isCompleted: true });

    expect(completed.status).toBe(200);
    expect(completed.body.isCompleted).toBe(true);
    expect(completed.body.completedAt).toEqual(expect.any(String));

    expect(await listTasks('?status=open')).toHaveLength(0);
    expect(await listTasks('?status=completed')).toHaveLength(1);
    expect(await listTasks('?status=all')).toHaveLength(1);

    const reopened = await client()
      .patch(`/api/v1/tasks/${task.id}`)
      .send({ isCompleted: false });
    expect(reopened.body.completedAt).toBeNull();
  });

  it('updates text fields and clears the due date', async () => {
    const task = await createTask('Draft');

    const updated = await client().patch(`/api/v1/tasks/${task.id}`).send({
      title: 'Draft v2',
      description: 'Longer description',
      priority: 'HIGH',
      dueAt: '2027-01-05T09:00:00.000Z',
    });

    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      title: 'Draft v2',
      description: 'Longer description',
      priority: 'HIGH',
      dueAt: '2027-01-05T09:00:00.000Z',
    });

    const cleared = await client()
      .patch(`/api/v1/tasks/${task.id}`)
      .send({ dueAt: null });
    expect(cleared.body.dueAt).toBeNull();
  });

  it('rejects invalid payloads with field details', async () => {
    const invalidUuid = await client()
      .post('/api/v1/tasks')
      .send({ boardId: 'nope', columnId: owner.columns[0].id, title: 'x' });
    expect(invalidUuid.status).toBe(400);
    expect(invalidUuid.body.code).toBe('VALIDATION_FAILED');

    const unknownProperty = await client().post('/api/v1/tasks').send({
      boardId: owner.boardId,
      columnId: owner.columns[0].id,
      title: 'x',
      injected: true,
    });
    expect(unknownProperty.status).toBe(400);
    expect(unknownProperty.body.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'injected' })]),
    );

    const wrongColumn = await client().post('/api/v1/tasks').send({
      boardId: owner.boardId,
      columnId: '00000000-0000-4000-8000-000000000000',
      title: 'x',
    });
    expect(wrongColumn.status).toBe(400);
  });

  it('manages checklist items with explicit ordering', async () => {
    const task = await createTask('Checklist');
    const api = client();

    const first = await api
      .post(`/api/v1/tasks/${task.id}/checklist`)
      .send({ text: 'First step' });
    const second = await api
      .post(`/api/v1/tasks/${task.id}/checklist`)
      .send({ text: 'Second step' });
    expect([first.status, second.status]).toEqual([201, 201]);

    const inserted = await api
      .post(`/api/v1/tasks/${task.id}/checklist`)
      .send({ text: 'Zeroth step', position: 0 });
    expect(inserted.body.position).toBe(0);

    const toggled = await api
      .patch(`/api/v1/checklist-items/${first.body.id}`)
      .send({ completed: true });
    expect(toggled.body.completed).toBe(true);

    const detail = await api.get(`/api/v1/tasks/${task.id}`);
    expect(
      detail.body.checklist.map((item: { text: string; position: number }) => [
        item.text,
        item.position,
      ]),
    ).toEqual([
      ['Zeroth step', 0],
      ['First step', 1],
      ['Second step', 2],
    ]);

    const reordered = await api
      .patch(`/api/v1/checklist-items/${second.body.id}`)
      .send({ position: 0 });
    expect(reordered.status).toBe(200);
    const afterReorder = await api.get(`/api/v1/tasks/${task.id}`);
    expect(afterReorder.body.checklist[0].text).toBe('Second step');

    const removed = await api.delete(
      `/api/v1/checklist-items/${second.body.id}`,
    );
    expect(removed.status).toBe(204);
    const afterDelete = await api.get(`/api/v1/tasks/${task.id}`);
    expect(afterDelete.body.checklist).toHaveLength(2);
    expect(
      afterDelete.body.checklist.map(
        (item: { position: number }) => item.position,
      ),
    ).toEqual([0, 1]);
  });

  it('manages labels and prevents duplicate names', async () => {
    const api = client();
    const created = await api
      .post('/api/v1/labels')
      .send({ name: 'Deep work', color: '#4f46e5' });
    expect(created.status).toBe(201);

    const duplicate = await api
      .post('/api/v1/labels')
      .send({ name: 'Deep work', color: '#111111' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe('DUPLICATE_RESOURCE');

    const task = await createTask('Labeled');
    const labeled = await api
      .patch(`/api/v1/tasks/${task.id}`)
      .send({ labelIds: [created.body.id] });
    expect(labeled.body.labels).toEqual([
      { id: created.body.id, name: 'Deep work', color: '#4f46e5' },
    ]);

    const unknownLabel = await api
      .patch(`/api/v1/tasks/${task.id}`)
      .send({ labelIds: ['00000000-0000-4000-8000-000000000000'] });
    expect(unknownLabel.status).toBe(404);

    await api.delete(`/api/v1/labels/${created.body.id}`);
    const afterDelete = await api.get(`/api/v1/tasks/${task.id}`);
    expect(afterDelete.status).toBe(200);
    expect(afterDelete.body.labels).toEqual([]);
  });

  it('reorders columns and refuses to delete a non-empty column', async () => {
    const api = client();
    const task = await createTask('Occupies todo', owner.columns[0].id);

    const deleted = await api.delete(`/api/v1/columns/${owner.columns[0].id}`);
    expect(deleted.status).toBe(409);
    expect(deleted.body.code).toBe('COLUMN_NOT_EMPTY');

    const reversed = [...owner.columns].reverse().map((column) => column.id);
    const reordered = await api
      .post('/api/v1/columns/reorder')
      .send({ boardId: owner.boardId, columnIds: reversed });
    expect(reordered.status).toBe(200);
    expect(reordered.body.map((column: { id: string }) => column.id)).toEqual(
      reversed,
    );

    const boards = await api.get('/api/v1/boards');
    expect(
      boards.body[0].columns.map((column: { name: string }) => column.name),
    ).toEqual(['Done', 'In progress', 'To do']);

    const invalidOrder = await api
      .post('/api/v1/columns/reorder')
      .send({ boardId: owner.boardId, columnIds: [reversed[0]] });
    expect(invalidOrder.status).toBe(400);

    await api
      .post(`/api/v1/tasks/${task.id}/move`)
      .send({ columnId: owner.columns[1].id, index: 0 });
    const nowEmpty = await api.delete(`/api/v1/columns/${owner.columns[0].id}`);
    expect(nowEmpty.status).toBe(204);
  });

  it('creates additional boards and deletes one with its tasks', async () => {
    const api = client();
    const board = await api
      .post('/api/v1/boards')
      .send({ name: 'Side project', columns: ['Ideas', 'Doing'] });
    expect(board.status).toBe(201);
    expect(
      board.body.columns.map((column: { name: string }) => column.name),
    ).toEqual(['Ideas', 'Doing']);

    const columnId = board.body.columns[0].id;
    const task = await api
      .post('/api/v1/tasks')
      .send({ boardId: board.body.id, columnId, title: 'Side task' });
    expect(task.status).toBe(201);

    const renamed = await api
      .patch(`/api/v1/boards/${board.body.id}`)
      .send({ name: 'Renamed board' });
    expect(renamed.body.name).toBe('Renamed board');

    const removed = await api.delete(`/api/v1/boards/${board.body.id}`);
    expect(removed.status).toBe(204);

    const boards = await api.get('/api/v1/boards');
    expect(boards.body).toHaveLength(1);
    const remainingTasks = await api.get('/api/v1/tasks');
    expect(remainingTasks.body.meta.total).toBe(0);
  });

  it('scopes every task operation to the authenticated workspace (IDOR)', async () => {
    const task = await createTask('Owner only');
    const intruder = await createSyntheticUser(
      prisma,
      context.sessions,
      'intruder',
    );
    const intruderApi = apiClient(app, intruder.cookie);

    expect((await intruderApi.get(`/api/v1/tasks/${task.id}`)).status).toBe(
      404,
    );
    expect(
      (
        await intruderApi
          .patch(`/api/v1/tasks/${task.id}`)
          .send({ title: 'pwned' })
      ).status,
    ).toBe(404);
    expect((await intruderApi.delete(`/api/v1/tasks/${task.id}`)).status).toBe(
      404,
    );
    expect(
      (
        await intruderApi
          .post(`/api/v1/tasks/${task.id}/move`)
          .send({ columnId: intruder.boardId, index: 0 })
      ).status,
    ).toBe(404);

    // Listing with the victim's board id returns the intruder's own (empty) data.
    const listed = await intruderApi.get(
      `/api/v1/tasks?boardId=${owner.boardId}`,
    );
    expect(listed.status).toBe(200);
    expect(listed.body.meta.total).toBe(0);

    const ownerTask = await client().get(`/api/v1/tasks/${task.id}`);
    expect(ownerTask.status).toBe(200);
    expect(ownerTask.body.title).toBe('Owner only');
  });

  it('paginates with meta describing the full result set', async () => {
    for (const title of ['One', 'Two', 'Three']) {
      await createTask(title);
    }

    const firstPage = await client().get('/api/v1/tasks?page=1&limit=2');
    expect(firstPage.body.data).toHaveLength(2);
    expect(firstPage.body.meta).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });

    const secondPage = await client().get('/api/v1/tasks?page=2&limit=2');
    expect(secondPage.body.data).toHaveLength(1);
  });

  it('searches task text case-insensitively and returns an empty page', async () => {
    await createTask('Write the RELEASE notes');
    await createTask('Unrelated chore');

    const found = await client().get('/api/v1/tasks?search=release');
    expect(found.body.meta.total).toBe(1);
    expect(found.body.data[0].title).toBe('Write the RELEASE notes');

    const none = await client().get('/api/v1/tasks?search=nothing-matches');
    expect(none.body.data).toEqual([]);
    expect(none.body.meta.total).toBe(0);
  });

  it('preserves manual task reminders when changing due date or completing the task', async () => {
    const task = await createTask('Reminder separation');

    // Create a manual reminder linked to this task
    const manualScheduled = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 16);
    const manual = await client().post('/api/v1/reminders').send({
      title: 'Manual ping',
      targetType: 'TASK',
      targetId: task.id,
      scheduledAtLocal: manualScheduled,
      timezone: 'UTC',
    });
    expect(manual.status).toBe(201);

    // Setting a due date creates a separate auto reminder without overwriting manual
    const dueAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
    await client().patch(`/api/v1/tasks/${task.id}`).send({ dueAt });

    // Completing task cancels only the auto reminder
    await client()
      .patch(`/api/v1/tasks/${task.id}`)
      .send({ isCompleted: true });

    const manualRow = await prisma.reminder.findUniqueOrThrow({
      where: { id: manual.body.id },
    });
    expect(manualRow.title).toBe('Manual ping');
    expect(manualRow.status).toBe('PENDING');
    expect(manualRow.isAutoDue).toBe(false);
  });

  it('ignores archived tasks when computing drag-and-drop move positions', async () => {
    const archivedTask = await createTask('Archived first');
    const activeA = await createTask('Active A');
    const activeB = await createTask('Active B');

    const archRes = await client().post(
      `/api/v1/tasks/${archivedTask.id}/archive`,
    );
    expect(archRes.status).toBe(200);

    const moved = await client()
      .post(`/api/v1/tasks/${activeB.id}/move`)
      .send({ columnId: owner.columns[0].id, index: 0 });
    expect(moved.status).toBe(200);

    const active = await listTasks(`?columnId=${owner.columns[0].id}`);
    expect(active.map((t) => t.id)).toEqual([activeB.id, activeA.id]);
    expect(active.map((t) => t.position)).toEqual([0, 1]);
  });
});
