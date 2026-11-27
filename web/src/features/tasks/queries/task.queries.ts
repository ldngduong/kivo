import { useQuery } from '@tanstack/vue-query'
import { computed, type Ref } from 'vue'
import { listBoards, listTasks } from '../api/tasks.api'
import { taskKeys } from './task.keys'
import type { TasksQueryParams } from '../types/task.types'

// Hook lấy danh sách Boards
export function useBoards() {
  return useQuery({
    queryKey: taskKeys.boards,
    queryFn: listBoards,
  })
}

// Hook lấy danh sách Tasks theo điều kiện lọc
export function useTasks(params: Ref<TasksQueryParams>) {
  return useQuery({
    queryKey: computed(() => taskKeys.list(params.value)),
    queryFn: () => listTasks(params.value),
    enabled: computed(() => Boolean(params.value.boardId)),
  })
}
