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

export function useCreateReminder() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateReminderInput) => createReminder(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: reminderKeys.all })
    },
  })
}

export function useUpdateReminder() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateReminderInput }) =>
      updateReminder(id, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: reminderKeys.all })
    },
  })
}

export function useCancelReminder() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => cancelReminder(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: reminderKeys.all })
    },
  })
}

export function useSnoozeReminder() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SnoozeReminderInput }) =>
      snoozeReminder(id, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: reminderKeys.all })
    },
  })
}
