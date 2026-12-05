import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { notFound } from '../../common/errors/app-exception.js';
import { newId } from '../../common/utils/id.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import type { CreateTokenDto } from './dto/token.dto.js';
import {
  toPersonalAccessTokenResponse,
  type CreatedPersonalAccessTokenResponseDto,
  type PersonalAccessTokenResponseDto,
} from './dto/token.response.js';

const PAT_PREFIX = 'kivo_';
const PAT_TOUCH_TTL_MS = 5 * 60_000;

function hashPat(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export interface ValidatedPat {
  id: string;
  userId: string;
  scopes: string[];
  defaultWorkspaceId: string | null;
}

@Injectable()
export class TokensService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async list(userId: string): Promise<PersonalAccessTokenResponseDto[]> {
    const rows = await this.prisma.personalAccessToken.findMany({
      where: { userId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toPersonalAccessTokenResponse);
  }

  async create(
    userId: string,
    dto: CreateTokenDto,
  ): Promise<CreatedPersonalAccessTokenResponseDto> {
    if (dto.defaultWorkspaceId) {
      const ws = await this.prisma.workspace.findFirst({
        where: { id: dto.defaultWorkspaceId, ownerId: userId },
        select: { id: true },
      });
      if (!ws) {
        throw notFound('Workspace not found');
      }
    }

    const rawToken = `${PAT_PREFIX}${randomBytes(24).toString('base64url')}`;
    const tokenPrefix = rawToken.slice(0, 12);
    const tokenHash = hashPat(rawToken);
    const expiresAt = dto.expiresInDays
      ? new Date(Date.now() + dto.expiresInDays * 86_400_000)
      : null;

    const row = await this.prisma.personalAccessToken.create({
      data: {
        id: newId(),
        userId,
        name: dto.name,
        tokenPrefix,
        tokenHash,
        scopes: [...new Set(dto.scopes)],
        defaultWorkspaceId: dto.defaultWorkspaceId ?? null,
        expiresAt,
      },
    });

    const summary = toPersonalAccessTokenResponse(row);
    return {
      id: summary.id,
      name: summary.name,
      tokenPrefix: summary.tokenPrefix,
      scopes: summary.scopes,
      defaultWorkspaceId: summary.defaultWorkspaceId,
      lastUsedAt: summary.lastUsedAt,
      expiresAt: summary.expiresAt,
      revokedAt: summary.revokedAt,
      createdAt: summary.createdAt,
      token: rawToken,
    };
  }

  async revoke(userId: string, id: string): Promise<void> {
    const res = await this.prisma.personalAccessToken.updateMany({
      where: { id, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (res.count === 0) {
      throw notFound('Personal access token not found');
    }
  }

  async validateBearerToken(rawToken: string): Promise<ValidatedPat | null> {
    if (!rawToken.startsWith(PAT_PREFIX) || rawToken.length < 20) {
      return null;
    }
    const tokenHash = hashPat(rawToken);
    const row = await this.prisma.personalAccessToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        scopes: true,
        defaultWorkspaceId: true,
        expiresAt: true,
        revokedAt: true,
      },
    });
    if (!row || row.revokedAt !== null) {
      return null;
    }
    if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) {
      return null;
    }

    // Throttle DB lastUsedAt writes using Redis.
    const touchKey = `kivo:pat-touch:${row.id}`;
    const recentlyTouched = await this.redis.get(touchKey).catch(() => null);
    if (!recentlyTouched) {
      await this.redis
        .set(touchKey, '1', PAT_TOUCH_TTL_MS)
        .catch(() => undefined);
      await this.prisma.personalAccessToken
        .update({
          where: { id: row.id },
          data: { lastUsedAt: new Date() },
        })
        .catch(() => undefined);
    }

    return {
      id: row.id,
      userId: row.userId,
      scopes: row.scopes,
      defaultWorkspaceId: row.defaultWorkspaceId,
    };
  }
}
