import { useMutation, useQueryClient } from '@tanstack/vue-query'
import {
  cancelReminder,
  createReminder,
  snoozeReminder,
  updateReminder,
} from '../api/reminders.api'
import { reminderKeys } from '../queries/reminder.keys'
import type {
  CreateReminderInput,
  SnoozeReminderInput,
  UpdateReminderInput,
} from '../types/reminder.types'

function invalidateReminderRelated(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: reminderKeys.all })
  void queryClient.invalidateQueries({ queryKey: ['agenda'] })
}

export function useCreateReminder() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateReminderInput) => createReminder(input),
    onSuccess: () => {
      invalidateReminderRelated(queryClient)
    },
  })
}

export function useUpdateReminder() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateReminderInput }) =>
      updateReminder(id, input),
    onSuccess: () => {
      invalidateReminderRelated(queryClient)
    },
  })
}

export function useCancelReminder() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => cancelReminder(id),
    onSuccess: () => {
      invalidateReminderRelated(queryClient)
    },
  })
}

export function useSnoozeReminder() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SnoozeReminderInput }) =>
      snoozeReminder(id, input),
    onSuccess: () => {
      invalidateReminderRelated(queryClient)
    },
  })
}
