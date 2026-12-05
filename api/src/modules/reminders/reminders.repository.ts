import { Injectable } from '@nestjs/common';
import type { Prisma, Reminder } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { newId } from '../../common/utils/id.js';
import type { DeliveryWithChannel } from './dto/delivery.response.js';
import type {
  ReminderStatusValue,
  ReminderTargetTypeValue,
} from './reminder.constants.js';

export interface ReminderListFilters {
  status?: ReminderStatusValue;
  targetType?: ReminderTargetTypeValue;
  from?: Date;
  to?: Date;
  page?: number;
  limit?: number;
}

export interface CreateReminderInput {
  workspaceId: string;
  title: string;
  targetType: ReminderTargetTypeValue;
  targetId: string | null;
  scheduledAt: Date;
  timezone: string;
  recurrenceRule?: string | null;
  recurrenceEndAt?: Date | null;
  parentReminderId?: string | null;
}

const deliveryInclude = {
  channel: { select: { id: true, type: true } },
} satisfies Prisma.NotificationDeliveryInclude;

@Injectable()
export class RemindersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    workspaceId: string,
    filters: ReminderListFilters,
  ): Promise<{ items: Reminder[]; total: number }> {
    const where: Prisma.ReminderWhereInput = { workspaceId };
    if (filters.status) {
      where.status = filters.status;
    }
    if (filters.targetType) {
      where.targetType = filters.targetType;
    }
    if (filters.from || filters.to) {
      where.scheduledAt = {
        ...(filters.from ? { gte: filters.from } : {}),
        ...(filters.to ? { lte: filters.to } : {}),
      };
    }

    const page = filters.page ?? 1;
    const limit = filters.limit ?? 50;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.reminder.findMany({
        where,
        orderBy: [{ scheduledAt: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.reminder.count({ where }),
    ]);

    return { items, total };
  }

  findById(workspaceId: string, id: string): Promise<Reminder | null> {
    return this.prisma.reminder.findFirst({ where: { id, workspaceId } });
  }

  create(input: CreateReminderInput): Promise<Reminder> {
    return this.prisma.reminder.create({
      data: {
        id: newId(),
        workspaceId: input.workspaceId,
        title: input.title,
        targetType: input.targetType,
        targetId: input.targetId,
        scheduledAt: input.scheduledAt,
        timezone: input.timezone,
        recurrenceRule: input.recurrenceRule ?? null,
        recurrenceEndAt: input.recurrenceEndAt ?? null,
        parentReminderId: input.parentReminderId ?? null,
        status: 'PENDING',
      },
    });
  }

  async update(
    workspaceId: string,
    id: string,
    data: {
      title?: string;
      scheduledAt?: Date;
      timezone?: string;
      status?: ReminderStatusValue;
      lastError?: string | null;
      recurrenceRule?: string | null;
      recurrenceEndAt?: Date | null;
    },
  ): Promise<Reminder | null> {
    const result = await this.prisma.reminder.updateMany({
      where: { id, workspaceId, status: 'PENDING' },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.scheduledAt !== undefined
          ? { scheduledAt: data.scheduledAt }
          : {}),
        ...(data.timezone !== undefined ? { timezone: data.timezone } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.lastError !== undefined ? { lastError: data.lastError } : {}),
        ...(data.recurrenceRule !== undefined
          ? { recurrenceRule: data.recurrenceRule }
          : {}),
        ...(data.recurrenceEndAt !== undefined
          ? { recurrenceEndAt: data.recurrenceEndAt }
          : {}),
      },
    });
    if (result.count === 0) {
      return null;
    }
    return this.findById(workspaceId, id);
  }

  async cancel(workspaceId: string, id: string): Promise<boolean> {
    const result = await this.prisma.reminder.updateMany({
      where: { id, workspaceId, status: 'PENDING' },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });
    return result.count > 0;
  }

  // ---------------------------------------------------------------- delivery

  findForDelivery(reminderId: string): Promise<
    | (Reminder & {
        workspace: {
          ownerId: string;
          owner: { preferredLocale: string };
        };
      })
    | null
  > {
    return this.prisma.reminder.findUnique({
      where: { id: reminderId },
      include: {
        workspace: {
          select: {
            ownerId: true,
            owner: { select: { preferredLocale: true } },
          },
        },
      },
    });
  }

  async findTargetContext(
    workspaceId: string,
    targetType: string,
    targetId: string | null | undefined,
  ): Promise<{
    priority?: string;
    dueAt?: string | null;
    checklistProgress?: string | null;
    bookmarkUrl?: string | null;
  } | null> {
    if (!targetId) {
      return null;
    }
    if (targetType === 'TASK') {
      const task = await this.prisma.task.findFirst({
        where: { id: targetId, workspaceId },
        select: {
          priority: true,
          dueAt: true,
          checklist: { select: { completed: true } },
        },
      });
      if (!task) return null;
      const total = task.checklist.length;
      const done = task.checklist.filter((item) => item.completed).length;
      return {
        priority: task.priority,
        dueAt: task.dueAt?.toISOString() ?? null,
        checklistProgress: total > 0 ? `${done}/${total}` : null,
      };
    }
    if (targetType === 'BOOKMARK') {
      const bookmark = await this.prisma.bookmark.findFirst({
        where: { id: targetId, workspaceId },
        select: { url: true },
      });
      if (!bookmark) return null;
      return { bookmarkUrl: bookmark.url };
    }
    return null;
  }

  /** Atomically claims a due reminder; only one worker can win. */
  async claimForDelivery(
    reminderId: string,
    graceMs: number,
  ): Promise<boolean> {
    const result = await this.prisma.reminder.updateMany({
      where: {
        id: reminderId,
        status: 'PENDING',
        scheduledAt: { lte: new Date(Date.now() + graceMs) },
      },
      data: { status: 'PROCESSING' },
    });
    return result.count > 0;
  }

  async resetToPending(reminderId: string): Promise<void> {
    await this.prisma.reminder.updateMany({
      where: { id: reminderId, status: 'PROCESSING' },
      data: { status: 'PENDING' },
    });
  }

  async markSent(reminderId: string): Promise<void> {
    await this.prisma.reminder.updateMany({
      where: { id: reminderId, status: 'PROCESSING' },
      data: { status: 'SENT', sentAt: new Date(), lastError: null },
    });
  }

  async markFailed(reminderId: string, reason: string): Promise<void> {
    await this.prisma.reminder.updateMany({
      where: { id: reminderId, status: { in: ['PROCESSING', 'PENDING'] } },
      data: { status: 'FAILED', lastError: reason },
    });
  }

  async ensureDeliveries(
    reminderId: string,
    channelIds: readonly string[],
  ): Promise<DeliveryWithChannel[]> {
    if (channelIds.length > 0) {
      await this.prisma.notificationDelivery.createMany({
        data: channelIds.map((channelId) => ({
          id: newId(),
          reminderId,
          channelId,
          // One delivery per (reminder, channel): retries can never duplicate.
          idempotencyKey: `${reminderId}:${channelId}`,
          status: 'PENDING' as const,
        })),
        skipDuplicates: true,
      });
    }
    return this.prisma.notificationDelivery.findMany({
      where: { reminderId },
      include: deliveryInclude,
      orderBy: { createdAt: 'asc' },
    });
  }

  listDeliveries(reminderId: string): Promise<DeliveryWithChannel[]> {
    return this.prisma.notificationDelivery.findMany({
      where: { reminderId },
      include: deliveryInclude,
      orderBy: { createdAt: 'asc' },
    });
  }

  async incrementDeliveryAttempt(deliveryId: string): Promise<void> {
    await this.prisma.notificationDelivery.update({
      where: { id: deliveryId },
      data: { attemptCount: { increment: 1 } },
    });
  }

  async markDeliverySent(deliveryId: string): Promise<void> {
    await this.prisma.notificationDelivery.updateMany({
      where: { id: deliveryId, status: 'PENDING' },
      data: { status: 'SENT', sentAt: new Date(), lastError: null },
    });
  }

  async markDeliveryFailed(deliveryId: string, reason: string): Promise<void> {
    await this.prisma.notificationDelivery.updateMany({
      where: { id: deliveryId, status: 'PENDING' },
      data: { status: 'FAILED', lastError: reason },
    });
  }

  async markDeliveryPending(deliveryId: string, reason: string): Promise<void> {
    await this.prisma.notificationDelivery.update({
      where: { id: deliveryId },
      data: { lastError: reason },
    });
  }

  async failPendingDeliveries(
    reminderId: string,
    reason: string,
  ): Promise<void> {
    await this.prisma.notificationDelivery.updateMany({
      where: { reminderId, status: 'PENDING' },
      data: { status: 'FAILED', lastError: reason },
    });
  }

  // ------------------------------------------------------------- reconciling

  findPendingDue(
    until: Date,
    limit: number,
    cursorId?: string,
  ): Promise<Reminder[]> {
    return this.prisma.reminder.findMany({
      where: { status: 'PENDING', scheduledAt: { lte: until } },
      orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      take: limit,
    });
  }

  /** Recovery for workers that died between claiming and finishing. */
  async releaseStaleProcessing(cutoff: Date): Promise<number> {
    const result = await this.prisma.reminder.updateMany({
      where: { status: 'PROCESSING', updatedAt: { lt: cutoff } },
      data: { status: 'PENDING' },
    });
    return result.count;
  }
}
