import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter, type Ref } from 'vue'
import { useWorkspaceStore } from '@/stores/workspace.store'
import { listBoards, listLabels, listTasks } from '../api/tasks.api'
import { taskKeys } from './task.keys'
import type { TasksQueryParams } from '../types/task.types'

// Hook lấy danh sách Boards
export function useBoards() {
  const workspaceStore = useWorkspaceStore()
  return useQuery({
    queryKey: computed(() => taskKeys.boards(workspaceStore.currentWorkspaceId)),
    queryFn: listBoards,
  })
}

export function useLabels() {
  const workspaceStore = useWorkspaceStore()
  return useQuery({
    queryKey: computed(() => taskKeys.labels(workspaceStore.currentWorkspaceId)),
    queryFn: listLabels,
  })
}

// Hook lấy danh sách Tasks theo điều kiện lọc
export function useTasks(
  params: Ref<TasksQueryParams>,
  options?: { enabled?: MaybeRefOrGetter<boolean> },
) {
  const workspaceStore = useWorkspaceStore()
  return useQuery({
    queryKey: computed(() => taskKeys.list(workspaceStore.currentWorkspaceId, params.value)),
    queryFn: () => listTasks(params.value),
    enabled: computed(() => {
      const extraEnabled = options?.enabled !== undefined ? Boolean(toValue(options.enabled)) : true
      return Boolean(params.value.boardId) && extraEnabled
    }),
  })
}
