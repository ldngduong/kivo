import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import { BookmarksRepository } from '../bookmarks/bookmarks.repository.js';
import {
  BookmarksService,
  normalizeHttpUrl,
} from '../bookmarks/bookmarks.service.js';
import { CaptureBookmarkDto } from './dto/token.dto.js';
import { CaptureBookmarkResponseDto } from './dto/token.response.js';

@ApiTags('capture')
@Controller('capture')
export class CaptureController {
  constructor(
    private readonly bookmarksService: BookmarksService,
    private readonly bookmarksRepository: BookmarksRepository,
  ) {}

  @Post('bookmark')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Idempotent bookmark capture for Browser Clipper & Bookmarklet',
    description:
      'Deduplicates by normalized URL inside the workspace: if the URL already exists, merges tags and updates collection instead of duplicating.',
  })
  @ApiOkResponse({ type: CaptureBookmarkResponseDto })
  async captureBookmark(
    @CurrentUser() user: SessionUser,
    @Body() body: CaptureBookmarkDto,
  ): Promise<CaptureBookmarkResponseDto> {
    const normalizedUrl = normalizeHttpUrl(body.url);
    const existing = await this.bookmarksRepository.findByUrl(
      user.workspaceId,
      normalizedUrl,
    );

    if (existing) {
      const existingTags = existing.tags.map((entry) => entry.tag.name);
      const mergedTags = body.tags?.length
        ? [...new Set([...existingTags, ...body.tags])]
        : undefined;
      const updated = await this.bookmarksService.update(
        user.workspaceId,
        existing.id,
        {
          ...(body.collectionId ? { collectionId: body.collectionId } : {}),
          ...(mergedTags ? { tags: mergedTags } : {}),
          ...(!existing.title && body.title ? { title: body.title } : {}),
        },
        user.id,
      );
      return { bookmark: updated, deduplicated: true };
    }

    const created = await this.bookmarksService.create(
      user.workspaceId,
      {
        url: normalizedUrl,
        title: body.title,
        description: body.description,
        collectionId: body.collectionId,
        tags: body.tags,
      },
      user.id,
    );
    return { bookmark: created, deduplicated: false };
  }
}
