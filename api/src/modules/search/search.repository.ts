import { Injectable } from '@nestjs/common';
import type { Bookmark, Task } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

@Injectable()
export class SearchRepository {
  constructor(private readonly prisma: PrismaService) {}

  searchTasks(
    workspaceId: string,
    term: string,
    limit: number,
  ): Promise<Task[]> {
    return this.prisma.task.findMany({
      where: {
        workspaceId,
        OR: [
          { title: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
        ],
      },
      orderBy: [{ completedAt: 'asc' }, { updatedAt: 'desc' }],
      take: limit,
    });
  }

  searchBookmarks(
    workspaceId: string,
    term: string,
    limit: number,
  ): Promise<Bookmark[]> {
    return this.prisma.bookmark.findMany({
      where: {
        workspaceId,
        OR: [
          { title: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
          { url: { contains: term, mode: 'insensitive' } },
        ],
      },
      orderBy: [{ createdAt: 'desc' }],
      take: limit,
    });
  }
}
