import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter, type Ref } from 'vue'
import { useWorkspaceStore } from '@/stores/workspace.store'
import { listReminderDeliveries, listReminders } from '../api/reminders.api'
import { reminderKeys } from './reminder.keys'
import type { RemindersQueryParams } from '../types/reminder.types'

export function useReminders(params: Ref<RemindersQueryParams>) {
  const workspaceStore = useWorkspaceStore()
  return useQuery({
    queryKey: computed(() => reminderKeys.list(workspaceStore.currentWorkspaceId, params.value)),
    queryFn: () => listReminders(params.value),
  })
}

export function useReminderDeliveries(
  reminderId: MaybeRefOrGetter<string | null>,
  enabled?: MaybeRefOrGetter<boolean>,
) {
  const workspaceStore = useWorkspaceStore()
  return useQuery({
    queryKey: computed(() =>
      reminderKeys.deliveries(workspaceStore.currentWorkspaceId, toValue(reminderId) || ''),
    ),
    queryFn: () => listReminderDeliveries(toValue(reminderId) || ''),
    enabled: computed(() => {
      const hasId = Boolean(toValue(reminderId))
      const isEnabled = enabled !== undefined ? Boolean(toValue(enabled)) : true
      return hasId && isEnabled
    }),
  })
}
