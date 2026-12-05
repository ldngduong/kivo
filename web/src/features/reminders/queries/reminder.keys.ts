import type { RemindersQueryParams } from '../types/reminder.types'

export const reminderKeys = {
  all: ['reminders'] as const,
  lists: () => [...reminderKeys.all, 'list'] as const,
  list: (workspaceId: string, params: RemindersQueryParams) =>
    [...reminderKeys.lists(), workspaceId, params] as const,
  deliveries: (workspaceId: string, id: string) =>
    [...reminderKeys.all, 'deliveries', workspaceId, id] as const,
}
