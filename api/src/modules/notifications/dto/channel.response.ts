import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { NotificationChannel } from '../../../generated/prisma/client.js';

export class NotificationChannelResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['TELEGRAM', 'EMAIL'] })
  type!: string;

  @ApiProperty({
    example: '-1001234567890',
    description: 'Decrypted destination shown only to its owner',
  })
  destination!: string;

  @ApiProperty({ example: true })
  enabled!: boolean;

  @ApiProperty({ example: true })
  verified!: boolean;

  @ApiProperty({ format: 'date-time', nullable: true })
  verifiedAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class TestNotificationChannelResponseDto {
  @ApiProperty({ example: true })
  delivered!: boolean;

  @ApiPropertyOptional({ example: 'Delivery failed', nullable: true })
  message?: string;
}

export function toChannelResponse(
  channel: NotificationChannel,
  destination: string,
): NotificationChannelResponseDto {
  return {
    id: channel.id,
    type: channel.type,
    destination,
    enabled: channel.enabled,
    verified: channel.verifiedAt !== null,
    verifiedAt: channel.verifiedAt?.toISOString() ?? null,
    createdAt: channel.createdAt.toISOString(),
  };
}
