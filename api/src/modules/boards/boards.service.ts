import { Injectable } from '@nestjs/common';
import {
  badRequest,
  conflict,
  ErrorCode,
  notFound,
} from '../../common/errors/app-exception.js';
import type {
  CreateBoardDto,
  CreateColumnDto,
  UpdateBoardDto,
  UpdateColumnDto,
} from './dto/board.dto.js';
import type { ReorderColumnsDto } from './dto/reorder-columns.dto.js';
import {
  type BoardColumnResponseDto,
  type BoardResponseDto,
  toBoardResponse,
  toColumnResponse,
} from './dto/board.response.js';
import {
  BoardNotFoundError,
  BoardsRepository,
  ColumnNotEmptyError,
  InvalidColumnOrderError,
  LastColumnError,
  TooManyColumnsError,
} from './boards.repository.js';
import { DEFAULT_COLUMN_NAMES } from '../workspaces/workspace-defaults.js';

@Injectable()
export class BoardsService {
  constructor(private readonly boardsRepository: BoardsRepository) {}

  async list(workspaceId: string): Promise<BoardResponseDto[]> {
    const boards = await this.boardsRepository.list(workspaceId);
    return boards.map(toBoardResponse);
  }

  async create(
    workspaceId: string,
    dto: CreateBoardDto,
  ): Promise<BoardResponseDto> {
    const columnNames = (dto.columns ?? [...DEFAULT_COLUMN_NAMES])
      .map((name) => name.trim())
      .filter((name) => name.length > 0);
    if (columnNames.length === 0) {
      throw badRequest('A board needs at least one column');
    }
    const board = await this.boardsRepository.create(
      workspaceId,
      dto.name,
      columnNames,
    );
    return toBoardResponse(board);
  }

  async update(
    workspaceId: string,
    boardId: string,
    dto: UpdateBoardDto,
  ): Promise<BoardResponseDto> {
    const board = await this.run(() =>
      this.boardsRepository.update(workspaceId, boardId, dto),
    );
    if (!board) {
      throw notFound('Board not found');
    }
    return toBoardResponse(board);
  }

  async delete(workspaceId: string, boardId: string): Promise<void> {
    await this.run(() => this.boardsRepository.delete(workspaceId, boardId));
  }

  async createColumn(
    workspaceId: string,
    boardId: string,
    dto: CreateColumnDto,
  ): Promise<BoardColumnResponseDto> {
    const column = await this.run(() =>
      this.boardsRepository.createColumn(
        workspaceId,
        boardId,
        dto.name,
        dto.position,
        dto.isDoneColumn,
      ),
    );
    if (!column) {
      throw notFound('Column not found');
    }
    return toColumnResponse(column);
  }

  async updateColumn(
    workspaceId: string,
    columnId: string,
    dto: UpdateColumnDto,
  ): Promise<BoardColumnResponseDto> {
    const column = await this.run(() =>
      this.boardsRepository.updateColumn(workspaceId, columnId, dto),
    );
    if (!column) {
      throw notFound('Column not found');
    }
    return toColumnResponse(column);
  }

  async deleteColumn(workspaceId: string, columnId: string): Promise<void> {
    await this.run(() =>
      this.boardsRepository.deleteColumn(workspaceId, columnId),
    );
  }

  async reorderColumns(
    workspaceId: string,
    dto: ReorderColumnsDto,
  ): Promise<BoardColumnResponseDto[]> {
    const columns = await this.run(() =>
      this.boardsRepository.reorderColumns(
        workspaceId,
        dto.boardId,
        dto.columnIds,
      ),
    );
    return columns.map(toColumnResponse);
  }

  private async run<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof BoardNotFoundError) {
        throw notFound('Board or column not found');
      }
      if (error instanceof ColumnNotEmptyError) {
        throw conflict(error.message, ErrorCode.ColumnNotEmpty, {
          taskCount: error.taskCount,
        });
      }
      if (
        error instanceof InvalidColumnOrderError ||
        error instanceof LastColumnError ||
        error instanceof TooManyColumnsError
      ) {
        throw badRequest(error.message);
      }
      throw error;
    }
  }
}
