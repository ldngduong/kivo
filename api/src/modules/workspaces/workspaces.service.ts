import { Injectable } from '@nestjs/common';
import type { WorkspaceWithCounts } from './workspaces.repository.js';
import { WorkspacesRepository } from './workspaces.repository.js';
import {
  badRequest,
  forbidden,
  notFound,
} from '../../common/errors/app-exception.js';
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
    if (!workspace) {
      throw notFound('Không tìm thấy không gian làm việc');
    }
    if (ownerId && workspace.ownerId !== ownerId) {
      throw forbidden('Bạn không có quyền truy cập không gian làm việc này');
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
    await this.getById(workspaceId, ownerId);
    return this.workspacesRepository.update(
      workspaceId,
      dto.name ?? 'Untitled Workspace',
    );
  }

  async delete(workspaceId: string, ownerId: string): Promise<void> {
    await this.getById(workspaceId, ownerId);
    const count = await this.workspacesRepository.countByOwnerId(ownerId);
    if (count <= 1) {
      throw badRequest('Không thể xóa không gian làm việc duy nhất');
    }
    await this.workspacesRepository.delete(workspaceId);
  }
}
