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
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import { NotificationChannelsService } from './notification-channels.service.js';
import {
  CreateNotificationChannelDto,
  UpdateNotificationChannelDto,
  VerifyNotificationChannelDto,
} from './dto/channel.dto.js';
import {
  NotificationChannelResponseDto,
  TestNotificationChannelResponseDto,
} from './dto/channel.response.js';

@ApiTags('notification-channels')
@Controller('notification-channels')
export class NotificationChannelsController {
  constructor(private readonly channelsService: NotificationChannelsService) {}

  @Get()
  @ApiOperation({ summary: 'List notification channels' })
  @ApiOkResponse({ type: [NotificationChannelResponseDto] })
  list(
    @CurrentUser() user: SessionUser,
  ): Promise<NotificationChannelResponseDto[]> {
    return this.channelsService.list(user.id);
  }

  @Post()
  @ApiOperation({
    summary: 'Add a notification channel',
    description:
      'EMAIL is verified immediately because it must match the Google-verified account address. TELEGRAM starts unverified: the bot sends a 6-digit code to the chat and POST /:id/verify confirms it.',
  })
  @ApiCreatedResponse({ type: NotificationChannelResponseDto })
  create(
    @CurrentUser() user: SessionUser,
    @Body() body: CreateNotificationChannelDto,
  ): Promise<NotificationChannelResponseDto> {
    return this.channelsService.create(user, body);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Enable, pause or relink a channel',
    description:
      'Changing a Telegram chat id requires verifying the new chat again.',
  })
  @ApiOkResponse({ type: NotificationChannelResponseDto })
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateNotificationChannelDto,
  ): Promise<NotificationChannelResponseDto> {
    return this.channelsService.update(user, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove a channel',
    description: 'Existing delivery records are removed with it.',
  })
  @ApiNoContentResponse({ description: 'Channel removed' })
  async remove(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.channelsService.remove(user.id, id);
  }

  @Post(':id/test')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Send a test notification' })
  @ApiOkResponse({ type: TestNotificationChannelResponseDto })
  test(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TestNotificationChannelResponseDto> {
    return this.channelsService.test(user.id, id);
  }

  @Post(':id/verification')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Send a new verification code to a Telegram chat' })
  @ApiOkResponse({ type: NotificationChannelResponseDto })
  resendVerification(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<NotificationChannelResponseDto> {
    return this.channelsService.resendVerification(user.id, id);
  }

  @Post(':id/verify')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Confirm a Telegram chat with the code the bot sent',
    description:
      'Extension to the frozen endpoint list: required by the "explicit chat linking/verification" security rule. Five wrong codes invalidate the pending code.',
  })
  @ApiOkResponse({ type: NotificationChannelResponseDto })
  verify(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: VerifyNotificationChannelDto,
  ): Promise<NotificationChannelResponseDto> {
    return this.channelsService.verify(user.id, id, body.code);
  }
}
