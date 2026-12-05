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
import {
  CreateNoteDto,
  ListNotesQueryDto,
  UpdateNoteDto,
} from './dto/note.dto.js';
import { NoteResponseDto } from './dto/note.response.js';
import { NotesService } from './notes.service.js';

@ApiTags('notes')
@Controller('notes')
export class NotesController {
  constructor(private readonly notesService: NotesService) {}

  @Get()
  @ApiOperation({ summary: 'List workspace Markdown notes' })
  @ApiPaginatedResponse(NoteResponseDto)
  list(
    @CurrentUser() user: SessionUser,
    @Query() query: ListNotesQueryDto,
  ): Promise<PaginatedResult<NoteResponseDto>> {
    return this.notesService.list(user.workspaceId, query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a Markdown note' })
  @ApiCreatedResponse({ type: NoteResponseDto })
  create(
    @CurrentUser() user: SessionUser,
    @Body() body: CreateNoteDto,
  ): Promise<NoteResponseDto> {
    return this.notesService.create(user.workspaceId, body);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single note' })
  @ApiOkResponse({ type: NoteResponseDto })
  get(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<NoteResponseDto> {
    return this.notesService.get(user.workspaceId, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update a note (supports optimistic conflict guard)',
  })
  @ApiOkResponse({ type: NoteResponseDto })
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateNoteDto,
  ): Promise<NoteResponseDto> {
    return this.notesService.update(user.workspaceId, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a note permanently' })
  @ApiNoContentResponse({ description: 'Note deleted' })
  async remove(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.notesService.remove(user.workspaceId, id);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archive a note' })
  @ApiOkResponse({ type: NoteResponseDto })
  archive(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<NoteResponseDto> {
    return this.notesService.archive(user.workspaceId, id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restore an archived note' })
  @ApiOkResponse({ type: NoteResponseDto })
  restore(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<NoteResponseDto> {
    return this.notesService.restore(user.workspaceId, id);
  }
}
