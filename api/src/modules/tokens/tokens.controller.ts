import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
import { CreateTokenDto } from './dto/token.dto.js';
import {
  CreatedPersonalAccessTokenResponseDto,
  PersonalAccessTokenResponseDto,
} from './dto/token.response.js';
import { TokensService } from './tokens.service.js';

@ApiTags('tokens')
@Controller('auth/tokens')
export class TokensController {
  constructor(private readonly tokensService: TokensService) {}

  @Get()
  @ApiOperation({ summary: 'List active personal access tokens' })
  @ApiOkResponse({ type: [PersonalAccessTokenResponseDto] })
  list(
    @CurrentUser() user: SessionUser,
  ): Promise<PersonalAccessTokenResponseDto[]> {
    return this.tokensService.list(user.id);
  }

  @Post()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Create a scoped personal access token (shown once)',
  })
  @ApiCreatedResponse({ type: CreatedPersonalAccessTokenResponseDto })
  create(
    @CurrentUser() user: SessionUser,
    @Body() body: CreateTokenDto,
  ): Promise<CreatedPersonalAccessTokenResponseDto> {
    return this.tokensService.create(user.id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a personal access token' })
  @ApiNoContentResponse({ description: 'Personal access token revoked' })
  async revoke(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.tokensService.revoke(user.id, id);
  }
}
