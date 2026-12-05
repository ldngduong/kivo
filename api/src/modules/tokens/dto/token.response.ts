import { ApiProperty } from '@nestjs/swagger';
import type { PersonalAccessToken } from '../../../generated/prisma/client.js';
import { BookmarkResponseDto } from '../../bookmarks/dto/bookmark.response.js';

export class PersonalAccessTokenResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Chrome Clipper' })
  name!: string;

  @ApiProperty({ example: 'kivo_a1b2c3d' })
  tokenPrefix!: string;

  @ApiProperty({ type: [String], example: ['capture', 'read'] })
  scopes!: string[];

  @ApiProperty({ format: 'uuid', nullable: true })
  defaultWorkspaceId!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  lastUsedAt!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  expiresAt!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  revokedAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class CreatedPersonalAccessTokenResponseDto extends PersonalAccessTokenResponseDto {
  @ApiProperty({
    description: 'Raw token shown once at creation time; store it safely',
    example: 'kivo_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
  })
  token!: string;
}

export class CaptureBookmarkResponseDto {
  @ApiProperty({ type: BookmarkResponseDto })
  bookmark!: BookmarkResponseDto;

  @ApiProperty({
    example: false,
    description:
      'True when URL already existed and tags/collection were merged',
  })
  deduplicated!: boolean;
}

export function toPersonalAccessTokenResponse(
  row: PersonalAccessToken,
): PersonalAccessTokenResponseDto {
  return {
    id: row.id,
    name: row.name,
    tokenPrefix: row.tokenPrefix,
    scopes: row.scopes,
    defaultWorkspaceId: row.defaultWorkspaceId ?? null,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
