import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { Observable } from 'rxjs';
import { describeError } from '../../common/utils/redact.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';

export type RealtimeEntity =
  'task' | 'board' | 'bookmark' | 'reminder' | 'note' | 'inbox';

export type RealtimeAction = 'created' | 'updated' | 'deleted';

export interface RealtimeChangeEvent {
  type: 'change';
  workspaceId?: string;
  entity: RealtimeEntity;
  id?: string;
  action: RealtimeAction;
  ts: string;
}

const CHANNEL_PREFIX = 'kivo:events:';
const HEARTBEAT_MS = 25_000;
const OWNER_CACHE_TTL_MS = 5 * 60_000;

@Injectable()
export class RealtimeEventsService implements OnModuleDestroy {
  private readonly logger = new Logger(RealtimeEventsService.name);
  private readonly activeSubscribers = new Set<Redis>();
  private readonly workspaceOwnerCache = new Map<
    string,
    { ownerId: string; expiresAt: number }
  >();

  constructor(
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleDestroy(): Promise<void> {
    const subs = [...this.activeSubscribers];
    this.activeSubscribers.clear();
    await Promise.all(
      subs.map((sub) => sub.quit().catch(() => sub.disconnect())),
    );
  }

  async publish(
    userId: string,
    payload: Omit<RealtimeChangeEvent, 'type' | 'ts'>,
  ): Promise<void> {
    if (!userId) return;
    const message: RealtimeChangeEvent = {
      type: 'change',
      ...payload,
      ts: new Date().toISOString(),
    };
    try {
      await this.redis.client.publish(
        `${CHANNEL_PREFIX}${userId}`,
        JSON.stringify(message),
      );
    } catch (err) {
      this.logger.debug(
        `Failed to publish realtime event: ${describeError(err)}`,
      );
    }
  }

  async publishForWorkspace(
    workspaceId: string,
    payload: Omit<RealtimeChangeEvent, 'type' | 'ts' | 'workspaceId'>,
  ): Promise<void> {
    try {
      const ownerId = await this.resolveWorkspaceOwner(workspaceId);
      if (!ownerId) return;
      await this.publish(ownerId, { workspaceId, ...payload });
    } catch {
      // non-blocking
    }
  }

  createUserStream(userId: string): Observable<MessageEvent> {
    const channel = `${CHANNEL_PREFIX}${userId}`;

    return new Observable<MessageEvent>((subscriber) => {
      const sub = this.redis.client.duplicate();
      this.activeSubscribers.add(sub);

      let closed = false;
      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        this.activeSubscribers.delete(sub);
        void sub
          .unsubscribe(channel)
          .catch(() => undefined)
          .finally(() => {
            void sub.quit().catch(() => sub.disconnect());
          });
      };

      // Emit initial connected event so EventSource opens immediately.
      subscriber.next({
        type: 'connected',
        data: { ts: new Date().toISOString() },
      });

      const heartbeat = setInterval(() => {
        if (!closed) {
          subscriber.next({
            type: 'ping',
            data: { ts: new Date().toISOString() },
          });
        }
      }, HEARTBEAT_MS);

      sub.on('message', (msgChannel: string, raw: string) => {
        if (closed || msgChannel !== channel) return;
        try {
          const parsed = JSON.parse(raw) as RealtimeChangeEvent;
          subscriber.next({
            type: 'change',
            data: parsed,
          });
        } catch {
          // ignore malformed payload
        }
      });

      sub.on('error', (err: Error) => {
        this.logger.debug(`SSE Redis subscriber error: ${describeError(err)}`);
      });

      void sub.subscribe(channel).catch((err) => {
        this.logger.warn(
          `SSE Redis subscribe failed for ${userId}: ${describeError(err)}`,
        );
      });

      return cleanup;
    });
  }

  private async resolveWorkspaceOwner(
    workspaceId: string,
  ): Promise<string | null> {
    const cached = this.workspaceOwnerCache.get(workspaceId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.ownerId;
    }
    const ws = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { ownerId: true },
    });
    if (!ws) return null;
    this.workspaceOwnerCache.set(workspaceId, {
      ownerId: ws.ownerId,
      expiresAt: Date.now() + OWNER_CACHE_TTL_MS,
    });
    return ws.ownerId;
  }
}
