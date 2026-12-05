import { Injectable, Logger, Optional } from '@nestjs/common';
import {
  badRequest,
  conflict,
  notFound,
} from '../../common/errors/app-exception.js';
import {
  paginated,
  type PaginatedResult,
} from '../../common/utils/pagination.js';
import { normalizeRecurrenceRule } from '../../common/utils/recurrence.js';
import { BookmarksService } from '../bookmarks/bookmarks.service.js';
import type {
  CreateChecklistItemDto,
  UpdateChecklistItemDto,
} from './dto/checklist-item.dto.js';
import {
  toChecklistItemResponse,
  type ChecklistItemResponseDto,
} from './dto/checklist-item.response.js';
import type { CreateTaskDto } from './dto/create-task.dto.js';
import type { ListTasksQueryDto } from './dto/list-tasks-query.dto.js';
import type { MoveTaskDto } from './dto/move-task.dto.js';
import { toTaskResponse, type TaskResponseDto } from './dto/task.response.js';
import type { UpdateTaskDto } from './dto/update-task.dto.js';
import { LabelsService } from './labels.service.js';
import { TaskPolicy } from './policies/task.policy.js';
import {
  ChecklistItemNotFoundError,
  ColumnNotInBoardError,
  TaskArchivedMoveError,
  TaskNotFoundError,
  TasksRepository,
} from './tasks.repository.js';
import { DEFAULT_PAGE_SIZE } from './task.constants.js';
import { StorageService } from '../storage/storage.service.js';
import { RealtimeEventsService } from '../events/realtime-events.service.js';

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    private readonly tasksRepository: TasksRepository,
    private readonly labelsService: LabelsService,
    private readonly bookmarksService: BookmarksService,
    private readonly storageService: StorageService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {}

  async list(
    workspaceId: string,
    query: ListTasksQueryDto,
    timezone?: string,
  ): Promise<PaginatedResult<TaskResponseDto>> {
    const { items, total } = await this.tasksRepository.list(workspaceId, {
      boardId: query.boardId,
      columnId: query.columnId,
      labelId: query.labelId,
      status: query.status,
      priority: query.priority,
      due: query.due,
      archived: query.archived,
      search: query.search,
      page: query.page,
      limit: query.limit,
      timezone,
    });
    return paginated(
      items.map(toTaskResponse),
      total,
      query.page ?? 1,
      query.limit ?? DEFAULT_PAGE_SIZE,
    );
  }

  async get(workspaceId: string, taskId: string): Promise<TaskResponseDto> {
    const task = await this.tasksRepository.findById(workspaceId, taskId);
    if (!task) {
      throw notFound('Task not found');
    }
    return toTaskResponse(task);
  }

  async create(
    workspaceId: string,
    dto: CreateTaskDto,
  ): Promise<TaskResponseDto> {
    const labelIds = dto.labelIds ?? [];
    const bookmarkIds = dto.bookmarkIds ?? [];
    TaskPolicy.assertNoDuplicateIds(labelIds, 'labelIds');
    TaskPolicy.assertNoDuplicateIds(bookmarkIds, 'bookmarkIds');

    await this.labelsService.assertAllExist(workspaceId, labelIds);
    await this.bookmarksService.assertAllExist(workspaceId, bookmarkIds);

    const recurrenceRule = dto.recurrenceRule
      ? normalizeRecurrenceRule(dto.recurrenceRule)
      : null;

    const task = await this.run(() =>
      this.tasksRepository.create(workspaceId, {
        boardId: dto.boardId,
        columnId: dto.columnId,
        title: dto.title,
        description: dto.description,
        imageUrl: dto.imageUrl,
        priority: dto.priority,
        startAt: this.toIsoDate(dto.startAt, 'startAt'),
        dueAt: this.toIsoDate(dto.dueAt, 'dueAt'),
        recurrenceRule,
        recurrenceAnchor: recurrenceRule
          ? (dto.recurrenceAnchor ?? 'DUE_DATE')
          : null,
        labelIds,
        bookmarkIds,
      }),
    );
    if (!task) {
      throw notFound('Task not found');
    }
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'task',
      id: task.id,
      action: 'created',
    });
    return toTaskResponse(task);
  }

  async update(
    workspaceId: string,
    userId: string,
    taskId: string,
    dto: UpdateTaskDto,
  ): Promise<TaskResponseDto> {
    const labelIds = dto.labelIds;
    const bookmarkIds = dto.bookmarkIds;
    if (labelIds) {
      TaskPolicy.assertNoDuplicateIds(labelIds, 'labelIds');
      await this.labelsService.assertAllExist(workspaceId, labelIds);
    }
    if (bookmarkIds) {
      TaskPolicy.assertNoDuplicateIds(bookmarkIds, 'bookmarkIds');
      await this.bookmarksService.assertAllExist(workspaceId, bookmarkIds);
    }

    const oldImageUrl =
      dto.imageUrl !== undefined
        ? (await this.tasksRepository.findById(workspaceId, taskId))?.imageUrl
        : undefined;

    const recurrenceRule =
      dto.recurrenceRule === undefined
        ? undefined
        : dto.recurrenceRule
          ? normalizeRecurrenceRule(dto.recurrenceRule)
          : null;

    const task = await this.run(() =>
      this.tasksRepository.update(workspaceId, taskId, {
        title: dto.title,
        description: dto.description,
        imageUrl: dto.imageUrl,
        priority: dto.priority,
        startAt: this.toIsoDate(dto.startAt, 'startAt'),
        dueAt: this.toIsoDate(dto.dueAt, 'dueAt'),
        recurrenceRule,
        recurrenceAnchor: recurrenceRule === null ? null : dto.recurrenceAnchor,
        isCompleted: dto.isCompleted,
        columnId: dto.columnId,
        labelIds,
        bookmarkIds,
      }),
    );
    if (!task) {
      throw notFound('Task not found');
    }

    if (oldImageUrl && oldImageUrl !== dto.imageUrl) {
      await this.cleanupOldImage(userId, oldImageUrl);
    }

    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'task',
      id: task.id,
      action: 'updated',
    });
    return toTaskResponse(task);
  }

  async remove(
    workspaceId: string,
    userId: string,
    taskId: string,
  ): Promise<void> {
    const existing = await this.tasksRepository.findById(workspaceId, taskId);
    await this.run(() => this.tasksRepository.delete(workspaceId, taskId));
    const imagesToClean = [
      existing?.imageUrl,
      ...(existing?.checklist.map((item) => item.imageUrl) ?? []),
    ].filter((url): url is string => Boolean(url));
    for (const url of imagesToClean) {
      await this.cleanupOldImage(userId, url);
    }
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'task',
      id: taskId,
      action: 'deleted',
    });
  }

  async archive(workspaceId: string, taskId: string): Promise<TaskResponseDto> {
    const task = await this.run(() =>
      this.tasksRepository.archive(workspaceId, taskId),
    );
    if (!task) {
      throw notFound('Task not found');
    }
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'task',
      id: task.id,
      action: 'updated',
    });
    return toTaskResponse(task);
  }

  async restore(workspaceId: string, taskId: string): Promise<TaskResponseDto> {
    const task = await this.run(() =>
      this.tasksRepository.restore(workspaceId, taskId),
    );
    if (!task) {
      throw notFound('Task not found');
    }
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'task',
      id: task.id,
      action: 'updated',
    });
    return toTaskResponse(task);
  }

  async move(
    workspaceId: string,
    taskId: string,
    dto: MoveTaskDto,
  ): Promise<TaskResponseDto> {
    const task = await this.run(() =>
      this.tasksRepository.move(workspaceId, taskId, dto.columnId, dto.index, {
        afterTaskId: dto.afterTaskId,
        beforeTaskId: dto.beforeTaskId,
      }),
    );
    if (!task) {
      throw notFound('Task not found');
    }
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'task',
      id: task.id,
      action: 'updated',
    });
    return toTaskResponse(task);
  }

  // ---------------------------------------------------------------- checklist

  async addChecklistItem(
    workspaceId: string,
    taskId: string,
    dto: CreateChecklistItemDto,
  ): Promise<ChecklistItemResponseDto> {
    const item = await this.run(() =>
      this.tasksRepository.createChecklistItem(
        workspaceId,
        taskId,
        dto.text,
        dto.position,
        dto.imageUrl,
      ),
    );
    if (!item) {
      throw notFound('Checklist item not found');
    }
    return toChecklistItemResponse(item);
  }

  async updateChecklistItem(
    workspaceId: string,
    userId: string,
    itemId: string,
    dto: UpdateChecklistItemDto,
  ): Promise<ChecklistItemResponseDto> {
    const oldImageUrl =
      dto.imageUrl !== undefined
        ? (await this.tasksRepository.findChecklistItem(workspaceId, itemId))
            ?.imageUrl
        : undefined;
    const item = await this.run(() =>
      this.tasksRepository.updateChecklistItem(workspaceId, itemId, dto),
    );
    if (!item) {
      throw notFound('Checklist item not found');
    }
    if (oldImageUrl && oldImageUrl !== dto.imageUrl) {
      await this.cleanupOldImage(userId, oldImageUrl);
    }
    return toChecklistItemResponse(item);
  }

  async removeChecklistItem(
    workspaceId: string,
    userId: string,
    itemId: string,
  ): Promise<void> {
    const existing = await this.tasksRepository.findChecklistItem(
      workspaceId,
      itemId,
    );
    await this.run(() =>
      this.tasksRepository.deleteChecklistItem(workspaceId, itemId),
    );
    if (existing?.imageUrl) {
      await this.cleanupOldImage(userId, existing.imageUrl);
    }
  }

  // ------------------------------------------------------------------ helpers

  private async cleanupOldImage(
    userId: string,
    imageUrl: string,
  ): Promise<void> {
    const key = this.storageService.extractKeyFromUrl(imageUrl);
    if (!key) return;
    const normalized = key.replace(/^\/+/, '');
    // Strictly only clean up R2 objects owned by the authenticated user.
    if (
      normalized.includes('..') ||
      normalized.includes('\\') ||
      normalized.includes('\0') ||
      !normalized.startsWith(`uploads/${userId}/`)
    ) {
      return;
    }

    // Do not delete an image still shared by another task/checklist (e.g. recurring task instance).
    if (await this.tasksRepository.isImageUrlReferenced(imageUrl)) {
      return;
    }

    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const deleted = await this.storageService.deleteFile(userId, normalized);
      if (deleted) return;
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
      }
    }
    this.logger.warn(
      `Orphaned task image could not be deleted from R2 after ${maxAttempts} attempts: ${normalized}`,
    );
  }

  private toIsoDate(
    value: string | null | undefined,
    fieldName: string,
  ): Date | null | undefined {
    if (value === undefined || value === null) {
      return value;
    }
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw badRequest(`${fieldName} must be a valid ISO 8601 instant`);
    }
    return parsed;
  }

  private async run<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof TaskNotFoundError) {
        throw notFound('Task not found');
      }
      if (error instanceof ChecklistItemNotFoundError) {
        throw notFound('Checklist item not found');
      }
      if (error instanceof TaskArchivedMoveError) {
        throw conflict(error.message);
      }
      if (error instanceof ColumnNotInBoardError) {
        throw badRequest(error.message, [
          { field: 'columnId', message: 'column does not belong to the board' },
        ]);
      }
      throw error;
    }
  }
}
