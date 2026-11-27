import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import type { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import type { SessionService } from '../../src/modules/auth/session.service.js';
import { cookieHeader, storeCookies, type CookieJar } from './cookies.js';

/** Credentials used by the install step in every E2E test. */
export const TEST_OWNER = {
  email: 'owner@example.com',
  password: 'e2e-owner-password-1234',
  displayName: 'Workspace owner',
  timezone: 'Asia/Bangkok',
} as const;

export interface OwnerFixture {
  jar: CookieJar;
  cookie: string;
  userId: string;
  workspaceId: string;
  boardId: string;
  columns: Array<{ id: string; name: string }>;
}

interface CurrentUserBody {
  id: string;
  email: string;
  workspace: { id: string; name: string };
}

/**
 * Runs the install step (`POST /auth/setup`) on an empty database and returns
 * the owner plus their default board. The response also sets the session and
 * refresh cookies, exactly like a browser would receive them.
 */
export async function provisionOwner(
  app: INestApplication,
): Promise<OwnerFixture> {
  const server = app.getHttpServer();
  const setup = await request(server)
    .post('/api/v1/auth/setup')
    .send(TEST_OWNER);

  if (setup.status !== 201) {
    throw new Error(
      `Install failed (${setup.status}): ${JSON.stringify(setup.body)}`,
    );
  }

  const jar: CookieJar = new Map();
  storeCookies(
    jar,
    setup.headers['set-cookie'] as string | string[] | undefined,
  );
  const cookie = cookieHeader(jar);
  const body = setup.body as CurrentUserBody;

  const boards = await request(server)
    .get('/api/v1/boards')
    .set('Cookie', cookie);
  const board = boards.body[0] as {
    id: string;
    columns: Array<{ id: string; name: string }>;
  };

  return {
    jar,
    cookie,
    userId: body.id,
    workspaceId: body.workspace.id,
    boardId: board.id,
    columns: board.columns.map((column) => ({
      id: column.id,
      name: column.name,
    })),
  };
}

export interface SyntheticUserFixture {
  cookie: string;
  userId: string;
  workspaceId: string;
  boardId: string;
  taskId: string;
  bookmarkId: string;
}

/**
 * Creates a second account with its own workspace directly in the database and
 * mints a valid session for it. The MVP admits one owner through the install
 * flow, so this is how cross-workspace (IDOR) access is tested.
 */
export async function createSyntheticUser(
  prisma: PrismaService,
  sessions: SessionService,
  label: string,
): Promise<SyntheticUserFixture> {
  const userId = randomUUID();
  const workspaceId = randomUUID();
  const boardId = randomUUID();
  const columnId = randomUUID();
  const taskId = randomUUID();
  const bookmarkId = randomUUID();

  await prisma.user.create({
    data: {
      id: userId,
      email: `${label}@example.invalid`,
      // Synthetic accounts never log in; a real hash is unnecessary.
      passwordHash: null,
      displayName: `Synthetic ${label}`,
      workspaces: {
        create: {
          id: workspaceId,
          name: `Workspace ${label}`,
          boards: {
            create: {
              id: boardId,
              name: 'Board',
              position: 0,
              columns: {
                create: [{ id: columnId, name: 'Todo', position: 0 }],
              },
            },
          },
        },
      },
    },
  });

  await prisma.task.create({
    data: {
      id: taskId,
      workspaceId,
      boardId,
      columnId,
      title: `Secret task ${label}`,
      position: 0,
    },
  });
  await prisma.bookmark.create({
    data: {
      id: bookmarkId,
      workspaceId,
      url: `https://example.com/${label}`,
      title: `Secret bookmark ${label}`,
      previewStatus: 'MANUAL',
    },
  });

  const { token } = await sessions.create(userId, { userAgent: 'test' });

  return {
    cookie: `myworkspace.sid=${token}`,
    userId,
    workspaceId,
    boardId,
    taskId,
    bookmarkId,
  };
}

/** Minimal API client bound to one session. */
export function apiClient(app: INestApplication, cookie: string) {
  const server = app.getHttpServer();
  const wrap =
    (method: 'get' | 'post' | 'patch' | 'put' | 'delete') => (path: string) =>
      request(server)[method](path).set('Cookie', cookie);

  return {
    get: wrap('get'),
    post: wrap('post'),
    patch: wrap('patch'),
    put: wrap('put'),
    delete: wrap('delete'),
  };
}

export { storeCookies };
