import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Job } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DeliveryError } from '../../src/common/errors/delivery-error.js';
import type { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import type { RedisService } from '../../src/infrastructure/redis/redis.service.js';
import type { ReminderJobData } from '../../src/jobs/reminders.queue.js';
import { JOB_DELIVER_REMINDER } from '../../src/infrastructure/queue/queue.constants.js';
import type { TestApplication } from '../utils/test-app.js';
import { createTestApplication } from '../utils/test-app.js';
import { resetDatabase, resetRedis } from '../utils/database.js';
import {
  apiClient,
  provisionOwner,
  type OwnerFixture,
} from '../utils/fixtures.js';

interface SentNotification {
  type: 'TELEGRAM' | 'EMAIL';
  target: { chatId?: string; address?: string };
  notification: { reminderId: string; title: string };
}

/** Test double for the delivery adapters. */
class FakeDispatcher {
  sent: Array<SentNotification & { userId: string }> = [];
  verificationMessages: string[] = [];
  failuresRemaining = 0;
  permanent = false;
  configured = true;

  isConfigured(_userId: string, _type: string): boolean {
    return this.configured;
  }

  unavailableReason(_userId: string, type: string): string {
    return `${type} provider is not configured`;
  }

  async send(
    userId: string,
    type: 'TELEGRAM' | 'EMAIL',
    target: { chatId?: string; address?: string },
    notification: { reminderId: string; title: string },
  ): Promise<void> {
    if (this.failuresRemaining > 0) {
      this.failuresRemaining -= 1;
      throw new DeliveryError('Temporary provider outage', this.permanent);
    }
    this.sent.push({ userId, type, target, notification });
  }

  async sendTest(): Promise<void> {}

  async sendTelegramVerification(
    _userId: string,
    _chatId: string,
    code: string,
  ): Promise<void> {
    this.verificationMessages.push(code);
  }
}

function makeJob(
  reminderId: string,
  scheduledAt: Date,
  options: { attempts?: number; attemptsMade?: number } = {},
): Job<ReminderJobData> {
  return {
    name: JOB_DELIVER_REMINDER,
    data: { reminderId, scheduledAt: scheduledAt.toISOString() },
    attemptsMade: options.attemptsMade ?? 0,
    opts: { attempts: options.attempts ?? 3 },
  } as unknown as Job<ReminderJobData>;
}

describe('Reminder delivery reliability', () => {
  let context: TestApplication;
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let owner: OwnerFixture;
  let dispatcher: FakeDispatcher;
  let processor: {
    process: (job: Job<ReminderJobData>) => Promise<{ status: string }>;
  };

  beforeAll(async () => {
    // Keep the reconciliation scheduler out of the way: the tests drive the
    // worker directly.
    process.env.REMINDER_RECONCILE_INTERVAL_MS = '3600000';

    dispatcher = new FakeDispatcher();

    const { ReminderProcessor } =
      await import('../../src/modules/reminders/processors/reminder.processor.js');
    const { NotificationDispatcher } =
      await import('../../src/modules/notifications/dispatchers/notification-dispatcher.service.js');

    context = await createTestApplication({
      overrides: [{ provide: NotificationDispatcher, useValue: dispatcher }],
    });
    app = context.app;
    prisma = context.prisma;
    redis = context.redis;
    processor = app.get(ReminderProcessor);
  });

  afterAll(async () => {
    await context.close();
    process.env.REMINDER_RECONCILE_INTERVAL_MS = '60000';
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await resetRedis(redis);
    dispatcher.sent = [];
    dispatcher.verificationMessages = [];
    dispatcher.failuresRemaining = 0;
    dispatcher.permanent = false;
    dispatcher.configured = true;

    owner = await provisionOwner(app);

    // Every reminder needs a destination; email is verified immediately.
    const channel = await apiClient(app, owner.cookie)
      .post('/api/v1/notification-channels')
      .send({ type: 'EMAIL' });
    expect(channel.status).toBe(201);
  });

  const createReminderRow = async (
    scheduledAt: Date,
    title = 'Delivery test',
  ): Promise<{ id: string; scheduledAt: Date }> => {
    const reminder = await prisma.reminder.create({
      data: {
        id: randomUUID(),
        workspaceId: owner.workspaceId,
        title,
        targetType: 'STANDALONE',
        scheduledAt,
        timezone: 'Asia/Bangkok',
        status: 'PENDING',
      },
    });
    return { id: reminder.id, scheduledAt: reminder.scheduledAt };
  };

  it('delivers exactly once even when the job runs twice', async () => {
    const reminder = await createReminderRow(new Date(Date.now() - 1_000));

    const first = await processor.process(
      makeJob(reminder.id, reminder.scheduledAt),
    );
    expect(first).toEqual({ status: 'sent' });
    expect(dispatcher.sent).toHaveLength(1);

    // A retried/replayed job must not send again.
    const second = await processor.process(
      makeJob(reminder.id, reminder.scheduledAt, { attemptsMade: 1 }),
    );
    expect(second).toEqual({ status: 'not-pending' });
    expect(dispatcher.sent).toHaveLength(1);

    const deliveries = await prisma.notificationDelivery.findMany();
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]).toMatchObject({ status: 'SENT', attemptCount: 1 });
    expect(deliveries[0].idempotencyKey).toBe(
      `${reminder.id}:${deliveries[0].channelId}`,
    );

    const stored = await prisma.reminder.findUniqueOrThrow({
      where: { id: reminder.id },
    });
    expect(stored.status).toBe('SENT');
    expect(stored.sentAt).not.toBeNull();
  });

  it('skips a stale job after the reminder was rescheduled', async () => {
    const reminder = await createReminderRow(new Date(Date.now() + 5 * 60_000));
    const staleJob = makeJob(reminder.id, new Date(Date.now() - 60_000));

    expect(await processor.process(staleJob)).toEqual({ status: 'stale' });
    expect(dispatcher.sent).toHaveLength(0);
    expect(
      (await prisma.reminder.findUniqueOrThrow({ where: { id: reminder.id } }))
        .status,
    ).toBe('PENDING');
  });

  it('refuses to deliver before the reminder is due', async () => {
    const reminder = await createReminderRow(
      new Date(Date.now() + 10 * 60_000),
    );

    expect(
      await processor.process(makeJob(reminder.id, reminder.scheduledAt)),
    ).toEqual({
      status: 'not-due',
    });
    expect(dispatcher.sent).toHaveLength(0);
  });

  it('retries a transient failure and keeps the delivery idempotent', async () => {
    const reminder = await createReminderRow(new Date(Date.now() - 1_000));
    dispatcher.failuresRemaining = 1;

    await expect(
      processor.process(makeJob(reminder.id, reminder.scheduledAt)),
    ).rejects.toThrow(/Temporary provider outage/);

    // The reminder is handed back so the retry can claim it again.
    const afterFailure = await prisma.reminder.findUniqueOrThrow({
      where: { id: reminder.id },
    });
    expect(afterFailure.status).toBe('PENDING');

    const pendingDelivery = await prisma.notificationDelivery.findFirstOrThrow({
      where: { reminderId: reminder.id },
    });
    expect(pendingDelivery.status).toBe('PENDING');
    expect(pendingDelivery.attemptCount).toBe(1);
    expect(pendingDelivery.lastError).toMatch(/Temporary provider outage/);

    const retried = await processor.process(
      makeJob(reminder.id, reminder.scheduledAt, { attemptsMade: 1 }),
    );
    expect(retried).toEqual({ status: 'sent' });

    const deliveries = await prisma.notificationDelivery.findMany({
      where: { reminderId: reminder.id },
    });
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]).toMatchObject({ status: 'SENT', attemptCount: 2 });
    expect(dispatcher.sent).toHaveLength(1);
  });

  it('does not retry a permanent failure', async () => {
    const reminder = await createReminderRow(new Date(Date.now() - 1_000));
    dispatcher.failuresRemaining = 1;
    dispatcher.permanent = true;

    const result = await processor.process(
      makeJob(reminder.id, reminder.scheduledAt),
    );
    expect(result).toEqual({ status: 'failed' });

    const stored = await prisma.reminder.findUniqueOrThrow({
      where: { id: reminder.id },
    });
    expect(stored.status).toBe('FAILED');
    expect(stored.lastError).toMatch(/Temporary provider outage/);

    const delivery = await prisma.notificationDelivery.findFirstOrThrow({
      where: { reminderId: reminder.id },
    });
    expect(delivery.status).toBe('FAILED');
    expect(dispatcher.sent).toHaveLength(0);
  });

  it('fails the reminder when no notification provider is configured', async () => {
    await prisma.notificationChannel.deleteMany({});
    dispatcher.configured = false;
    const reminder = await createReminderRow(new Date(Date.now() - 1_000));

    expect(
      await processor.process(makeJob(reminder.id, reminder.scheduledAt)),
    ).toEqual({
      status: 'failed',
    });

    const stored = await prisma.reminder.findUniqueOrThrow({
      where: { id: reminder.id },
    });
    expect(stored.status).toBe('FAILED');
    expect(stored.lastError).toMatch(/provider is not configured/);
  });

  it('verifies a Telegram chat before it can be used', async () => {
    const api = apiClient(app, owner.cookie);

    const created = await api
      .post('/api/v1/notification-channels')
      .send({ type: 'TELEGRAM', chatId: '-1001234567890' });
    expect(created.status).toBe(201);
    expect(created.body.verified).toBe(false);

    const code = dispatcher.verificationMessages.at(-1);
    expect(code).toMatch(/^\d{6}$/);

    const wrong = await api
      .post(`/api/v1/notification-channels/${created.body.id}/verify`)
      .send({ code: '000000' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.details).toEqual({ attemptsLeft: 4 });

    const verified = await api
      .post(`/api/v1/notification-channels/${created.body.id}/verify`)
      .send({ code });
    expect(verified.status).toBe(200);
    expect(verified.body.verified).toBe(true);

    const test = await api.post(
      `/api/v1/notification-channels/${created.body.id}/test`,
    );
    expect(test.status).toBe(200);
    expect(test.body).toEqual({ delivered: true });
  });

  it('delivers to every verified channel with a distinct idempotency key', async () => {
    const api = apiClient(app, owner.cookie);
    const telegram = await api
      .post('/api/v1/notification-channels')
      .send({ type: 'TELEGRAM', chatId: '-1009876543210' });
    const code = dispatcher.verificationMessages.at(-1) as string;
    await api
      .post(`/api/v1/notification-channels/${telegram.body.id}/verify`)
      .send({ code });

    const reminder = await createReminderRow(new Date(Date.now() - 1_000));
    expect(
      await processor.process(makeJob(reminder.id, reminder.scheduledAt)),
    ).toEqual({
      status: 'sent',
    });

    const deliveries = await prisma.notificationDelivery.findMany({
      where: { reminderId: reminder.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(deliveries).toHaveLength(2);
    expect(
      new Set(deliveries.map((delivery) => delivery.idempotencyKey)).size,
    ).toBe(2);
    expect(dispatcher.sent.map((entry) => entry.type).sort()).toEqual([
      'EMAIL',
      'TELEGRAM',
    ]);
  });
});
