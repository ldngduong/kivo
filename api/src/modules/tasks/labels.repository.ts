import { Injectable } from '@nestjs/common';
import type { Label } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { newId } from '../../common/utils/id.js';

@Injectable()
export class LabelsRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(workspaceId: string): Promise<Label[]> {
    return this.prisma.label.findMany({
      where: { workspaceId },
      orderBy: { name: 'asc' },
    });
  }

  findById(workspaceId: string, id: string): Promise<Label | null> {
    return this.prisma.label.findFirst({ where: { id, workspaceId } });
  }

  findByIds(workspaceId: string, ids: readonly string[]): Promise<Label[]> {
    if (ids.length === 0) {
      return Promise.resolve([]);
    }
    return this.prisma.label.findMany({
      where: { workspaceId, id: { in: [...ids] } },
      select: {
        id: true,
        name: true,
        color: true,
        createdAt: true,
        workspaceId: true,
      },
    });
  }

  create(workspaceId: string, name: string, color: string): Promise<Label> {
    return this.prisma.label.create({
      data: { id: newId(), workspaceId, name, color },
    });
  }

  async update(
    workspaceId: string,
    id: string,
    changes: { name?: string; color?: string },
  ): Promise<Label | null> {
    const existing = await this.findById(workspaceId, id);
    if (!existing) {
      return null;
    }
    return this.prisma.label.update({ where: { id }, data: changes });
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    const existing = await this.findById(workspaceId, id);
    if (!existing) {
      return false;
    }
    await this.prisma.label.delete({ where: { id } });
    return true;
  }
}
