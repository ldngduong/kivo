import { Injectable, Optional } from '@nestjs/common';
import {
  Prisma,
  type ChecklistItem,
  type TaskPriority,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RemindersQueue } from '../../jobs/reminders.queue.js';
import { newId } from '../../common/utils/id.js';
import {
  insertAt,
  runSerializable,
} from '../../common/utils/transaction.js';
import {
  DEFAULT_PAGE_SIZE,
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
  dueAt?: Date | null;
  labelIds: string[];
  bookmarkIds: string[];
}

export interface UpdateTaskInput {
  title?: string;
  description?: string | null;
  imageUrl?: string | null;
  priority?: TaskPriorityValue;
  dueAt?: Date | null;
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

  async create(
    workspaceId: string,
    input: CreateTaskInput,
  ): Promise<TaskWithRelations | null> {
    const taskId = newId();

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
          dueAt: input.dueAt ?? null,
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

      if (input.dueAt) {
        const workspace = await tx.workspace.findUnique({
          where: { id: workspaceId },
          select: { owner: { select: { timezone: true } } },
        });
        const timezone = workspace?.owner?.timezone || 'Asia/Ho_Chi_Minh';
        await tx.reminder.create({
          data: {
            id: newId(),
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
      }
    });

    if (input.dueAt && this.remindersQueue) {
      try {
        const reminder = await this.prisma.reminder.findFirst({
          where: {
            targetType: 'TASK',
            targetId: taskId,
            status: 'PENDING',
            isAutoDue: true,
          },
        });
        if (reminder) {
          await this.remindersQueue.schedule(reminder);
        }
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
    let shouldScheduleReminder = false;

    await runSerializable(this.prisma, async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: taskId, workspaceId },
        select: {
          id: true,
          title: true,
          boardId: true,
          columnId: true,
          completedAt: true,
          dueAt: true,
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
      if (input.isCompleted !== undefined) {
        data.completedAt = input.isCompleted ? new Date() : null;
      }
      if (input.dueAt !== undefined) {
        data.dueAt = input.dueAt;
      }

      // Sync ONLY auto-generated due-date reminders (`isAutoDue: true`); manual
      // task reminders created by the user stay untouched until task deletion.
      const effectiveCompleted =
        input.isCompleted !== undefined
          ? input.isCompleted
          : task.completedAt !== null;
      const effectiveDueAt =
        input.dueAt !== undefined ? input.dueAt : task.dueAt;

      if (effectiveCompleted || effectiveDueAt === null) {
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
      } else if (input.dueAt !== undefined || input.isCompleted === false) {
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
        if (existing) {
          await tx.reminder.update({
            where: { id: existing.id },
            data: {
              title,
              scheduledAt: effectiveDueAt,
            },
          });
          shouldScheduleReminder = true;
        } else if (
          input.dueAt !== undefined ||
          effectiveDueAt.getTime() > Date.now()
        ) {
          const workspace = await tx.workspace.findUnique({
            where: { id: workspaceId },
            select: { owner: { select: { timezone: true } } },
          });
          const timezone = workspace?.owner?.timezone || 'UTC';
          await tx.reminder.create({
            data: {
              id: newId(),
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
          shouldScheduleReminder = true;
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

      let movedColumn = false;
      if (input.columnId !== undefined && input.columnId !== task.columnId) {
        const column = await tx.boardColumn.findFirst({
          where: {
            id: input.columnId,
            boardId: task.boardId,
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
        data.columnId = input.columnId;
        data.position = (last._max.position ?? -1) + 1;
        movedColumn = true;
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
    });

    if (shouldScheduleReminder && this.remindersQueue) {
      try {
        const reminder = await this.prisma.reminder.findFirst({
          where: {
            targetType: 'TASK',
            targetId: taskId,
            status: 'PENDING',
            isAutoDue: true,
          },
        });
        if (reminder) {
          await this.remindersQueue.schedule(reminder);
        }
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
    await runSerializable(this.prisma, async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: taskId, workspaceId },
        select: { id: true, boardId: true, columnId: true, position: true },
      });
      if (!task) {
        throw new TaskNotFoundError();
      }

      const targetColumn = await tx.boardColumn.findFirst({
        where: {
          id: targetColumnId,
          boardId: task.boardId,
          board: { workspaceId },
        },
        select: { id: true },
      });
      if (!targetColumn) {
        throw new ColumnNotInBoardError();
      }

      const targetTasks = await tx.task.findMany({
        where: { columnId: targetColumnId, workspaceId, archivedAt: null },
        orderBy: taskOrderBy,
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
        orderBy: taskOrderBy,
        select: { id: true, position: true },
      });
      const sourceOrder = sourceTasks
        .map((row) => row.id)
        .filter((id) => id !== taskId);

      const newTargetPos = targetOrder.indexOf(taskId);
      await tx.task.update({
        where: { id: taskId },
        data: {
          columnId: targetColumnId,
          position: newTargetPos >= 0 ? newTargetPos : 0,
        },
      });
      await this.applyBatchedPositions(tx, sourceTasks, sourceOrder);
      await this.applyBatchedPositions(
        tx,
        [...targetTasks, { id: taskId, position: newTargetPos }],
        targetOrder,
      );
    });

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
          status: 'PENDING',
        },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
      await tx.task.delete({ where: { id: taskId } });
      await this.reindexColumn(tx, task.columnId);
    });
  }

  async archive(workspaceId: string, taskId: string): Promise<TaskWithRelations | null> {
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
      await this.reindexColumn(tx, task.columnId, taskId);
    });

    return this.prisma.task.findFirst({
      where: { id: taskId, workspaceId },
      include: taskInclude,
    });
  }

  async restore(workspaceId: string, taskId: string): Promise<TaskWithRelations | null> {
    await runSerializable(this.prisma, async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: taskId, workspaceId },
        select: { id: true, columnId: true, boardId: true, archivedAt: true },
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
    });

    return this.prisma.task.findFirst({
      where: { id: taskId, workspaceId },
      include: taskInclude,
    });
  }

  // ---------------------------------------------------------------- checklist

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
    });

    return this.prisma.checklistItem.findFirst({
      where: { id: itemId, task: { workspaceId } },
    });
  }

  async updateChecklistItem(
    workspaceId: string,
    itemId: string,
    changes: { text?: string; imageUrl?: string | null; completed?: boolean; position?: number },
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
        return;
      }

      await tx.checklistItem.update({ where: { id: itemId }, data });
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
      Prisma.sql`UPDATE "Task" AS t SET "position" = v.pos, "updatedAt" = NOW() FROM (VALUES ${values}) AS v(id, pos) WHERE t."id" = v.id`,
    );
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
