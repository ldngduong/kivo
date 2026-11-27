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
import { BoardsService } from './boards.service.js';
import {
  CreateBoardDto,
  CreateColumnDto,
  UpdateBoardDto,
} from './dto/board.dto.js';
import {
  BoardColumnResponseDto,
  BoardResponseDto,
} from './dto/board.response.js';

@ApiTags('boards')
@Controller('boards')
export class BoardsController {
  constructor(private readonly boardsService: BoardsService) {}

  @Get()
  @ApiOperation({ summary: 'List boards with their columns' })
  @ApiOkResponse({ type: [BoardResponseDto] })
  list(@CurrentUser() user: SessionUser): Promise<BoardResponseDto[]> {
    return this.boardsService.list(user.workspaceId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a board' })
  @ApiCreatedResponse({ type: BoardResponseDto })
  create(
    @CurrentUser() user: SessionUser,
    @Body() body: CreateBoardDto,
  ): Promise<BoardResponseDto> {
    return this.boardsService.create(user.workspaceId, body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename or reorder a board' })
  @ApiOkResponse({ type: BoardResponseDto })
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateBoardDto,
  ): Promise<BoardResponseDto> {
    return this.boardsService.update(user.workspaceId, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a board, its columns and its tasks' })
  @ApiNoContentResponse({ description: 'Board deleted' })
  async remove(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.boardsService.delete(user.workspaceId, id);
  }

  @Post(':id/columns')
  @ApiOperation({ summary: 'Add a column to a board' })
  @ApiCreatedResponse({ type: BoardColumnResponseDto })
  createColumn(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) boardId: string,
    @Body() body: CreateColumnDto,
  ): Promise<BoardColumnResponseDto> {
    return this.boardsService.createColumn(user.workspaceId, boardId, body);
  }
}
