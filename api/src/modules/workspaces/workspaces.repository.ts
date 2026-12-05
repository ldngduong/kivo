import { Injectable } from '@nestjs/common';
import type { Workspace } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { newId } from '../../common/utils/id.js';
import { runSerializable } from '../../common/utils/transaction.js';
import {
  DEFAULT_BOARD_NAME,
  DEFAULT_COLUMN_NAMES,
  isDefaultDoneColumnName,
} from './workspace-defaults.js';

export type WorkspaceWithCounts = Workspace & {
  _count?: {
    tasks?: number;
    boards?: number;
    bookmarks?: number;
  };
};

@Injectable()
export class WorkspacesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<WorkspaceWithCounts | null> {
    return this.prisma.workspace.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            tasks: true,
            boards: true,
            bookmarks: true,
          },
        },
      },
    });
  }

  findAllByOwnerId(ownerId: string): Promise<WorkspaceWithCounts[]> {
    return this.prisma.workspace.findMany({
      where: { ownerId },
      orderBy: { createdAt: 'asc' },
      include: {
        _count: {
          select: {
            tasks: true,
            boards: true,
            bookmarks: true,
          },
        },
      },
    });
  }

  countByOwnerId(ownerId: string): Promise<number> {
    return this.prisma.workspace.count({ where: { ownerId } });
  }

  async create(ownerId: string, name: string): Promise<WorkspaceWithCounts> {
    const workspaceId = newId();
    const boardId = newId();

    await this.prisma.$transaction(async (tx) => {
      await tx.workspace.create({
        data: {
          id: workspaceId,
          ownerId,
          name,
        },
      });

      await tx.board.create({
        data: {
          id: boardId,
          workspaceId,
          name: DEFAULT_BOARD_NAME,
          position: 0,
        },
      });

      await tx.boardColumn.createMany({
        data: DEFAULT_COLUMN_NAMES.map((colName, position) => ({
          id: newId(),
          boardId,
          name: colName,
          position,
          isDoneColumn: isDefaultDoneColumnName(colName),
        })),
      });
    });

    const created = await this.findById(workspaceId);
    if (!created) {
      throw new Error('Workspace creation failed');
    }
    return created;
  }

  async update(id: string, name: string): Promise<WorkspaceWithCounts> {
    return this.prisma.workspace.update({
      where: { id },
      data: { name },
      include: {
        _count: {
          select: {
            tasks: true,
            boards: true,
            bookmarks: true,
          },
        },
      },
    });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.workspace.delete({ where: { id } });
  }

  async deleteOwned(
    id: string,
    ownerId: string,
  ): Promise<'deleted' | 'not_found' | 'last_workspace'> {
    return runSerializable<'deleted' | 'not_found' | 'last_workspace'>(
      this.prisma,
      async (tx) => {
        const workspace = await tx.workspace.findFirst({
          where: { id, ownerId },
          select: { id: true },
        });
        if (!workspace) {
          return 'not_found';
        }
        const total = await tx.workspace.count({ where: { ownerId } });
        if (total <= 1) {
          return 'last_workspace';
        }
        await tx.personalAccessToken.updateMany({
          where: { userId: ownerId, defaultWorkspaceId: id },
          data: { defaultWorkspaceId: null },
        });
        await tx.workspace.delete({ where: { id } });
        return 'deleted';
      },
    );
  }
}
