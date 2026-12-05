import { http } from '@/lib/api/http-client'

export interface AgendaWorkspaceDto {
  id: string
  name: string
  slug: string
  isDefault: boolean
}

export interface AgendaTaskDto {
  id: string
  workspaceId: string
  workspaceName: string
  boardId: string
  columnId: string
  title: string
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'
  startAt: string | null
  dueAt: string
  recurrenceRule: string | null
  checklistDone: number
  checklistTotal: number
}

export interface AgendaReminderDto {
  id: string
  workspaceId: string
  workspaceName: string
  title: string
  targetType: 'TASK' | 'BOOKMARK' | 'STANDALONE'
  targetId: string | null
  scheduledAt: string
  timezone: string
  recurrenceRule: string | null
}

export interface AgendaResponseDto {
  timezone: string
  generatedAt: string
  workspaces: AgendaWorkspaceDto[]
  overdueTasks: AgendaTaskDto[]
  todayTasks: AgendaTaskDto[]
  upcomingTasks: AgendaTaskDto[]
  pendingReminders: AgendaReminderDto[]
}

export async function getAgenda(workspaceId?: string): Promise<AgendaResponseDto> {
  const { data } = await http.get<AgendaResponseDto>('/agenda', {
    params: workspaceId ? { workspaceId } : undefined,
  })
  return data
}

export async function completeAgendaTask(workspaceId: string, taskId: string): Promise<void> {
  await http.patch(
    `/tasks/${taskId}`,
    { isCompleted: true },
    { headers: { 'X-Workspace-Id': workspaceId } },
  )
}

export async function snoozeAgendaReminder(
  workspaceId: string,
  reminderId: string,
  preset: '15m' | '1h' | '3h' | 'tomorrow_morning',
): Promise<void> {
  await http.post(
    `/reminders/${reminderId}/snooze`,
    { preset },
    { headers: { 'X-Workspace-Id': workspaceId } },
  )
}
