import { ApiProperty } from '@nestjs/swagger';

export class AgendaWorkspaceDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty()
  isDefault!: boolean;
}

export class AgendaTaskDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  workspaceId!: string;

  @ApiProperty()
  workspaceName!: string;

  @ApiProperty({ format: 'uuid' })
  boardId!: string;

  @ApiProperty({ format: 'uuid' })
  columnId!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] })
  priority!: string;

  @ApiProperty({ format: 'date-time', nullable: true })
  startAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  dueAt!: string;

  @ApiProperty({ nullable: true })
  recurrenceRule!: string | null;

  @ApiProperty()
  checklistDone!: number;

  @ApiProperty()
  checklistTotal!: number;
}

export class AgendaReminderDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  workspaceId!: string;

  @ApiProperty()
  workspaceName!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ enum: ['TASK', 'BOOKMARK', 'STANDALONE'] })
  targetType!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  targetId!: string | null;

  @ApiProperty({ format: 'date-time' })
  scheduledAt!: string;

  @ApiProperty()
  timezone!: string;

  @ApiProperty({ nullable: true })
  recurrenceRule!: string | null;
}

export class AgendaResponseDto {
  @ApiProperty({ example: 'Asia/Ho_Chi_Minh' })
  timezone!: string;

  @ApiProperty({ format: 'date-time' })
  generatedAt!: string;

  @ApiProperty({ type: [AgendaWorkspaceDto] })
  workspaces!: AgendaWorkspaceDto[];

  @ApiProperty({ type: [AgendaTaskDto] })
  overdueTasks!: AgendaTaskDto[];

  @ApiProperty({ type: [AgendaTaskDto] })
  todayTasks!: AgendaTaskDto[];

  @ApiProperty({ type: [AgendaTaskDto] })
  upcomingTasks!: AgendaTaskDto[];

  @ApiProperty({ type: [AgendaReminderDto] })
  pendingReminders!: AgendaReminderDto[];
}
