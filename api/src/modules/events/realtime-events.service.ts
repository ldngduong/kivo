import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { Observable, type Subscriber } from 'rxjs';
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
const MAX_STREAMS_PER_USER = 10;

@Injectable()
export class RealtimeEventsService implements OnModuleDestroy {
  private readonly logger = new Logger(RealtimeEventsService.name);
  private sharedSub: Redis | null = null;
  private readonly listenersByChannel = new Map<
    string,
    Set<Subscriber<MessageEvent>>
  >();
  private readonly workspaceOwnerCache = new Map<
    string,
    { ownerId: string; expiresAt: number }
  >();

  constructor(
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleDestroy(): Promise<void> {
    for (const listeners of this.listenersByChannel.values()) {
      for (const subscriber of listeners) {
        subscriber.complete();
      }
    }
    this.listenersByChannel.clear();

    const sub = this.sharedSub;
    this.sharedSub = null;
    if (sub) {
      await sub.quit().catch(() => sub.disconnect());
    }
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

  /**
   * Fans out realtime events to all open tabs of a user over a SINGLE shared
   * Redis Pub/Sub subscriber connection instead of opening one TCP socket per tab.
   */
  createUserStream(userId: string): Observable<MessageEvent> {
    const channel = `${CHANNEL_PREFIX}${userId}`;

    return new Observable<MessageEvent>((subscriber) => {
      const sub = this.ensureSharedSubscriber();
      let set = this.listenersByChannel.get(channel);
      const isFirstForChannel = !set || set.size === 0;
      if (!set) {
        set = new Set();
        this.listenersByChannel.set(channel, set);
      }

      // Enforce per-user connection cap by evicting the oldest idle stream.
      while (set.size >= MAX_STREAMS_PER_USER) {
        const oldest = set.values().next().value;
        if (!oldest) break;
        set.delete(oldest);
        oldest.complete();
      }
      set.add(subscriber);

      if (isFirstForChannel) {
        void sub.subscribe(channel).catch((err) => {
          this.logger.warn(
            `SSE Redis subscribe failed for ${userId}: ${describeError(err)}`,
          );
        });
      }

      let closed = false;
      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        const current = this.listenersByChannel.get(channel);
        if (current) {
          current.delete(subscriber);
          if (current.size === 0) {
            this.listenersByChannel.delete(channel);
            void this.sharedSub?.unsubscribe(channel).catch(() => undefined);
          }
        }
      };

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

      return cleanup;
    });
  }

  private ensureSharedSubscriber(): Redis {
    if (this.sharedSub) {
      return this.sharedSub;
    }
    const sub = this.redis.client.duplicate();
    sub.on('message', (msgChannel: string, raw: string) => {
      const listeners = this.listenersByChannel.get(msgChannel);
      if (!listeners || listeners.size === 0) return;
      try {
        const parsed = JSON.parse(raw) as RealtimeChangeEvent;
        for (const subscriber of listeners) {
          subscriber.next({
            type: 'change',
            data: parsed,
          });
        }
      } catch {
        // ignore malformed payload
      }
    });
    sub.on('error', (err: Error) => {
      this.logger.debug(`SSE Redis subscriber error: ${describeError(err)}`);
    });
    this.sharedSub = sub;
    return sub;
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
