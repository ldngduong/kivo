import { Injectable, Optional } from '@nestjs/common';
import type {
  InboxConvertTarget,
  InboxSource,
  Prisma,
} from '../../generated/prisma/client.js';
import {
  badRequest,
  conflict,
  notFound,
} from '../../common/errors/app-exception.js';
import { newId } from '../../common/utils/id.js';
import {
  paginated,
  type PaginatedResult,
} from '../../common/utils/pagination.js';
import { cleanText } from '../../common/utils/text.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import {
  BookmarksService,
  normalizeHttpUrl,
} from '../bookmarks/bookmarks.service.js';
import { NotesService } from '../notes/notes.service.js';
import { TasksService } from '../tasks/tasks.service.js';
import { RealtimeEventsService } from '../events/realtime-events.service.js';
import type {
  ConvertInboxItemDto,
  CreateInboxItemDto,
  ListInboxQueryDto,
} from './dto/inbox.dto.js';
import {
  toInboxItemResponse,
  type InboxItemResponseDto,
} from './dto/inbox.response.js';

const URL_IN_TEXT_PATTERN = /https?:\/\/[^\s<>()]+/i;

@Injectable()
export class InboxService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tasksService: TasksService,
    private readonly bookmarksService: BookmarksService,
    private readonly notesService: NotesService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {}

  async list(
    workspaceId: string,
    query: ListInboxQueryDto,
  ): Promise<PaginatedResult<InboxItemResponseDto>> {
    const status = query.status ?? 'unprocessed';
    const where: Prisma.InboxItemWhereInput = { workspaceId };
    if (status === 'unprocessed') {
      where.processedAt = null;
    } else if (status === 'processed') {
      where.processedAt = { not: null };
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 50;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.inboxItem.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.inboxItem.count({ where }),
    ]);

    return paginated(items.map(toInboxItemResponse), total, page, limit);
  }

  async create(
    workspaceId: string,
    dto: CreateInboxItemDto,
  ): Promise<InboxItemResponseDto> {
    const normalizedUrl = dto.url ? normalizeHttpUrl(dto.url) : null;
    const item = await this.prisma.inboxItem.create({
      data: {
        id: newId(),
        workspaceId,
        content: dto.content.trim(),
        url: normalizedUrl,
        source: (dto.source ?? 'WEB') as InboxSource,
      },
    });
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'inbox',
      id: item.id,
      action: 'created',
    });
    return toInboxItemResponse(item);
  }

  async remove(workspaceId: string, id: string): Promise<void> {
    const res = await this.prisma.inboxItem.deleteMany({
      where: { id, workspaceId },
    });
    if (res.count === 0) {
      throw notFound('Inbox item not found');
    }
    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'inbox',
      id,
      action: 'deleted',
    });
  }

  async convert(
    workspaceId: string,
    userId: string,
    id: string,
    dto: ConvertInboxItemDto,
  ): Promise<InboxItemResponseDto> {
    const item = await this.prisma.inboxItem.findFirst({
      where: { id, workspaceId },
    });
    if (!item) {
      throw notFound('Inbox item not found');
    }
    if (item.processedAt) {
      throw conflict('This inbox item has already been converted');
    }

    // Atomically claim the item so concurrent requests cannot create duplicates.
    const claimed = await this.prisma.inboxItem.updateMany({
      where: { id, workspaceId, processedAt: null },
      data: { processedAt: new Date() },
    });
    if (claimed.count === 0) {
      throw conflict('This inbox item has already been converted');
    }

    const firstLine =
      item.content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean) ?? item.content.trim();
    const derivedTitle = cleanText(dto.title || firstLine, 160) || 'Untitled';

    let convertedId: string;

    try {
      if (dto.target === 'TASK') {
        let boardId = dto.boardId;
        let columnId = dto.columnId;

        // If columnId is provided without boardId, derive its actual boardId.
        if (columnId && !boardId) {
          const col = await this.prisma.boardColumn.findFirst({
            where: { id: columnId, board: { workspaceId } },
            select: { boardId: true },
          });
          if (!col) {
            throw badRequest('Column not found in workspace');
          }
          boardId = col.boardId;
        }

        if (!boardId || !columnId) {
          const board = await this.prisma.board.findFirst({
            where: {
              workspaceId,
              ...(boardId ? { id: boardId } : {}),
            },
            orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
            include: {
              columns: { orderBy: { position: 'asc' } },
            },
          });
          if (!board || board.columns.length === 0) {
            throw badRequest(
              'Workspace has no board column available for tasks',
            );
          }
          boardId = board.id;
          columnId =
            columnId ??
            board.columns.find((col) => !col.isDoneColumn)?.id ??
            board.columns[0].id;
        }

        const description =
          item.url && !item.content.includes(item.url)
            ? `${item.content}\n\n${item.url}`
            : item.content !== derivedTitle
              ? item.content
              : undefined;

        const task = await this.tasksService.create(workspaceId, {
          boardId,
          columnId,
          title: derivedTitle,
          description,
        });
        convertedId = task.id;
      } else if (dto.target === 'BOOKMARK') {
        const candidateUrl =
          item.url ?? URL_IN_TEXT_PATTERN.exec(item.content)?.[0];
        if (!candidateUrl) {
          throw badRequest(
            'Inbox item does not contain a valid http(s) URL to convert into a bookmark',
          );
        }
        const bookmark = await this.bookmarksService.create(
          workspaceId,
          {
            url: candidateUrl,
            title: dto.title || undefined,
            collectionId: dto.collectionId,
            tags: dto.tags,
          },
          userId,
        );
        convertedId = bookmark.id;
      } else {
        const bodyContent =
          item.url && !item.content.includes(item.url)
            ? `${item.content}\n\n${item.url}`
            : item.content;
        const note = await this.notesService.create(workspaceId, {
          title: cleanText(dto.title || firstLine, 200) || 'Quick Note',
          content: bodyContent,
          tags: dto.tags,
        });
        convertedId = note.id;
      }
    } catch (error) {
      // Release atomic claim if entity creation failed.
      await this.prisma.inboxItem
        .updateMany({
          where: { id, workspaceId, convertedId: null },
          data: { processedAt: null },
        })
        .catch(() => undefined);
      throw error;
    }

    const updated = await this.prisma.inboxItem.update({
      where: { id },
      data: {
        convertedType: dto.target as InboxConvertTarget,
        convertedId,
      },
    });

    void this.realtimeEvents?.publishForWorkspace(workspaceId, {
      entity: 'inbox',
      id: updated.id,
      action: 'updated',
    });
    return toInboxItemResponse(updated);
  }
}
