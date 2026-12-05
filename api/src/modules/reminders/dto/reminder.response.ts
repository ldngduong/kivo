import { ApiProperty } from '@nestjs/swagger';
import type { Reminder } from '../../../generated/prisma/client.js';

export class ReminderResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Submit the application' })
  title!: string;

  @ApiProperty({ enum: ['TASK', 'BOOKMARK', 'STANDALONE'] })
  targetType!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  targetId!: string | null;

  @ApiProperty({
    format: 'date-time',
    example: '2026-02-01T02:30:00.000Z',
    description: 'Resolved UTC instant',
  })
  scheduledAt!: string;

  @ApiProperty({
    example: 'Asia/Bangkok',
    description: 'Timezone of the local time the owner picked',
  })
  timezone!: string;

  @ApiProperty({
    enum: ['PENDING', 'PROCESSING', 'SENT', 'FAILED', 'CANCELLED'],
  })
  status!: string;

  @ApiProperty({ nullable: true, description: 'Redacted failure reason' })
  lastError!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  sentAt!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  cancelledAt!: string | null;

  @ApiProperty({ nullable: true, example: 'FREQ=WEEKLY;BYDAY=MO' })
  recurrenceRule!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  recurrenceEndAt!: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  parentReminderId!: string | null;

  @ApiProperty({ default: false })
  isAutoDue!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export function toReminderResponse(reminder: Reminder): ReminderResponseDto {
  return {
    id: reminder.id,
    title: reminder.title,
    targetType: reminder.targetType,
    targetId: reminder.targetId,
    scheduledAt: reminder.scheduledAt.toISOString(),
    timezone: reminder.timezone,
    status: reminder.status,
    lastError: reminder.lastError,
    sentAt: reminder.sentAt?.toISOString() ?? null,
    cancelledAt: reminder.cancelledAt?.toISOString() ?? null,
    recurrenceRule: reminder.recurrenceRule ?? null,
    recurrenceEndAt: reminder.recurrenceEndAt?.toISOString() ?? null,
    parentReminderId: reminder.parentReminderId ?? null,
    isAutoDue: Boolean(reminder.isAutoDue),
    createdAt: reminder.createdAt.toISOString(),
    updatedAt: reminder.updatedAt.toISOString(),
  };
}
