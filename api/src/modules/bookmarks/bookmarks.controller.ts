import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import type { PaginatedResult } from '../../common/utils/pagination.js';
import { resolveLocale } from '../../common/i18n/locale.helper.js';
import { BookmarksService } from './bookmarks.service.js';
import { CreateBookmarkDto } from './dto/create-bookmark.dto.js';
import { UpdateBookmarkDto } from './dto/update-bookmark.dto.js';
import { ListBookmarksQueryDto } from './dto/list-bookmarks-query.dto.js';
import { BookmarkResponseDto } from './dto/bookmark.response.js';
import { BookmarkReaderResponseDto } from './dto/bookmark-reader.response.js';
import {
  ExtractMetadataDto,
  ExtractMetadataResponseDto,
} from './dto/extract-metadata.dto.js';

@ApiTags('bookmarks')
@Controller('bookmarks')
export class BookmarksController {
  constructor(private readonly bookmarksService: BookmarksService) {}

  @Get()
  @ApiOperation({ summary: 'List bookmarks' })
  @ApiPaginatedResponse(BookmarkResponseDto)
  list(
    @CurrentUser() user: SessionUser,
    @Query() query: ListBookmarksQueryDto,
  ): Promise<PaginatedResult<BookmarkResponseDto>> {
    return this.bookmarksService.list(user.workspaceId, query);
  }

  @Post('extract')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Extract metadata from a URL using Firecrawl' })
  @ApiOkResponse({ type: ExtractMetadataResponseDto })
  extract(
    @CurrentUser() user: SessionUser,
    @Body() body: ExtractMetadataDto,
    @Headers('accept-language') acceptLanguage?: string,
  ): Promise<ExtractMetadataResponseDto> {
    const locale = resolveLocale(acceptLanguage);
    return this.bookmarksService.extractMetadata(user.id, body.url, locale);
  }

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Create a bookmark',
    description:
      'Schedules a preview extraction in the background. Supplying a title or description marks the metadata as manual and skips extraction. Limited to 30 requests/minute because each call may trigger an outbound fetch.',
  })
  @ApiCreatedResponse({ type: BookmarkResponseDto })
  create(
    @CurrentUser() user: SessionUser,
    @Body() body: CreateBookmarkDto,
  ): Promise<BookmarkResponseDto> {
    return this.bookmarksService.create(user.workspaceId, body, user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one bookmark' })
  @ApiOkResponse({ type: BookmarkResponseDto })
  get(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BookmarkResponseDto> {
    return this.bookmarksService.get(user.workspaceId, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update a bookmark',
    description:
      'Changing the URL re-runs the preview. Any other metadata edit marks the preview as MANUAL.',
  })
  @ApiOkResponse({ type: BookmarkResponseDto })
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateBookmarkDto,
  ): Promise<BookmarkResponseDto> {
    return this.bookmarksService.update(user.workspaceId, id, body, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a bookmark',
    description: 'Pending reminders that target the bookmark are cancelled.',
  })
  @ApiNoContentResponse({ description: 'Bookmark deleted' })
  async remove(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.bookmarksService.remove(user.workspaceId, id);
  }

  @Post(':id/refresh-preview')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Re-run preview extraction',
    description:
      'Resets the preview to PENDING and queues a fetch. Returns the bookmark immediately. Limited to 30 requests/minute because each call may trigger an outbound fetch.',
  })
  @ApiAcceptedResponse({ type: BookmarkResponseDto })
  refreshPreview(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BookmarkResponseDto> {
    return this.bookmarksService.refreshPreview(user.workspaceId, id, user.id);
  }

  @Get(':id/reader')
  @ApiOperation({ summary: 'Get offline readable snapshot for a bookmark' })
  @ApiOkResponse({ type: BookmarkReaderResponseDto })
  reader(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BookmarkReaderResponseDto> {
    return this.bookmarksService.getReader(user.workspaceId, id);
  }

  @Post(':id/snapshot')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Capture or refresh offline article snapshot' })
  @ApiOkResponse({ type: BookmarkReaderResponseDto })
  captureSnapshot(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('accept-language') acceptLanguage?: string,
  ): Promise<BookmarkReaderResponseDto> {
    const locale = resolveLocale(acceptLanguage);
    return this.bookmarksService.captureSnapshot(
      user.workspaceId,
      id,
      user.id,
      locale,
    );
  }
}
