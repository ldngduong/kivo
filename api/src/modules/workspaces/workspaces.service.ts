import { Injectable } from '@nestjs/common';
import type { WorkspaceWithCounts } from './workspaces.repository.js';
import { WorkspacesRepository } from './workspaces.repository.js';
import { badRequest, notFound } from '../../common/errors/app-exception.js';
import type {
  CreateWorkspaceDto,
  UpdateWorkspaceDto,
} from './dto/workspace.dto.js';

@Injectable()
export class WorkspacesService {
  constructor(private readonly workspacesRepository: WorkspacesRepository) {}

  async list(ownerId: string): Promise<WorkspaceWithCounts[]> {
    return this.workspacesRepository.findAllByOwnerId(ownerId);
  }

  async getById(
    workspaceId: string,
    ownerId?: string,
  ): Promise<WorkspaceWithCounts> {
    const workspace = await this.workspacesRepository.findById(workspaceId);
    if (!workspace || (ownerId && workspace.ownerId !== ownerId)) {
      throw notFound('Workspace not found');
    }
    return workspace;
  }

  async create(
    ownerId: string,
    dto: CreateWorkspaceDto,
  ): Promise<WorkspaceWithCounts> {
    return this.workspacesRepository.create(ownerId, dto.name);
  }

  async update(
    workspaceId: string,
    ownerId: string,
    dto: UpdateWorkspaceDto,
  ): Promise<WorkspaceWithCounts> {
    const existing = await this.getById(workspaceId, ownerId);
    if (dto.name === undefined) {
      return existing;
    }
    return this.workspacesRepository.update(workspaceId, dto.name);
  }

  async delete(workspaceId: string, ownerId: string): Promise<void> {
    const outcome = await this.workspacesRepository.deleteOwned(
      workspaceId,
      ownerId,
    );
    if (outcome === 'not_found') {
      throw notFound('Workspace not found');
    }
    if (outcome === 'last_workspace') {
      throw badRequest('Cannot delete the only workspace');
    }
  }
}
