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
import { Throttle } from '@nestjs/throttler';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import type { PaginatedResult } from '../../common/utils/pagination.js';
import { RemindersService } from './reminders.service.js';
import { CreateReminderDto } from './dto/create-reminder.dto.js';
import { UpdateReminderDto } from './dto/update-reminder.dto.js';
import { SnoozeReminderDto } from './dto/snooze-reminder.dto.js';
import { ListRemindersQueryDto } from './dto/list-reminders-query.dto.js';
import { ReminderResponseDto } from './dto/reminder.response.js';
import { DeliveryResponseDto } from './dto/delivery.response.js';

@ApiTags('reminders')
@Controller('reminders')
export class RemindersController {
  constructor(private readonly remindersService: RemindersService) {}

  @Get()
  @ApiOperation({ summary: 'List reminders ordered by scheduled time' })
  @ApiPaginatedResponse(ReminderResponseDto)
  list(
    @CurrentUser() user: SessionUser,
    @Query() query: ListRemindersQueryDto,
  ): Promise<PaginatedResult<ReminderResponseDto>> {
    return this.remindersService.list(user.workspaceId, query);
  }

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Schedule a reminder',
    description:
      'Send the local date/time plus an IANA timezone; the server resolves and stores the UTC instant. Delivery goes to every enabled, verified notification channel.',
  })
  @ApiCreatedResponse({ type: ReminderResponseDto })
  create(
    @CurrentUser() user: SessionUser,
    @Body() body: CreateReminderDto,
  ): Promise<ReminderResponseDto> {
    return this.remindersService.create(user.workspaceId, body);
  }

  @Patch(':id')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Edit or reschedule a pending reminder',
    description: 'scheduledAtLocal and timezone must be supplied together.',
  })
  @ApiOkResponse({ type: ReminderResponseDto })
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateReminderDto,
  ): Promise<ReminderResponseDto> {
    return this.remindersService.update(user.workspaceId, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Cancel a pending reminder',
    description: 'Soft cancel: the row and its delivery history are kept.',
  })
  @ApiNoContentResponse({ description: 'Reminder cancelled' })
  async cancel(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.remindersService.cancel(user.workspaceId, id);
  }

  @Get(':id/deliveries')
  @ApiOperation({ summary: 'Delivery attempts for a reminder' })
  @ApiOkResponse({ type: [DeliveryResponseDto] })
  deliveries(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DeliveryResponseDto[]> {
    return this.remindersService.listDeliveries(user.workspaceId, id);
  }

  @Post(':id/snooze')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Snooze a reminder',
    description:
      'Reschedules a pending reminder or creates a new snoozed occurrence for a sent/failed reminder.',
  })
  @ApiOkResponse({ type: ReminderResponseDto })
  snooze(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SnoozeReminderDto,
  ): Promise<ReminderResponseDto> {
    return this.remindersService.snooze(user.workspaceId, id, body);
  }
}
