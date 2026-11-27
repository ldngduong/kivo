import { Injectable } from '@nestjs/common';
import {
  conflict,
  ErrorCode,
  notFound,
} from '../../common/errors/app-exception.js';
import { isUniqueConstraintViolation } from '../../common/utils/prisma-errors.js';
import type { CreateLabelDto, UpdateLabelDto } from './dto/label.dto.js';
import {
  type LabelResponseDto,
  toLabelResponse,
} from './dto/label.response.js';
import { LabelsRepository } from './labels.repository.js';

@Injectable()
export class LabelsService {
  constructor(private readonly labelsRepository: LabelsRepository) {}

  async list(workspaceId: string): Promise<LabelResponseDto[]> {
    const labels = await this.labelsRepository.list(workspaceId);
    return labels.map(toLabelResponse);
  }

  async create(
    workspaceId: string,
    dto: CreateLabelDto,
  ): Promise<LabelResponseDto> {
    try {
      const label = await this.labelsRepository.create(
        workspaceId,
        dto.name,
        dto.color,
      );
      return toLabelResponse(label);
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw conflict(
          'A label with this name already exists',
          ErrorCode.DuplicateResource,
        );
      }
      throw error;
    }
  }

  async update(
    workspaceId: string,
    id: string,
    dto: UpdateLabelDto,
  ): Promise<LabelResponseDto> {
    try {
      const label = await this.labelsRepository.update(workspaceId, id, dto);
      if (!label) {
        throw notFound('Label not found');
      }
      return toLabelResponse(label);
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw conflict(
          'A label with this name already exists',
          ErrorCode.DuplicateResource,
        );
      }
      throw error;
    }
  }

  async delete(workspaceId: string, id: string): Promise<void> {
    const deleted = await this.labelsRepository.delete(workspaceId, id);
    if (!deleted) {
      throw notFound('Label not found');
    }
  }

  /** Every id must exist in this workspace; unknown ids are a client error. */
  async assertAllExist(
    workspaceId: string,
    ids: readonly string[],
  ): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    const found = await this.labelsRepository.findByIds(workspaceId, ids);
    if (found.length !== new Set(ids).size) {
      const known = new Set(found.map((label) => label.id));
      throw notFound(
        `Unknown label ids: ${ids.filter((id) => !known.has(id)).join(', ')}`,
      );
    }
  }
}
