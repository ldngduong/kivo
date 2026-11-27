import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import { resolveLocale } from '../../common/i18n/locale.helper.js';
import { ProviderSettingsService } from './provider-settings.service.js';
import {
  FirecrawlTestDto,
  UpdateProviderSettingsDto,
} from './dto/provider-settings.dto.js';
import {
  ProviderSettingsResponseDto,
  ProviderTestResponseDto,
} from './dto/provider-settings.response.js';

@ApiTags('settings')
@Controller('settings/providers')
export class ProviderSettingsController {
  constructor(private readonly settingsService: ProviderSettingsService) {}

  @Get()
  @ApiOperation({
    summary: 'Delivery provider status',
    description:
      'Reports whether Resend and Telegram are usable and where the credentials come from (this account or the instance environment). Secrets are never returned, only a short hint.',
  })
  @ApiOkResponse({ type: ProviderSettingsResponseDto })
  get(@CurrentUser() user: SessionUser): Promise<ProviderSettingsResponseDto> {
    return this.settingsService.get(user.id);
  }

  @Put()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Store Resend and/or Telegram credentials for this account',
    description:
      'Values are encrypted with AES-256-GCM and used only for this account. Omitted fields keep their current value; use DELETE to remove one.',
  })
  @ApiOkResponse({ type: ProviderSettingsResponseDto })
  update(
    @CurrentUser() user: SessionUser,
    @Body() body: UpdateProviderSettingsDto,
  ): Promise<ProviderSettingsResponseDto> {
    return this.settingsService.update(user.id, body);
  }

  @Delete(':provider')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Remove stored credentials for a provider and fall back to the instance values',
  })
  @ApiOkResponse({ type: ProviderSettingsResponseDto })
  clear(
    @CurrentUser() user: SessionUser,
    @Param('provider') provider: string,
  ): Promise<ProviderSettingsResponseDto> {
    return this.settingsService.clear(user.id, provider);
  }

  @Post('email/test')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Send a test email to the owner address using the resolved Resend key',
  })
  @ApiOkResponse({ type: ProviderTestResponseDto })
  testEmail(
    @CurrentUser() user: SessionUser,
    @Headers('accept-language') acceptLanguage?: string,
  ): Promise<ProviderTestResponseDto> {
    const locale = resolveLocale(acceptLanguage);
    return this.settingsService.testEmail(user, locale);
  }

  @Post('firecrawl/test')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Test Firecrawl API key by scraping a sample web page',
  })
  @ApiOkResponse({ type: ProviderTestResponseDto })
  testFirecrawl(
    @CurrentUser() user: SessionUser,
    @Body() body: FirecrawlTestDto,
    @Headers('accept-language') acceptLanguage?: string,
  ): Promise<ProviderTestResponseDto> {
    const locale = resolveLocale(acceptLanguage);
    return this.settingsService.testFirecrawl(user.id, body.url, locale);
  }
}
