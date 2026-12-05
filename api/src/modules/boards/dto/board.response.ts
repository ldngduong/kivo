import { ApiProperty } from '@nestjs/swagger';
import type { Board, BoardColumn } from '../../../generated/prisma/client.js';

export type BoardColumnWithCount = BoardColumn & { _count?: { tasks: number } };
export type BoardWithColumns = Board & { columns: BoardColumnWithCount[] };

export class BoardColumnResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'To do' })
  name!: string;

  @ApiProperty({ example: 0 })
  position!: number;

  @ApiProperty({ example: false })
  isDoneColumn!: boolean;

  @ApiProperty({ example: 3, description: 'Number of tasks in this column' })
  taskCount!: number;
}

export class BoardResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'My board' })
  name!: string;

  @ApiProperty({ example: 0 })
  position!: number;

  @ApiProperty({ type: [BoardColumnResponseDto] })
  columns!: BoardColumnResponseDto[];

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export function toColumnResponse(
  column: BoardColumnWithCount,
): BoardColumnResponseDto {
  return {
    id: column.id,
    name: column.name,
    position: column.position,
    isDoneColumn: column.isDoneColumn,
    taskCount: column._count?.tasks ?? 0,
  };
}

export function toBoardResponse(board: BoardWithColumns): BoardResponseDto {
  return {
    id: board.id,
    name: board.name,
    position: board.position,
    columns: [...board.columns]
      .sort((left, right) => left.position - right.position)
      .map(toColumnResponse),
    createdAt: board.createdAt.toISOString(),
    updatedAt: board.updatedAt.toISOString(),
  };
}
