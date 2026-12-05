import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import { BookmarksService } from './bookmarks.service.js';
import { TagResponseDto } from './dto/tag.response.js';

@ApiTags('tags')
@Controller('tags')
export class TagsController {
  constructor(private readonly bookmarksService: BookmarksService) {}

  @Get()
  @ApiOperation({ summary: 'List bookmark tags with usage counts' })
  @ApiOkResponse({ type: [TagResponseDto] })
  list(@CurrentUser() user: SessionUser): Promise<TagResponseDto[]> {
    return this.bookmarksService.listTags(user.workspaceId);
  }
}
