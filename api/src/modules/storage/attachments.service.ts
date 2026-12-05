import { Injectable } from '@nestjs/common';
import { badRequest, notFound } from '../../common/errors/app-exception.js';
import { newId } from '../../common/utils/id.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { detectRasterImageMime } from './storage.controller.js';
import { StorageService, type UploadedFileDto } from './storage.service.js';
import {
  toAttachmentResponse,
  type AttachmentResponseDto,
} from './dto/attachment.response.js';

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
  'application/zip': '.zip',
  'text/markdown': '.md',
  'text/plain': '.txt',
};

const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.csv',
  '.json',
  '.log',
  '.yaml',
  '.yml',
]);

/**
 * Validates allowed attachment formats via magic bytes or safe UTF-8 text checks.
 * Explicitly disallows HTML, SVG, JS, and binary executables.
 */
export function detectAttachmentMime(
  buffer: Buffer,
  originalname: string,
): string | null {
  if (!buffer || buffer.length === 0) {
    return null;
  }

  const imageMime = detectRasterImageMime(buffer);
  if (imageMime) {
    return imageMime;
  }

  // PDF: %PDF-
  if (
    buffer.length >= 5 &&
    buffer.subarray(0, 5).toString('ascii') === '%PDF-'
  ) {
    return 'application/pdf';
  }

  // ZIP: PK\x03\x04
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  ) {
    return 'application/zip';
  }

  // Safe UTF-8 text / Markdown files (no NUL bytes, matching safe extension)
  const lower = originalname.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lower.slice(dotIdx) : '';
  if (TEXT_EXTENSIONS.has(ext)) {
    const sample = buffer.subarray(0, Math.min(buffer.length, 8192));
    if (sample.includes(0x00)) {
      return null;
    }
    return ext === '.md' || ext === '.markdown'
      ? 'text/markdown'
      : 'text/plain';
  }

  return null;
}

@Injectable()
export class AttachmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async list(
    workspaceId: string,
    filters: { taskId?: string; noteId?: string },
  ): Promise<AttachmentResponseDto[]> {
    if (!filters.taskId && !filters.noteId) {
      throw badRequest('Either taskId or noteId query parameter is required');
    }
    const rows = await this.prisma.attachment.findMany({
      where: {
        workspaceId,
        ...(filters.taskId ? { taskId: filters.taskId } : {}),
        ...(filters.noteId ? { noteId: filters.noteId } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toAttachmentResponse);
  }

  async create(
    workspaceId: string,
    ownerId: string,
    file: UploadedFileDto,
    detectedMime: string,
    target: { taskId?: string; noteId?: string },
  ): Promise<AttachmentResponseDto> {
    if (!target.taskId && !target.noteId) {
      throw badRequest('Either taskId or noteId must be provided');
    }
    if (target.taskId && target.noteId) {
      throw badRequest('Specify either taskId or noteId, not both');
    }

    if (target.taskId) {
      const task = await this.prisma.task.findFirst({
        where: { id: target.taskId, workspaceId },
        select: { id: true },
      });
      if (!task) {
        throw notFound('Task not found');
      }
    }
    if (target.noteId) {
      const note = await this.prisma.note.findFirst({
        where: { id: target.noteId, workspaceId },
        select: { id: true },
      });
      if (!note) {
        throw notFound('Note not found');
      }
    }

    const attachmentId = newId();
    const safeFilename =
      file.originalname
        .replace(/[/\\<>:"|?*\0]/g, '_')
        .trim()
        .slice(0, 140) || 'attachment';
    const baseName =
      safeFilename
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 48) || 'file';
    const ext = EXTENSION_BY_MIME[detectedMime] ?? '.bin';
    const r2Key = `uploads/${ownerId}/attachments/${attachmentId}-${baseName}${ext}`;

    await this.storage.uploadRawObject(
      ownerId,
      r2Key,
      file.buffer,
      detectedMime,
    );

    const row = await this.prisma.attachment.create({
      data: {
        id: attachmentId,
        workspaceId,
        ownerId,
        taskId: target.taskId ?? null,
        noteId: target.noteId ?? null,
        r2Key,
        filename: safeFilename,
        mimeType: detectedMime,
        sizeBytes: file.size,
      },
    });

    return toAttachmentResponse(row);
  }

  async getForDownload(workspaceId: string, ownerId: string, id: string) {
    const row = await this.prisma.attachment.findFirst({
      where: { id, workspaceId, ownerId },
    });
    if (!row) {
      throw notFound('Attachment not found');
    }
    const streamResult = await this.storage.getFileStream(ownerId, row.r2Key);
    return { row, ...streamResult };
  }

  async remove(
    workspaceId: string,
    ownerId: string,
    id: string,
  ): Promise<void> {
    const row = await this.prisma.attachment.findFirst({
      where: { id, workspaceId, ownerId },
    });
    if (!row) {
      throw notFound('Attachment not found');
    }
    await this.prisma.attachment.delete({ where: { id: row.id } });
    await this.storage.deleteFile(ownerId, row.r2Key);
  }
}
