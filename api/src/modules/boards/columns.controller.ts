import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import { BoardsService } from './boards.service.js';
import { UpdateColumnDto } from './dto/board.dto.js';
import { ReorderColumnsDto } from './dto/reorder-columns.dto.js';
import { BoardColumnResponseDto } from './dto/board.response.js';

@ApiTags('columns')
@Controller('columns')
export class ColumnsController {
  constructor(private readonly boardsService: BoardsService) {}

  @Post('reorder')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Persist a full column order for a board' })
  @ApiOkResponse({ type: [BoardColumnResponseDto] })
  reorder(
    @CurrentUser() user: SessionUser,
    @Body() body: ReorderColumnsDto,
  ): Promise<BoardColumnResponseDto[]> {
    return this.boardsService.reorderColumns(user.workspaceId, body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename or move a column' })
  @ApiOkResponse({ type: BoardColumnResponseDto })
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateColumnDto,
  ): Promise<BoardColumnResponseDto> {
    return this.boardsService.updateColumn(user.workspaceId, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete an empty column',
    description:
      'Returns 409 COLUMN_NOT_EMPTY when the column still holds tasks.',
  })
  @ApiNoContentResponse({ description: 'Column deleted' })
  async remove(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.boardsService.deleteColumn(user.workspaceId, id);
  }
}
