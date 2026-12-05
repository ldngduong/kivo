import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator.js';
import { unauthenticated } from '../../../common/errors/app-exception.js';
import { describeError } from '../../../common/utils/redact.js';
import type { RequestWithContext } from '../../../common/types/request-context.js';
import { AppConfigService } from '../../../config/configuration.js';
import { TokensService } from '../../tokens/tokens.service.js';
import { readCookie, sessionCookieName } from '../session-cookie.js';
import { SessionService } from '../session.service.js';
import { AuthService } from '../auth.service.js';

const PAT_DISALLOWED_PREFIXES = [
  '/api/v1/auth/tokens',
  '/api/v1/auth/password',
  '/api/v1/auth/sessions',
  '/api/v1/auth/logout',
  '/api/v1/settings',
  '/api/v1/calendar/feed-token',
  '/api/v1/notification-channels',
  '/api/v1/export',
  '/api/v1/backups',
];

function canonicalizePath(rawPath: string): string {
  const withoutQuery = rawPath.split('?')[0] ?? '';
  let decoded: string;
  try {
    decoded = decodeURIComponent(withoutQuery);
  } catch {
    throw new ForbiddenException('Malformed request path.');
  }
  const normalized = decoded
    .replace(/\/{2,}/g, '/')
    .replace(/\/+$/, '')
    .toLowerCase();
  if (normalized.includes('/../') || normalized.endsWith('/..')) {
    throw new ForbiddenException('Invalid request path.');
  }
  return normalized || '/';
}

/**
 * Fail-closed global guard. Supports opaque HttpOnly browser sessions AND
 * scoped Personal Access Tokens (`Authorization: Bearer kivo_...`).
 */
@Injectable()
export class SessionAuthGuard implements CanActivate {
  private readonly logger = new Logger(SessionAuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly config: AppConfigService,
    private readonly sessions: SessionService,
    private readonly authService: AuthService,
    @Optional() private readonly tokensService?: TokensService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithContext>();
    const rawPath = (request.originalUrl ?? request.url ?? '').split('?')[0];
    const normalizedPath = canonicalizePath(rawPath);
    const method = request.method.toUpperCase();
    const token = this.extractToken(request);

    if (token) {
      let session;
      try {
        session = await this.sessions.validate(token);
      } catch (error) {
        this.logger.error(`Session store unavailable: ${describeError(error)}`);
        throw new ServiceUnavailableException(
          'The session store is unavailable. Please retry shortly.',
        );
      }

      if (!session) {
        throw unauthenticated(
          'Your session has expired. Please sign in again.',
        );
      }

      const skipWorkspaceHeader =
        normalizedPath === '/api/v1/auth/me' ||
        (method === 'GET' && normalizedPath === '/api/v1/workspaces');
      const requestedWorkspaceId = skipWorkspaceHeader
        ? undefined
        : (request.headers['x-workspace-id'] as string) || undefined;
      const user = await this.authService.loadSessionUser(
        session.userId,
        requestedWorkspaceId,
      );
      if (!user) {
        await this.sessions.revokeById(session.id);
        throw unauthenticated('Your account is no longer available.');
      }

      request.session = session;
      request.user = user;
      return true;
    }

    // Fallback: Personal Access Token (`Authorization: Bearer kivo_...`)
    const bearer = this.extractBearerToken(request);
    if (!bearer || !this.tokensService) {
      throw unauthenticated();
    }

    const pat = await this.tokensService.validateBearerToken(bearer);
    if (!pat) {
      throw unauthenticated('Invalid or expired personal access token.');
    }

    this.assertPatScope(method, normalizedPath, pat.scopes);

    const skipWorkspaceHeader =
      normalizedPath === '/api/v1/auth/me' ||
      (method === 'GET' && normalizedPath === '/api/v1/workspaces');
    const headerWorkspaceId =
      (request.headers['x-workspace-id'] as string) || undefined;
    const requestedWorkspaceId = skipWorkspaceHeader
      ? undefined
      : headerWorkspaceId || pat.defaultWorkspaceId || undefined;

    let user = await this.authService.loadSessionUser(
      pat.userId,
      requestedWorkspaceId,
    );
    // If a PAT's defaultWorkspaceId was deleted and no explicit header was sent,
    // fall back gracefully to the owner's default workspace instead of failing forever.
    if (!user && !headerWorkspaceId && pat.defaultWorkspaceId) {
      user = await this.authService.loadSessionUser(pat.userId, undefined);
    }
    if (!user) {
      throw unauthenticated('Your account is no longer available.');
    }

    request.pat = {
      id: pat.id,
      scopes: pat.scopes,
      defaultWorkspaceId: pat.defaultWorkspaceId,
    };
    request.user = user;
    return true;
  }

  private extractToken(request: Request): string | undefined {
    return readCookie(request, sessionCookieName(this.config));
  }

  private extractBearerToken(request: Request): string | undefined {
    const authHeader = request.headers.authorization;
    if (typeof authHeader !== 'string') {
      return undefined;
    }
    const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
    return match?.[1];
  }

  private assertPatScope(
    method: string,
    path: string,
    scopes: readonly string[],
  ): void {
    if (
      PAT_DISALLOWED_PREFIXES.some(
        (prefix) => path === prefix || path.startsWith(`${prefix}/`),
      ) ||
      (path === '/api/v1/auth/me' && method !== 'GET' && method !== 'HEAD')
    ) {
      throw new ForbiddenException(
        'Personal access tokens cannot manage account security, exports, backups, or settings.',
      );
    }

    const scopeSet = new Set(scopes);
    if (method === 'GET' || method === 'HEAD') {
      if (scopeSet.has('read') || scopeSet.has('write')) {
        return;
      }
      throw new ForbiddenException('Token lacks required "read" scope.');
    }

    if (
      method === 'POST' &&
      (path === '/api/v1/capture/bookmark' || path === '/api/v1/inbox')
    ) {
      if (scopeSet.has('capture') || scopeSet.has('write')) {
        return;
      }
      throw new ForbiddenException('Token lacks required "capture" scope.');
    }

    if (scopeSet.has('write')) {
      return;
    }
    throw new ForbiddenException('Token lacks required "write" scope.');
  }
}
