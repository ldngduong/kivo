import type { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import type { RedisService } from '../../src/infrastructure/redis/redis.service.js';

const TABLES = [
  'Embedding',
  'PersonalAccessToken',
  'Attachment',
  'InboxItem',
  'NoteBookmark',
  'TaskNote',
  'NoteTag',
  'Note',
  'BookmarkSnapshot',
  'NotificationDelivery',
  'NotificationChannel',
  'Reminder',
  'TaskBookmark',
  'BookmarkTag',
  'Tag',
  'Bookmark',
  'BookmarkCollection',
  'TaskLabel',
  'Label',
  'ChecklistItem',
  'Task',
  'BoardColumn',
  'Board',
  'Workspace',
  'UserProviderSettings',
  'User',
] as const;

/** Empties every table of the test database between tests. */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  const tableList = TABLES.map((table) => `"${table}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tableList} CASCADE`);
}

/** Empties the dedicated test Redis database (never the app's). */
export async function resetRedis(redis: RedisService): Promise<void> {
  await redis.client.flushdb();
}

export async function drainQueues(redis: RedisService): Promise<void> {
  const keys = await redis.client.keys('myworkspace:reminders:*');
  const metadataKeys = await redis.client.keys(
    'myworkspace:bookmark-metadata:*',
  );
  const all = [...keys, ...metadataKeys];
  if (all.length > 0) {
    await redis.client.del(...all);
  }
}
