import { Injectable } from '@nestjs/common';
import type { Prisma, User } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { newId } from '../../common/utils/id.js';
import { runSerializable } from '../../common/utils/transaction.js';
import {
  DEFAULT_BOARD_NAME,
  DEFAULT_COLUMN_NAMES,
  DEFAULT_WORKSPACE_NAME,
  isDefaultDoneColumnName,
} from '../workspaces/workspace-defaults.js';

export type UserWithWorkspace = User & {
  workspaces: Array<{ id: string; name: string }>;
};

export interface InstallOwnerInput {
  email: string;
  passwordHash: string;
  displayName: string;
  timezone: string;
}

/** Raised when a second install/setup attempt races an existing owner. */
export class AlreadyInstalledError extends Error {
  constructor() {
    super('This instance already has an owner');
    this.name = 'AlreadyInstalledError';
  }
}

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findWithWorkspaceById(id: string): Promise<UserWithWorkspace | null> {
    return this.prisma.user.findUnique({
      where: { id },
      include: {
        workspaces: {
          select: { id: true, name: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  /** The MVP admits exactly one owner, so "the" user is the oldest row. */
  findOwner(): Promise<UserWithWorkspace | null> {
    return this.prisma.user.findFirst({
      include: {
        workspaces: {
          select: { id: true, name: true },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  findByEmail(email: string): Promise<UserWithWorkspace | null> {
    return this.prisma.user.findUnique({
      where: { email },
      include: {
        workspaces: {
          select: { id: true, name: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  count(): Promise<number> {
    return this.prisma.user.count();
  }

  async updateProfile(
    id: string,
    data: Prisma.UserUpdateInput,
  ): Promise<UserWithWorkspace> {
    return this.prisma.user.update({
      where: { id },
      data,
      include: {
        workspaces: {
          select: { id: true, name: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.prisma.user.update({ where: { id }, data: { passwordHash } });
  }

  /**
   * Install step: creates the only user, their workspace and the default board
   * with its columns in one transaction.
   *
   * The instance is single-owner, so the transaction first checks that no user
   * exists. `SERIALIZABLE` isolation makes two concurrent setup requests
   * conflict; the loser retries and sees the winner, raising
   * `AlreadyInstalledError` instead of creating a second account.
   */
  async provisionInstallOwner(
    input: InstallOwnerInput,
  ): Promise<UserWithWorkspace> {
    const userId = newId();
    const workspaceId = newId();
    const boardId = newId();

    await runSerializable(this.prisma, async (tx: Prisma.TransactionClient) => {
      const existing = await tx.user.count();
      if (existing > 0) {
        throw new AlreadyInstalledError();
      }

      await tx.user.create({
        data: {
          id: userId,
          email: input.email,
          passwordHash: input.passwordHash,
          displayName: input.displayName,
          timezone: input.timezone,
        },
      });

      await tx.workspace.create({
        data: {
          id: workspaceId,
          ownerId: userId,
          name: DEFAULT_WORKSPACE_NAME,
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
        data: DEFAULT_COLUMN_NAMES.map((name, position) => ({
          id: newId(),
          boardId,
          name,
          position,
          isDoneColumn: isDefaultDoneColumnName(name),
        })),
      });
    });

    const created = await this.findWithWorkspaceById(userId);
    if (!created) {
      throw new Error(
        'Owner provisioning failed: user row missing after commit',
      );
    }
    return created;
  }
}
