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
import { WorkspacesService } from './workspaces.service.js';
import {
  toWorkspaceResponse,
  WorkspaceResponseDto,
} from './dto/workspace.response.js';
import { CreateWorkspaceDto, UpdateWorkspaceDto } from './dto/workspace.dto.js';

@ApiTags('workspaces')
@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspacesService: WorkspacesService) {}

  @Get()
  @ApiOperation({ summary: 'List all workspaces owned by the user' })
  @ApiOkResponse({ type: [WorkspaceResponseDto] })
  async list(
    @CurrentUser() user: SessionUser,
  ): Promise<WorkspaceResponseDto[]> {
    const list = await this.workspacesService.list(user.id);
    return list.map(toWorkspaceResponse);
  }

  @Get('current')
  @ApiOperation({ summary: 'The active workspace for this session' })
  @ApiOkResponse({ type: WorkspaceResponseDto })
  async current(
    @CurrentUser() user: SessionUser,
  ): Promise<WorkspaceResponseDto> {
    const workspace = await this.workspacesService.getById(
      user.workspaceId,
      user.id,
    );
    return toWorkspaceResponse(workspace);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new workspace' })
  @ApiCreatedResponse({ type: WorkspaceResponseDto })
  async create(
    @CurrentUser() user: SessionUser,
    @Body() dto: CreateWorkspaceDto,
  ): Promise<WorkspaceResponseDto> {
    const created = await this.workspacesService.create(user.id, dto);
    return toWorkspaceResponse(created);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update workspace name' })
  @ApiOkResponse({ type: WorkspaceResponseDto })
  async update(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWorkspaceDto,
  ): Promise<WorkspaceResponseDto> {
    const updated = await this.workspacesService.update(id, user.id, dto);
    return toWorkspaceResponse(updated);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a workspace' })
  @ApiNoContentResponse()
  async delete(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.workspacesService.delete(id, user.id);
  }
}
