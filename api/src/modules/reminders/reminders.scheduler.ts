import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { AppConfigService } from '../../config/configuration.js';
import { describeError } from '../../common/utils/redact.js';
import { RemindersQueue } from '../../jobs/reminders.queue.js';
import { RemindersRepository } from './reminders.repository.js';
import { PROCESSING_STALE_MS } from './processors/reminder.processor.js';

const INTERVAL_NAME = 'reminders-reconciliation';
const RECONCILE_BATCH = 200;

/**
 * Reconciliation scheduler: the database is the source of truth for reminders,
 * a Redis job is only a fast path. Every interval (and once at startup) it
 *
 * 1. releases reminders stuck in PROCESSING after a worker crash, and
 * 2. re-queues pending reminders that are due soon. Job ids are deterministic,
 *    so re-queueing an existing job is a no-op.
 */
@Injectable()
export class RemindersScheduler
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(RemindersScheduler.name);
  private isReconciling = false;

  constructor(
    private readonly schedulerRegistry: SchedulerRegistry,
    private readonly remindersRepository: RemindersRepository,
    private readonly remindersQueue: RemindersQueue,
    private readonly config: AppConfigService,
  ) {}

  onApplicationBootstrap(): void {
    const interval = setInterval(() => {
      void this.reconcile();
    }, this.config.reminderReconcileIntervalMs);
    interval.unref();
    this.schedulerRegistry.addInterval(INTERVAL_NAME, interval);
    // Recover reminders that were due while the process was down.
    void this.reconcile();
  }

  onModuleDestroy(): void {
    try {
      this.schedulerRegistry.deleteInterval(INTERVAL_NAME);
    } catch {
      // Already removed.
    }
  }

  async reconcile(): Promise<void> {
    if (this.isReconciling) {
      return;
    }
    this.isReconciling = true;
    try {
      const released = await this.remindersRepository.releaseStaleProcessing(
        new Date(Date.now() - PROCESSING_STALE_MS),
      );
      if (released > 0) {
        this.logger.warn(
          `Released ${released} reminder(s) stuck in PROCESSING after a crash`,
        );
      }

      const windowEnd = new Date(
        Date.now() + this.config.reminderReconcileIntervalMs * 2,
      );
      let cursorId: string | undefined;
      let totalScheduled = 0;
      const MAX_PAGES = 10;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const due = await this.remindersRepository.findPendingDue(
          windowEnd,
          RECONCILE_BATCH,
          cursorId,
        );
        if (due.length === 0) {
          break;
        }
        for (const reminder of due) {
          await this.remindersQueue.schedule(reminder);
        }
        totalScheduled += due.length;
        if (due.length < RECONCILE_BATCH) {
          break;
        }
        cursorId = due[due.length - 1]?.id;
      }
      if (totalScheduled > 0) {
        this.logger.debug(`Reconciled ${totalScheduled} pending reminder(s)`);
      }
    } catch (error) {
      this.logger.error(
        `Reminder reconciliation failed: ${describeError(error)}`,
      );
    } finally {
      this.isReconciling = false;
    }
  }
}
