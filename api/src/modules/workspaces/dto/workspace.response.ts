import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { Workspace } from '../../../generated/prisma/client.js';

export class WorkspaceResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'My workspace' })
  name!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiPropertyOptional()
  taskCount?: number;

  @ApiPropertyOptional()
  boardCount?: number;

  @ApiPropertyOptional()
  bookmarkCount?: number;
}

export function toWorkspaceResponse(
  workspace: Workspace & {
    _count?: { tasks?: number; boards?: number; bookmarks?: number };
  },
): WorkspaceResponseDto {
  return {
    id: workspace.id,
    name: workspace.name,
    createdAt: workspace.createdAt.toISOString(),
    taskCount: workspace._count?.tasks,
    boardCount: workspace._count?.boards,
    bookmarkCount: workspace._count?.bookmarks,
  };
}
