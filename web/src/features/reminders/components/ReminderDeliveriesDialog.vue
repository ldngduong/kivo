<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { CheckCircle2, Clock, Loader2, Mail, XCircle } from 'lucide-vue-next'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useReminderDeliveries } from '../queries/reminder.queries'
import type { ReminderDto } from '../types/reminder.types'

const props = defineProps<{
  open: boolean
  reminder: ReminderDto | null
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
}>()

const { t, locale } = useI18n()

const { data: deliveries, isLoading, isError } = useReminderDeliveries(
  () => props.reminder?.id ?? null,
  () => props.open,
)

const items = computed(() => deliveries.value || [])

function formatChannelLabel(channelType: string): string {
  const key = channelType.toUpperCase()
  if (key === 'EMAIL') return t('reminders.channels.email')
  if (key === 'TELEGRAM') return 'Telegram'
  return channelType
}

function formatDeliveryStatus(status: string): string {
  const key = status.toLowerCase()
  if (['pending', 'sent', 'failed', 'cancelled'].includes(key)) {
    return t(`reminders.status.${key}`)
  }
  return status
}

function formatDateTime(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString(locale.value === 'vi' ? 'vi-VN' : 'en-US')
}
</script>

<template>
  <Dialog :open="open" @update:open="(val) => emit('update:open', val)">
    <DialogContent class="sm:max-w-lg max-h-[85dvh] flex flex-col rounded-lg">
      <DialogHeader>
        <DialogTitle class="text-sm font-semibold">
          {{ t('reminders.deliveries.title') }}
        </DialogTitle>
        <DialogDescription class="text-xs truncate">
          {{ reminder?.title }}
        </DialogDescription>
      </DialogHeader>

      <div class="flex-1 overflow-y-auto py-2 space-y-2">
        <div v-if="isLoading" class="py-10 flex items-center justify-center text-muted-foreground text-xs gap-2">
          <Loader2 class="h-4 w-4 animate-spin" />
          <span>{{ t('common.loading') }}</span>
        </div>

        <div v-else-if="isError" class="py-10 text-center text-xs text-destructive">
          {{ t('common.error') }}
        </div>

        <div v-else-if="items.length === 0" class="py-10 text-center text-xs text-muted-foreground">
          {{ t('reminders.deliveries.empty') }}
        </div>

        <div
          v-for="delivery in items"
          :key="delivery.id"
          class="rounded-lg border border-border/50 bg-card p-3 space-y-1.5 text-xs"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="inline-flex items-center gap-1.5 font-medium text-foreground">
              <Mail class="h-3.5 w-3.5 text-primary" />
              <span>{{ formatChannelLabel(delivery.channelType) }}</span>
            </span>

            <span
              class="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold"
              :class="
                delivery.status === 'SENT'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : delivery.status === 'FAILED'
                    ? 'bg-destructive/15 text-destructive'
                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              "
            >
              <CheckCircle2 v-if="delivery.status === 'SENT'" class="h-3 w-3" />
              <XCircle v-else-if="delivery.status === 'FAILED'" class="h-3 w-3" />
              <Clock v-else class="h-3 w-3" />
              <span>{{ formatDeliveryStatus(delivery.status) }}</span>
            </span>
          </div>

          <div class="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>{{ t('reminders.deliveries.attempts', { count: delivery.attemptCount }) }}</span>
            <span>{{ formatDateTime(delivery.sentAt || delivery.createdAt) }}</span>
          </div>

          <p
            v-if="delivery.lastError"
            class="text-[11px] text-destructive bg-destructive/10 rounded px-2 py-1 break-words"
          >
            {{ delivery.lastError }}
          </p>
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>
