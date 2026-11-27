import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Post,
  Query,
  Req,
  Res,
  UnsupportedMediaTypeException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import { StorageService, type UploadedFileDto } from './storage.service.js';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

/**
 * Detects raster image type from magic bytes (never trusting client MIME headers).
 * SVG is intentionally excluded to avoid stored XSS when serving inline.
 */
export function detectRasterImageMime(buffer: Buffer): string | null {
  if (!buffer || buffer.length < 12) {
    return null;
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // GIF87a / GIF89a
  const gifHeader = buffer.subarray(0, 6).toString('ascii');
  if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') {
    return 'image/gif';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function assertOwnedStorageKey(userId: string, rawKey: string): string {
  const key = rawKey.replace(/^\/+/, '');
  if (
    !key ||
    key.includes('..') ||
    key.includes('\\') ||
    key.includes('\0') ||
    !key.startsWith(`uploads/${userId}/`)
  ) {
    throw new NotFoundException('Không tìm thấy tệp tin trên lưu trữ.');
  }
  return key;
}

@ApiTags('storage')
@Controller('storage')
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @Post('upload')
  @ApiOperation({ summary: 'Upload an image to Cloudflare R2' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_FILE_SIZE_BYTES,
        files: 1,
      },
    }),
  )
  async upload(
    @CurrentUser() user: SessionUser,
    @UploadedFile() file: UploadedFileDto,
  ) {
    if (!file) {
      throw new BadRequestException('Vui lòng chọn file ảnh để tải lên.');
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException('Kích thước ảnh không được vượt quá 10MB.');
    }

    const detectedMime = detectRasterImageMime(file.buffer);
    if (!detectedMime) {
      throw new UnsupportedMediaTypeException(
        'Định dạng ảnh không hợp lệ. Chỉ chấp nhận JPG, PNG, WEBP hoặc GIF.',
      );
    }

    return this.storageService.upload(user.id, {
      ...file,
      mimetype: detectedMime,
    });
  }

  @Get('file/{*path}')
  @ApiOperation({ summary: 'Stream an image file from Cloudflare R2' })
  async getFile(
    @CurrentUser() user: SessionUser,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const prefix = '/api/v1/storage/file/';
    const altPrefix = '/storage/file/';
    let rawKey = req.url;
    if (rawKey.includes(prefix)) {
      rawKey = rawKey.split(prefix)[1] ?? '';
    } else if (rawKey.includes(altPrefix)) {
      rawKey = rawKey.split(altPrefix)[1] ?? '';
    }
    rawKey = rawKey.split('?')[0] ?? '';
    try {
      rawKey = decodeURIComponent(rawKey);
    } catch {
      throw new BadRequestException('Key file không hợp lệ.');
    }

    const key = assertOwnedStorageKey(user.id, rawKey);

    const { stream, contentType, contentLength } =
      await this.storageService.getFileStream(user.id, key);

    res.setHeader('Content-Type', contentType);
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    stream.pipe(res);
  }

  @Delete('file')
  @ApiOperation({ summary: 'Delete an image file from Cloudflare R2' })
  async deleteFile(
    @CurrentUser() user: SessionUser,
    @Query('url') urlParam?: string,
    @Query('key') keyParam?: string,
  ) {
    const raw = keyParam || urlParam;
    if (!raw) {
      throw new BadRequestException(
        'Vui lòng cung cấp key hoặc url tệp tin cần xóa.',
      );
    }
    const extracted = this.storageService.extractKeyFromUrl(raw) || raw;
    const key = assertOwnedStorageKey(user.id, extracted);
    await this.storageService.deleteFile(user.id, key);
    return { success: true };
  }
}
