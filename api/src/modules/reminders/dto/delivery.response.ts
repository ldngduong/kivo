import { ApiProperty } from '@nestjs/swagger';
import type {
  NotificationChannel,
  NotificationDelivery,
} from '../../../generated/prisma/client.js';

export type DeliveryWithChannel = NotificationDelivery & {
  channel: Pick<NotificationChannel, 'id' | 'type'>;
};

export class DeliveryResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  channelId!: string;

  @ApiProperty({ enum: ['TELEGRAM', 'EMAIL'] })
  channelType!: string;

  @ApiProperty({ enum: ['PENDING', 'SENT', 'FAILED', 'SKIPPED'] })
  status!: string;

  @ApiProperty({ example: 1 })
  attemptCount!: number;

  @ApiProperty({
    nullable: true,
    description: 'Redacted reason of the last failure',
  })
  lastError!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  sentAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export function toDeliveryResponse(
  delivery: DeliveryWithChannel,
): DeliveryResponseDto {
  return {
    id: delivery.id,
    channelId: delivery.channelId,
    channelType: delivery.channel.type,
    status: delivery.status,
    attemptCount: delivery.attemptCount,
    lastError: delivery.lastError,
    sentAt: delivery.sentAt?.toISOString() ?? null,
    createdAt: delivery.createdAt.toISOString(),
  };
}
