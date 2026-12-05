import { Logger, Optional } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { AppConfigService } from '../../../config/configuration.js';
import { DeliveryError } from '../../../common/errors/delivery-error.js';
import { isUniqueConstraintViolation } from '../../../common/utils/prisma-errors.js';
import { computeNextOccurrenceUtc } from '../../../common/utils/recurrence.js';
import { describeError } from '../../../common/utils/redact.js';
import {
  JOB_DELIVER_REMINDER,
  QUEUE_REMINDERS,
} from '../../../infrastructure/queue/queue.constants.js';
import {
  RemindersQueue,
  type ReminderJobData,
} from '../../../jobs/reminders.queue.js';
import { NotificationChannelsService } from '../../notifications/notification-channels.service.js';
import { NotificationDispatcher } from '../../notifications/dispatchers/notification-dispatcher.service.js';
import type { ReminderNotification } from '../../notifications/dispatchers/notification.types.js';
import type { ReminderTargetTypeValue } from '../reminder.constants.js';
import { RemindersRepository } from '../reminders.repository.js';
import { RealtimeEventsService } from '../../events/realtime-events.service.js';

const PROCESSING_STALE_MS = 15 * 60 * 1000;

/**
 * Reminder delivery worker.
 *
 * Reliability rules implemented here:
 * - the database is the source of truth; a job is only an optimisation;
 * - stale jobs (the reminder was rescheduled) and non-pending reminders are
 *   skipped instead of delivered;
 * - a reminder is claimed by exactly one worker (`PENDING` → `PROCESSING`);
 * - each (reminder, channel) pair has one delivery row with a unique
 *   idempotency key, so retries never send twice;
 * - transient errors keep the delivery pending and let BullMQ retry with
 *   backoff; permanent errors fail that delivery and are not retried;
 * - a process crash mid-delivery is recovered by the reconciliation scheduler.
 */
@Processor(QUEUE_REMINDERS, { concurrency: 4 })
export class ReminderProcessor extends WorkerHost {
  private readonly logger = new Logger(ReminderProcessor.name);

  constructor(
    private readonly remindersRepository: RemindersRepository,
    private readonly channelsService: NotificationChannelsService,
    private readonly dispatcher: NotificationDispatcher,
    private readonly config: AppConfigService,
    @Optional() private readonly remindersQueue?: RemindersQueue,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {
    super();
  }

  async process(job: Job<ReminderJobData>): Promise<{ status: string }> {
    if (job.name !== JOB_DELIVER_REMINDER) {
      return { status: 'ignored' };
    }

    const { reminderId, scheduledAt } = job.data;
    const reminder = await this.remindersRepository.findForDelivery(reminderId);
    if (!reminder) {
      return { status: 'missing' };
    }
    // Rescheduled after this job was queued: the newer job owns delivery.
    if (reminder.scheduledAt.toISOString() !== scheduledAt) {
      return { status: 'stale' };
    }
    if (reminder.status !== 'PENDING') {
      return { status: 'not-pending' };
    }

    const graceMs = this.config.reminderDueGraceSeconds * 1000;
    if (reminder.scheduledAt.getTime() > Date.now() + graceMs) {
      return { status: 'not-due' };
    }

    const claimed = await this.remindersRepository.claimForDelivery(
      reminderId,
      graceMs,
    );
    if (!claimed) {
      return { status: 'claimed-elsewhere' };
    }

    try {
      const status = await this.deliver(reminder);
      return { status };
    } catch (error) {
      const reason = describeError(error);
      const lastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);

      if (lastAttempt) {
        await this.remindersRepository.failPendingDeliveries(
          reminderId,
          reason,
        );
        await this.remindersRepository.markFailed(reminderId, reason);
        this.logger.error(
          `Reminder ${reminderId} failed after ${job.attemptsMade + 1} attempts: ${reason}`,
        );
        return { status: 'failed' };
      }

      // Hand the reminder back so the retry can claim it again.
      await this.remindersRepository.resetToPending(reminderId);
      this.logger.warn(
        `Reminder ${reminderId} delivery will retry (attempt ${job.attemptsMade + 2}): ${reason}`,
      );
      throw error;
    }
  }

  private async deliver(reminder: {
    id: string;
    title: string;
    workspace: {
      ownerId: string;
      owner?: { preferredLocale?: string };
    };
    scheduledAt: Date;
    timezone: string;
    targetType: string;
    targetId?: string | null;
    workspaceId?: string;
    recurrenceRule?: string | null;
    recurrenceEndAt?: Date | null;
    parentReminderId?: string | null;
  }): Promise<'sent' | 'failed'> {
    const channels = await this.channelsService.listDeliverableChannels(
      reminder.workspace.ownerId,
    );
    if (channels.length === 0) {
      const message =
        'No verified notification channel is configured for this account';
      await this.remindersRepository.failPendingDeliveries(
        reminder.id,
        message,
      );
      await this.remindersRepository.markFailed(reminder.id, message);
      this.logger.warn(`Reminder ${reminder.id} has no delivery channel`);
      return 'failed';
    }

    const deliveries = await this.remindersRepository.ensureDeliveries(
      reminder.id,
      channels.map((channel) => channel.id),
    );
    const channelById = new Map(
      channels.map((channel) => [channel.id, channel]),
    );
    const locale: 'vi' | 'en' =
      reminder.workspace.owner?.preferredLocale === 'en' ? 'en' : 'vi';
    const targetMeta = reminder.workspaceId
      ? ((await this.remindersRepository.findTargetContext(
          reminder.workspaceId,
          reminder.targetType,
          reminder.targetId,
        )) ?? undefined)
      : undefined;

    const isTask = reminder.targetType === 'TASK';
    const isBookmark = reminder.targetType === 'BOOKMARK';
    const body =
      locale === 'en'
        ? reminder.targetType === 'STANDALONE'
          ? 'This is your scheduled reminder from Kivo Workspace.'
          : isTask
            ? 'This task has reached its scheduled reminder time in Kivo Workspace.'
            : isBookmark
              ? 'Scheduled bookmark reminder in Kivo Workspace.'
              : `Linked to ${reminder.targetType.toLowerCase()}.`
        : reminder.targetType === 'STANDALONE'
          ? 'Đây là thông báo nhắc việc theo lịch đã đặt.'
          : isTask
            ? 'Công việc này đã đến thời hạn cần xử lý trong Kivo Workspace.'
            : isBookmark
              ? 'Nhắc nhở liên quan đến dấu trang trong Kivo Workspace.'
              : `Liên kết với ${reminder.targetType.toLowerCase()}.`;

    const notification: ReminderNotification = {
      reminderId: reminder.id,
      title: reminder.title,
      body,
      scheduledAt: reminder.scheduledAt,
      timezone: reminder.timezone,
      targetType: reminder.targetType,
      targetId: reminder.targetId,
      workspaceId: reminder.workspaceId,
      locale,
      targetMeta,
    };

    let transientError: Error | null = null;

    for (const delivery of deliveries) {
      // Already sent by a previous attempt of this job: never send twice.
      if (delivery.status !== 'PENDING') {
        continue;
      }
      const channel = channelById.get(delivery.channelId);
      if (!channel) {
        await this.remindersRepository.markDeliveryFailed(
          delivery.id,
          'The notification channel was removed',
        );
        continue;
      }
      if (
        !(await this.dispatcher.isConfigured(
          reminder.workspace.ownerId,
          channel.type,
        ))
      ) {
        await this.remindersRepository.markDeliveryFailed(
          delivery.id,
          await this.dispatcher.unavailableReason(
            reminder.workspace.ownerId,
            channel.type,
          ),
        );
        continue;
      }

      await this.remindersRepository.incrementDeliveryAttempt(delivery.id);
      try {
        await this.dispatcher.send(
          reminder.workspace.ownerId,
          channel.type,
          channel.target,
          notification,
        );
        await this.remindersRepository.markDeliverySent(delivery.id);
      } catch (error) {
        const permanent =
          error instanceof DeliveryError ? error.permanent : true;
        const reason = describeError(error);
        if (permanent) {
          await this.remindersRepository.markDeliveryFailed(
            delivery.id,
            reason,
          );
        } else {
          await this.remindersRepository.markDeliveryPending(
            delivery.id,
            reason,
          );
          transientError ??= error as Error;
        }
      }
    }

    const finalDeliveries = await this.remindersRepository.listDeliveries(
      reminder.id,
    );
    const stillPending = finalDeliveries.filter(
      (delivery) => delivery.status === 'PENDING',
    );
    const failed = finalDeliveries.filter(
      (delivery) => delivery.status === 'FAILED',
    );

    if (stillPending.length > 0) {
      throw transientError ?? new Error('Some deliveries did not complete');
    }

    if (failed.length > 0) {
      await this.remindersRepository.markFailed(
        reminder.id,
        failed[0]?.lastError ?? 'Delivery failed',
      );
      // Do not permanently terminate a recurring series on one transient delivery failure.
      await this.scheduleNextRecurrenceIfNeeded(reminder);
      void this.realtimeEvents?.publish(reminder.workspace.ownerId, {
        workspaceId: reminder.workspaceId,
        entity: 'reminder',
        id: reminder.id,
        action: 'updated',
      });
      return 'failed';
    }

    await this.remindersRepository.markSent(reminder.id);
    await this.scheduleNextRecurrenceIfNeeded(reminder);
    void this.realtimeEvents?.publish(reminder.workspace.ownerId, {
      workspaceId: reminder.workspaceId,
      entity: 'reminder',
      id: reminder.id,
      action: 'updated',
    });
    return 'sent';
  }

  private async scheduleNextRecurrenceIfNeeded(reminder: {
    id: string;
    title: string;
    scheduledAt: Date;
    timezone: string;
    targetType: string;
    targetId?: string | null;
    workspaceId?: string;
    recurrenceRule?: string | null;
    recurrenceEndAt?: Date | null;
    parentReminderId?: string | null;
  }): Promise<void> {
    if (!reminder.recurrenceRule || !reminder.workspaceId) {
      return;
    }
    const nextScheduledAt = computeNextOccurrenceUtc(
      reminder.recurrenceRule,
      reminder.scheduledAt,
      reminder.timezone,
      reminder.recurrenceEndAt,
    );
    if (!nextScheduledAt) {
      return;
    }
    try {
      const next = await this.remindersRepository.create({
        workspaceId: reminder.workspaceId,
        title: reminder.title,
        targetType: reminder.targetType as ReminderTargetTypeValue,
        targetId: reminder.targetId ?? null,
        scheduledAt: nextScheduledAt,
        timezone: reminder.timezone,
        recurrenceRule: reminder.recurrenceRule,
        recurrenceEndAt: reminder.recurrenceEndAt ?? null,
        parentReminderId: reminder.parentReminderId ?? reminder.id,
      });
      if (this.remindersQueue) {
        await this.remindersQueue
          .schedule({ id: next.id, scheduledAt: next.scheduledAt })
          .catch(() => undefined);
      }
    } catch (err) {
      if (!isUniqueConstraintViolation(err)) {
        this.logger.warn(
          `Could not spawn next recurring reminder for ${reminder.id}: ${describeError(err)}`,
        );
      }
    }
  }
}

export { PROCESSING_STALE_MS };
