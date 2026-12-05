import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import {
  JOB_DELIVER_REMINDER,
  QUEUE_REMINDERS,
  REMINDER_JOB_ATTEMPTS,
  REMINDER_JOB_BACKOFF_MS,
} from '../infrastructure/queue/queue.constants.js';

export interface ReminderJobData {
  reminderId: string;
  /** ISO instant the job was scheduled for; a mismatch marks it stale. */
  scheduledAt: string;
}

/**
 * Producer for reminder delivery. The job id is derived from the reminder and
 * its instant, so re-scheduling (reconciliation, app restart) is idempotent and
 * a reschedule automatically supersedes the previous job.
 */
@Injectable()
export class RemindersQueue {
  constructor(
    @InjectQueue(QUEUE_REMINDERS)
    private readonly queue: Queue<ReminderJobData>,
  ) {}

  async schedule(reminder: { id: string; scheduledAt: Date }): Promise<void> {
    const jobId = `reminder:${reminder.id}:${reminder.scheduledAt.getTime()}`;
    const existing = await this.queue.getJob(jobId);
    if (existing && (await existing.isFailed())) {
      // Remove stale failed job so reconciliation can re-enqueue cleanly.
      await existing.remove();
    }

    const delay = Math.max(0, reminder.scheduledAt.getTime() - Date.now());
    await this.queue.add(
      JOB_DELIVER_REMINDER,
      {
        reminderId: reminder.id,
        scheduledAt: reminder.scheduledAt.toISOString(),
      },
      {
        jobId,
        delay,
        attempts: REMINDER_JOB_ATTEMPTS,
        backoff: { type: 'exponential', delay: REMINDER_JOB_BACKOFF_MS },
        removeOnComplete: true,
        removeOnFail: { age: 7 * 24 * 60 * 60, count: 1_000 },
      },
    );
  }

  async cancel(reminderId: string, scheduledAt: Date): Promise<void> {
    const jobId = `reminder:${reminderId}:${scheduledAt.getTime()}`;
    const existing = await this.queue.getJob(jobId);
    if (existing) {
      await existing.remove().catch(() => undefined);
    }
  }
}
