import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import { AgendaResponseDto } from './dto/agenda.response.js';
import { AgendaService } from './agenda.service.js';

@ApiTags('agenda')
@Controller('agenda')
export class AgendaController {
  constructor(private readonly agendaService: AgendaService) {}

  @Get()
  @ApiOperation({
    summary: 'Cross-workspace Today & Upcoming agenda',
    description:
      'Returns overdue tasks, today tasks, upcoming 7-day tasks, and pending reminders across all workspaces owned by the user.',
  })
  @ApiQuery({
    name: 'workspaceId',
    required: false,
    description: 'Optional workspace UUID filter',
  })
  @ApiOkResponse({ type: AgendaResponseDto })
  getAgenda(
    @CurrentUser() user: SessionUser,
    @Query('workspaceId') workspaceId?: string,
  ): Promise<AgendaResponseDto> {
    return this.agendaService.getAgenda(user.id, user.timezone, workspaceId);
  }
}
