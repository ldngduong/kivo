import { createHash } from 'node:crypto';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import type { RedisService } from '../../src/infrastructure/redis/redis.service.js';
import type { TestApplication } from '../utils/test-app.js';
import { createTestApplication } from '../utils/test-app.js';
import { resetDatabase, resetRedis } from '../utils/database.js';
import { TEST_OWNER } from '../utils/fixtures.js';
import {
  cookieHeader,
  storeCookies,
  type CookieJar,
} from '../utils/cookies.js';

interface CurrentUserBody {
  id: string;
  email: string;
  displayName: string;
  timezone: string;
  workspace: { id: string; name: string };
}

const FRONTEND_URL = 'http://localhost:5179';

describe('Authentication: install, login, sessions and refresh', () => {
  let context: TestApplication;
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;

  beforeAll(async () => {
    context = await createTestApplication();
    app = context.app;
    prisma = context.prisma;
    redis = context.redis;
  });

  afterAll(async () => {
    await context.close();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await resetRedis(redis);
  });

  const server = () => app.getHttpServer();

  const install = async (): Promise<CookieJar> => {
    const response = await request(server())
      .post('/api/v1/auth/setup')
      .send(TEST_OWNER);
    expect(response.status).toBe(201);
    const jar: CookieJar = new Map();
    storeCookies(
      jar,
      response.headers['set-cookie'] as string | string[] | undefined,
    );
    return jar;
  };

  const login = async (
    password: string = TEST_OWNER.password,
  ): Promise<{ status: number; body: unknown; jar: CookieJar }> => {
    const response = await request(server())
      .post('/api/v1/auth/login')
      .send({ email: TEST_OWNER.email, password });
    const jar: CookieJar = new Map();
    storeCookies(
      jar,
      response.headers['set-cookie'] as string | string[] | undefined,
    );
    return { status: response.status, body: response.body, jar };
  };

  it('reports that the instance is not installed on an empty database', async () => {
    const response = await request(server()).get('/api/v1/auth/setup-status');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      installed: false,
      requiresInstallToken: false,
    });
    expect(await prisma.user.count()).toBe(0);
  });

  it('installs the owner, provisions the workspace and signs them in', async () => {
    const setup = await request(server())
      .post('/api/v1/auth/setup')
      .send(TEST_OWNER);

    expect(setup.status).toBe(201);
    const body = setup.body as CurrentUserBody;
    expect(body.email).toBe(TEST_OWNER.email);
    expect(body.displayName).toBe(TEST_OWNER.displayName);
    expect(body.timezone).toBe(TEST_OWNER.timezone);
    expect(body.workspace.name).toBe('My workspace');

    const setCookie = String(setup.headers['set-cookie']);
    expect(setCookie).toContain('myworkspace.sid=');
    expect(setCookie).toContain('myworkspace.refresh=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');

    const user = await prisma.user.findFirstOrThrow({
      include: {
        workspaces: { include: { boards: { include: { columns: true } } } },
      },
    });
    expect(user.email).toBe(TEST_OWNER.email);
    expect(user.passwordHash).toMatch(/^scrypt\$ln=16,r=8,p=1\$/);
    expect(user.passwordHash).not.toContain(TEST_OWNER.password);
    expect(
      user.workspaces[0]?.boards[0]?.columns.map((column) => column.name),
    ).toEqual(['To do', 'In progress', 'Done']);

    const me = await request(server())
      .get('/api/v1/auth/me')
      .set('Cookie', cookieHeader(extractJar(setup.headers['set-cookie'])));
    expect(me.status).toBe(200);
    expect((me.body as CurrentUserBody).email).toBe(TEST_OWNER.email);

    expect(
      (await request(server()).get('/api/v1/auth/setup-status')).body,
    ).toEqual({
      installed: true,
      requiresInstallToken: false,
    });
  });

  it('refuses a second install', async () => {
    await install();

    const second = await request(server())
      .post('/api/v1/auth/setup')
      .send({ ...TEST_OWNER, email: 'intruder@example.com' });

    expect(second.status).toBe(409);
    expect(second.body.code).toBe('INSTALL_COMPLETED');
    expect(await prisma.user.count()).toBe(1);
  });

  it('rejects a weak install password', async () => {
    const response = await request(server())
      .post('/api/v1/auth/setup')
      .send({ ...TEST_OWNER, password: 'short' });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION_FAILED');
    expect(await prisma.user.count()).toBe(0);
  });

  it('signs in with the installed credentials', async () => {
    await install();

    const outcome = await login();
    expect(outcome.status).toBe(200);
    expect((outcome.body as CurrentUserBody).email).toBe(TEST_OWNER.email);
    expect(outcome.jar.get('myworkspace.sid')).toBeTruthy();
    expect(outcome.jar.get('myworkspace.refresh')).toBeTruthy();
  });

  it('rejects a wrong password and an unknown email with the same answer', async () => {
    await install();

    const wrongPassword = await login('definitely-not-the-password');
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body).toMatchObject({
      code: 'INVALID_CREDENTIALS',
      message: 'Email hoặc mật khẩu không chính xác.',
    });

    const unknown = await request(server())
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: TEST_OWNER.password });
    expect(unknown.status).toBe(401);
    expect(unknown.body).toMatchObject({
      code: 'INVALID_CREDENTIALS',
      message: (wrongPassword.body as { message: string }).message,
    });
  });

  it('requires authentication for private routes and rejects cross-origin writes', async () => {
    const anonymous = await request(server()).get('/api/v1/boards');
    expect(anonymous.status).toBe(401);
    expect(anonymous.body).toMatchObject({
      statusCode: 401,
      code: 'UNAUTHENTICATED',
      requestId: expect.any(String),
    });

    const jar = await install();
    const crossOrigin = await request(server())
      .patch('/api/v1/auth/me')
      .set('Cookie', cookieHeader(jar))
      .set('Origin', 'https://evil.example')
      .send({ displayName: 'Hacked' });
    expect(crossOrigin.status).toBe(403);
  });

  it('updates account settings and validates the timezone', async () => {
    const jar = await install();

    const updated = await request(server())
      .patch('/api/v1/auth/me')
      .set('Cookie', cookieHeader(jar))
      .send({ displayName: 'Renamed owner', timezone: 'Europe/Berlin' });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      displayName: 'Renamed owner',
      timezone: 'Europe/Berlin',
    });

    const invalid = await request(server())
      .patch('/api/v1/auth/me')
      .set('Cookie', cookieHeader(jar))
      .send({ timezone: 'Mars/Olympus_Mons' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.code).toBe('TIMEZONE_INVALID');
  });

  it('changes the password and accepts only the new one', async () => {
    const jar = await install();

    const changed = await request(server())
      .post('/api/v1/auth/password')
      .set('Cookie', cookieHeader(jar))
      .send({
        currentPassword: TEST_OWNER.password,
        newPassword: 'a-brand-new-password-123',
      });
    expect(changed.status).toBe(204);

    expect((await login()).status).toBe(401);
    expect((await login('a-brand-new-password-123')).status).toBe(200);
  });

  it('rejects a password change with the wrong current password', async () => {
    const jar = await install();

    const response = await request(server())
      .post('/api/v1/auth/password')
      .set('Cookie', cookieHeader(jar))
      .send({
        currentPassword: 'wrong-current-password',
        newPassword: 'a-brand-new-password-123',
      });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('expires sessions server-side when the idle deadline has passed', async () => {
    const jar = await install();

    const [key] = await redis.client.keys('myworkspace:session:*');
    const raw = await redis.client.get(key);
    const session = JSON.parse(raw as string) as Record<string, unknown>;
    session.idleExpiresAt = new Date(Date.now() - 1000).toISOString();
    await redis.client.set(key, JSON.stringify(session));

    const me = await request(server())
      .get('/api/v1/auth/me')
      .set('Cookie', cookieHeader(jar));
    expect(me.status).toBe(401);
    expect(await redis.client.get(key)).toBeNull();
  });

  it('rotates the refresh token into a new session', async () => {
    const jar = await install();
    const firstRefresh = jar.get('myworkspace.refresh');
    const firstSession = jar.get('myworkspace.sid');

    const refreshed = await request(server())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(jar));

    expect(refreshed.status).toBe(200);
    expect((refreshed.body as CurrentUserBody).email).toBe(TEST_OWNER.email);

    const setCookie = String(refreshed.headers['set-cookie']);
    expect(setCookie).toContain('myworkspace.sid=');
    expect(setCookie).toContain('myworkspace.refresh=');
    storeCookies(
      jar,
      refreshed.headers['set-cookie'] as string | string[] | undefined,
    );

    expect(jar.get('myworkspace.refresh')).not.toBe(firstRefresh);
    expect(jar.get('myworkspace.sid')).not.toBe(firstSession);

    const me = await request(server())
      .get('/api/v1/auth/me')
      .set('Cookie', cookieHeader(jar));
    expect(me.status).toBe(200);
  });

  it('treats a replayed refresh token as theft and revokes the family', async () => {
    const jar = await install();
    const stolen = jar.get('myworkspace.refresh') as string;

    const rotated = await request(server())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(jar));
    expect(rotated.status).toBe(200);
    storeCookies(
      jar,
      rotated.headers['set-cookie'] as string | string[] | undefined,
    );

    const hash = createHash('sha256').update(stolen, 'utf8').digest('hex');
    const usedKey = `myworkspace:refresh-used:${hash}`;
    const raw = await redis.client.get(usedKey);
    expect(raw).toBeTruthy();
    const used = JSON.parse(raw as string) as {
      familyId: string;
      usedAt: number;
    };
    used.usedAt = Date.now() - 60_000;
    await redis.client.set(usedKey, JSON.stringify(used), 'PX', 60_000);

    const replay = await request(server())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `myworkspace.refresh=${stolen}`);
    expect(replay.status).toBe(401);
    expect(replay.body.code).toBe('UNAUTHENTICATED');
    expect(
      await redis.client.get(
        `myworkspace:refresh-family-revoked:${used.familyId}`,
      ),
    ).toBe('1');

    const afterRevocation = await request(server())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(jar));
    expect(afterRevocation.status).toBe(401);
  });

  it('rejects a refresh without the cookie and revokes it on logout', async () => {
    expect((await request(server()).post('/api/v1/auth/refresh')).status).toBe(
      401,
    );

    const jar = await install();
    const refreshToken = jar.get('myworkspace.refresh') as string;

    const logout = await request(server())
      .post('/api/v1/auth/logout')
      .set('Cookie', cookieHeader(jar));
    expect(logout.status).toBe(204);

    const refreshed = await request(server())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `myworkspace.refresh=${refreshToken}`);
    expect(refreshed.status).toBe(401);
    expect(await redis.client.keys('myworkspace:session:*')).toHaveLength(0);
  });

  it('answers CORS for every FRONTEND_URL entry and no other origin', async () => {
    const primary = await request(server())
      .get('/api/v1/health/live')
      .set('Origin', FRONTEND_URL);
    expect(primary.headers['access-control-allow-origin']).toBe(FRONTEND_URL);
    expect(primary.headers['access-control-allow-credentials']).toBe('true');

    const secondary = await request(server())
      .get('/api/v1/health/live')
      .set('Origin', 'http://localhost:5180');
    expect(secondary.headers['access-control-allow-origin']).toBe(
      'http://localhost:5180',
    );

    const foreign = await request(server())
      .get('/api/v1/health/live')
      .set('Origin', 'https://evil.example');
    expect(foreign.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('accepts writes from a secondary frontend origin', async () => {
    const jar = await install();

    const response = await request(server())
      .patch('/api/v1/auth/me')
      .set('Cookie', cookieHeader(jar))
      .set('Origin', 'http://localhost:5180')
      .send({ displayName: 'Secondary origin' });

    expect(response.status).toBe(200);
    expect(response.body.displayName).toBe('Secondary origin');
  });
});

function extractJar(setCookie: string | string[] | undefined): CookieJar {
  const jar: CookieJar = new Map();
  storeCookies(jar, setCookie);
  return jar;
}
