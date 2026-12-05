import { ApiProperty } from '@nestjs/swagger';
import type { Attachment } from '../../../generated/prisma/client.js';

export class AttachmentResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  taskId!: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  noteId!: string | null;

  @ApiProperty({ example: 'spec.pdf' })
  filename!: string;

  @ApiProperty({ example: 'application/pdf' })
  mimeType!: string;

  @ApiProperty({ example: 14820 })
  sizeBytes!: number;

  @ApiProperty({ example: '/api/v1/attachments/uuid/download' })
  downloadUrl!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export function toAttachmentResponse(row: Attachment): AttachmentResponseDto {
  return {
    id: row.id,
    taskId: row.taskId ?? null,
    noteId: row.noteId ?? null,
    filename: row.filename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    downloadUrl: `/api/v1/attachments/${row.id}/download`,
    createdAt: row.createdAt.toISOString(),
  };
}
