import { Injectable, InternalServerErrorException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type {
  InstallOwnerInput,
  UserWithWorkspace,
} from './users.repository.js';
import { UsersRepository } from './users.repository.js';
import type { SessionUser } from '../../common/types/request-context.js';
import {
  badRequest,
  ErrorCode,
  notFound,
} from '../../common/errors/app-exception.js';
import { isValidTimeZone } from '../../common/utils/time-zone.js';
import { cleanText } from '../../common/utils/text.js';

@Injectable()
export class UsersService {
  constructor(private readonly usersRepository: UsersRepository) {}

  /** Loads the owner for the session guard, including their workspace id. */
  async findAuthenticatedUser(
    userId: string,
    requestedWorkspaceId?: string,
  ): Promise<SessionUser | null> {
    const user = await this.usersRepository.findWithWorkspaceById(userId);
    return user ? toSessionUser(user, requestedWorkspaceId) : null;
  }

  findOwner(): Promise<UserWithWorkspace | null> {
    return this.usersRepository.findOwner();
  }

  findByEmail(email: string): Promise<UserWithWorkspace | null> {
    return this.usersRepository.findByEmail(email);
  }

  findById(id: string): Promise<UserWithWorkspace | null> {
    return this.usersRepository.findWithWorkspaceById(id);
  }

  count(): Promise<number> {
    return this.usersRepository.count();
  }

  /** Install step: the one and only owner, with workspace and default board. */
  provisionInstallOwner(input: InstallOwnerInput): Promise<UserWithWorkspace> {
    return this.usersRepository.provisionInstallOwner(input);
  }

  updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
    return this.usersRepository.updatePasswordHash(userId, passwordHash);
  }

  /** Profile fields the owner may change from Settings. */
  updateProfileFields(
    userId: string,
    data: Prisma.UserUpdateInput,
  ): Promise<UserWithWorkspace> {
    return this.usersRepository.updateProfile(userId, data);
  }

  async updateProfile(
    userId: string,
    input: {
      displayName?: string;
      timezone?: string;
      preferredLocale?: 'vi' | 'en';
    },
  ): Promise<UserWithWorkspace> {
    const data: {
      displayName?: string;
      timezone?: string;
      preferredLocale?: string;
    } = {};

    if (input.displayName !== undefined) {
      const displayName = cleanText(input.displayName, 80);
      if (displayName.length === 0) {
        throw badRequest('Display name cannot be empty');
      }
      data.displayName = displayName;
    }

    if (input.timezone !== undefined) {
      if (!isValidTimeZone(input.timezone)) {
        throw badRequest(
          `"${input.timezone}" is not a valid IANA timezone`,
          undefined,
          ErrorCode.TimezoneInvalid,
        );
      }
      data.timezone = input.timezone;
    }

    if (input.preferredLocale !== undefined) {
      data.preferredLocale = input.preferredLocale;
    }

    return this.usersRepository.updateProfile(userId, data);
  }
}

export function toSessionUser(
  user: UserWithWorkspace,
  requestedWorkspaceId?: string,
): SessionUser {
  if (!user.workspaces || user.workspaces.length === 0) {
    throw new InternalServerErrorException(
      'Owner has no workspace; run the seed or re-provision the account',
    );
  }
  let activeWs = user.workspaces[0];
  if (requestedWorkspaceId) {
    const matched = user.workspaces.find((w) => w.id === requestedWorkspaceId);
    if (!matched) {
      throw notFound('Workspace not found', ErrorCode.WorkspaceNotFound);
    }
    activeWs = matched;
  }

  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    timezone: user.timezone,
    preferredLocale: user.preferredLocale ?? 'vi',
    workspaceId: activeWs.id,
  };
}
