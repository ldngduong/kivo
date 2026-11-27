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

interface ReminderBody {
  id: string;
  title: string;
  targetType: string;
  targetId: string | null;
  scheduledAt: string;
  timezone: string;
  status: string;
  lastError: string | null;
  cancelledAt: string | null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Local wall-clock string in a zone, offset by `addMs`. */
function localIn(timeZone: string, addMs: number): string {
  const target = new Date(Date.now() + addMs);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(target);
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
}

describe('Reminders: scheduling, cancellation and delivery lifecycle', () => {
  let context: TestApplication;
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let owner: OwnerFixture;
  let taskId: string;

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
    const task = await apiClient(app, owner.cookie).post('/api/v1/tasks').send({
      boardId: owner.boardId,
      columnId: owner.columns[0].id,
      title: 'Reminder target',
    });
    taskId = task.body.id;
  });

  const client = () => apiClient(app, owner.cookie);

  const createReminder = async (
    overrides: Record<string, unknown> = {},
  ): Promise<ReminderBody> => {
    const response = await client()
      .post('/api/v1/reminders')
      .send({
        title: 'Ping me',
        targetType: 'TASK',
        targetId: taskId,
        scheduledAtLocal: localIn('Asia/Bangkok', 60_000),
        timezone: 'Asia/Bangkok',
        ...overrides,
      });
    expect(response.status).toBe(201);
    return response.body as ReminderBody;
  };

  it('resolves a local time in an IANA zone to the right UTC instant', async () => {
    const reminder = await createReminder({
      scheduledAtLocal: '2027-02-01T09:30',
      timezone: 'Asia/Bangkok',
    });

    expect(reminder.scheduledAt).toBe('2027-02-01T02:30:00.000Z');
    expect(reminder.timezone).toBe('Asia/Bangkok');
    expect(reminder.status).toBe('PENDING');
  });

  it('shifts a local time that a DST transition skips', async () => {
    // 2027-03-14 02:30 does not exist in New York (clocks jump 02:00 → 03:00),
    // so the reminder lands on 03:30 EDT = 07:30Z.
    const reminder = await createReminder({
      scheduledAtLocal: '2027-03-14T02:30',
      timezone: 'America/New_York',
    });

    expect(reminder.scheduledAt).toBe('2027-03-14T07:30:00.000Z');
  });

  it.each([
    ['Mars/Olympus_Mons', 'Asia/Bangkok', 'TIMEZONE_INVALID'],
    ['', 'Asia/Bangkok', 'VALIDATION_FAILED'],
  ])('rejects timezone %s', async (timezone) => {
    const response = await client().post('/api/v1/reminders').send({
      title: 'Bad zone',
      targetType: 'STANDALONE',
      scheduledAtLocal: '2027-02-01T09:30',
      timezone,
    });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe(
      timezone === '' ? 'VALIDATION_FAILED' : 'TIMEZONE_INVALID',
    );
  });

  it('rejects malformed local times and impossible dates', async () => {
    const malformed = await client().post('/api/v1/reminders').send({
      title: 'Bad time',
      targetType: 'STANDALONE',
      scheduledAtLocal: '01/02/2027 09:30',
      timezone: 'Asia/Bangkok',
    });
    expect(malformed.status).toBe(400);

    const impossible = await client().post('/api/v1/reminders').send({
      title: 'Feb 31',
      targetType: 'STANDALONE',
      scheduledAtLocal: '2027-02-31T09:30',
      timezone: 'Asia/Bangkok',
    });
    expect(impossible.status).toBe(400);
    expect(impossible.body.code).toBe('BAD_REQUEST');
    expect(impossible.body.message).toBeTruthy();
  });

  it('rejects times in the past', async () => {
    const response = await client()
      .post('/api/v1/reminders')
      .send({
        title: 'Too late',
        targetType: 'STANDALONE',
        scheduledAtLocal: localIn('Asia/Bangkok', -5 * 60_000),
        timezone: 'Asia/Bangkok',
      });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('SCHEDULE_IN_PAST');
  });

  it('validates the reminder target', async () => {
    const missing = await client()
      .post('/api/v1/reminders')
      .send({
        title: 'No target',
        targetType: 'TASK',
        scheduledAtLocal: localIn('Asia/Bangkok', 60_000),
        timezone: 'Asia/Bangkok',
      });
    expect(missing.status).toBe(400);
    expect(missing.body.code).toBe('INVALID_REMINDER_TARGET');

    const standaloneWithTarget = await client()
      .post('/api/v1/reminders')
      .send({
        title: 'Standalone',
        targetType: 'STANDALONE',
        targetId: taskId,
        scheduledAtLocal: localIn('Asia/Bangkok', 60_000),
        timezone: 'Asia/Bangkok',
      });
    expect(standaloneWithTarget.status).toBe(400);

    const unknown = await client()
      .post('/api/v1/reminders')
      .send({
        title: 'Ghost',
        targetType: 'BOOKMARK',
        targetId: '00000000-0000-4000-8000-000000000000',
        scheduledAtLocal: localIn('Asia/Bangkok', 60_000),
        timezone: 'Asia/Bangkok',
      });
    expect(unknown.status).toBe(400);
    expect(unknown.body.code).toBe('INVALID_REMINDER_TARGET');
  });

  it('reschedules a pending reminder and rejects half a reschedule', async () => {
    const reminder = await createReminder();

    const half = await client()
      .patch(`/api/v1/reminders/${reminder.id}`)
      .send({ timezone: 'Europe/Berlin' });
    expect(half.status).toBe(400);

    const rescheduled = await client()
      .patch(`/api/v1/reminders/${reminder.id}`)
      .send({
        title: 'Renamed',
        scheduledAtLocal: '2027-05-01T08:00',
        timezone: 'Europe/Berlin',
      });
    expect(rescheduled.status).toBe(200);
    expect(rescheduled.body.title).toBe('Renamed');
    expect(rescheduled.body.scheduledAt).toBe('2027-05-01T06:00:00.000Z');
  });

  it('cancels idempotently and keeps the row', async () => {
    const reminder = await createReminder();

    const cancelled = await client().delete(`/api/v1/reminders/${reminder.id}`);
    expect(cancelled.status).toBe(204);

    const list = await client().get('/api/v1/reminders');
    const stored = list.body.data.find(
      (item: ReminderBody) => item.id === reminder.id,
    ) as ReminderBody;
    expect(stored.status).toBe('CANCELLED');
    expect(stored.cancelledAt).toEqual(expect.any(String));

    // Cancelling again is a no-op, not an error.
    expect(
      (await client().delete(`/api/v1/reminders/${reminder.id}`)).status,
    ).toBe(204);

    const edited = await client()
      .patch(`/api/v1/reminders/${reminder.id}`)
      .send({ title: 'Nope' });
    expect(edited.status).toBe(409);
  });

  it('cancels a pending reminder when its task is deleted', async () => {
    const reminder = await createReminder({
      scheduledAtLocal: localIn('Asia/Bangkok', 60 * 60_000),
    });

    await client().delete(`/api/v1/tasks/${taskId}`);

    const list = await client().get('/api/v1/reminders');
    const stored = list.body.data.find(
      (item: ReminderBody) => item.id === reminder.id,
    ) as ReminderBody;
    expect(stored.status).toBe('CANCELLED');
  });

  it('fails clearly when no email provider is configured', async () => {
    // Due almost immediately (the minute-truncated value may land a few seconds
    // in the past, which is inside the clock-skew tolerance).
    await createReminder({
      scheduledAtLocal: localIn('Asia/Bangkok', 5_000),
    });

    const deadline = Date.now() + 20_000;
    let reminder: ReminderBody | undefined;
    while (Date.now() < deadline) {
      const list = await client().get('/api/v1/reminders');
      reminder = list.body.data[0] as ReminderBody | undefined;
      if (
        reminder &&
        reminder.status !== 'PENDING' &&
        reminder.status !== 'PROCESSING'
      ) {
        break;
      }
      await sleep(300);
    }

    expect(reminder?.status).toBe('FAILED');
    expect(reminder?.lastError).toMatch(/Resend API key/i);

    const deliveries = await client().get(
      `/api/v1/reminders/${reminder!.id}/deliveries`,
    );
    expect(deliveries.status).toBe(200);
    expect(deliveries.body).toHaveLength(1);
    expect(deliveries.body[0]).toMatchObject({ status: 'FAILED' });
  });

  it('scopes reminders to the authenticated workspace (IDOR)', async () => {
    const reminder = await createReminder({
      scheduledAtLocal: localIn('Asia/Bangkok', 60 * 60_000),
    });
    const intruder = await createSyntheticUser(
      prisma,
      context.sessions,
      'intruder',
    );
    const intruderApi = apiClient(app, intruder.cookie);

    expect(
      (
        await intruderApi
          .patch(`/api/v1/reminders/${reminder.id}`)
          .send({ title: 'pwned' })
      ).status,
    ).toBe(404);
    expect(
      (await intruderApi.delete(`/api/v1/reminders/${reminder.id}`)).status,
    ).toBe(404);
    expect(
      (await intruderApi.get(`/api/v1/reminders/${reminder.id}/deliveries`))
        .status,
    ).toBe(404);

    const listed = await intruderApi.get('/api/v1/reminders');
    expect(listed.body.data).toEqual([]);
  });

  it('filters reminders by status and target type', async () => {
    const pending = await createReminder({
      scheduledAtLocal: localIn('Asia/Bangkok', 60 * 60_000),
    });
    const cancelled = await createReminder({
      title: 'Cancelled one',
      targetType: 'STANDALONE',
      targetId: undefined,
      scheduledAtLocal: localIn('Asia/Bangkok', 2 * 60 * 60_000),
    });
    await client().delete(`/api/v1/reminders/${cancelled.id}`);

    const pendingOnly = await client().get('/api/v1/reminders?status=PENDING');
    expect(pendingOnly.body.data.map((item: ReminderBody) => item.id)).toEqual([
      pending.id,
    ]);

    const standalone = await client().get(
      '/api/v1/reminders?targetType=STANDALONE',
    );
    expect(standalone.body.meta.total).toBe(1);

    const window = await client().get(
      `/api/v1/reminders?from=${encodeURIComponent('2027-01-01T00:00:00.000Z')}&to=${encodeURIComponent('2027-12-31T23:59:59.000Z')}`,
    );
    expect(window.body.meta.total).toBe(0);
  });
});
