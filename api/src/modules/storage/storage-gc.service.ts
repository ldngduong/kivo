import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AppConfigService } from '../../config/configuration.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { describeError } from '../../common/utils/redact.js';
import { ProviderConfigService } from '../settings/provider-config.service.js';
import { StorageService } from './storage.service.js';

const DEFAULT_MIN_ORPHAN_AGE_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class StorageGcService {
  private readonly logger = new Logger(StorageGcService.name);
  private isRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly providers: ProviderConfigService,
    private readonly config: AppConfigService,
  ) {}

  @Cron(CronExpression.EVERY_WEEK)
  async runWeeklyCleanup(): Promise<void> {
    if (this.config.nodeEnv === 'test' || this.isRunning) {
      return;
    }
    this.isRunning = true;
    try {
      const users = await this.prisma.user.findMany({ select: { id: true } });
      for (const user of users) {
        const r2 = await this.providers.getR2(user.id);
        if (!r2) {
          continue;
        }
        const deleted = await this.cleanupOrphansForUser(user.id);
        if (deleted > 0) {
          this.logger.log(
            `R2 orphan cleanup removed ${deleted} stale object(s) for user ${user.id}`,
          );
        }
      }
    } catch (error) {
      this.logger.warn(
        `R2 orphan cleanup skipped due to error: ${describeError(error)}`,
      );
    } finally {
      this.isRunning = false;
    }
  }

  async cleanupOrphansForUser(
    userId: string,
    minAgeMs = DEFAULT_MIN_ORPHAN_AGE_MS,
  ): Promise<number> {
    const prefix = `uploads/${userId}/`;
    const objects = await this.storage.listObjects(userId, prefix);
    if (objects.length === 0) {
      return 0;
    }

    const [tasks, checklistItems, attachments, notes] = await Promise.all([
      this.prisma.task.findMany({
        where: { workspace: { ownerId: userId } },
        select: { imageUrl: true, description: true },
      }),
      this.prisma.checklistItem.findMany({
        where: {
          task: { workspace: { ownerId: userId } },
          imageUrl: { not: null },
        },
        select: { imageUrl: true },
      }),
      this.prisma.attachment.findMany({
        where: { ownerId: userId },
        select: { r2Key: true },
      }),
      this.prisma.note.findMany({
        where: { workspace: { ownerId: userId } },
        select: { content: true },
      }),
    ]);

    const referenced = new Set<string>();
    const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const embeddedKeyRegex = new RegExp(`${escapedPrefix}[^\\s)"'<>\\]]+`, 'g');
    const collectEmbeddedKeys = (text?: string | null) => {
      if (!text) return;
      for (const match of text.matchAll(embeddedKeyRegex)) {
        if (match[0]) referenced.add(match[0]);
      }
    };

    for (const row of tasks) {
      if (row.imageUrl) {
        const key = this.storage.extractKeyFromUrl(row.imageUrl);
        if (key) referenced.add(key);
      }
      collectEmbeddedKeys(row.description);
    }
    for (const row of checklistItems) {
      if (row.imageUrl) {
        const key = this.storage.extractKeyFromUrl(row.imageUrl);
        if (key) referenced.add(key);
      }
    }
    for (const row of attachments) {
      referenced.add(row.r2Key);
    }
    for (const row of notes) {
      collectEmbeddedKeys(row.content);
    }

    const cutoff = Date.now() - minAgeMs;
    let deletedCount = 0;

    for (const obj of objects) {
      if (referenced.has(obj.key)) {
        continue;
      }
      const modifiedMs = obj.lastModified?.getTime() ?? Date.now();
      if (modifiedMs > cutoff) {
        continue;
      }
      const ok = await this.storage.deleteFile(userId, obj.key);
      if (ok) {
        deletedCount += 1;
      }
    }

    return deletedCount;
  }
}
