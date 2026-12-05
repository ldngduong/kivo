import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { load } from 'cheerio';
import JSZip from 'jszip';
import { AppConfigService } from '../../config/configuration.js';
import { badRequest } from '../../common/errors/app-exception.js';
import { newId } from '../../common/utils/id.js';
import { describeError } from '../../common/utils/redact.js';
import { seal } from '../../common/utils/secret-box.js';
import { cleanText } from '../../common/utils/text.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { BookmarksRepository } from '../bookmarks/bookmarks.repository.js';
import {
  BookmarksService,
  normalizeHttpUrl,
} from '../bookmarks/bookmarks.service.js';
import { ProviderConfigService } from '../settings/provider-config.service.js';
import { StorageService } from '../storage/storage.service.js';
import type {
  ImportBookmarksDto,
  UpdateBackupSettingsDto,
} from './dto/data-portability.dto.js';
import type {
  BackupSettingsResponseDto,
  ImportBookmarksResponseDto,
  RunBackupResponseDto,
} from './dto/data-portability.response.js';

const MAX_IMPORT_ITEMS = 1_000;

interface ParsedBookmarkRow {
  url: string;
  title?: string;
  description?: string;
  folder?: string;
  tags: string[];
}

@Injectable()
export class DataPortabilityService {
  private readonly logger = new Logger(DataPortabilityService.name);
  private backupRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly storage: StorageService,
    private readonly providers: ProviderConfigService,
    private readonly bookmarksService: BookmarksService,
    private readonly bookmarksRepository: BookmarksRepository,
  ) {}

  /**
   * Builds a clean JSON account snapshot (strictly excluding passwords,
   * calendar tokens, PAT hashes, and encrypted provider secrets).
   */
  async buildExportSnapshot(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        displayName: true,
        timezone: true,
        preferredLocale: true,
        createdAt: true,
      },
    });

    const workspaces = await this.prisma.workspace.findMany({
      where: { ownerId: userId },
      orderBy: [{ createdAt: 'asc' }],
      include: {
        boards: {
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
          include: { columns: { orderBy: { position: 'asc' } } },
        },
        labels: { orderBy: { name: 'asc' } },
        tasks: {
          orderBy: [{ boardId: 'asc' }, { position: 'asc' }],
          include: {
            checklist: { orderBy: { position: 'asc' } },
            labels: {
              include: { label: { select: { name: true, color: true } } },
            },
            bookmarks: { select: { bookmarkId: true } },
          },
        },
        collections: { orderBy: { position: 'asc' } },
        bookmarks: {
          orderBy: { createdAt: 'desc' },
          include: {
            tags: { include: { tag: { select: { name: true } } } },
            snapshot: true,
          },
        },
        notes: {
          orderBy: [{ isPinned: 'desc' }, { updatedAt: 'desc' }],
          include: {
            tags: { include: { tag: { select: { name: true } } } },
            tasks: { select: { taskId: true } },
            bookmarks: { select: { bookmarkId: true } },
          },
        },
        reminders: {
          orderBy: { scheduledAt: 'asc' },
        },
        inboxItems: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      app: 'Kivo Workspace',
      user,
      workspaces,
    };
  }

  async buildMarkdownZip(userId: string): Promise<Buffer> {
    const snapshot = await this.buildExportSnapshot(userId);
    const zip = new JSZip();

    zip.file('data.json', JSON.stringify(snapshot, null, 2));
    zip.file(
      'README.md',
      `# Kivo Workspace Export\n\nExported at: ${snapshot.exportedAt}\nWorkspaces: ${snapshot.workspaces.length}\n`,
    );

    for (const ws of snapshot.workspaces) {
      const wsDir = zip.folder(
        `workspaces/${sanitizePathSegment(ws.name)}-${ws.id.slice(0, 6)}`,
      );
      if (!wsDir) continue;

      const colNames = new Map<string, string>();
      for (const b of ws.boards) {
        for (const c of b.columns) {
          colNames.set(c.id, `${b.name} / ${c.name}`);
        }
      }

      // Tasks markdown
      const tasksDir = wsDir.folder('tasks');
      for (const task of ws.tasks) {
        const lines = [
          `# ${task.title}`,
          '',
          `- **Status**: ${colNames.get(task.columnId) ?? task.columnId}`,
          `- **Priority**: ${task.priority}`,
          `- **Completed**: ${task.completedAt ? task.completedAt.toISOString() : 'No'}`,
          ...(task.dueAt ? [`- **Due**: ${task.dueAt.toISOString()}`] : []),
          ...(task.recurrenceRule
            ? [`- **Recurrence**: ${task.recurrenceRule}`]
            : []),
          ...(task.labels.length > 0
            ? [
                `- **Labels**: ${task.labels.map((l) => l.label.name).join(', ')}`,
              ]
            : []),
          '',
          task.description ?? '',
          '',
          ...(task.checklist.length > 0
            ? [
                '## Checklist',
                ...task.checklist.map(
                  (item) => `- [${item.completed ? 'x' : ' '}] ${item.text}`,
                ),
              ]
            : []),
        ];
        tasksDir?.file(
          `${sanitizePathSegment(task.title)}-${task.id.slice(0, 8)}.md`,
          lines.join('\n'),
        );
      }

      // Notes markdown
      const notesDir = wsDir.folder('notes');
      for (const note of ws.notes) {
        const tags = note.tags.map((t) => `#${t.tag.name}`).join(' ');
        const body = `# ${note.title}\n\n${tags ? `${tags}\n\n` : ''}${note.content}\n`;
        notesDir?.file(
          `${sanitizePathSegment(note.title)}-${note.id.slice(0, 8)}.md`,
          body,
        );
      }

      // Bookmarks markdown summary
      const bmLines = ['# Bookmarks', ''];
      for (const bm of ws.bookmarks) {
        const tags = bm.tags.map((t) => `#${t.tag.name}`).join(' ');
        bmLines.push(
          `- [${bm.title || bm.url}](${bm.url})${tags ? ` — ${tags}` : ''}`,
        );
        if (bm.description) {
          bmLines.push(`  > ${bm.description.replace(/\r?\n/g, ' ')}`);
        }
      }
      wsDir.file('bookmarks.md', bmLines.join('\n') + '\n');

      // Reminders markdown summary
      const remLines = ['# Reminders', ''];
      for (const rem of ws.reminders) {
        remLines.push(
          `- [${rem.status}] **${rem.title}** — ${rem.scheduledAt.toISOString()} (${rem.timezone})`,
        );
      }
      wsDir.file('reminders.md', remLines.join('\n') + '\n');
    }

    return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  }

  async importBookmarks(
    workspaceId: string,
    userId: string,
    dto: ImportBookmarksDto,
  ): Promise<ImportBookmarksResponseDto> {
    const parsed =
      dto.format === 'html'
        ? parseNetscapeHtmlBookmarks(dto.content)
        : parseCsvBookmarks(dto.content);

    if (parsed.rows.length === 0) {
      throw badRequest('No valid bookmarks found in the supplied content');
    }

    const existingCollections =
      await this.bookmarksRepository.listCollections(workspaceId);
    const collectionByName = new Map(
      existingCollections.map((col) => [col.name.toLowerCase(), col.id]),
    );
    const existingUrls = new Set(
      (
        await this.prisma.bookmark.findMany({
          where: { workspaceId },
          select: { url: true },
        })
      ).map((b) => b.url),
    );

    let imported = 0;
    let skippedDuplicates = 0;
    let collectionsCreated = 0;
    let invalidRows = parsed.invalidCount;

    for (const row of parsed.rows.slice(0, MAX_IMPORT_ITEMS)) {
      let normalizedUrl: string;
      try {
        normalizedUrl = normalizeHttpUrl(row.url);
      } catch {
        invalidRows += 1;
        continue;
      }

      if (existingUrls.has(normalizedUrl)) {
        skippedDuplicates += 1;
        continue;
      }
      existingUrls.add(normalizedUrl);

      let collectionId: string | undefined;
      if (row.folder) {
        const folderName = cleanText(row.folder, 80);
        if (folderName) {
          const key = folderName.toLowerCase();
          collectionId = collectionByName.get(key);
          if (!collectionId) {
            const created = await this.bookmarksRepository.createCollection(
              workspaceId,
              folderName,
            );
            collectionId = created.id;
            collectionByName.set(key, created.id);
            collectionsCreated += 1;
          }
        }
      }

      await this.bookmarksService.create(
        workspaceId,
        {
          url: normalizedUrl,
          title: row.title ? cleanText(row.title, 300) : undefined,
          description: row.description
            ? cleanText(row.description, 1_000)
            : undefined,
          collectionId,
          tags: row.tags.slice(0, 20),
        },
        userId,
      );
      imported += 1;
    }

    return {
      imported,
      skippedDuplicates,
      collectionsCreated,
      invalidRows,
    };
  }

  // --------------------------------------------------------------- R2 Backups

  async getBackupSettings(userId: string): Promise<BackupSettingsResponseDto> {
    const row = await this.prisma.userProviderSettings.findUnique({
      where: { userId },
      select: {
        backupEnabled: true,
        backupKeepLast: true,
        lastBackupAt: true,
        lastBackupKey: true,
        lastBackupError: true,
      },
    });
    return {
      enabled: row?.backupEnabled ?? false,
      keepLast: row?.backupKeepLast ?? 30,
      lastBackupAt: row?.lastBackupAt?.toISOString() ?? null,
      lastBackupKey: row?.lastBackupKey ?? null,
      lastBackupError: row?.lastBackupError ?? null,
    };
  }

  async updateBackupSettings(
    userId: string,
    dto: UpdateBackupSettingsDto,
  ): Promise<BackupSettingsResponseDto> {
    await this.prisma.userProviderSettings.upsert({
      where: { userId },
      create: {
        userId,
        backupEnabled: dto.enabled,
        backupKeepLast: dto.keepLast ?? 30,
      },
      update: {
        backupEnabled: dto.enabled,
        ...(dto.keepLast !== undefined ? { backupKeepLast: dto.keepLast } : {}),
      },
    });
    return this.getBackupSettings(userId);
  }

  async runBackupForUser(userId: string): Promise<RunBackupResponseDto> {
    const r2 = await this.providers.getR2(userId);
    if (!r2) {
      throw badRequest(
        'Cloudflare R2 must be configured before running automated backups.',
      );
    }

    const now = new Date();
    const stamp = now.toISOString().replace(/[:.]/g, '-');
    const key = `backups/${userId}/kivo-backup-${stamp}-${newId().slice(0, 6)}.enc.json`;

    try {
      const snapshot = await this.buildExportSnapshot(userId);
      const sealed = seal(JSON.stringify(snapshot), this.config.encryptionKey);
      const envelope = JSON.stringify({
        format: 'kivo-encrypted-backup-v1',
        algorithm: 'aes-256-gcm',
        createdAt: now.toISOString(),
        ciphertext: sealed,
      });
      const buf = Buffer.from(envelope, 'utf8');

      await this.storage.uploadRawObject(userId, key, buf, 'application/json');

      const settings = await this.getBackupSettings(userId);
      await this.prisma.userProviderSettings.upsert({
        where: { userId },
        create: {
          userId,
          lastBackupAt: now,
          lastBackupKey: key,
          lastBackupError: null,
        },
        update: {
          lastBackupAt: now,
          lastBackupKey: key,
          lastBackupError: null,
        },
      });

      // Prune old backups beyond retention ceiling
      await this.pruneBackups(userId, settings.keepLast);

      return {
        success: true,
        key,
        sizeBytes: buf.length,
        backedUpAt: now.toISOString(),
      };
    } catch (error) {
      const reason = describeError(error);
      await this.prisma.userProviderSettings
        .upsert({
          where: { userId },
          create: { userId, lastBackupError: reason },
          update: { lastBackupError: reason },
        })
        .catch(() => undefined);
      throw error;
    }
  }

  @Cron('0 3 * * *')
  async runScheduledBackups(): Promise<void> {
    if (this.config.nodeEnv === 'test' || this.backupRunning) {
      return;
    }
    this.backupRunning = true;
    try {
      const enabledRows = await this.prisma.userProviderSettings.findMany({
        where: { backupEnabled: true },
        select: { userId: true },
      });
      for (const row of enabledRows) {
        try {
          const res = await this.runBackupForUser(row.userId);
          this.logger.log(
            `Scheduled R2 backup completed for ${row.userId}: ${res.key} (${res.sizeBytes} bytes)`,
          );
        } catch (err) {
          this.logger.warn(
            `Scheduled R2 backup failed for ${row.userId}: ${describeError(err)}`,
          );
        }
      }
    } finally {
      this.backupRunning = false;
    }
  }

  private async pruneBackups(userId: string, keepLast: number): Promise<void> {
    const keep = Math.max(1, keepLast);
    const objects = await this.storage.listObjects(
      userId,
      `backups/${userId}/`,
    );
    if (objects.length <= keep) {
      return;
    }
    const sorted = [...objects].sort(
      (a, b) =>
        (b.lastModified?.getTime() ?? 0) - (a.lastModified?.getTime() ?? 0),
    );
    for (const stale of sorted.slice(keep)) {
      await this.storage.deleteRawObject(userId, stale.key);
    }
  }
}

function sanitizePathSegment(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'item'
  );
}

/**
 * Parses Chrome/Firefox/Safari Netscape Bookmark HTML export format.
 */
function parseNetscapeHtmlBookmarks(html: string): {
  rows: ParsedBookmarkRow[];
  invalidCount: number;
} {
  const $ = load(html);
  const rows: ParsedBookmarkRow[] = [];
  let invalidCount = 0;

  $('a[href]').each((_, el) => {
    const $a = $(el);
    const href = ($a.attr('href') ?? '').trim();
    if (!/^https?:\/\//i.test(href)) {
      invalidCount += 1;
      return;
    }
    const title = $a.text().trim() || undefined;
    const rawTags = ($a.attr('tags') ?? '').trim();
    const tags = rawTags
      ? rawTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    // Locate nearest ancestor <DL> preceded by a folder heading <H3>
    const folder =
      $a.closest('dl').prevAll('h3').first().text().trim() || undefined;

    rows.push({ url: href, title, folder, tags });
  });

  return { rows, invalidCount };
}

/**
 * Parses Raindrop / Pocket style CSV exports (`url,title,note,folder,tags`).
 */
function parseCsvBookmarks(csv: string): {
  rows: ParsedBookmarkRow[];
  invalidCount: number;
} {
  const records = parseCsvRecords(csv);
  if (records.length < 2) {
    return { rows: [], invalidCount: 0 };
  }
  const header = records[0]!.map((cell) => cell.trim().toLowerCase());
  const urlIdx = header.findIndex(
    (h) => h === 'url' || h === 'link' || h === 'href',
  );
  if (urlIdx === -1) {
    return { rows: [], invalidCount: records.length - 1 };
  }
  const titleIdx = header.findIndex((h) => h === 'title' || h === 'name');
  const descIdx = header.findIndex(
    (h) => h === 'note' || h === 'description' || h === 'excerpt',
  );
  const folderIdx = header.findIndex(
    (h) => h === 'folder' || h === 'collection',
  );
  const tagsIdx = header.findIndex((h) => h === 'tags' || h === 'tag');

  const rows: ParsedBookmarkRow[] = [];
  let invalidCount = 0;

  for (const rec of records.slice(1)) {
    const url = (rec[urlIdx] ?? '').trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      if (url) invalidCount += 1;
      continue;
    }
    const rawTags = tagsIdx >= 0 ? (rec[tagsIdx] ?? '') : '';
    const tags = rawTags
      .split(/[,|;]/)
      .map((t) => t.trim())
      .filter(Boolean);

    rows.push({
      url,
      title: titleIdx >= 0 ? rec[titleIdx]?.trim() || undefined : undefined,
      description: descIdx >= 0 ? rec[descIdx]?.trim() || undefined : undefined,
      folder: folderIdx >= 0 ? rec[folderIdx]?.trim() || undefined : undefined,
      tags,
    });
  }

  return { rows, invalidCount };
}

function parseCsvRecords(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      continue;
    } else if (ch === '\n') {
      row.push(field);
      if (row.some((c) => c.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim().length > 0)) {
      rows.push(row);
    }
  }
  return rows;
}
