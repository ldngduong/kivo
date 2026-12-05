import {
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import {
  AiBookmarkSummaryResponseDto,
  AiChecklistSuggestionResponseDto,
  AiReindexResponseDto,
} from './dto/ai.response.js';
import { AiEnrichmentService } from './ai-enrichment.service.js';

@ApiTags('ai')
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiEnrichmentService) {}

  @Post('bookmarks/:id/summarize')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Summarize a bookmark and suggest tags using opt-in BYOK AI',
  })
  @ApiOkResponse({ type: AiBookmarkSummaryResponseDto })
  summarizeBookmark(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AiBookmarkSummaryResponseDto> {
    return this.aiService.summarizeBookmark(user.workspaceId, user.id, id);
  }

  @Post('tasks/:id/suggest-checklist')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Generate draft checklist subtask suggestions using opt-in BYOK AI',
  })
  @ApiOkResponse({ type: AiChecklistSuggestionResponseDto })
  suggestTaskChecklist(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AiChecklistSuggestionResponseDto> {
    return this.aiService.suggestTaskChecklist(user.workspaceId, user.id, id);
  }

  @Post('reindex')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Compute or refresh semantic search embeddings for the workspace',
  })
  @ApiOkResponse({ type: AiReindexResponseDto })
  reindex(@CurrentUser() user: SessionUser): Promise<AiReindexResponseDto> {
    return this.aiService.reindexWorkspaceEmbeddings(user.workspaceId, user.id);
  }
}
