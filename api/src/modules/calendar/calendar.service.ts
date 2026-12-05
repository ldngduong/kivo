import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../config/configuration.js';
import { notFound } from '../../common/errors/app-exception.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type {
  CalendarFeedSettingsResponseDto,
  CalendarFeedTokenResponseDto,
} from './dto/calendar.response.js';

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function formatIcsUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

/**
 * Folds long RFC 5545 content lines at 75 UTF-8 octets on code-point boundaries
 * using CRLF + single space so multi-byte Vietnamese/emoji text stays valid.
 */
function foldIcsLine(line: string): string {
  if (Buffer.byteLength(line, 'utf8') <= 75) {
    return line;
  }
  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  let limit = 75;

  for (const ch of line) {
    const chBytes = Buffer.byteLength(ch, 'utf8');
    if (currentBytes + chBytes > limit && current.length > 0) {
      chunks.push(chunks.length === 0 ? current : ` ${current}`);
      current = ch;
      currentBytes = chBytes;
      limit = 74; // account for leading folding space
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) {
    chunks.push(chunks.length === 0 ? current : ` ${current}`);
  }
  return chunks.join('\r\n');
}

@Injectable()
export class CalendarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
  ) {}

  async getSettings(userId: string): Promise<CalendarFeedSettingsResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { calendarFeedTokenHash: true },
    });
    return { enabled: Boolean(user?.calendarFeedTokenHash) };
  }

  async generateToken(
    userId: string,
    requestOrigin?: string,
  ): Promise<CalendarFeedTokenResponseDto> {
    const token = randomBytes(32).toString('base64url');
    const hash = sha256Hex(token);

    await this.prisma.user.update({
      where: { id: userId },
      data: { calendarFeedTokenHash: hash },
    });

    const feedPath = `/api/v1/calendar/${token}.ics`;
    const base = (requestOrigin || this.config.frontendBaseUrl).replace(
      /\/+$/,
      '',
    );
    return {
      enabled: true,
      feedPath,
      feedUrl: `${base}${feedPath}`,
    };
  }

  async revokeToken(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { calendarFeedTokenHash: null },
    });
  }

  async renderIcsFeed(rawToken: string): Promise<string> {
    const token = rawToken.replace(/\.ics$/i, '').trim();
    if (!token || token.length < 16 || token.length > 128) {
      throw notFound('Calendar feed not found');
    }

    const hash = sha256Hex(token);
    const user = await this.prisma.user.findUnique({
      where: { calendarFeedTokenHash: hash },
      select: { id: true, timezone: true },
    });
    if (!user) {
      throw notFound('Calendar feed not found');
    }

    const workspaces = await this.prisma.workspace.findMany({
      where: { ownerId: user.id },
      select: { id: true, name: true },
    });
    const wsIds = workspaces.map((w) => w.id);
    const wsNames = new Map(workspaces.map((w) => [w.id, w.name]));

    const [tasks, reminders] = await Promise.all([
      this.prisma.task.findMany({
        where: {
          workspaceId: { in: wsIds },
          archivedAt: null,
          completedAt: null,
          dueAt: { not: null },
        },
        orderBy: { dueAt: 'asc' },
        take: 500,
        select: {
          id: true,
          workspaceId: true,
          title: true,
          description: true,
          priority: true,
          startAt: true,
          dueAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.reminder.findMany({
        where: {
          workspaceId: { in: wsIds },
          status: 'PENDING',
        },
        orderBy: { scheduledAt: 'asc' },
        take: 500,
        select: {
          id: true,
          workspaceId: true,
          title: true,
          targetType: true,
          targetId: true,
          scheduledAt: true,
          updatedAt: true,
        },
      }),
    ]);

    const appUrl = this.config.frontendBaseUrl.replace(/\/+$/, '');
    const nowStamp = formatIcsUtc(new Date());
    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Kivo Workspace//Private Calendar Feed//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:Kivo Workspace',
      `X-WR-TIMEZONE:${escapeIcsText(user.timezone || 'UTC')}`,
    ];

    for (const task of tasks) {
      if (!task.dueAt) continue;
      const start =
        task.startAt && task.startAt.getTime() < task.dueAt.getTime()
          ? task.startAt
          : task.dueAt;
      const end =
        task.startAt && task.startAt.getTime() < task.dueAt.getTime()
          ? task.dueAt
          : new Date(task.dueAt.getTime() + 30 * 60_000);
      const wsName = wsNames.get(task.workspaceId) ?? 'Kivo';
      const link = `${appUrl}/tasks?workspaceId=${encodeURIComponent(task.workspaceId)}&taskId=${encodeURIComponent(task.id)}`;
      const desc = [
        `[${wsName}] Priority: ${task.priority}`,
        task.description?.slice(0, 400) ?? '',
        link,
      ]
        .filter(Boolean)
        .join('\n');

      lines.push(
        'BEGIN:VEVENT',
        `UID:task-${task.id}@kivo`,
        `DTSTAMP:${nowStamp}`,
        `LAST-MODIFIED:${formatIcsUtc(task.updatedAt)}`,
        `DTSTART:${formatIcsUtc(start)}`,
        `DTEND:${formatIcsUtc(end)}`,
        `SUMMARY:${escapeIcsText(`[Task] ${task.title}`)}`,
        `DESCRIPTION:${escapeIcsText(desc)}`,
        `URL:${link}`,
        'END:VEVENT',
      );
    }

    for (const rem of reminders) {
      const end = new Date(rem.scheduledAt.getTime() + 15 * 60_000);
      const wsName = wsNames.get(rem.workspaceId) ?? 'Kivo';
      const link = `${appUrl}/reminders?workspaceId=${encodeURIComponent(rem.workspaceId)}`;
      lines.push(
        'BEGIN:VEVENT',
        `UID:reminder-${rem.id}@kivo`,
        `DTSTAMP:${nowStamp}`,
        `LAST-MODIFIED:${formatIcsUtc(rem.updatedAt)}`,
        `DTSTART:${formatIcsUtc(rem.scheduledAt)}`,
        `DTEND:${formatIcsUtc(end)}`,
        `SUMMARY:${escapeIcsText(`[Reminder] ${rem.title}`)}`,
        `DESCRIPTION:${escapeIcsText(`[${wsName}] ${rem.targetType}\n${link}`)}`,
        `URL:${link}`,
        'END:VEVENT',
      );
    }

    lines.push('END:VCALENDAR');
    return lines.map(foldIcsLine).join('\r\n') + '\r\n';
  }
}
