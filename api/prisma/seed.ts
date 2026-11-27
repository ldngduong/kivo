/**
 * Development seed.
 *
 * The real flow is the install screen (`POST /api/v1/auth/setup`). This script
 * creates the same shape (owner → workspace → default board → columns) plus a
 * little sample content so the UI can be developed without running the install
 * wizard.
 *
 * IMPORTANT: the seeded user counts as "installed", so the install screen will
 * be skipped and `POST /auth/setup` returns `409 INSTALL_COMPLETED`. Delete the
 * `User` row (or recreate the database) if you want to run the install flow.
 *
 * Idempotent: it does nothing when a user already exists.
 *
 *   npm run prisma:seed
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PasswordHasher } from '../src/modules/auth/password-hasher.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required to seed the database');
}

const ownerEmail = (
  process.env.SEED_OWNER_EMAIL ?? 'owner@example.com'
).toLowerCase();
const ownerPassword =
  process.env.SEED_OWNER_PASSWORD ?? 'seed-owner-password-123';
const ownerName = process.env.SEED_OWNER_NAME ?? 'Workspace owner';
const ownerTimezone = process.env.SEED_OWNER_TIMEZONE ?? 'Asia/Bangkok';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});
const passwordHasher = new PasswordHasher();

const daysFromNow = (days: number): Date => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  date.setUTCHours(9, 0, 0, 0);
  return date;
};

async function main(): Promise<void> {
  const existing = await prisma.user.findFirst({
    select: { id: true, email: true },
  });
  if (existing) {
    console.log(`Seed skipped: owner ${existing.email} already exists`);
    return;
  }

  const passwordHash = await passwordHasher.hash(ownerPassword);
  const userId = randomUUID();
  const workspaceId = randomUUID();
  const boardId = randomUUID();
  const columns = ['To do', 'In progress', 'Done'].map((name, position) => ({
    id: randomUUID(),
    boardId,
    name,
    position,
  }));

  await prisma.$transaction(async (tx) => {
    await tx.user.create({
      data: {
        id: userId,
        email: ownerEmail,
        passwordHash,
        displayName: ownerName,
        timezone: ownerTimezone,
      },
    });
    await tx.workspace.create({
      data: { id: workspaceId, ownerId: userId, name: 'My workspace' },
    });
    await tx.board.create({
      data: { id: boardId, workspaceId, name: 'My board', position: 0 },
    });
    await tx.boardColumn.createMany({ data: columns });

    const labels = await Promise.all(
      [
        { name: 'Deep work', color: '#4f46e5' },
        { name: 'Errand', color: '#0ea5e9' },
        { name: 'Someday', color: '#64748b' },
      ].map((label) =>
        tx.label.create({
          data: { id: randomUUID(), workspaceId, ...label },
        }),
      ),
    );

    const tasks = [
      {
        title: 'Draft the weekly plan',
        columnId: columns[0].id,
        priority: 'HIGH' as const,
        dueAt: daysFromNow(0),
        description:
          'Pick three outcomes for the week and block time for them.',
        labelIds: [labels[0].id],
      },
      {
        title: 'Book dentist appointment',
        columnId: columns[0].id,
        priority: 'MEDIUM' as const,
        dueAt: daysFromNow(2),
        description: null,
        labelIds: [labels[1].id],
      },
      {
        title: 'Read the Fetch API guide',
        columnId: columns[1].id,
        priority: 'LOW' as const,
        dueAt: daysFromNow(4),
        description: 'Take notes on streaming and abort signals.',
        labelIds: [labels[2].id],
      },
      {
        title: 'Set up the workspace',
        columnId: columns[2].id,
        priority: 'MEDIUM' as const,
        dueAt: null,
        description: null,
        labelIds: [],
        completedAt: new Date(),
      },
    ];

    const positionsByColumn = new Map<string, number>();
    for (const task of tasks) {
      const taskId = randomUUID();
      const position = positionsByColumn.get(task.columnId) ?? 0;
      positionsByColumn.set(task.columnId, position + 1);
      await tx.task.create({
        data: {
          id: taskId,
          workspaceId,
          boardId,
          columnId: task.columnId,
          title: task.title,
          description: task.description,
          priority: task.priority,
          dueAt: task.dueAt,
          completedAt: task.completedAt ?? null,
          position,
        },
      });
      if (task.labelIds.length > 0) {
        await tx.taskLabel.createMany({
          data: task.labelIds.map((labelId) => ({ taskId, labelId })),
        });
      }
      if (task.title === 'Draft the weekly plan') {
        await tx.checklistItem.createMany({
          data: [
            { id: randomUUID(), taskId, text: 'Review last week', position: 0 },
            {
              id: randomUUID(),
              taskId,
              text: 'Pick three outcomes',
              position: 1,
            },
          ],
        });
      }
    }

    const collectionA = await tx.bookmarkCollection.create({
      data: {
        id: randomUUID(),
        workspaceId,
        name: 'Reading list',
        position: 0,
      },
    });

    const bookmarks = [
      {
        url: 'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API',
        title: 'Fetch API — MDN Web Docs',
        description: 'Reference for the Fetch API, including AbortSignal.',
        collectionId: collectionA.id,
        tags: ['reference'],
      },
      {
        url: 'https://vuejs.org/guide/introduction.html',
        title: 'Vue.js — Introduction',
        description: 'The official Vue 3 guide.',
        collectionId: collectionA.id,
        tags: ['reference', 'vue'],
      },
      {
        url: 'https://www.prisma.io/docs',
        title: 'Prisma documentation',
        description: 'ORM reference and guides.',
        collectionId: null,
        tags: ['reference'],
      },
    ];

    for (const bookmark of bookmarks) {
      const bookmarkId = randomUUID();
      await tx.bookmark.create({
        data: {
          id: bookmarkId,
          workspaceId,
          url: bookmark.url,
          title: bookmark.title,
          description: bookmark.description,
          collectionId: bookmark.collectionId,
          previewStatus: 'MANUAL',
        },
      });
      for (const name of bookmark.tags) {
        const tag = await tx.tag.upsert({
          where: { workspaceId_name: { workspaceId, name } },
          create: { id: randomUUID(), workspaceId, name },
          update: {},
        });
        await tx.bookmarkTag.create({
          data: { bookmarkId, tagId: tag.id },
        });
      }
    }
  });

  console.log(
    `Seeded owner ${ownerEmail} with password "${ownerPassword}" (change it after signing in)`,
  );
}

await main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
