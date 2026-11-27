import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator.js';
import { unauthenticated } from '../../../common/errors/app-exception.js';
import type { RequestWithContext } from '../../../common/types/request-context.js';
import { AppConfigService } from '../../../config/configuration.js';
import { readCookie, sessionCookieName } from '../session-cookie.js';
import { SessionService } from '../session.service.js';
import { AuthService } from '../auth.service.js';

/**
 * Fail-closed global guard. Every route requires a live server-side session
 * unless it is explicitly marked `@Public()`. The session cookie is opaque and
 * HttpOnly; this guard is the only place it is read.
 */
@Injectable()
export class SessionAuthGuard implements CanActivate {
  private readonly logger = new Logger(SessionAuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly config: AppConfigService,
    private readonly sessions: SessionService,
    private readonly authService: AuthService,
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
    const token = this.extractToken(request);
    if (!token) {
      throw unauthenticated();
    }

    let session;
    try {
      session = await this.sessions.validate(token);
    } catch (error) {
      this.logger.error(
        `Session store unavailable: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw new ServiceUnavailableException(
        'The session store is unavailable. Please retry shortly.',
      );
    }

    if (!session) {
      throw unauthenticated('Your session has expired. Please sign in again.');
    }

    const requestedWorkspaceId = (request.headers['x-workspace-id'] as string) || undefined;
    const user = await this.authService.loadSessionUser(session.userId, requestedWorkspaceId);
    if (!user) {
      // The account vanished while the session lived: drop it immediately.
      await this.sessions.revokeById(session.id);
      throw unauthenticated('Your account is no longer available.');
    }

    request.session = session;
    request.user = user;
    return true;
  }

  private extractToken(request: Request): string | undefined {
    return readCookie(request, sessionCookieName(this.config));
  }
}
