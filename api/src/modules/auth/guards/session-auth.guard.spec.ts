import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { AppConfigService } from '../../../config/configuration.js';
import type { TokensService } from '../../tokens/tokens.service.js';
import type { AuthService } from '../auth.service.js';
import type { SessionService } from '../session.service.js';
import { SessionAuthGuard } from './session-auth.guard.js';

function createContext(
  method: string,
  originalUrl: string,
  token = 'kivo_test',
) {
  const request: Record<string, unknown> = {
    method,
    originalUrl,
    url: originalUrl,
    headers: {
      authorization: `Bearer ${token}`,
    },
  };
  const context = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
  return { context, request };
}

function buildGuard(
  scopes: string[],
  defaultWorkspaceId: string | null = 'ws-1',
) {
  const reflector = {
    getAllAndOverride: vi.fn().mockReturnValue(false),
  } as unknown as Reflector;
  const config = {
    isProduction: false,
    sessionCookieName: 'mwork_session',
  } as unknown as AppConfigService;
  const sessions = {
    validate: vi.fn(),
    revokeById: vi.fn(),
  } as unknown as SessionService;
  const loadSessionUser = vi
    .fn()
    .mockImplementation((_userId: string, wsId?: string) =>
      Promise.resolve(
        wsId === 'ws-deleted'
          ? null
          : {
              id: 'user-1',
              email: 'owner@example.com',
              name: 'Owner',
              workspaceId: wsId ?? 'ws-fallback',
            },
      ),
    );
  const authService = { loadSessionUser } as unknown as AuthService;
  const tokensService = {
    validateBearerToken: vi.fn().mockResolvedValue({
      id: 'pat-1',
      userId: 'user-1',
      scopes,
      defaultWorkspaceId,
    }),
  } as unknown as TokensService;

  const guard = new SessionAuthGuard(
    reflector,
    config,
    sessions,
    authService,
    tokensService,
  );
  return { guard, loadSessionUser };
}

describe('SessionAuthGuard (PAT canonicalization and scope enforcement)', () => {
  it.each([
    ['GET', '/api/v1/Auth/Tokens'],
    ['POST', '/api/v1/auth/%74okens'],
    ['GET', '/api/v1/Settings/ai'],
    ['GET', '/api/v1/export'],
    ['POST', '/api/v1/backups/run'],
    ['POST', '/api/v1/calendar/feed-token/rotate'],
    ['PATCH', '/api/v1/auth/me'],
    ['GET', '/api/v1/auth/sessions'],
    ['GET', '/api/v1/notification-channels'],
    ['GET', '/api/v1/tasks/../settings/ai'],
  ])('blocks PAT on disallowed path %s %s', async (method, url) => {
    const { guard } = buildGuard(['read', 'write', 'capture']);
    const { context } = createContext(method, url);
    await expect(guard.canActivate(context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('allows capture-only PAT on POST /api/v1/capture/bookmark and /api/v1/inbox', async () => {
    const { guard } = buildGuard(['capture']);
    const captureCtx = createContext('POST', '/api/v1/capture/bookmark');
    await expect(guard.canActivate(captureCtx.context)).resolves.toBe(true);

    const inboxCtx = createContext('POST', '/api/v1/inbox');
    await expect(guard.canActivate(inboxCtx.context)).resolves.toBe(true);

    const tasksCtx = createContext('POST', '/api/v1/tasks');
    await expect(guard.canActivate(tasksCtx.context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('allows read PAT on GET /api/v1/auth/me and falls back if defaultWorkspaceId was deleted', async () => {
    const { guard, loadSessionUser } = buildGuard(['read'], 'ws-deleted');
    const meCtx = createContext('GET', '/api/v1/auth/me');
    await expect(guard.canActivate(meCtx.context)).resolves.toBe(true);

    const tasksCtx = createContext('GET', '/api/v1/tasks');
    await expect(guard.canActivate(tasksCtx.context)).resolves.toBe(true);
    expect(loadSessionUser).toHaveBeenCalledWith('user-1', 'ws-deleted');
    expect(loadSessionUser).toHaveBeenCalledWith('user-1', undefined);
  });
});
