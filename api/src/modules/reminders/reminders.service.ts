import { Injectable, Logger, Optional } from '@nestjs/common';
import type { Reminder } from '../../generated/prisma/client.js';
import {
  AppException,
  badRequest,
  conflict,
  ErrorCode,
  notFound,
} from '../../common/errors/app-exception.js';
import { isUniqueConstraintViolation } from '../../common/utils/prisma-errors.js';
import {
  paginated,
  type PaginatedResult,
} from '../../common/utils/pagination.js';
import { describeError } from '../../common/utils/redact.js';
import {
  isValidTimeZone,
  localDateTimeToUtc,
  zonedParts,
} from '../../common/utils/time-zone.js';
import {
  computeSnoozePresetUtc,
  normalizeRecurrenceRule,
} from '../../common/utils/recurrence.js';
import { BookmarksService } from '../bookmarks/bookmarks.service.js';
import { TasksService } from '../tasks/tasks.service.js';
import { RemindersQueue } from '../../jobs/reminders.queue.js';
import type { CreateReminderDto } from './dto/create-reminder.dto.js';
import type { UpdateReminderDto } from './dto/update-reminder.dto.js';
import type { SnoozeReminderDto } from './dto/snooze-reminder.dto.js';
import type { ListRemindersQueryDto } from './dto/list-reminders-query.dto.js';
import {
  toReminderResponse,
  type ReminderResponseDto,
} from './dto/reminder.response.js';
import {
  toDeliveryResponse,
  type DeliveryResponseDto,
} from './dto/delivery.response.js';
import {
  LOCAL_DATE_TIME_PATTERN,
  MAX_REMINDER_HORIZON_MS,
  SCHEDULE_PAST_TOLERANCE_MS,
  type ReminderTargetTypeValue,
} from './reminder.constants.js';
import { RemindersRepository } from './reminders.repository.js';
import { RealtimeEventsService } from '../events/realtime-events.service.js';

const DEFAULT_PAGE_SIZE = 50;

@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);

  constructor(
    private readonly remindersRepository: RemindersRepository,
    private readonly remindersQueue: RemindersQueue,
    private readonly tasksService: TasksService,
    private readonly bookmarksService: BookmarksService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {}

  async list(
    workspaceId: string,
    query: ListRemindersQueryDto,
  ): Promise<PaginatedResult<ReminderResponseDto>> {
    const { items, total } = await this.remindersRepository.list(workspaceId, {
      status: query.status,
      targetType: query.targetType,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
      page: query.page,
      limit: query.limit,
    });
    return paginated(
      items.map(toReminderResponse),
      total,
      query.page ?? 1,
      query.limit ?? DEFAULT_PAGE_SIZE,
    );
  }

  async get(workspaceId: string, id: string): Promise<ReminderResponseDto> {
    const reminder = await this.remindersRepository.findById(workspaceId, id);
    if (!reminder) {
      throw notFound('Reminder not found');
    }
    return toReminderResponse(reminder);
  }

  async create(
    workspaceId: string,
    dto: CreateReminderDto,
  ): Promise<ReminderResponseDto> {
    const scheduledAt = resolveScheduledAt(dto.scheduledAtLocal, dto.timezone);
    assertSchedulable(scheduledAt);

    const targetId = await this.resolveTarget(
      workspaceId,
      dto.targetType,
      dto.targetId,
    );

    const recurrenceRule = dto.recurrenceRule
      ? normalizeRecurrenceRule(dto.recurrenceRule)
      : null;
    const recurrenceEndAt = dto.recurrenceEndAt
      ? new Date(dto.recurrenceEndAt)
      : null;

    const reminder = await this.remindersRepository.create({
      workspaceId,
      title: dto.title,
      targetType: dto.targetType,
      targetId,
      scheduledAt,
      timezone: dto.timezone,
      recurrenceRule,
      recurrenceEndAt,
    });

    await this.scheduleSafely(reminder.id, reminder.scheduledAt);
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'reminder',
      id: reminder.id,
      action: 'created',
    });
    return toReminderResponse(reminder);
  }

  async update(
    workspaceId: string,
    id: string,
    dto: UpdateReminderDto,
  ): Promise<ReminderResponseDto> {
    const reminder = await this.remindersRepository.findById(workspaceId, id);
    if (!reminder) {
      throw notFound('Reminder not found');
    }
    if (reminder.status !== 'PENDING') {
      throw conflict(
        'Only pending reminders can be edited. Create a new one instead.',
      );
    }

    const wantsReschedule =
      dto.scheduledAtLocal !== undefined || dto.timezone !== undefined;
    if (
      wantsReschedule &&
      (dto.scheduledAtLocal === undefined || dto.timezone === undefined)
    ) {
      throw badRequest(
        'scheduledAtLocal and timezone must be provided together',
        [
          { field: 'scheduledAtLocal', message: 'required with timezone' },
          { field: 'timezone', message: 'required with scheduledAtLocal' },
        ],
      );
    }

    let scheduledAt: Date | undefined;
    if (wantsReschedule) {
      scheduledAt = resolveScheduledAt(
        dto.scheduledAtLocal as string,
        dto.timezone as string,
      );
      assertSchedulable(scheduledAt);
    }

    const recurrenceRule =
      dto.recurrenceRule === undefined
        ? undefined
        : dto.recurrenceRule
          ? normalizeRecurrenceRule(dto.recurrenceRule)
          : null;
    const recurrenceEndAt =
      dto.recurrenceEndAt === undefined
        ? undefined
        : dto.recurrenceEndAt
          ? new Date(dto.recurrenceEndAt)
          : null;

    const updated = await this.remindersRepository.update(workspaceId, id, {
      title: dto.title,
      scheduledAt,
      timezone: dto.timezone,
      recurrenceRule,
      recurrenceEndAt,
    });
    if (!updated) {
      throw conflict(
        'Only pending reminders can be edited. Create a new one instead.',
      );
    }

    if (
      wantsReschedule &&
      updated.scheduledAt.getTime() !== reminder.scheduledAt.getTime()
    ) {
      await this.remindersQueue
        .cancel(reminder.id, reminder.scheduledAt)
        .catch(() => undefined);
    }

    await this.scheduleSafely(updated.id, updated.scheduledAt);
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'reminder',
      id: updated.id,
      action: 'updated',
    });
    return toReminderResponse(updated);
  }

  async snooze(
    workspaceId: string,
    id: string,
    dto: SnoozeReminderDto,
  ): Promise<ReminderResponseDto> {
    const reminder = await this.remindersRepository.findById(workspaceId, id);
    if (!reminder) {
      throw notFound('Reminder not found');
    }
    if (reminder.status === 'CANCELLED' || reminder.status === 'PROCESSING') {
      throw conflict('This reminder cannot be snoozed in its current state');
    }

    const timeZone = dto.timezone || reminder.timezone || 'UTC';
    if (!isValidTimeZone(timeZone)) {
      throw badRequest(
        `"${timeZone}" is not a valid IANA timezone`,
        [{ field: 'timezone', message: 'unknown timezone' }],
        ErrorCode.TimezoneInvalid,
      );
    }

    let nextScheduledAt: Date;
    if (dto.preset === 'custom') {
      if (!dto.scheduledAtLocal) {
        throw badRequest('scheduledAtLocal is required when preset is custom', [
          { field: 'scheduledAtLocal', message: 'required for custom snooze' },
        ]);
      }
      nextScheduledAt = resolveScheduledAt(dto.scheduledAtLocal, timeZone);
    } else {
      nextScheduledAt = computeSnoozePresetUtc(
        dto.preset,
        new Date(),
        timeZone,
      );
    }
    assertSchedulable(nextScheduledAt);

    if (reminder.status === 'PENDING') {
      let updated: Reminder | null;
      try {
        updated = await this.remindersRepository.update(workspaceId, id, {
          scheduledAt: nextScheduledAt,
          timezone: timeZone,
        });
      } catch (err) {
        if (isUniqueConstraintViolation(err)) {
          throw conflict(
            'A recurring occurrence is already scheduled at that exact time',
          );
        }
        throw err;
      }
      if (!updated) {
        throw conflict('The reminder is already being delivered');
      }
      await this.remindersQueue
        .cancel(reminder.id, reminder.scheduledAt)
        .catch(() => undefined);
      await this.scheduleSafely(updated.id, updated.scheduledAt);
      void this.realtimeEvents?.publishForWorkspace(workspaceId, {
        entity: 'reminder',
        id: updated.id,
        action: 'updated',
      });
      return toReminderResponse(updated);
    }

    // SENT or FAILED: create a fresh pending reminder for the snoozed instant.
    const snoozed = await this.remindersRepository.create({
      workspaceId,
      title: reminder.title,
      targetType: reminder.targetType as ReminderTargetTypeValue,
      targetId: reminder.targetId,
      scheduledAt: nextScheduledAt,
      timezone: timeZone,
    });
    await this.scheduleSafely(snoozed.id, snoozed.scheduledAt);
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'reminder',
      id: snoozed.id,
      action: 'created',
    });
    return toReminderResponse(snoozed);
  }

  /** Cancelling is a soft delete: the row and its delivery history survive. */
  async cancel(workspaceId: string, id: string): Promise<void> {
    const reminder = await this.remindersRepository.findById(workspaceId, id);
    if (!reminder) {
      throw notFound('Reminder not found');
    }
    if (reminder.status === 'CANCELLED') {
      return;
    }
    if (reminder.status !== 'PENDING') {
      throw conflict('Only pending reminders can be cancelled');
    }

    const cancelled = await this.remindersRepository.cancel(workspaceId, id);
    if (!cancelled) {
      // Lost a race with the delivery worker.
      const current = await this.remindersRepository.findById(workspaceId, id);
      if (current?.status === 'CANCELLED') {
        return;
      }
      throw conflict('The reminder is already being delivered');
    }
    await this.remindersQueue
      .cancel(reminder.id, reminder.scheduledAt)
      .catch(() => undefined);
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'reminder',
      id,
      action: 'deleted',
    });
  }

  async listDeliveries(
    workspaceId: string,
    id: string,
  ): Promise<DeliveryResponseDto[]> {
    const reminder = await this.remindersRepository.findById(workspaceId, id);
    if (!reminder) {
      throw notFound('Reminder not found');
    }
    const deliveries = await this.remindersRepository.listDeliveries(id);
    return deliveries.map(toDeliveryResponse);
  }

  // ------------------------------------------------------------------ helpers

  private async resolveTarget(
    workspaceId: string,
    targetType: ReminderTargetTypeValue,
    targetId: string | undefined,
  ): Promise<string | null> {
    if (targetType === 'STANDALONE') {
      if (targetId) {
        throw badRequest(
          'STANDALONE reminders must not have a targetId',
          undefined,
          ErrorCode.InvalidTarget,
        );
      }
      return null;
    }

    if (!targetId) {
      throw badRequest(
        `targetId is required for ${targetType} reminders`,
        undefined,
        ErrorCode.InvalidTarget,
      );
    }

    try {
      if (targetType === 'TASK') {
        await this.tasksService.get(workspaceId, targetId);
      } else {
        await this.bookmarksService.get(workspaceId, targetId);
      }
    } catch (error) {
      if (error instanceof AppException && error.getStatus() === 404) {
        throw badRequest(
          `The targeted ${targetType.toLowerCase()} does not exist in this workspace`,
          undefined,
          ErrorCode.InvalidTarget,
        );
      }
      throw error;
    }

    return targetId;
  }

  private async scheduleSafely(id: string, scheduledAt: Date): Promise<void> {
    try {
      await this.remindersQueue.schedule({ id, scheduledAt });
    } catch (error) {
      // The DB is the source of truth: the reconciliation scheduler re-queues
      // anything that could not be scheduled right now.
      this.logger.warn(
        `Could not schedule reminder ${id}: ${describeError(error)}`,
      );
    }
  }
}

/**
 * Resolves the owner's wall-clock time and timezone into a UTC instant.
 *
 * Ambiguous local times resolve to the earlier instant; times skipped by a DST
 * transition move forward past the gap (Temporal's `compatible` behaviour).
 */
export function resolveScheduledAt(
  scheduledAtLocal: string,
  timezone: string,
): Date {
  if (!isValidTimeZone(timezone)) {
    throw badRequest(
      `"${timezone}" is not a valid IANA timezone`,
      [{ field: 'timezone', message: 'unknown timezone' }],
      ErrorCode.TimezoneInvalid,
    );
  }
  const match = LOCAL_DATE_TIME_PATTERN.exec(scheduledAtLocal);
  if (!match) {
    throw badRequest('scheduledAtLocal must look like 2026-02-01T09:30', [
      { field: 'scheduledAtLocal', message: 'invalid local date/time' },
    ]);
  }

  const [datePart, timePart] = scheduledAtLocal.split('T');
  const [year, month, day] = datePart.split('-').map(Number);
  const [hour, minute, rawSecond] = timePart.split(':').map(Number);
  const second = rawSecond ?? 0;

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    throw badRequest('That local date/time is out of range', [
      { field: 'scheduledAtLocal', message: 'invalid local date/time' },
    ]);
  }

  const instant = localDateTimeToUtc(
    { year, month, day, hour, minute, second },
    timezone,
  );

  // Reject impossible calendar dates (for example 2026-02-31) by round-tripping
  // the date part. The time may legitimately shift across a DST gap.
  const roundTrip = zonedParts(instant, timezone);
  if (
    roundTrip.year !== year ||
    roundTrip.month !== month ||
    roundTrip.day !== day
  ) {
    throw badRequest('That local date does not exist in the chosen timezone', [
      { field: 'scheduledAtLocal', message: 'invalid calendar date' },
    ]);
  }

  return instant;
}

/** Rejects reminders in the past and absurdly far in the future. */
export function assertSchedulable(scheduledAt: Date): void {
  const now = Date.now();
  if (scheduledAt.getTime() < now - SCHEDULE_PAST_TOLERANCE_MS) {
    throw badRequest(
      'The scheduled time is in the past',
      undefined,
      ErrorCode.ScheduleInPast,
    );
  }
  if (scheduledAt.getTime() > now + MAX_REMINDER_HORIZON_MS) {
    throw badRequest('The scheduled time is too far in the future');
  }
}
