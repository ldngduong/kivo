import { Injectable } from '@nestjs/common';
import type {
  Board,
  BoardColumn,
  Prisma,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { newId } from '../../common/utils/id.js';
import {
  applyPositions,
  insertAt,
  runSerializable,
} from '../../common/utils/transaction.js';
import type {
  BoardColumnWithCount,
  BoardWithColumns,
} from './dto/board.response.js';

const boardInclude = {
  columns: {
    orderBy: { position: 'asc' },
    include: { _count: { select: { tasks: true } } },
  },
} satisfies Prisma.BoardInclude;

const columnInclude = {
  _count: { select: { tasks: true } },
} satisfies Prisma.BoardColumnInclude;

@Injectable()
export class BoardsRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(workspaceId: string): Promise<BoardWithColumns[]> {
    return this.prisma.board.findMany({
      where: { workspaceId },
      include: boardInclude,
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
  }

  findById(workspaceId: string, id: string): Promise<BoardWithColumns | null> {
    return this.prisma.board.findFirst({
      where: { id, workspaceId },
      include: boardInclude,
    });
  }

  findBoard(workspaceId: string, id: string): Promise<Board | null> {
    return this.prisma.board.findFirst({ where: { id, workspaceId } });
  }

  async create(
    workspaceId: string,
    name: string,
    columnNames: readonly string[],
  ): Promise<BoardWithColumns> {
    const boardId = newId();
    const columnIds = columnNames.map(() => newId());

    await runSerializable(this.prisma, async (tx) => {
      const aggregate = await tx.board.aggregate({
        where: { workspaceId },
        _max: { position: true },
      });
      await tx.board.create({
        data: {
          id: boardId,
          workspaceId,
          name,
          position: (aggregate._max.position ?? -1) + 1,
        },
      });
      if (columnNames.length > 0) {
        await tx.boardColumn.createMany({
          data: columnNames.map((columnName, position) => ({
            id: columnIds[position],
            boardId,
            name: columnName,
            position,
          })),
        });
      }
    });

    const created = await this.findById(workspaceId, boardId);
    if (!created) {
      throw new Error('Board creation failed: row missing after commit');
    }
    return created;
  }

  async update(
    workspaceId: string,
    id: string,
    changes: { name?: string; position?: number },
  ): Promise<BoardWithColumns | null> {
    await runSerializable(this.prisma, async (tx) => {
      const boards = await tx.board.findMany({
        where: { workspaceId },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: { id: true },
      });
      const ids = boards.map((board) => board.id);
      if (!ids.includes(id)) {
        // The transaction must fail so the caller can map it to a 404.
        throw new BoardNotFoundError();
      }
      if (changes.position !== undefined) {
        const ordered = insertAt(ids, id, changes.position);
        await applyPositions(ordered, (boardId, position) =>
          tx.board.update({ where: { id: boardId }, data: { position } }),
        );
      }
      if (changes.name !== undefined) {
        await tx.board.update({ where: { id }, data: { name: changes.name } });
      }
    });

    return this.findById(workspaceId, id);
  }

  async delete(workspaceId: string, id: string): Promise<void> {
    await runSerializable(this.prisma, async (tx) => {
      const board = await tx.board.findFirst({
        where: { id, workspaceId },
        select: { id: true },
      });
      if (!board) {
        throw new BoardNotFoundError();
      }
      // Columns, tasks, checklists and task-label links cascade from here.
      await tx.board.delete({ where: { id } });
      const remaining = await tx.board.findMany({
        where: { workspaceId },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: { id: true },
      });
      await applyPositions(
        remaining.map((row) => row.id),
        (boardId, position) =>
          tx.board.update({ where: { id: boardId }, data: { position } }),
      );
    });
  }

  // ------------------------------------------------------------------ columns

  findColumn(
    workspaceId: string,
    columnId: string,
  ): Promise<(BoardColumn & { _count: { tasks: number } }) | null> {
    return this.prisma.boardColumn.findFirst({
      where: { id: columnId, board: { workspaceId } },
      include: columnInclude,
    });
  }

  async createColumn(
    workspaceId: string,
    boardId: string,
    name: string,
    position?: number,
  ): Promise<BoardColumnWithCount | null> {
    const columnId = newId();

    await runSerializable(this.prisma, async (tx) => {
      const board = await tx.board.findFirst({
        where: { id: boardId, workspaceId },
        select: { id: true },
      });
      if (!board) {
        throw new BoardNotFoundError();
      }
      const columns = await tx.boardColumn.findMany({
        where: { boardId },
        orderBy: { position: 'asc' },
        select: { id: true },
      });
      const ordered = insertAt(
        columns.map((column) => column.id),
        columnId,
        position ?? columns.length,
      );

      await tx.boardColumn.create({
        data: {
          id: columnId,
          boardId,
          name,
          position: ordered.indexOf(columnId),
        },
      });
      await applyPositions(ordered, (id, index) =>
        tx.boardColumn.update({ where: { id }, data: { position: index } }),
      );
    });

    return this.findColumn(workspaceId, columnId);
  }

  async updateColumn(
    workspaceId: string,
    columnId: string,
    changes: { name?: string; position?: number },
  ): Promise<BoardColumnWithCount | null> {
    await runSerializable(this.prisma, async (tx) => {
      const column = await tx.boardColumn.findFirst({
        where: { id: columnId, board: { workspaceId } },
        select: { id: true, boardId: true },
      });
      if (!column) {
        throw new BoardNotFoundError();
      }

      if (changes.position !== undefined) {
        const columns = await tx.boardColumn.findMany({
          where: { boardId: column.boardId },
          orderBy: { position: 'asc' },
          select: { id: true },
        });
        const ordered = insertAt(
          columns.map((row) => row.id),
          columnId,
          changes.position,
        );
        await applyPositions(ordered, (id, position) =>
          tx.boardColumn.update({ where: { id }, data: { position } }),
        );
      }

      if (changes.name !== undefined) {
        await tx.boardColumn.update({
          where: { id: columnId },
          data: { name: changes.name },
        });
      }
    });

    return this.findColumn(workspaceId, columnId);
  }

  countTasksInColumn(workspaceId: string, columnId: string): Promise<number> {
    return this.prisma.task.count({ where: { columnId, workspaceId } });
  }

  async deleteColumn(workspaceId: string, columnId: string): Promise<void> {
    await runSerializable(this.prisma, async (tx) => {
      const column = await tx.boardColumn.findFirst({
        where: { id: columnId, board: { workspaceId } },
        select: { id: true, boardId: true },
      });
      if (!column) {
        throw new BoardNotFoundError();
      }
      await tx.boardColumn.delete({ where: { id: columnId } });
      const remaining = await tx.boardColumn.findMany({
        where: { boardId: column.boardId },
        orderBy: { position: 'asc' },
        select: { id: true },
      });
      await applyPositions(
        remaining.map((row) => row.id),
        (id, position) =>
          tx.boardColumn.update({ where: { id }, data: { position } }),
      );
    });
  }

  /**
   * Applies a full column order. The caller has already verified that the ids
   * are a permutation of the board's columns.
   */
  async reorderColumns(
    workspaceId: string,
    boardId: string,
    columnIds: readonly string[],
  ): Promise<BoardColumnWithCount[]> {
    await runSerializable(this.prisma, async (tx) => {
      const board = await tx.board.findFirst({
        where: { id: boardId, workspaceId },
        select: { id: true },
      });
      if (!board) {
        throw new BoardNotFoundError();
      }
      const existing = await tx.boardColumn.findMany({
        where: { boardId },
        select: { id: true },
      });
      const existingIds = new Set(existing.map((column) => column.id));
      const isPermutation =
        existingIds.size === columnIds.length &&
        columnIds.every((id) => existingIds.has(id)) &&
        new Set(columnIds).size === columnIds.length;
      if (!isPermutation) {
        throw new InvalidColumnOrderError();
      }
      await applyPositions(columnIds, (id, position) =>
        tx.boardColumn.update({ where: { id }, data: { position } }),
      );
    });

    return this.prisma.boardColumn.findMany({
      where: { boardId },
      include: columnInclude,
      orderBy: { position: 'asc' },
    });
  }
}

/** Internal signals raised inside a transaction, translated by the service. */
export class BoardNotFoundError extends Error {
  constructor() {
    super('Board or column not found');
    this.name = 'BoardNotFoundError';
  }
}

export class InvalidColumnOrderError extends Error {
  constructor() {
    super('columnIds must contain every column of the board exactly once');
    this.name = 'InvalidColumnOrderError';
  }
}
