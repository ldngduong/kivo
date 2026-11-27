import { useMutation, useQueryClient } from '@tanstack/vue-query'
import {
  addChecklistItem,
  archiveTask,
  createColumn,
  createTask,
  deleteChecklistItem,
  deleteColumn,
  deleteTask,
  moveTask,
  restoreTask,
  updateChecklistItem,
  updateColumn,
  updateTask,
} from '../api/tasks.api'
import { taskKeys } from '../queries/task.keys'
import type {
  CreateChecklistItemInput,
  CreateColumnInput,
  CreateTaskInput,
  MoveTaskInput,
  TasksListResponse,
  UpdateChecklistItemInput,
  UpdateColumnInput,
  UpdateTaskInput,
} from '../types/task.types'

export function useCreateTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateTaskInput) => createTask(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.lists() })
    },
  })
}

export function useUpdateTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTaskInput }) => updateTask(id, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.lists() })
    },
  })
}

export function useDeleteTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteTask(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.lists() })
    },
  })
}

export function useArchiveTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => archiveTask(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.lists() })
    },
  })
}

export function useRestoreTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => restoreTask(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.lists() })
    },
  })
}

export function useMoveTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: MoveTaskInput }) => moveTask(id, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.lists() })
    },
  })
}

export function useAddChecklistItem() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ taskId, input }: { taskId: string; input: CreateChecklistItemInput }) =>
      addChecklistItem(taskId, input),
    onSuccess: (newItem, variables) => {
      queryClient.setQueriesData<TasksListResponse>(
        { queryKey: taskKeys.lists() },
        (old) => {
          if (!old?.data) return old
          return {
            ...old,
            data: old.data.map((task) => {
              if (task.id !== variables.taskId) return task
              return {
                ...task,
                checklist: [...(task.checklist || []), newItem],
              }
            }),
          }
        },
      )
      queryClient.invalidateQueries({ queryKey: taskKeys.lists() })
    },
  })
}

export function useUpdateChecklistItem() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ itemId, input }: { itemId: string; input: UpdateChecklistItemInput }) =>
      updateChecklistItem(itemId, input),
    onSuccess: (updatedItem) => {
      queryClient.setQueriesData<TasksListResponse>(
        { queryKey: taskKeys.lists() },
        (old) => {
          if (!old?.data) return old
          return {
            ...old,
            data: old.data.map((task) => {
              if (!task.checklist?.some((c) => c.id === updatedItem.id)) return task
              return {
                ...task,
                checklist: task.checklist.map((c) =>
                  c.id === updatedItem.id ? { ...c, ...updatedItem } : c,
                ),
              }
            }),
          }
        },
      )
      queryClient.invalidateQueries({ queryKey: taskKeys.lists() })
    },
  })
}

export function useDeleteChecklistItem() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (itemId: string) => deleteChecklistItem(itemId),
    onSuccess: (_, itemId) => {
      queryClient.setQueriesData<TasksListResponse>(
        { queryKey: taskKeys.lists() },
        (old) => {
          if (!old?.data) return old
          return {
            ...old,
            data: old.data.map((task) => {
              if (!task.checklist?.some((c) => c.id === itemId)) return task
              return {
                ...task,
                checklist: task.checklist.filter((c) => c.id !== itemId),
              }
            }),
          }
        },
      )
      queryClient.invalidateQueries({ queryKey: taskKeys.lists() })
    },
  })
}

export function useCreateColumn() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ boardId, input }: { boardId: string; input: CreateColumnInput }) =>
      createColumn(boardId, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.boards })
    },
  })
}

export function useUpdateColumn() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateColumnInput }) =>
      updateColumn(id, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.boards })
    },
  })
}

export function useDeleteColumn() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteColumn(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.boards })
      queryClient.invalidateQueries({ queryKey: taskKeys.lists() })
    },
  })
}
