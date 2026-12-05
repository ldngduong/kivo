import {
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { notFound } from '../../common/errors/app-exception.js';
import type { SessionUser } from '../../common/types/request-context.js';
import {
  CalendarFeedSettingsResponseDto,
  CalendarFeedTokenResponseDto,
} from './dto/calendar.response.js';
import { CalendarService } from './calendar.service.js';

@ApiTags('calendar')
@Controller('calendar')
export class CalendarController {
  constructor(private readonly calendarService: CalendarService) {}

  @Get('feed-settings')
  @ApiOperation({
    summary: 'Check whether private .ics calendar feed is enabled',
  })
  @ApiOkResponse({ type: CalendarFeedSettingsResponseDto })
  getFeedSettings(
    @CurrentUser() user: SessionUser,
  ): Promise<CalendarFeedSettingsResponseDto> {
    return this.calendarService.getSettings(user.id);
  }

  @Post('feed-token')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Generate or rotate private .ics calendar feed URL',
  })
  @ApiOkResponse({ type: CalendarFeedTokenResponseDto })
  generateFeedToken(
    @CurrentUser() user: SessionUser,
    @Req() req: Request,
  ): Promise<CalendarFeedTokenResponseDto> {
    const proto =
      (req.headers['x-forwarded-proto'] as string | undefined)
        ?.split(',')[0]
        ?.trim() || req.protocol;
    const host = req.get('host');
    const origin = host ? `${proto}://${host}` : undefined;
    return this.calendarService.generateToken(user.id, origin);
  }

  @Delete('feed-token')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke private .ics calendar feed token' })
  @ApiNoContentResponse({ description: 'Calendar feed token revoked' })
  async revokeFeedToken(@CurrentUser() user: SessionUser): Promise<void> {
    await this.calendarService.revokeToken(user.id);
  }

  @Public()
  @Get(':tokenFile')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Content-Disposition', 'inline; filename="kivo-workspace.ics"')
  @Header('Cache-Control', 'private, max-age=300')
  @ApiOperation({
    summary: 'Public read-only private-token iCalendar (.ics) feed',
  })
  @ApiOkResponse({ description: 'RFC 5545 iCalendar payload' })
  getFeed(@Param('tokenFile') tokenFile: string): Promise<string> {
    if (!tokenFile.toLowerCase().endsWith('.ics')) {
      throw notFound('Calendar feed not found');
    }
    return this.calendarService.renderIcsFeed(tokenFile);
  }
}
