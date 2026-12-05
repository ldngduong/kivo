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
import { TasksService } from './tasks.service.js';
import { CreateTaskDto } from './dto/create-task.dto.js';
import { UpdateTaskDto } from './dto/update-task.dto.js';
import { ListTasksQueryDto } from './dto/list-tasks-query.dto.js';
import { MoveTaskDto } from './dto/move-task.dto.js';
import { CreateChecklistItemDto } from './dto/checklist-item.dto.js';
import { ChecklistItemResponseDto } from './dto/checklist-item.response.js';
import { TaskResponseDto } from './dto/task.response.js';

@ApiTags('tasks')
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get()
  @ApiOperation({
    summary: 'List tasks',
    description:
      'Scoped to the authenticated workspace. Ordered by column position, then task position.',
  })
  @ApiPaginatedResponse(TaskResponseDto)
  list(
    @CurrentUser() user: SessionUser,
    @Query() query: ListTasksQueryDto,
  ): Promise<PaginatedResult<TaskResponseDto>> {
    return this.tasksService.list(user.workspaceId, query, user.timezone);
  }

  @Post()
  @ApiOperation({ summary: 'Create a task at the end of a column' })
  @ApiCreatedResponse({ type: TaskResponseDto })
  create(
    @CurrentUser() user: SessionUser,
    @Body() body: CreateTaskDto,
  ): Promise<TaskResponseDto> {
    return this.tasksService.create(user.workspaceId, body);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one task' })
  @ApiOkResponse({ type: TaskResponseDto })
  get(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TaskResponseDto> {
    return this.tasksService.get(user.workspaceId, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a task, its labels and its bookmark links' })
  @ApiOkResponse({ type: TaskResponseDto })
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateTaskDto,
  ): Promise<TaskResponseDto> {
    return this.tasksService.update(user.workspaceId, user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a task',
    description: 'Pending reminders that target the task are cancelled.',
  })
  @ApiNoContentResponse({ description: 'Task deleted' })
  async remove(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.tasksService.remove(user.workspaceId, user.id, id);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archive a task' })
  @ApiOkResponse({ type: TaskResponseDto })
  archive(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TaskResponseDto> {
    return this.tasksService.archive(user.workspaceId, id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restore an archived task' })
  @ApiOkResponse({ type: TaskResponseDto })
  restore(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TaskResponseDto> {
    return this.tasksService.restore(user.workspaceId, id);
  }

  @Post(':id/move')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Move a task to a column index',
    description:
      'Persists drag-and-drop order. Positions are rewritten densely for the affected columns in one transaction.',
  })
  @ApiOkResponse({ type: TaskResponseDto })
  move(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: MoveTaskDto,
  ): Promise<TaskResponseDto> {
    return this.tasksService.move(user.workspaceId, id, body);
  }

  @Post(':id/checklist')
  @ApiOperation({ summary: 'Add a checklist item' })
  @ApiCreatedResponse({ type: ChecklistItemResponseDto })
  addChecklistItem(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) taskId: string,
    @Body() body: CreateChecklistItemDto,
  ): Promise<ChecklistItemResponseDto> {
    return this.tasksService.addChecklistItem(user.workspaceId, taskId, body);
  }
}
