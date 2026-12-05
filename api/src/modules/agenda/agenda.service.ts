import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import {
  addLocalDays,
  isValidTimeZone,
  startOfDayUtc,
  startOfNextDayUtc,
} from '../../common/utils/time-zone.js';
import type {
  AgendaReminderDto,
  AgendaResponseDto,
  AgendaTaskDto,
} from './dto/agenda.response.js';

@Injectable()
export class AgendaService {
  constructor(private readonly prisma: PrismaService) {}

  async getAgenda(
    ownerId: string,
    ownerTimezone: string,
    workspaceFilterId?: string,
  ): Promise<AgendaResponseDto> {
    const timezone = isValidTimeZone(ownerTimezone) ? ownerTimezone : 'UTC';
    const now = new Date();
    const todayStart = startOfDayUtc(now, timezone);
    const tomorrowStart = startOfNextDayUtc(now, timezone);
    const upcomingEnd = addLocalDays(tomorrowStart, 7, timezone);

    const rawWorkspaces = await this.prisma.workspace.findMany({
      where: { ownerId },
      orderBy: [{ createdAt: 'asc' }],
      select: { id: true, name: true },
    });
    const workspaces = rawWorkspaces.map((ws, idx) => ({
      id: ws.id,
      name: ws.name,
      slug:
        ws.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || ws.id.slice(0, 8),
      isDefault: idx === 0,
    }));
    const workspaceNameById = new Map(workspaces.map((ws) => [ws.id, ws.name]));
    const scopedWorkspaceIds = workspaceFilterId
      ? workspaces
          .filter((ws) => ws.id === workspaceFilterId)
          .map((ws) => ws.id)
      : workspaces.map((ws) => ws.id);

    if (scopedWorkspaceIds.length === 0) {
      return {
        timezone,
        generatedAt: now.toISOString(),
        workspaces,
        overdueTasks: [],
        todayTasks: [],
        upcomingTasks: [],
        pendingReminders: [],
      };
    }

    const [tasks, reminders] = await Promise.all([
      this.prisma.task.findMany({
        where: {
          workspaceId: { in: scopedWorkspaceIds },
          archivedAt: null,
          completedAt: null,
          dueAt: { not: null, lt: upcomingEnd },
        },
        orderBy: [{ dueAt: 'asc' }, { priority: 'desc' }],
        take: 200,
        select: {
          id: true,
          workspaceId: true,
          boardId: true,
          columnId: true,
          title: true,
          priority: true,
          startAt: true,
          dueAt: true,
          recurrenceRule: true,
          checklist: { select: { completed: true } },
        },
      }),
      this.prisma.reminder.findMany({
        where: {
          workspaceId: { in: scopedWorkspaceIds },
          status: 'PENDING',
          scheduledAt: { lt: upcomingEnd },
        },
        orderBy: { scheduledAt: 'asc' },
        take: 100,
        select: {
          id: true,
          workspaceId: true,
          title: true,
          targetType: true,
          targetId: true,
          scheduledAt: true,
          timezone: true,
          recurrenceRule: true,
        },
      }),
    ]);

    const overdueTasks: AgendaTaskDto[] = [];
    const todayTasks: AgendaTaskDto[] = [];
    const upcomingTasks: AgendaTaskDto[] = [];

    for (const task of tasks) {
      if (!task.dueAt) continue;
      const dto: AgendaTaskDto = {
        id: task.id,
        workspaceId: task.workspaceId,
        workspaceName: workspaceNameById.get(task.workspaceId) ?? '',
        boardId: task.boardId,
        columnId: task.columnId,
        title: task.title,
        priority: task.priority,
        startAt: task.startAt?.toISOString() ?? null,
        dueAt: task.dueAt.toISOString(),
        recurrenceRule: task.recurrenceRule ?? null,
        checklistDone: task.checklist.filter((c) => c.completed).length,
        checklistTotal: task.checklist.length,
      };

      const dueMs = task.dueAt.getTime();
      if (dueMs < todayStart.getTime()) {
        overdueTasks.push(dto);
      } else if (dueMs < tomorrowStart.getTime()) {
        todayTasks.push(dto);
      } else {
        upcomingTasks.push(dto);
      }
    }

    const pendingReminders: AgendaReminderDto[] = reminders.map((rem) => ({
      id: rem.id,
      workspaceId: rem.workspaceId,
      workspaceName: workspaceNameById.get(rem.workspaceId) ?? '',
      title: rem.title,
      targetType: rem.targetType,
      targetId: rem.targetId,
      scheduledAt: rem.scheduledAt.toISOString(),
      timezone: rem.timezone,
      recurrenceRule: rem.recurrenceRule ?? null,
    }));

    return {
      timezone,
      generatedAt: now.toISOString(),
      workspaces,
      overdueTasks,
      todayTasks,
      upcomingTasks,
      pendingReminders,
    };
  }
}
