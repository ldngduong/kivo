import type { TasksQueryParams } from '../types/task.types'

export const taskKeys = {
  all: ['tasks'] as const,
  lists: () => [...taskKeys.all, 'list'] as const,
  list: (workspaceId: string, params: TasksQueryParams) =>
    [...taskKeys.lists(), workspaceId, params] as const,
  details: () => [...taskKeys.all, 'detail'] as const,
  detail: (workspaceId: string, id: string) => [...taskKeys.details(), workspaceId, id] as const,
  boardsAll: ['boards'] as const,
  boards: (workspaceId: string) => ['boards', workspaceId] as const,
  labelsAll: ['labels'] as const,
  labels: (workspaceId: string) => ['labels', workspaceId] as const,
}
