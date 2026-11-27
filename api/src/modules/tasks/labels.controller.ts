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
import { LabelsService } from './labels.service.js';
import { CreateLabelDto, UpdateLabelDto } from './dto/label.dto.js';
import { LabelResponseDto } from './dto/label.response.js';

@ApiTags('labels')
@Controller('labels')
export class LabelsController {
  constructor(private readonly labelsService: LabelsService) {}

  @Get()
  @ApiOperation({ summary: 'List workspace labels' })
  @ApiOkResponse({ type: [LabelResponseDto] })
  list(@CurrentUser() user: SessionUser): Promise<LabelResponseDto[]> {
    return this.labelsService.list(user.workspaceId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a label' })
  @ApiCreatedResponse({ type: LabelResponseDto })
  create(
    @CurrentUser() user: SessionUser,
    @Body() body: CreateLabelDto,
  ): Promise<LabelResponseDto> {
    return this.labelsService.create(user.workspaceId, body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename or recolor a label' })
  @ApiOkResponse({ type: LabelResponseDto })
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateLabelDto,
  ): Promise<LabelResponseDto> {
    return this.labelsService.update(user.workspaceId, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a label',
    description: 'Task links to the label are removed; the tasks stay.',
  })
  @ApiNoContentResponse({ description: 'Label deleted' })
  async remove(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.labelsService.delete(user.workspaceId, id);
  }
}
