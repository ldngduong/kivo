import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import { SearchService } from './search.service.js';
import { SearchQueryDto } from './dto/search-query.dto.js';
import { SearchResponseDto } from './dto/search-response.dto.js';

@ApiTags('search')
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @ApiOperation({
    summary: 'Search tasks and bookmarks',
    description:
      'Case-insensitive match over titles, descriptions and bookmark URLs. Backed by pg_trgm indexes.',
  })
  @ApiOkResponse({ type: SearchResponseDto })
  search(
    @CurrentUser() user: SessionUser,
    @Query() query: SearchQueryDto,
  ): Promise<SearchResponseDto> {
    return this.searchService.search(user.workspaceId, query, user.id);
  }
}
