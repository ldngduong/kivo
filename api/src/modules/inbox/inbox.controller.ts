import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import type { PaginatedResult } from '../../common/utils/pagination.js';
import {
  ConvertInboxItemDto,
  CreateInboxItemDto,
  ListInboxQueryDto,
} from './dto/inbox.dto.js';
import { InboxItemResponseDto } from './dto/inbox.response.js';
import { InboxService } from './inbox.service.js';

@ApiTags('inbox')
@Controller('inbox')
export class InboxController {
  constructor(private readonly inboxService: InboxService) {}

  @Get()
  @ApiOperation({ summary: 'List Quick-Capture Inbox items' })
  @ApiPaginatedResponse(InboxItemResponseDto)
  list(
    @CurrentUser() user: SessionUser,
    @Query() query: ListInboxQueryDto,
  ): Promise<PaginatedResult<InboxItemResponseDto>> {
    return this.inboxService.list(user.workspaceId, query);
  }

  @Post()
  @ApiOperation({ summary: 'Capture a quick note, idea, or URL into Inbox' })
  @ApiCreatedResponse({ type: InboxItemResponseDto })
  create(
    @CurrentUser() user: SessionUser,
    @Body() body: CreateInboxItemDto,
  ): Promise<InboxItemResponseDto> {
    return this.inboxService.create(user.workspaceId, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an Inbox item' })
  @ApiNoContentResponse({ description: 'Inbox item deleted' })
  async remove(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.inboxService.remove(user.workspaceId, id);
  }

  @Post(':id/convert')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Convert an Inbox item into a Task, Bookmark, or Note',
  })
  @ApiOkResponse({ type: InboxItemResponseDto })
  convert(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ConvertInboxItemDto,
  ): Promise<InboxItemResponseDto> {
    return this.inboxService.convert(user.workspaceId, user.id, id, body);
  }
}
