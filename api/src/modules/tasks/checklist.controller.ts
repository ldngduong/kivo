import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
} from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import { TasksService } from './tasks.service.js';
import { UpdateChecklistItemDto } from './dto/checklist-item.dto.js';
import { ChecklistItemResponseDto } from './dto/checklist-item.response.js';

@ApiTags('checklists')
@Controller('checklist-items')
export class ChecklistController {
  constructor(private readonly tasksService: TasksService) {}

  @Patch(':id')
  @ApiOperation({ summary: 'Update, complete or reorder a checklist item' })
  @ApiOkResponse({ type: ChecklistItemResponseDto })
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateChecklistItemDto,
  ): Promise<ChecklistItemResponseDto> {
    return this.tasksService.updateChecklistItem(
      user.workspaceId,
      user.id,
      id,
      body,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a checklist item' })
  @ApiNoContentResponse({ description: 'Checklist item deleted' })
  async remove(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.tasksService.removeChecklistItem(user.workspaceId, user.id, id);
  }
}
