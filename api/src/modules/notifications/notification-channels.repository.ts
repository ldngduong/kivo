import { Injectable } from '@nestjs/common';
import type { NotificationChannel } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { newId } from '../../common/utils/id.js';

@Injectable()
export class NotificationChannelsRepository {
  constructor(private readonly prisma: PrismaService) {}

  listByUser(userId: string): Promise<NotificationChannel[]> {
    return this.prisma.notificationChannel.findMany({
      where: { userId },
      orderBy: [{ type: 'asc' }, { createdAt: 'asc' }],
    });
  }

  /** Channels that may receive a reminder: enabled and proven. */
  listDeliverable(userId: string): Promise<NotificationChannel[]> {
    return this.prisma.notificationChannel.findMany({
      where: { userId, enabled: true, verifiedAt: { not: null } },
      orderBy: [{ type: 'asc' }, { createdAt: 'asc' }],
    });
  }

  findUserById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true },
    });
  }

  async ensureEmailChannel(
    userId: string,
    encryptedConfig: string,
  ): Promise<NotificationChannel> {
    const existing = await this.prisma.notificationChannel.findFirst({
      where: { userId, type: 'EMAIL' },
    });
    if (existing) {
      if (!existing.verifiedAt || !existing.enabled) {
        return this.prisma.notificationChannel.update({
          where: { id: existing.id },
          data: { enabled: true, verifiedAt: new Date() },
        });
      }
      return existing;
    }
    return this.prisma.notificationChannel.create({
      data: {
        id: newId(),
        userId,
        type: 'EMAIL',
        encryptedConfig,
        enabled: true,
        verifiedAt: new Date(),
      },
    });
  }

  findById(userId: string, id: string): Promise<NotificationChannel | null> {
    return this.prisma.notificationChannel.findFirst({
      where: { id, userId },
    });
  }

  create(data: {
    id: string;
    userId: string;
    type: 'TELEGRAM' | 'EMAIL';
    encryptedConfig: string;
    verifiedAt: Date | null;
  }): Promise<NotificationChannel> {
    return this.prisma.notificationChannel.create({ data });
  }

  async update(
    userId: string,
    id: string,
    data: {
      encryptedConfig?: string;
      enabled?: boolean;
      verifiedAt?: Date | null;
    },
  ): Promise<NotificationChannel | null> {
    const existing = await this.findById(userId, id);
    if (!existing) {
      return null;
    }
    return this.prisma.notificationChannel.update({ where: { id }, data });
  }

  async delete(userId: string, id: string): Promise<boolean> {
    const existing = await this.findById(userId, id);
    if (!existing) {
      return false;
    }
    await this.prisma.notificationChannel.delete({ where: { id } });
    return true;
  }
}
