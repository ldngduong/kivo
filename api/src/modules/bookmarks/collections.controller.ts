import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import { BookmarksService } from './bookmarks.service.js';
import {
  CreateBookmarkCollectionDto,
  UpdateBookmarkCollectionDto,
} from './dto/collection.dto.js';
import { BookmarkCollectionResponseDto } from './dto/collection.response.js';

@ApiTags('bookmark-collections')
@Controller('bookmark-collections')
export class CollectionsController {
  constructor(private readonly bookmarksService: BookmarksService) {}

  @Get()
  @ApiOperation({ summary: 'List bookmark collections' })
  @ApiOkResponse({ type: [BookmarkCollectionResponseDto] })
  list(
    @CurrentUser() user: SessionUser,
  ): Promise<BookmarkCollectionResponseDto[]> {
    return this.bookmarksService.listCollections(user.workspaceId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a collection' })
  @ApiCreatedResponse({ type: BookmarkCollectionResponseDto })
  create(
    @CurrentUser() user: SessionUser,
    @Body() body: CreateBookmarkCollectionDto,
  ): Promise<BookmarkCollectionResponseDto> {
    return this.bookmarksService.createCollection(user.workspaceId, body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename or reorder a collection' })
  @ApiOkResponse({ type: BookmarkCollectionResponseDto })
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateBookmarkCollectionDto,
  ): Promise<BookmarkCollectionResponseDto> {
    return this.bookmarksService.updateCollection(user.workspaceId, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a collection',
    description:
      'Bookmarks stay in the workspace; their collection is cleared.',
  })
  @ApiNoContentResponse({ description: 'Collection deleted' })
  async remove(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.bookmarksService.deleteCollection(user.workspaceId, id);
  }
}
