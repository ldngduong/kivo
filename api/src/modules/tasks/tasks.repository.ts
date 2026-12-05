import { Injectable, Optional } from '@nestjs/common';
import {
  Prisma,
  type ChecklistItem,
  type TaskPriority,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RemindersQueue } from '../../jobs/reminders.queue.js';
import { newId } from '../../common/utils/id.js';
import { computeNextOccurrenceUtc } from '../../common/utils/recurrence.js';
import {
  isValidTimeZone,
  startOfDayUtc,
  startOfNextDayUtc,
} from '../../common/utils/time-zone.js';
import { insertAt, runSerializable } from '../../common/utils/transaction.js';
import {
  DEFAULT_PAGE_SIZE,
  type TaskDueFilter,
  type TaskPriorityValue,
  type TaskStatusFilter,
} from './task.constants.js';
import type { TaskWithRelations } from './dto/task.response.js';

export const taskInclude = {
  checklist: { orderBy: { position: 'asc' } },
  labels: { include: { label: true } },
  bookmarks: { select: { bookmarkId: true } },
} satisfies Prisma.TaskInclude;

const taskOrderBy: Prisma.TaskOrderByWithRelationInput[] = [
  { column: { position: 'asc' } },
  { position: 'asc' },
  { createdAt: 'asc' },
];

export interface TaskListFilters {
  boardId?: string;
  columnId?: string;
  labelId?: string;
  status?: TaskStatusFilter;
  priority?: TaskPriorityValue;
  due?: TaskDueFilter;
  timezone?: string;
  search?: string;
  archived?: boolean;
  page?: number;
  limit?: number;
}

export interface CreateTaskInput {
  boardId: string;
  columnId: string;
  title: string;
  description?: string;
  imageUrl?: string | null;
  priority?: TaskPriorityValue;
  startAt?: Date | null;
  dueAt?: Date | null;
  recurrenceRule?: string | null;
  recurrenceAnchor?: string | null;
  labelIds: string[];
  bookmarkIds: string[];
}

export interface UpdateTaskInput {
  title?: string;
  description?: string | null;
  imageUrl?: string | null;
  priority?: TaskPriorityValue;
  startAt?: Date | null;
  dueAt?: Date | null;
  recurrenceRule?: string | null;
  recurrenceAnchor?: string | null;
  isCompleted?: boolean;
  columnId?: string;
  labelIds?: string[];
  bookmarkIds?: string[];
}

@Injectable()
export class TasksRepository {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly remindersQueue?: RemindersQueue,
  ) {}

  async list(
    workspaceId: string,
    filters: TaskListFilters,
  ): Promise<{ items: TaskWithRelations[]; total: number }> {
    const where = this.buildWhere(workspaceId, filters);
    const page = filters.page ?? 1;
    const limit = filters.limit ?? DEFAULT_PAGE_SIZE;
    const orderBy: Prisma.TaskOrderByWithRelationInput[] = filters.archived
      ? [{ archivedAt: 'desc' }, { updatedAt: 'desc' }]
      : taskOrderBy;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        include: taskInclude,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.task.count({ where }),
    ]);

    return { items, total };
  }

  findById(
    workspaceId: string,
    taskId: string,
  ): Promise<TaskWithRelations | null> {
    return this.prisma.task.findFirst({
      where: { id: taskId, workspaceId },
      include: taskInclude,
    });
  }

  async isImageUrlReferenced(imageUrl: string): Promise<boolean> {
    const [taskMatch, itemMatch] = await Promise.all([
      this.prisma.task.findFirst({
        where: { imageUrl },
        select: { id: true },
      }),
      this.prisma.checklistItem.findFirst({
        where: { imageUrl },
        select: { id: true },
      }),
    ]);
    return Boolean(taskMatch || itemMatch);
  }

  async create(
    workspaceId: string,
    input: CreateTaskInput,
  ): Promise<TaskWithRelations | null> {
    const taskId = newId();
    let createdAutoReminder: { id: string; scheduledAt: Date } | null = null;

    await runSerializable(this.prisma, async (tx) => {
      const column = await tx.boardColumn.findFirst({
        where: {
          id: input.columnId,
          boardId: input.boardId,
          board: { workspaceId },
        },
        select: { id: true },
      });
      if (!column) {
        throw new ColumnNotInBoardError();
      }

      const last = await tx.task.aggregate({
        where: { columnId: input.columnId, archivedAt: null },
        _max: { position: true },
      });

      await tx.task.create({
        data: {
          id: taskId,
          workspaceId,
          boardId: input.boardId,
          columnId: input.columnId,
          title: input.title,
          description: input.description ?? null,
          imageUrl: input.imageUrl ?? null,
          priority: (input.priority ?? 'MEDIUM') as TaskPriority,
          startAt: input.startAt ?? null,
          dueAt: input.dueAt ?? null,
          recurrenceRule: input.recurrenceRule ?? null,
          recurrenceAnchor: input.recurrenceAnchor ?? null,
          position: (last._max.position ?? -1) + 1,
        },
      });

      if (input.labelIds.length > 0) {
        await tx.taskLabel.createMany({
          data: input.labelIds.map((labelId) => ({ taskId, labelId })),
          skipDuplicates: true,
        });
      }
      if (input.bookmarkIds.length > 0) {
        await tx.taskBookmark.createMany({
          data: input.bookmarkIds.map((bookmarkId) => ({ taskId, bookmarkId })),
          skipDuplicates: true,
        });
      }

      if (input.dueAt && input.dueAt.getTime() > Date.now() - 120_000) {
        const workspace = await tx.workspace.findUnique({
          where: { id: workspaceId },
          select: { owner: { select: { timezone: true } } },
        });
        const timezone = workspace?.owner?.timezone || 'UTC';
        const reminderId = newId();
        await tx.reminder.create({
          data: {
            id: reminderId,
            workspaceId,
            title: input.title,
            targetType: 'TASK',
            targetId: taskId,
            scheduledAt: input.dueAt,
            timezone,
            status: 'PENDING',
            isAutoDue: true,
          },
        });
        createdAutoReminder = { id: reminderId, scheduledAt: input.dueAt };
      }
    });

    if (createdAutoReminder && this.remindersQueue) {
      try {
        await this.remindersQueue.schedule(createdAutoReminder);
      } catch {
        // non-blocking
      }
    }

    return this.findById(workspaceId, taskId);
  }

  async update(
    workspaceId: string,
    taskId: string,
    input: UpdateTaskInput,
  ): Promise<TaskWithRelations | null> {
    let scheduledAutoReminder: { id: string; scheduledAt: Date } | null = null;

    await runSerializable(this.prisma, async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: taskId, workspaceId },
        select: {
          id: true,
          title: true,
          boardId: true,
          columnId: true,
          column: { select: { isDoneColumn: true } },
          completedAt: true,
          archivedAt: true,
          startAt: true,
          dueAt: true,
          recurrenceRule: true,
          recurrenceAnchor: true,
        },
      });
      if (!task) {
        throw new TaskNotFoundError();
      }

      const data: Prisma.TaskUncheckedUpdateInput = {};
      if (input.title !== undefined) {
        data.title = input.title;
      }
      if (input.description !== undefined) {
        data.description = input.description;
      }
      if (input.imageUrl !== undefined) {
        data.imageUrl = input.imageUrl;
      }
      if (input.priority !== undefined) {
        data.priority = input.priority as TaskPriority;
      }
      if (input.startAt !== undefined) {
        data.startAt = input.startAt;
      }
      if (input.dueAt !== undefined) {
        data.dueAt = input.dueAt;
      }
      if (input.recurrenceRule !== undefined) {
        data.recurrenceRule = input.recurrenceRule;
      }
      if (input.recurrenceAnchor !== undefined) {
        data.recurrenceAnchor = input.recurrenceAnchor;
      }

      let movedColumn = false;
      let columnDrivenCompletion: boolean | undefined;
      if (input.columnId !== undefined && input.columnId !== task.columnId) {
        if (task.archivedAt) {
          throw new TaskArchivedMoveError();
        }
        const column = await tx.boardColumn.findFirst({
          where: {
            id: input.columnId,
            boardId: task.boardId,
            board: { workspaceId },
          },
          select: { id: true, isDoneColumn: true },
        });
        if (!column) {
          throw new ColumnNotInBoardError();
        }
        const last = await tx.task.aggregate({
          where: { columnId: input.columnId, archivedAt: null },
          _max: { position: true },
        });
        data.columnId = input.columnId;
        data.position = (last._max.position ?? -1) + 1;
        movedColumn = true;
        if (input.isCompleted === undefined) {
          if (column.isDoneColumn && !task.column.isDoneColumn) {
            columnDrivenCompletion = true;
          } else if (!column.isDoneColumn && task.column.isDoneColumn) {
            columnDrivenCompletion = false;
          }
        }
      }

      const explicitOrColumnCompletion =
        input.isCompleted !== undefined
          ? input.isCompleted
          : columnDrivenCompletion;
      if (explicitOrColumnCompletion !== undefined) {
        data.completedAt = explicitOrColumnCompletion
          ? (task.completedAt ?? new Date())
          : null;
      }

      // Sync ONLY auto-generated due-date reminders (`isAutoDue: true`); manual
      // task reminders created by the user stay untouched until task deletion.
      const effectiveCompleted =
        explicitOrColumnCompletion !== undefined
          ? explicitOrColumnCompletion
          : task.completedAt !== null;
      const effectiveDueAt =
        input.dueAt !== undefined ? input.dueAt : task.dueAt;
      const isFutureDue =
        effectiveDueAt !== null &&
        effectiveDueAt.getTime() > Date.now() - 120_000;

      if (
        effectiveCompleted ||
        effectiveDueAt === null ||
        task.archivedAt !== null
      ) {
        await tx.reminder.updateMany({
          where: {
            workspaceId,
            targetType: 'TASK',
            targetId: taskId,
            status: 'PENDING',
            isAutoDue: true,
          },
          data: { status: 'CANCELLED', cancelledAt: new Date() },
        });
      } else if (
        input.dueAt !== undefined ||
        explicitOrColumnCompletion === false
      ) {
        const existing = await tx.reminder.findFirst({
          where: {
            workspaceId,
            targetType: 'TASK',
            targetId: taskId,
            status: 'PENDING',
            isAutoDue: true,
          },
        });
        const title = input.title ?? task.title;
        if (!isFutureDue) {
          if (existing) {
            await tx.reminder.update({
              where: { id: existing.id },
              data: { status: 'CANCELLED', cancelledAt: new Date() },
            });
          }
        } else if (existing) {
          await tx.reminder.update({
            where: { id: existing.id },
            data: {
              title,
              scheduledAt: effectiveDueAt,
            },
          });
          scheduledAutoReminder = {
            id: existing.id,
            scheduledAt: effectiveDueAt,
          };
        } else {
          const workspace = await tx.workspace.findUnique({
            where: { id: workspaceId },
            select: { owner: { select: { timezone: true } } },
          });
          const timezone = workspace?.owner?.timezone || 'UTC';
          const reminderId = newId();
          await tx.reminder.create({
            data: {
              id: reminderId,
              workspaceId,
              title,
              targetType: 'TASK',
              targetId: taskId,
              scheduledAt: effectiveDueAt,
              timezone,
              status: 'PENDING',
              isAutoDue: true,
            },
          });
          scheduledAutoReminder = {
            id: reminderId,
            scheduledAt: effectiveDueAt,
          };
        }
      } else if (input.title !== undefined) {
        await tx.reminder.updateMany({
          where: {
            workspaceId,
            targetType: 'TASK',
            targetId: taskId,
            status: 'PENDING',
            isAutoDue: true,
          },
          data: { title: input.title },
        });
      }

      if (Object.keys(data).length > 0) {
        await tx.task.update({ where: { id: taskId }, data });
      }

      if (movedColumn) {
        await this.reindexColumn(tx, task.columnId, taskId);
        await this.reindexColumn(tx, input.columnId as string);
      }

      if (input.labelIds !== undefined) {
        await tx.taskLabel.deleteMany({ where: { taskId } });
        if (input.labelIds.length > 0) {
          await tx.taskLabel.createMany({
            data: input.labelIds.map((labelId) => ({ taskId, labelId })),
            skipDuplicates: true,
          });
        }
      }

      if (input.bookmarkIds !== undefined) {
        await tx.taskBookmark.deleteMany({ where: { taskId } });
        if (input.bookmarkIds.length > 0) {
          await tx.taskBookmark.createMany({
            data: input.bookmarkIds.map((bookmarkId) => ({
              taskId,
              bookmarkId,
            })),
            skipDuplicates: true,
          });
        }
      }

      const effectiveRule =
        input.recurrenceRule !== undefined
          ? input.recurrenceRule
          : task.recurrenceRule;
      if (
        task.completedAt === null &&
        effectiveCompleted &&
        task.archivedAt === null &&
        effectiveRule
      ) {
        const spawnedReminder = await this.spawnNextRecurringTask(
          tx,
          workspaceId,
          taskId,
          (data.completedAt as Date | undefined) ?? new Date(),
        );
        if (spawnedReminder) {
          scheduledAutoReminder = spawnedReminder;
        }
      }
    });

    if (scheduledAutoReminder && this.remindersQueue) {
      try {
        await this.remindersQueue.schedule(scheduledAutoReminder);
      } catch {
        // non-blocking
      }
    }

    return this.findById(workspaceId, taskId);
  }

  /**
   * Drag-and-drop move. Reads active (non-archived) tasks in the affected
   * columns, resolves anchor or clamped index, and updates only changed
   * positions in a batched SQL statement inside one serializable transaction.
   */
  async move(
    workspaceId: string,
    taskId: string,
    targetColumnId: string,
    targetIndex: number,
    anchors?: { afterTaskId?: string; beforeTaskId?: string },
  ): Promise<TaskWithRelations | null> {
    let scheduledAutoReminder: { id: string; scheduledAt: Date } | null = null;

    await runSerializable(this.prisma, async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: taskId, workspaceId },
        select: {
          id: true,
          title: true,
          boardId: true,
          columnId: true,
          column: { select: { isDoneColumn: true } },
          position: true,
          dueAt: true,
          completedAt: true,
          archivedAt: true,
          recurrenceRule: true,
        },
      });
      if (!task) {
        throw new TaskNotFoundError();
      }
      if (task.archivedAt !== null) {
        throw new TaskArchivedMoveError();
      }

      const targetColumn = await tx.boardColumn.findFirst({
        where: {
          id: targetColumnId,
          boardId: task.boardId,
          board: { workspaceId },
        },
        select: { id: true, isDoneColumn: true },
      });
      if (!targetColumn) {
        throw new ColumnNotInBoardError();
      }

      const targetTasks = await tx.task.findMany({
        where: { columnId: targetColumnId, workspaceId, archivedAt: null },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, position: true },
      });
      const targetOrder = resolveTargetOrder(
        targetTasks.map((row) => row.id),
        taskId,
        targetIndex,
        anchors,
      );

      if (task.columnId === targetColumnId) {
        await this.applyBatchedPositions(tx, targetTasks, targetOrder);
        return;
      }

      const sourceTasks = await tx.task.findMany({
        where: { columnId: task.columnId, workspaceId, archivedAt: null },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, position: true },
      });
      const sourceOrder = sourceTasks
        .map((row) => row.id)
        .filter((id) => id !== taskId);

      const newTargetPos = targetOrder.indexOf(taskId);
      const updateData: Prisma.TaskUncheckedUpdateInput = {
        columnId: targetColumnId,
        position: newTargetPos >= 0 ? newTargetPos : 0,
      };
      if (targetColumn.isDoneColumn && !task.column.isDoneColumn) {
        updateData.completedAt = task.completedAt ?? new Date();
        await tx.reminder.updateMany({
          where: {
            workspaceId,
            targetType: 'TASK',
            targetId: taskId,
            status: 'PENDING',
            isAutoDue: true,
          },
          data: { status: 'CANCELLED', cancelledAt: new Date() },
        });
      } else if (!targetColumn.isDoneColumn && task.column.isDoneColumn) {
        updateData.completedAt = null;
        if (task.dueAt && task.dueAt.getTime() > Date.now() - 120_000) {
          const existingAuto = await tx.reminder.findFirst({
            where: {
              workspaceId,
              targetType: 'TASK',
              targetId: taskId,
              status: 'PENDING',
              isAutoDue: true,
            },
          });
          if (!existingAuto) {
            const workspace = await tx.workspace.findUnique({
              where: { id: workspaceId },
              select: { owner: { select: { timezone: true } } },
            });
            const reminderId = newId();
            await tx.reminder.create({
              data: {
                id: reminderId,
                workspaceId,
                title: task.title,
                targetType: 'TASK',
                targetId: taskId,
                scheduledAt: task.dueAt,
                timezone: workspace?.owner?.timezone || 'UTC',
                status: 'PENDING',
                isAutoDue: true,
              },
            });
            scheduledAutoReminder = { id: reminderId, scheduledAt: task.dueAt };
          }
        }
      }

      await tx.task.update({
        where: { id: taskId },
        data: updateData,
      });
      await this.applyBatchedPositions(tx, sourceTasks, sourceOrder);
      await this.applyBatchedPositions(
        tx,
        [...targetTasks, { id: taskId, position: newTargetPos }],
        targetOrder,
      );

      if (
        targetColumn.isDoneColumn &&
        !task.column.isDoneColumn &&
        task.completedAt === null &&
        task.recurrenceRule
      ) {
        const spawnedReminder = await this.spawnNextRecurringTask(
          tx,
          workspaceId,
          taskId,
          (updateData.completedAt as Date | undefined) ?? new Date(),
        );
        if (spawnedReminder) {
          scheduledAutoReminder = spawnedReminder;
        }
      }
    });

    if (scheduledAutoReminder && this.remindersQueue) {
      try {
        await this.remindersQueue.schedule(scheduledAutoReminder);
      } catch {
        // non-blocking
      }
    }

    return this.findById(workspaceId, taskId);
  }

  async delete(workspaceId: string, taskId: string): Promise<void> {
    await runSerializable(this.prisma, async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: taskId, workspaceId },
        select: { id: true, columnId: true },
      });
      if (!task) {
        throw new TaskNotFoundError();
      }
      // Reminders aimed at this task must not fire after it is gone.
      await tx.reminder.updateMany({
        where: {
          workspaceId,
          targetType: 'TASK',
          targetId: taskId,
          status: { in: ['PENDING', 'PROCESSING'] },
        },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
      await tx.task.delete({ where: { id: taskId } });
      await this.reindexColumn(tx, task.columnId);
    });
  }

  async archive(
    workspaceId: string,
    taskId: string,
  ): Promise<TaskWithRelations | null> {
    await runSerializable(this.prisma, async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: taskId, workspaceId },
        select: { id: true, columnId: true, archivedAt: true },
      });
      if (!task) {
        throw new TaskNotFoundError();
      }
      if (task.archivedAt) {
        return;
      }
      await tx.task.update({
        where: { id: taskId },
        data: { archivedAt: new Date() },
      });
      await tx.reminder.updateMany({
        where: {
          workspaceId,
          targetType: 'TASK',
          targetId: taskId,
          status: 'PENDING',
          isAutoDue: true,
        },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
      await this.reindexColumn(tx, task.columnId, taskId);
    });

    return this.prisma.task.findFirst({
      where: { id: taskId, workspaceId },
      include: taskInclude,
    });
  }

  async restore(
    workspaceId: string,
    taskId: string,
  ): Promise<TaskWithRelations | null> {
    let restoredReminder: { id: string; scheduledAt: Date } | null = null;

    await runSerializable(this.prisma, async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: taskId, workspaceId },
        select: {
          id: true,
          title: true,
          columnId: true,
          boardId: true,
          archivedAt: true,
          completedAt: true,
          dueAt: true,
        },
      });
      if (!task) {
        throw new TaskNotFoundError();
      }
      if (!task.archivedAt) {
        return;
      }

      let columnId = task.columnId;
      const columnExists = await tx.boardColumn.findFirst({
        where: { id: columnId, boardId: task.boardId },
        select: { id: true },
      });
      if (!columnExists) {
        const firstCol = await tx.boardColumn.findFirst({
          where: { boardId: task.boardId },
          orderBy: { position: 'asc' },
          select: { id: true },
        });
        if (firstCol) {
          columnId = firstCol.id;
        }
      }

      const position = await this.nextPosition(tx, columnId);
      await tx.task.update({
        where: { id: taskId },
        data: { archivedAt: null, columnId, position },
      });

      if (
        task.dueAt &&
        !task.completedAt &&
        task.dueAt.getTime() > Date.now()
      ) {
        const existingAuto = await tx.reminder.findFirst({
          where: {
            workspaceId,
            targetType: 'TASK',
            targetId: taskId,
            status: 'PENDING',
            isAutoDue: true,
          },
          select: { id: true },
        });
        if (!existingAuto) {
          const workspace = await tx.workspace.findUnique({
            where: { id: workspaceId },
            select: { owner: { select: { timezone: true } } },
          });
          const timezone = workspace?.owner?.timezone || 'UTC';
          const reminderId = newId();
          await tx.reminder.create({
            data: {
              id: reminderId,
              workspaceId,
              title: task.title,
              targetType: 'TASK',
              targetId: taskId,
              scheduledAt: task.dueAt,
              timezone,
              status: 'PENDING',
              isAutoDue: true,
            },
          });
          restoredReminder = { id: reminderId, scheduledAt: task.dueAt };
        }
      }
    });

    if (restoredReminder && this.remindersQueue) {
      try {
        await this.remindersQueue.schedule(restoredReminder);
      } catch {
        // non-blocking
      }
    }

    return this.prisma.task.findFirst({
      where: { id: taskId, workspaceId },
      include: taskInclude,
    });
  }

  // ---------------------------------------------------------------- checklist

  findChecklistItem(
    workspaceId: string,
    itemId: string,
  ): Promise<ChecklistItem | null> {
    return this.prisma.checklistItem.findFirst({
      where: { id: itemId, task: { workspaceId } },
    });
  }

  async createChecklistItem(
    workspaceId: string,
    taskId: string,
    text: string,
    position?: number,
    imageUrl?: string | null,
  ): Promise<ChecklistItem | null> {
    const itemId = newId();

    await runSerializable(this.prisma, async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: taskId, workspaceId },
        select: { id: true },
      });
      if (!task) {
        throw new TaskNotFoundError();
      }
      const items = await tx.checklistItem.findMany({
        where: { taskId },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: { id: true },
      });
      const ordered = insertAt(
        items.map((item) => item.id),
        itemId,
        position ?? items.length,
      );

      await tx.checklistItem.create({
        data: {
          id: itemId,
          taskId,
          text,
          imageUrl: imageUrl ?? null,
          position: ordered.indexOf(itemId),
        },
      });
      await this.applyChecklistPositions(tx, ordered);
      await this.syncTaskCompletionFromChecklist(tx, workspaceId, taskId);
    });

    return this.prisma.checklistItem.findFirst({
      where: { id: itemId, task: { workspaceId } },
    });
  }

  async updateChecklistItem(
    workspaceId: string,
    itemId: string,
    changes: {
      text?: string;
      imageUrl?: string | null;
      completed?: boolean;
      position?: number;
    },
  ): Promise<ChecklistItem | null> {
    await runSerializable(this.prisma, async (tx) => {
      const item = await tx.checklistItem.findFirst({
        where: { id: itemId, task: { workspaceId } },
        select: { id: true, taskId: true },
      });
      if (!item) {
        throw new ChecklistItemNotFoundError();
      }

      const data: Prisma.ChecklistItemUncheckedUpdateInput = {};
      if (changes.text !== undefined) {
        data.text = changes.text;
      }
      if (changes.imageUrl !== undefined) {
        data.imageUrl = changes.imageUrl;
      }
      if (changes.completed !== undefined) {
        data.completed = changes.completed;
      }
      if (changes.position !== undefined) {
        const items = await tx.checklistItem.findMany({
          where: { taskId: item.taskId },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
          select: { id: true },
        });
        const ordered = insertAt(
          items.map((row) => row.id),
          itemId,
          changes.position,
        );
        data.position = ordered.indexOf(itemId);
        await tx.checklistItem.update({ where: { id: itemId }, data });
        await this.applyChecklistPositions(tx, ordered);
      } else {
        await tx.checklistItem.update({ where: { id: itemId }, data });
      }

      if (changes.completed !== undefined) {
        await this.syncTaskCompletionFromChecklist(
          tx,
          workspaceId,
          item.taskId,
        );
      }
    });

    return this.prisma.checklistItem.findFirst({
      where: { id: itemId, task: { workspaceId } },
    });
  }

  async deleteChecklistItem(
    workspaceId: string,
    itemId: string,
  ): Promise<void> {
    await runSerializable(this.prisma, async (tx) => {
      const item = await tx.checklistItem.findFirst({
        where: { id: itemId, task: { workspaceId } },
        select: { id: true, taskId: true },
      });
      if (!item) {
        throw new ChecklistItemNotFoundError();
      }
      await tx.checklistItem.delete({ where: { id: itemId } });
      const remaining = await tx.checklistItem.findMany({
        where: { taskId: item.taskId },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: { id: true },
      });
      await this.applyChecklistPositions(
        tx,
        remaining.map((row) => row.id),
      );
      await this.syncTaskCompletionFromChecklist(tx, workspaceId, item.taskId);
    });
  }

  // ------------------------------------------------------------------ helpers

  private buildWhere(
    workspaceId: string,
    filters: TaskListFilters,
  ): Prisma.TaskWhereInput {
    const where: Prisma.TaskWhereInput = { workspaceId };
    if (filters.archived === true) {
      where.archivedAt = { not: null };
    } else {
      where.archivedAt = null;
    }
    if (filters.boardId) {
      where.boardId = filters.boardId;
    }
    if (filters.columnId) {
      where.columnId = filters.columnId;
    }
    if (filters.labelId) {
      where.labels = { some: { labelId: filters.labelId } };
    }
    if (filters.status === 'open') {
      where.completedAt = null;
    } else if (filters.status === 'completed') {
      where.completedAt = { not: null };
    }
    if (filters.priority) {
      where.priority = filters.priority as TaskPriority;
    }
    if (filters.due) {
      const now = new Date();
      if (filters.due === 'overdue') {
        where.dueAt = { lt: now };
        where.completedAt = null;
      } else if (filters.due === 'today') {
        const tz =
          filters.timezone && isValidTimeZone(filters.timezone)
            ? filters.timezone
            : 'UTC';
        const start = startOfDayUtc(now, tz);
        const nextDayStart = startOfNextDayUtc(now, tz);
        where.dueAt = { gte: start, lt: nextDayStart };
      } else if (filters.due === 'upcoming') {
        const weekAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
        where.dueAt = { gte: now, lte: weekAhead };
      } else if (filters.due === 'none') {
        where.dueAt = null;
      }
    }
    const search = filters.search?.trim();
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }
    return where;
  }

  /** Rewrites dense positions for active tasks in a column, optionally skipping one task. */
  private async reindexColumn(
    tx: Prisma.TransactionClient,
    columnId: string,
    excludedTaskId?: string,
  ): Promise<void> {
    const tasks = await tx.task.findMany({
      where: { columnId, archivedAt: null },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, position: true },
    });
    const ordered = tasks
      .map((task) => task.id)
      .filter((id) => id !== excludedTaskId);
    await this.applyBatchedPositions(tx, tasks, ordered);
  }

  private async applyBatchedPositions(
    tx: Prisma.TransactionClient,
    previousRows: ReadonlyArray<{ id: string; position: number }>,
    orderedIds: readonly string[],
  ): Promise<void> {
    const prevMap = new Map(previousRows.map((row) => [row.id, row.position]));
    const updates: Array<[string, number]> = [];
    for (let position = 0; position < orderedIds.length; position += 1) {
      const id = orderedIds[position];
      if (id && prevMap.get(id) !== position) {
        updates.push([id, position]);
      }
    }
    if (updates.length === 0) {
      return;
    }
    const values = Prisma.join(
      updates.map(([id, pos]) => Prisma.sql`(${id}::uuid, ${pos}::int)`),
    );
    await tx.$executeRaw(
      Prisma.sql`UPDATE "Task" AS t SET "position" = v.pos, "updatedAt" = (NOW() AT TIME ZONE 'UTC') FROM (VALUES ${values}) AS v(id, pos) WHERE t."id" = v.id`,
    );
  }

  private async syncTaskCompletionFromChecklist(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    taskId: string,
  ): Promise<void> {
    const items = await tx.checklistItem.findMany({
      where: { taskId },
      select: { completed: true },
    });
    if (items.length === 0) {
      return;
    }
    const allCompleted = items.every((entry) => entry.completed);
    const task = await tx.task.findUnique({
      where: { id: taskId },
      select: { completedAt: true },
    });
    if (allCompleted && task?.completedAt === null) {
      const completedAt = new Date();
      await tx.task.update({
        where: { id: taskId },
        data: { completedAt },
      });
      await tx.reminder.updateMany({
        where: {
          workspaceId,
          targetType: 'TASK',
          targetId: taskId,
          status: 'PENDING',
          isAutoDue: true,
        },
        data: { status: 'CANCELLED', cancelledAt: completedAt },
      });
      const spawnedReminder = await this.spawnNextRecurringTask(
        tx,
        workspaceId,
        taskId,
        completedAt,
      );
      if (spawnedReminder && this.remindersQueue) {
        void this.remindersQueue
          .schedule(spawnedReminder)
          .catch(() => undefined);
      }
    } else if (!allCompleted && task?.completedAt !== null) {
      await tx.task.update({
        where: { id: taskId },
        data: { completedAt: null },
      });
    }
  }

  private async applyChecklistPositions(
    tx: Prisma.TransactionClient,
    ordered: readonly string[],
  ): Promise<void> {
    let position = 0;
    for (const id of ordered) {
      await tx.checklistItem.update({ where: { id }, data: { position } });
      position += 1;
    }
  }

  private async nextPosition(
    tx: Prisma.TransactionClient,
    columnId: string,
  ): Promise<number> {
    const last = await tx.task.aggregate({
      where: { columnId, archivedAt: null },
      _max: { position: true },
    });
    return (last._max.position ?? -1) + 1;
  }

  /**
   * Spawns the next occurrence of a recurring task atomically inside the
   * completion transaction. Clears `recurrenceRule` on the finished instance so
   * toggling completion back and forth never spawns duplicate chains.
   */
  private async spawnNextRecurringTask(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    completedTaskId: string,
    completedAt: Date,
  ): Promise<{ id: string; scheduledAt: Date } | null> {
    const full = await tx.task.findFirst({
      where: { id: completedTaskId, workspaceId },
      include: {
        checklist: { orderBy: { position: 'asc' } },
        labels: { select: { labelId: true } },
        bookmarks: { select: { bookmarkId: true } },
        workspace: { select: { owner: { select: { timezone: true } } } },
      },
    });
    if (!full || !full.recurrenceRule) {
      return null;
    }

    const timezone = full.workspace.owner?.timezone || 'UTC';
    const anchor =
      full.recurrenceAnchor === 'COMPLETION_DATE' || !full.dueAt
        ? completedAt
        : full.dueAt;
    const nextDueAt = computeNextOccurrenceUtc(
      full.recurrenceRule,
      anchor,
      timezone,
    );
    if (!nextDueAt) {
      return null;
    }

    const nextStartAt =
      full.startAt && full.dueAt
        ? new Date(
            nextDueAt.getTime() -
              (full.dueAt.getTime() - full.startAt.getTime()),
          )
        : null;

    const targetCol =
      (await tx.boardColumn.findFirst({
        where: { boardId: full.boardId, isDoneColumn: false },
        orderBy: { position: 'asc' },
        select: { id: true },
      })) ??
      (await tx.boardColumn.findFirst({
        where: { boardId: full.boardId },
        orderBy: { position: 'asc' },
        select: { id: true },
      }));
    const targetColumnId = targetCol?.id ?? full.columnId;
    const nextPos = await this.nextPosition(tx, targetColumnId);
    const nextTaskId = newId();

    // Transfer recurrenceRule ownership to the freshly spawned active instance.
    await tx.task.update({
      where: { id: completedTaskId },
      data: { recurrenceRule: null },
    });

    await tx.task.create({
      data: {
        id: nextTaskId,
        workspaceId,
        boardId: full.boardId,
        columnId: targetColumnId,
        title: full.title,
        description: full.description,
        imageUrl: full.imageUrl,
        priority: full.priority,
        position: nextPos,
        startAt: nextStartAt,
        dueAt: nextDueAt,
        recurrenceRule: full.recurrenceRule,
        recurrenceAnchor: full.recurrenceAnchor,
      },
    });

    if (full.labels.length > 0) {
      await tx.taskLabel.createMany({
        data: full.labels.map((l) => ({
          taskId: nextTaskId,
          labelId: l.labelId,
        })),
        skipDuplicates: true,
      });
    }
    if (full.bookmarks.length > 0) {
      await tx.taskBookmark.createMany({
        data: full.bookmarks.map((b) => ({
          taskId: nextTaskId,
          bookmarkId: b.bookmarkId,
        })),
        skipDuplicates: true,
      });
    }
    if (full.checklist.length > 0) {
      await tx.checklistItem.createMany({
        data: full.checklist.map((item, idx) => ({
          id: newId(),
          taskId: nextTaskId,
          text: item.text,
          imageUrl: item.imageUrl,
          completed: false,
          position: idx,
        })),
      });
    }

    if (nextDueAt.getTime() > Date.now() - 120_000) {
      const reminderId = newId();
      await tx.reminder.create({
        data: {
          id: reminderId,
          workspaceId,
          title: full.title,
          targetType: 'TASK',
          targetId: nextTaskId,
          scheduledAt: nextDueAt,
          timezone,
          status: 'PENDING',
          isAutoDue: true,
        },
      });
      return { id: reminderId, scheduledAt: nextDueAt };
    }

    return null;
  }
}

function resolveTargetOrder(
  existingIds: readonly string[],
  movingTaskId: string,
  fallbackIndex: number,
  anchors?: { afterTaskId?: string; beforeTaskId?: string },
): string[] {
  const without = existingIds.filter((id) => id !== movingTaskId);
  if (anchors?.afterTaskId) {
    const idx = without.indexOf(anchors.afterTaskId);
    if (idx !== -1) {
      without.splice(idx + 1, 0, movingTaskId);
      return without;
    }
  }
  if (anchors?.beforeTaskId) {
    const idx = without.indexOf(anchors.beforeTaskId);
    if (idx !== -1) {
      without.splice(idx, 0, movingTaskId);
      return without;
    }
  }
  return insertAt(existingIds, movingTaskId, fallbackIndex);
}

export class TaskNotFoundError extends Error {
  constructor() {
    super('Task not found');
    this.name = 'TaskNotFoundError';
  }
}

export class ChecklistItemNotFoundError extends Error {
  constructor() {
    super('Checklist item not found');
    this.name = 'ChecklistItemNotFoundError';
  }
}

export class ColumnNotInBoardError extends Error {
  constructor() {
    super('The column does not belong to the given board');
    this.name = 'ColumnNotInBoardError';
  }
}

export class TaskArchivedMoveError extends Error {
  constructor() {
    super('Cannot move an archived task');
    this.name = 'TaskArchivedMoveError';
  }
}
