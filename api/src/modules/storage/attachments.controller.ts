import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiConsumes,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import {
  AppException,
  badRequest,
  ErrorCode,
} from '../../common/errors/app-exception.js';
import { describeError } from '../../common/utils/redact.js';
import type { SessionUser } from '../../common/types/request-context.js';
import { AttachmentResponseDto } from './dto/attachment.response.js';
import {
  AttachmentsService,
  detectAttachmentMime,
} from './attachments.service.js';
import type { UploadedFileDto } from './storage.service.js';

const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024; // 20 MB
const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const INLINE_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

@ApiTags('attachments')
@Controller('attachments')
export class AttachmentsController {
  private readonly logger = new Logger(AttachmentsController.name);

  constructor(private readonly attachmentsService: AttachmentsService) {}

  @Get()
  @ApiOperation({ summary: 'List attachments for a task or note' })
  @ApiOkResponse({ type: [AttachmentResponseDto] })
  list(
    @CurrentUser() user: SessionUser,
    @Query('taskId') taskId?: string,
    @Query('noteId') noteId?: string,
  ): Promise<AttachmentResponseDto[]> {
    if (taskId && !UUID_V4_PATTERN.test(taskId)) {
      throw badRequest('Invalid taskId');
    }
    if (noteId && !UUID_V4_PATTERN.test(noteId)) {
      throw badRequest('Invalid noteId');
    }
    return this.attachmentsService.list(user.workspaceId, { taskId, noteId });
  }

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Upload a multi-format attachment (PDF, Markdown, text, ZIP, image)',
  })
  @ApiConsumes('multipart/form-data')
  @ApiCreatedResponse({ type: AttachmentResponseDto })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_ATTACHMENT_BYTES,
        files: 1,
      },
    }),
  )
  async upload(
    @CurrentUser() user: SessionUser,
    @UploadedFile() file: UploadedFileDto,
    @Body('taskId') taskId?: string,
    @Body('noteId') noteId?: string,
  ): Promise<AttachmentResponseDto> {
    if (!file) {
      throw badRequest('Please select a file to upload.');
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      throw new AppException(
        ErrorCode.PayloadTooLarge,
        'Attachment size must not exceed 20MB.',
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    if (taskId && !UUID_V4_PATTERN.test(taskId)) {
      throw badRequest('Invalid taskId');
    }
    if (noteId && !UUID_V4_PATTERN.test(noteId)) {
      throw badRequest('Invalid noteId');
    }

    const detectedMime = detectAttachmentMime(file.buffer, file.originalname);
    if (!detectedMime) {
      throw new AppException(
        ErrorCode.UnsupportedMediaType,
        'Unsupported attachment type. Allowed: JPG, PNG, WEBP, GIF, PDF, Markdown, TXT, CSV, JSON, YAML, ZIP.',
        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
      );
    }

    return this.attachmentsService.create(
      user.workspaceId,
      user.id,
      file,
      detectedMime,
      { taskId: taskId || undefined, noteId: noteId || undefined },
    );
  }

  @Get(':id/download')
  @ApiOperation({ summary: 'Download an attachment from Cloudflare R2' })
  async download(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ): Promise<void> {
    const { row, stream, contentLength } =
      await this.attachmentsService.getForDownload(user.id, id);

    // RFC 5987 encoding prevents ERR_INVALID_CHAR (HTTP 500) on non-ASCII filenames (e.g. Vietnamese).
    const asciiFallback =
      row.filename
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\x20-\x7E]/g, '_')
        .replace(/["\\\r\n;]/g, '_')
        .trim() || 'attachment';
    const utf8Encoded = encodeURIComponent(
      row.filename.replace(/[\r\n]/g, '_'),
    ).replace(
      /['()*]/g,
      (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
    );
    const isInlineImage = INLINE_IMAGE_MIMES.has(row.mimeType);

    res.setHeader('Content-Type', row.mimeType);
    res.setHeader(
      'Content-Disposition',
      `${isInlineImage ? 'inline' : 'attachment'}; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`,
    );
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');

    stream.on('error', (err) => {
      this.logger.warn(
        `Attachment stream error (${id}): ${describeError(err)}`,
      );
      if (!res.headersSent) {
        res.status(502).end();
      } else {
        res.destroy();
      }
    });
    res.on('close', () => {
      if (!stream.destroyed) {
        stream.destroy();
      }
    });
    stream.pipe(res);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an attachment and its R2 object' })
  @ApiNoContentResponse({ description: 'Attachment deleted' })
  async remove(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.attachmentsService.remove(user.workspaceId, user.id, id);
  }
}
