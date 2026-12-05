<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2, Bell, Repeat } from 'lucide-vue-next'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import TimezoneCombobox from '@/components/common/TimezoneCombobox.vue'
import { useAuthStore } from '@/stores/auth.store'
import { getApiErrorMessage } from '@/lib/api/api-error'
import type {
  CreateReminderInput,
  ReminderDto,
  ReminderTargetType,
  UpdateReminderInput,
} from '../types/reminder.types'

const props = defineProps<{
  open: boolean
  reminderToEdit?: ReminderDto | null
  presetTarget?: {
    targetType: ReminderTargetType
    targetId?: string
    title?: string
  } | null
  isSubmitting?: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  submit: [
    payload: CreateReminderInput | UpdateReminderInput,
    callbacks: { onSuccess: () => void; onError: (err: unknown) => void },
  ]
}>()

const { t } = useI18n()
const authStore = useAuthStore()

const title = ref('')
const scheduledAtLocal = ref('')
const timezone = ref('Asia/Bangkok')
const recurrencePreset = ref<string>('none')
const customRrule = ref('')
const errorMessage = ref('')

const isEditMode = computed(() => Boolean(props.reminderToEdit))

function toLocalDateTimeInputValue(iso: string, tz: string): string {
  try {
    const date = new Date(iso)
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    const parts = formatter.formatToParts(date)
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '00'
    const hour = get('hour') === '24' ? '00' : get('hour')
    return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`
  } catch {
    const d = new Date(iso)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
}

function defaultFutureLocal(tz: string): string {
  const future = new Date(Date.now() + 60 * 60 * 1000)
  return toLocalDateTimeInputValue(future.toISOString(), tz)
}

const RECURRENCE_PRESETS: Record<string, string> = {
  daily: 'FREQ=DAILY;INTERVAL=1',
  weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
  weekly: 'FREQ=WEEKLY;INTERVAL=1',
  monthly: 'FREQ=MONTHLY;INTERVAL=1',
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    errorMessage.value = ''
    const userTz =
      authStore.user?.timezone ||
      Intl.DateTimeFormat().resolvedOptions().timeZone ||
      'Asia/Bangkok'

    if (props.reminderToEdit) {
      title.value = props.reminderToEdit.title
      timezone.value = props.reminderToEdit.timezone || userTz
      scheduledAtLocal.value = toLocalDateTimeInputValue(
        props.reminderToEdit.scheduledAt,
        timezone.value,
      )
      const rule = props.reminderToEdit.recurrenceRule || ''
      const matched = Object.entries(RECURRENCE_PRESETS).find(([, v]) => v === rule)
      if (!rule) {
        recurrencePreset.value = 'none'
        customRrule.value = ''
      } else if (matched) {
        recurrencePreset.value = matched[0]
        customRrule.value = ''
      } else {
        recurrencePreset.value = 'custom'
        customRrule.value = rule
      }
    } else {
      title.value = (props.presetTarget?.title || '').slice(0, 160)
      timezone.value = userTz
      scheduledAtLocal.value = defaultFutureLocal(userTz)
      recurrencePreset.value = 'none'
      customRrule.value = ''
    }
  },
  { immediate: true },
)

function resolvedRecurrenceRule(): string | null {
  if (recurrencePreset.value === 'none') return null
  if (recurrencePreset.value === 'custom') {
    return customRrule.value.trim() || null
  }
  return RECURRENCE_PRESETS[recurrencePreset.value] || null
}

function handleSubmit() {
  if (props.isSubmitting) return
  errorMessage.value = ''
  if (!title.value.trim()) {
    errorMessage.value = t('reminders.form.titleRequired')
    return
  }
  if (!scheduledAtLocal.value) {
    errorMessage.value = t('reminders.form.dateRequired')
    return
  }

  const recurrenceRule = resolvedRecurrenceRule()

  const callbacks = {
    onSuccess: () => emit('update:open', false),
    onError: (err: unknown) => {
      errorMessage.value = getApiErrorMessage(err, t('common.error'))
    },
  }

  if (isEditMode.value) {
    emit(
      'submit',
      {
        title: title.value.trim(),
        scheduledAtLocal: scheduledAtLocal.value,
        timezone: timezone.value,
        recurrenceRule,
      } as UpdateReminderInput,
      callbacks,
    )
  } else {
    emit(
      'submit',
      {
        title: title.value.trim(),
        targetType: props.presetTarget?.targetType || 'STANDALONE',
        targetId: props.presetTarget?.targetId,
        scheduledAtLocal: scheduledAtLocal.value,
        timezone: timezone.value,
        recurrenceRule,
      } as CreateReminderInput,
      callbacks,
    )
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="(val) => emit('update:open', val)">
    <DialogContent class="sm:max-w-[460px] max-h-[90dvh] overflow-y-auto rounded-lg">
      <DialogHeader>
        <DialogTitle class="text-sm font-semibold flex items-center gap-2">
          <Bell class="h-4 w-4 text-primary" />
          <span>
            {{ isEditMode ? t('reminders.form.editTitle') : t('reminders.form.createTitle') }}
          </span>
        </DialogTitle>
        <DialogDescription class="text-xs">
          {{ t('reminders.form.description') }}
        </DialogDescription>
      </DialogHeader>

      <form class="space-y-3.5 py-1" @submit.prevent="handleSubmit">
        <div class="space-y-1.5">
          <Label for="reminder-title" class="text-xs font-semibold">
            {{ t('reminders.form.titleLabel') }}
          </Label>
          <Input
            id="reminder-title"
            v-model="title"
            :placeholder="t('reminders.form.titlePlaceholder')"
            maxlength="160"
            class="h-9 text-xs rounded-lg"
            autofocus
          />
        </div>

        <div class="space-y-1.5">
          <Label for="reminder-datetime" class="text-xs font-semibold">
            {{ t('reminders.form.scheduledAtLabel') }}
          </Label>
          <Input
            id="reminder-datetime"
            v-model="scheduledAtLocal"
            type="datetime-local"
            class="h-9 text-xs rounded-lg"
          />
        </div>

        <div class="space-y-1.5">
          <Label class="text-xs font-semibold">
            {{ t('auth.timezone') }}
          </Label>
          <TimezoneCombobox v-model="timezone" :disabled="isSubmitting" />
        </div>

        <div class="space-y-1.5">
          <Label class="text-xs font-semibold flex items-center gap-1.5">
            <Repeat class="h-3.5 w-3.5 text-muted-foreground" />
            <span>{{ t('reminders.form.recurrenceLabel') }}</span>
          </Label>
          <Select v-model="recurrencePreset">
            <SelectTrigger class="h-9 text-xs rounded-lg w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none" class="text-xs">{{ t('reminders.recurrence.none') }}</SelectItem>
              <SelectItem value="daily" class="text-xs">{{ t('reminders.recurrence.daily') }}</SelectItem>
              <SelectItem value="weekdays" class="text-xs">{{ t('reminders.recurrence.weekdays') }}</SelectItem>
              <SelectItem value="weekly" class="text-xs">{{ t('reminders.recurrence.weekly') }}</SelectItem>
              <SelectItem value="monthly" class="text-xs">{{ t('reminders.recurrence.monthly') }}</SelectItem>
              <SelectItem value="custom" class="text-xs">{{ t('reminders.recurrence.custom') }}</SelectItem>
            </SelectContent>
          </Select>

          <Input
            v-if="recurrencePreset === 'custom'"
            id="reminder-custom-rrule"
            v-model="customRrule"
            :aria-label="t('reminders.recurrence.custom')"
            placeholder="FREQ=WEEKLY;BYDAY=MO,WE,FR"
            class="h-8 text-xs rounded-lg font-mono"
          />
        </div>

        <p v-if="errorMessage" class="text-xs text-destructive">
          {{ errorMessage }}
        </p>

        <DialogFooter class="pt-2 flex-row items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="text-xs rounded-lg"
            @click="emit('update:open', false)"
          >
            {{ t('common.cancel') }}
          </Button>
          <Button
            type="submit"
            size="sm"
            class="text-xs rounded-lg font-semibold"
            :disabled="isSubmitting"
          >
            <Loader2 v-if="isSubmitting" class="h-3.5 w-3.5 animate-spin mr-1.5" />
            <span>{{ isEditMode ? t('common.save') : t('common.create') }}</span>
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
