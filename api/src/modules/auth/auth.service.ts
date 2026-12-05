import { createHash, timingSafeEqual } from 'node:crypto';
import {
  HttpStatus,
  Injectable,
  Logger,
  type OnModuleInit,
} from '@nestjs/common';
import {
  AppException,
  badRequest,
  conflict,
  ErrorCode,
  forbidden,
  notFound,
  unauthenticated,
} from '../../common/errors/app-exception.js';
import { AppConfigService } from '../../config/configuration.js';
import type { SessionUser } from '../../common/types/request-context.js';
import { isValidTimeZone } from '../../common/utils/time-zone.js';
import type { UserWithWorkspace } from '../users/users.repository.js';
import { AlreadyInstalledError } from '../users/users.repository.js';
import { toSessionUser, UsersService } from '../users/users.service.js';
import { PasswordHasher } from './password-hasher.service.js';
import { type CreateSessionMeta, SessionService } from './session.service.js';
import {
  RefreshTokenService,
  RefreshTokenReuseError,
} from './refresh-token.service.js';

export class ConcurrentRefreshException extends AppException {
  constructor() {
    super(
      ErrorCode.Unauthenticated,
      'Your session is being refreshed. Please retry.',
      HttpStatus.UNAUTHORIZED,
    );
  }
}

export interface IssuedSession {
  token: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  user: SessionUser;
}

export interface SetupInput {
  email: string;
  password: string;
  displayName: string;
  timezone?: string;
  setupToken?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

/**
 * Local authentication: an install step creates the single owner account, then
 * email + password sign-in issues the same opaque session and refresh cookies
 * used everywhere else. No third-party identity provider is involved.
 */
@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly sessions: SessionService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly passwordHasher: PasswordHasher,
    private readonly config: AppConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.config.isProduction && !this.config.installToken) {
      const installed = await this.isInstalled();
      if (!installed) {
        this.logger.warn(
          'Instance is not installed yet and INSTALL_TOKEN is not set. Set INSTALL_TOKEN in production before exposing /setup publicly.',
        );
      }
    }
  }

  /** True once the owner account exists; the install screen flips on this. */
  async isInstalled(): Promise<boolean> {
    return (await this.usersService.count()) > 0;
  }

  async getSetupStatus(): Promise<{
    installed: boolean;
    requiresInstallToken: boolean;
  }> {
    const installed = await this.isInstalled();
    return {
      installed,
      requiresInstallToken: !installed && Boolean(this.config.installToken),
    };
  }

  async setup(
    input: SetupInput,
    meta: CreateSessionMeta,
  ): Promise<IssuedSession> {
    if (await this.isInstalled()) {
      throw conflict(
        'This instance is already installed. Sign in instead.',
        ErrorCode.InstallCompleted,
      );
    }

    const expectedToken = this.config.installToken;
    if (expectedToken) {
      const supplied = input.setupToken?.trim() ?? '';
      if (!supplied || !constantTimeEqual(supplied, expectedToken)) {
        throw forbidden('Invalid or missing install token');
      }
    }

    if (input.timezone !== undefined && !isValidTimeZone(input.timezone)) {
      throw badRequest(
        `"${input.timezone}" is not a valid IANA timezone`,
        [{ field: 'timezone', message: 'unknown timezone' }],
        ErrorCode.TimezoneInvalid,
      );
    }

    const passwordHash = await this.passwordHasher.hash(input.password);

    let owner: UserWithWorkspace;
    try {
      owner = await this.usersService.provisionInstallOwner({
        email: input.email,
        passwordHash,
        displayName: input.displayName,
        timezone: input.timezone ?? 'UTC',
      });
    } catch (error) {
      if (error instanceof AlreadyInstalledError) {
        throw conflict(
          'This instance is already installed. Sign in instead.',
          ErrorCode.InstallCompleted,
        );
      }
      throw error;
    }

    this.logger.log(`Installed the owner account ${owner.email}`);
    return this.establishSession(owner, meta);
  }

  async login(
    input: LoginInput,
    meta: CreateSessionMeta,
  ): Promise<IssuedSession> {
    const email = input.email.trim().toLowerCase();
    const user = await this.usersService.findByEmail(email);

    // Always spend the same time, whether or not the account exists.
    const passwordValid = await this.passwordHasher.verify(
      input.password,
      user?.passwordHash ?? null,
    );
    if (!user || !passwordValid) {
      throw new AppException(
        ErrorCode.InvalidCredentials,
        'Incorrect email or password',
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (
      user.passwordHash &&
      this.passwordHasher.needsRehash(user.passwordHash)
    ) {
      const passwordHash = await this.passwordHasher.hash(input.password);
      await this.usersService.updatePasswordHash(user.id, passwordHash);
    }

    return this.establishSession(user, meta);
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    meta: CreateSessionMeta = {},
  ): Promise<IssuedSession> {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw notFound('Account not found');
    }

    const valid = await this.passwordHasher.verify(
      currentPassword,
      user.passwordHash ?? null,
    );
    if (!valid) {
      throw new AppException(
        ErrorCode.InvalidCredentials,
        'The current password is incorrect',
        HttpStatus.BAD_REQUEST,
      );
    }

    await this.usersService.updatePasswordHash(
      user.id,
      await this.passwordHasher.hash(newPassword),
    );
    await this.refreshTokens.revokeUserBefore(user.id, Date.now());
    this.logger.log(`Password changed for ${user.email}`);
    return this.establishSession(user, meta);
  }

  /**
   * Rotates a refresh token into a fresh session. A replayed (already rotated)
   * token revokes the entire token family.
   */
  async refresh(
    refreshToken: string,
    meta: CreateSessionMeta,
  ): Promise<IssuedSession> {
    let consumed;
    try {
      consumed = await this.refreshTokens.consume(refreshToken);
    } catch (error) {
      if (error instanceof RefreshTokenReuseError) {
        throw unauthenticated(
          'This session was revoked because its refresh token was replayed. Please sign in again.',
        );
      }
      throw error;
    }
    if (!consumed) {
      if (await this.refreshTokens.isInConcurrentGraceWindow(refreshToken)) {
        throw new ConcurrentRefreshException();
      }
      throw unauthenticated('Your session has expired. Please sign in again.');
    }

    const user = await this.usersService.findAuthenticatedUser(consumed.userId);
    if (!user) {
      throw unauthenticated('Your account is no longer available.');
    }

    const issued = await this.refreshTokens.issue(consumed.userId, {
      familyId: consumed.familyId,
      familyExpiresAt: consumed.familyExpiresAt,
    });
    const session = await this.sessions.create(consumed.userId, {
      ...meta,
      familyId: issued.familyId,
    });

    return {
      token: session.token,
      refreshToken: issued.token,
      refreshExpiresAt: issued.expiresAt,
      user,
    };
  }

  async logout(options: {
    sessionToken?: string;
    refreshToken?: string;
  }): Promise<void> {
    if (options.sessionToken) {
      await this.sessions.revoke(options.sessionToken);
    }
    if (options.refreshToken) {
      await this.refreshTokens.revoke(options.refreshToken);
    }
  }

  /** Loads the owner behind a session; the guard turns `null` into a 401. */
  async loadSessionUser(
    userId: string,
    requestedWorkspaceId?: string,
  ): Promise<SessionUser | null> {
    return this.usersService.findAuthenticatedUser(
      userId,
      requestedWorkspaceId,
    );
  }

  async requireUser(userId: string): Promise<UserWithWorkspace> {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw notFound('Account not found');
    }
    return user;
  }

  private async establishSession(
    user: UserWithWorkspace,
    meta: CreateSessionMeta,
  ): Promise<IssuedSession> {
    const refresh = await this.refreshTokens.issue(user.id);
    const session = await this.sessions.create(user.id, {
      ...meta,
      familyId: refresh.familyId,
    });
    return {
      token: session.token,
      refreshToken: refresh.token,
      refreshExpiresAt: refresh.expiresAt,
      user: toSessionUser(user),
    };
  }
}

function constantTimeEqual(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  return timingSafeEqual(hashA, hashB);
}
