import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AppConfigService } from '../../config/configuration.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import {
  notFound,
  unauthenticated,
} from '../../common/errors/app-exception.js';
import type {
  RequestWithContext,
  SessionUser,
} from '../../common/types/request-context.js';
import { UsersService } from '../users/users.service.js';
import { AuthService, ConcurrentRefreshException } from './auth.service.js';
import { SessionService } from './session.service.js';
import {
  clearRefreshCookie,
  clearSessionCookie,
  readCookie,
  refreshCookieName,
  sessionCookieName,
  setRefreshCookie,
  setSessionCookie,
} from './session-cookie.js';
import { toCurrentUser, CurrentUserDto } from './dto/current-user.response.js';
import { UpdateMeDto } from './dto/update-me.dto.js';
import { SetupDto } from './dto/setup.dto.js';
import { ChangePasswordDto, LoginDto } from './dto/login.dto.js';
import { SetupStatusResponseDto } from './dto/setup-status.response.js';
import {
  ActiveSessionResponseDto,
  RevokeOtherSessionsResponseDto,
} from './dto/session.response.js';

const ONE_MINUTE_MS = 60_000;

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
    private readonly sessions: SessionService,
    private readonly config: AppConfigService,
  ) {}

  @Public()
  @Get('setup-status')
  @Throttle({ default: { limit: 60, ttl: ONE_MINUTE_MS } })
  @ApiOperation({
    summary: 'Is this instance installed?',
    description:
      'Public bootstrap check. While `installed` is false the SPA must show the install screen and only `POST /auth/setup` can create the account.',
  })
  @ApiOkResponse({ type: SetupStatusResponseDto })
  async setupStatus(): Promise<SetupStatusResponseDto> {
    return this.authService.getSetupStatus();
  }

  @Public()
  @Post('setup')
  @Throttle({ default: { limit: 30, ttl: ONE_MINUTE_MS } })
  @ApiOperation({
    summary: 'Install: create the owner account',
    description:
      'Works only while no user exists (single-owner, self-hosted). Creates the owner, workspace and default board, sets the session and refresh cookies, and returns the profile. A second call returns `409 INSTALL_COMPLETED`.',
  })
  @ApiCreatedResponse({ type: CurrentUserDto })
  async setup(
    @Body() body: SetupDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Headers('x-install-token') headerInstallToken?: string,
  ): Promise<CurrentUserDto> {
    const result = await this.authService.setup(
      {
        email: body.email,
        password: body.password,
        displayName: body.displayName,
        timezone: body.timezone,
        setupToken: body.setupToken ?? headerInstallToken,
      },
      this.requestMeta(request),
    );
    this.applySessionCookies(
      response,
      result.token,
      result.refreshToken,
      result.refreshExpiresAt,
    );

    const owner = await this.usersService.findById(result.user.id);
    if (!owner) {
      throw notFound('Account not found');
    }
    return toCurrentUser(owner);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: ONE_MINUTE_MS } })
  @ApiOperation({
    summary: 'Sign in with email and password',
    description:
      'Sets the session and refresh cookies on success. Unknown email and wrong password both answer `401 INVALID_CREDENTIALS` in comparable time.',
  })
  @ApiOkResponse({ type: CurrentUserDto })
  @ApiUnauthorizedResponse({ description: 'Incorrect email or password' })
  async login(
    @Body() body: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<CurrentUserDto> {
    const result = await this.authService.login(
      body,
      this.requestMeta(request),
    );
    this.applySessionCookies(
      response,
      result.token,
      result.refreshToken,
      result.refreshExpiresAt,
    );

    const owner = await this.usersService.findById(result.user.id);
    if (!owner) {
      throw notFound('Account not found');
    }
    return toCurrentUser(owner);
  }

  /**
   * Rotates the refresh token into a new session. Public because the access
   * session may already be expired; the refresh cookie is the credential.
   */
  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: ONE_MINUTE_MS } })
  @ApiOperation({
    summary: 'Rotate the refresh token and issue a new session',
    description:
      'Requires the HttpOnly refresh cookie. On success both cookies are replaced. A replayed (already rotated) token revokes the whole token family.',
  })
  @ApiOkResponse({ type: CurrentUserDto })
  @ApiUnauthorizedResponse({ description: 'No valid refresh token' })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<CurrentUserDto> {
    const token = readCookie(request, refreshCookieName(this.config));
    if (!token) {
      throw unauthenticated('No refresh token was presented');
    }

    try {
      const result = await this.authService.refresh(
        token,
        this.requestMeta(request),
      );
      this.applySessionCookies(
        response,
        result.token,
        result.refreshToken,
        result.refreshExpiresAt,
      );

      const owner = await this.usersService.findById(result.user.id);
      if (!owner) {
        throw unauthenticated('Your account is no longer available.');
      }
      return toCurrentUser(owner);
    } catch (error) {
      if (!(error instanceof ConcurrentRefreshException)) {
        clearSessionCookie(response, this.config);
        clearRefreshCookie(response, this.config);
      }
      throw error;
    }
  }

  @Get('me')
  @ApiOperation({ summary: 'Current owner profile and workspace' })
  @ApiOkResponse({ type: CurrentUserDto })
  async me(@CurrentUser() user: SessionUser): Promise<CurrentUserDto> {
    const owner = await this.usersService.findById(user.id);
    if (!owner) {
      throw notFound('Account not found');
    }
    return toCurrentUser(owner);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update account settings (display name, timezone)' })
  @ApiOkResponse({ type: CurrentUserDto })
  async updateMe(
    @CurrentUser() user: SessionUser,
    @Body() body: UpdateMeDto,
  ): Promise<CurrentUserDto> {
    const updated = await this.usersService.updateProfile(user.id, body);
    return toCurrentUser(updated);
  }

  @Post('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 10, ttl: ONE_MINUTE_MS } })
  @ApiOperation({
    summary: 'Change the account password',
    description:
      'Requires the current password. Revokes all prior sessions and refresh tokens, and rotates the calling browser session.',
  })
  @ApiNoContentResponse({ description: 'Password updated' })
  async changePassword(
    @CurrentUser() user: SessionUser,
    @Body() body: ChangePasswordDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const result = await this.authService.changePassword(
      user.id,
      body.currentPassword,
      body.newPassword,
      this.requestMeta(request),
    );
    this.applySessionCookies(
      response,
      result.token,
      result.refreshToken,
      result.refreshExpiresAt,
    );
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Revoke the session and refresh token, then clear both cookies',
    description:
      'Public on purpose: an expired session must still be able to log out. Revoking unknown cookies is a no-op that still clears them.',
  })
  @ApiNoContentResponse({ description: 'Session revoked' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.authService.logout({
      sessionToken: readCookie(request, sessionCookieName(this.config)),
      refreshToken: readCookie(request, refreshCookieName(this.config)),
    });
    clearSessionCookie(response, this.config);
    clearRefreshCookie(response, this.config);
  }

  @Get('sessions')
  @ApiOperation({ summary: 'List active sessions for the signed-in account' })
  @ApiOkResponse({ type: [ActiveSessionResponseDto] })
  listSessions(
    @CurrentUser() user: SessionUser,
    @Req() request: RequestWithContext,
  ): Promise<ActiveSessionResponseDto[]> {
    return this.sessions.listActiveForUser(user.id, request.session?.id);
  }

  @Post('sessions/revoke-others')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke all other active sessions' })
  @ApiOkResponse({ type: RevokeOtherSessionsResponseDto })
  async revokeOtherSessions(
    @CurrentUser() user: SessionUser,
    @Req() request: RequestWithContext,
  ): Promise<RevokeOtherSessionsResponseDto> {
    const revokedCount = await this.sessions.revokeOtherSessions(
      user.id,
      request.session?.id,
    );
    return { revokedCount };
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a specific active session' })
  @ApiNoContentResponse({ description: 'Session revoked' })
  async revokeSession(
    @CurrentUser() user: SessionUser,
    @Param('id') sessionId: string,
  ): Promise<void> {
    const removed = await this.sessions.revokeUserSession(user.id, sessionId);
    if (!removed) {
      throw notFound('Session not found');
    }
  }

  private requestMeta(request: Request): { ip?: string; userAgent?: string } {
    return {
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    };
  }

  private applySessionCookies(
    response: Response,
    token: string,
    refreshToken: string,
    refreshExpiresAt: Date,
  ): void {
    setSessionCookie(response, this.config, token);
    setRefreshCookie(response, this.config, refreshToken, refreshExpiresAt);
  }
}
