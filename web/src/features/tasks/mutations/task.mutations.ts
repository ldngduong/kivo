import { useMutation, useQueryClient } from '@tanstack/vue-query'
import {
  addChecklistItem,
  archiveTask,
  createBoard,
  createColumn,
  createLabel,
  createTask,
  deleteBoard,
  deleteChecklistItem,
  deleteColumn,
  deleteLabel,
  deleteTask,
  moveTask,
  reorderColumns,
  restoreTask,
  updateBoard,
  updateChecklistItem,
  updateColumn,
  updateLabel,
  updateTask,
} from '../api/tasks.api'
import { taskKeys } from '../queries/task.keys'
import type {
  CreateBoardInput,
  CreateChecklistItemInput,
  CreateColumnInput,
  CreateLabelInput,
  CreateTaskInput,
  MoveTaskInput,
  TasksListResponse,
  UpdateBoardInput,
  UpdateChecklistItemInput,
  UpdateColumnInput,
  UpdateLabelInput,
  UpdateTaskInput,
} from '../types/task.types'

function invalidateTaskRelated(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: taskKeys.lists() })
  void queryClient.invalidateQueries({ queryKey: taskKeys.details() })
  void queryClient.invalidateQueries({ queryKey: ['agenda'] })
  void queryClient.invalidateQueries({ queryKey: ['reminders'] })
}

export function useCreateTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateTaskInput) => createTask(input),
    onSuccess: () => {
      invalidateTaskRelated(queryClient)
    },
  })
}

export function useUpdateTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTaskInput }) => updateTask(id, input),
    onSuccess: () => {
      invalidateTaskRelated(queryClient)
    },
  })
}

export function useDeleteTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteTask(id),
    onSuccess: () => {
      invalidateTaskRelated(queryClient)
    },
  })
}

export function useArchiveTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => archiveTask(id),
    onSuccess: () => {
      invalidateTaskRelated(queryClient)
    },
  })
}

export function useRestoreTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => restoreTask(id),
    onSuccess: () => {
      invalidateTaskRelated(queryClient)
    },
  })
}

export function useMoveTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: MoveTaskInput }) => moveTask(id, input),
    onSuccess: () => {
      invalidateTaskRelated(queryClient)
    },
    onError: () => {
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
      invalidateTaskRelated(queryClient)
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
      invalidateTaskRelated(queryClient)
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
      invalidateTaskRelated(queryClient)
    },
  })
}

export function useCreateColumn() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ boardId, input }: { boardId: string; input: CreateColumnInput }) =>
      createColumn(boardId, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.boardsAll })
    },
  })
}

export function useUpdateColumn() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateColumnInput }) =>
      updateColumn(id, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.boardsAll })
    },
  })
}

export function useDeleteColumn() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteColumn(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.boardsAll })
      queryClient.invalidateQueries({ queryKey: taskKeys.lists() })
    },
  })
}

export function useReorderColumns() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ boardId, columnIds }: { boardId: string; columnIds: string[] }) =>
      reorderColumns(boardId, columnIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.boardsAll })
    },
  })
}

export function useCreateBoard() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateBoardInput) => createBoard(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.boardsAll })
    },
  })
}

export function useUpdateBoard() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateBoardInput }) =>
      updateBoard(id, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.boardsAll })
    },
  })
}

export function useDeleteBoard() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteBoard(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.boardsAll })
      queryClient.invalidateQueries({ queryKey: taskKeys.lists() })
    },
  })
}

export function useCreateLabel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateLabelInput) => createLabel(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.labelsAll })
    },
  })
}

export function useUpdateLabel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateLabelInput }) =>
      updateLabel(id, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.labelsAll })
      queryClient.invalidateQueries({ queryKey: taskKeys.lists() })
    },
  })
}

export function useDeleteLabel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteLabel(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.labelsAll })
      queryClient.invalidateQueries({ queryKey: taskKeys.lists() })
    },
  })
}
