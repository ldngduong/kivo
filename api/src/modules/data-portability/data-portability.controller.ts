import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import {
  ExportQueryDto,
  ImportBookmarksDto,
  UpdateBackupSettingsDto,
} from './dto/data-portability.dto.js';
import {
  BackupSettingsResponseDto,
  ImportBookmarksResponseDto,
  RunBackupResponseDto,
} from './dto/data-portability.response.js';
import { DataPortabilityService } from './data-portability.service.js';

@ApiTags('data-portability')
@Controller()
export class DataPortabilityController {
  constructor(private readonly service: DataPortabilityService) {}

  @Get('export')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Export full workspace data as JSON or Markdown ZIP bundle',
  })
  @ApiOkResponse({ description: 'JSON snapshot or ZIP archive download' })
  async exportData(
    @CurrentUser() user: SessionUser,
    @Query() query: ExportQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    const format = query.format ?? 'json';
    const dateSlug = new Date().toISOString().slice(0, 10);

    if (format === 'markdown-zip') {
      const zipBuffer = await this.service.buildMarkdownZip(user.id);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="kivo-export-${dateSlug}.zip"`,
      );
      res.setHeader('Content-Length', zipBuffer.length);
      res.send(zipBuffer);
      return;
    }

    const snapshot = await this.service.buildExportSnapshot(user.id);
    const jsonBuffer = Buffer.from(JSON.stringify(snapshot, null, 2), 'utf8');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="kivo-export-${dateSlug}.json"`,
    );
    res.setHeader('Content-Length', jsonBuffer.length);
    res.send(jsonBuffer);
  }

  @Post('import/bookmarks')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Import bookmarks from Chrome/Firefox HTML or Raindrop/Pocket CSV',
  })
  @ApiOkResponse({ type: ImportBookmarksResponseDto })
  importBookmarks(
    @CurrentUser() user: SessionUser,
    @Body() body: ImportBookmarksDto,
  ): Promise<ImportBookmarksResponseDto> {
    return this.service.importBookmarks(user.workspaceId, user.id, body);
  }

  @Get('backups/settings')
  @ApiOperation({ summary: 'Get automated encrypted R2 backup settings' })
  @ApiOkResponse({ type: BackupSettingsResponseDto })
  getBackupSettings(
    @CurrentUser() user: SessionUser,
  ): Promise<BackupSettingsResponseDto> {
    return this.service.getBackupSettings(user.id);
  }

  @Put('backups/settings')
  @ApiOperation({ summary: 'Update automated encrypted R2 backup settings' })
  @ApiOkResponse({ type: BackupSettingsResponseDto })
  updateBackupSettings(
    @CurrentUser() user: SessionUser,
    @Body() body: UpdateBackupSettingsDto,
  ): Promise<BackupSettingsResponseDto> {
    return this.service.updateBackupSettings(user.id, body);
  }

  @Post('backups/run')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Run an immediate encrypted R2 backup' })
  @ApiOkResponse({ type: RunBackupResponseDto })
  runBackup(@CurrentUser() user: SessionUser): Promise<RunBackupResponseDto> {
    return this.service.runBackupForUser(user.id);
  }
}
