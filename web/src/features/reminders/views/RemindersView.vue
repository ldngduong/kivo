<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  Bell,
  Plus,
  Loader2,
  Clock,
  CheckCircle2,
  XCircle,
  Ban,
  Pencil,
  History,
  ExternalLink,
  Repeat,
  AlarmClock,
} from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import PaginationBar from '@/components/common/PaginationBar.vue'
import ReminderFormDialog from '../components/ReminderFormDialog.vue'
import ReminderDeliveriesDialog from '../components/ReminderDeliveriesDialog.vue'
import { useWorkspaceStore } from '@/stores/workspace.store'
import { useReminders } from '../queries/reminder.queries'
import {
  useCancelReminder,
  useCreateReminder,
  useSnoozeReminder,
  useUpdateReminder,
} from '../mutations/reminder.mutations'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { getApiErrorMessage } from '@/lib/api/api-error'
import type {
  CreateReminderInput,
  ReminderDto,
  ReminderStatus,
  RemindersQueryParams,
  SnoozeReminderInput,
  UpdateReminderInput,
} from '../types/reminder.types'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const workspaceStore = useWorkspaceStore()
const { confirm } = useConfirmDialog()
const actionError = ref('')

// Deep-link workspace switch
watch(
  () => route.query.workspaceId,
  (wsId) => {
    if (typeof wsId === 'string' && wsId) {
      if (wsId !== workspaceStore.currentWorkspaceId) {
        workspaceStore.switchWorkspace(wsId)
      }
      const { workspaceId: _ignored, ...rest } = route.query
      void router.replace({ query: rest })
    }
  },
  { immediate: true },
)

const statusFilter = ref<'ALL' | ReminderStatus>('PENDING')
const page = ref(1)

watch(statusFilter, () => {
  page.value = 1
})

watch(
  () => workspaceStore.currentWorkspaceId,
  () => {
    page.value = 1
    isFormOpen.value = false
    reminderToEdit.value = null
    isDeliveriesOpen.value = false
    deliveriesReminder.value = null
    actionError.value = ''
  },
)

const queryParams = computed<RemindersQueryParams>(() => ({
  status: statusFilter.value === 'ALL' ? undefined : statusFilter.value,
  page: page.value,
  limit: 50,
}))

const { data: remindersResponse, isLoading } = useReminders(queryParams)
const reminders = computed(() => remindersResponse.value?.data || [])
const meta = computed(() => remindersResponse.value?.meta)

const createMutation = useCreateReminder()
const updateMutation = useUpdateReminder()
const cancelMutation = useCancelReminder()
const snoozeMutation = useSnoozeReminder()

const isFormOpen = ref(false)
const reminderToEdit = ref<ReminderDto | null>(null)
const deliveriesReminder = ref<ReminderDto | null>(null)
const isDeliveriesOpen = ref(false)

const statusTabs = computed<Array<{ value: 'ALL' | ReminderStatus; label: string }>>(() => [
  { value: 'PENDING', label: t('reminders.status.pending') },
  { value: 'SENT', label: t('reminders.status.sent') },
  { value: 'FAILED', label: t('reminders.status.failed') },
  { value: 'CANCELLED', label: t('reminders.status.cancelled') },
  { value: 'ALL', label: t('common.all') },
])

function openCreate() {
  reminderToEdit.value = null
  isFormOpen.value = true
}

function openEdit(reminder: ReminderDto) {
  reminderToEdit.value = reminder
  isFormOpen.value = true
}

function openDeliveries(reminder: ReminderDto) {
  deliveriesReminder.value = reminder
  isDeliveriesOpen.value = true
}

async function handleSubmit(
  payload: CreateReminderInput | UpdateReminderInput,
  callbacks: { onSuccess: () => void; onError: (err: unknown) => void },
) {
  try {
    if (reminderToEdit.value) {
      await updateMutation.mutateAsync({
        id: reminderToEdit.value.id,
        input: payload as UpdateReminderInput,
      })
    } else {
      await createMutation.mutateAsync(payload as CreateReminderInput)
    }
    callbacks.onSuccess()
  } catch (err) {
    callbacks.onError(err)
  }
}

async function handleCancel(reminder: ReminderDto) {
  const confirmed = await confirm({
    title: t('common.cancel'),
    description: t('reminders.cancelConfirm'),
    confirmLabel: t('common.confirm'),
    variant: 'destructive',
  })
  if (!confirmed) return
  actionError.value = ''
  cancelMutation.mutate(reminder.id, {
    onError: (err) => {
      actionError.value = getApiErrorMessage(err, t('common.error'))
    },
  })
}

function handleSnooze(reminder: ReminderDto, preset: SnoozeReminderInput['preset']) {
  actionError.value = ''
  snoozeMutation.mutate(
    {
      id: reminder.id,
      input: { preset },
    },
    {
      onError: (err) => {
        actionError.value = getApiErrorMessage(err, t('common.error'))
      },
    },
  )
}

function openTarget(reminder: ReminderDto) {
  if (reminder.targetType === 'TASK' && reminder.targetId) {
    void router.push(`/tasks?taskId=${encodeURIComponent(reminder.targetId)}`)
  } else if (reminder.targetType === 'BOOKMARK' && reminder.targetId) {
    void router.push(`/bookmarks?bookmarkId=${encodeURIComponent(reminder.targetId)}`)
  }
}

function formatScheduled(reminder: ReminderDto) {
  const loc = locale.value === 'vi' ? 'vi-VN' : 'en-US'
  try {
    return new Date(reminder.scheduledAt).toLocaleString(loc, {
      timeZone: reminder.timezone,
      dateStyle: 'medium',
      timeStyle: 'short',
    })
  } catch {
    return new Date(reminder.scheduledAt).toLocaleString(loc)
  }
}

function statusBadgeClass(status: ReminderStatus) {
  switch (status) {
    case 'SENT':
      return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
    case 'FAILED':
      return 'bg-destructive/15 text-destructive'
    case 'CANCELLED':
      return 'bg-muted text-muted-foreground'
    default:
      return 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
  }
}
</script>

<template>
  <div class="h-full flex flex-col space-y-4 select-none">
    <p
      v-if="actionError"
      class="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
    >
      {{ actionError }}
    </p>

    <!-- Top bar -->
    <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
      <div class="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5">
        <button
          v-for="tab in statusTabs"
          :key="tab.value"
          type="button"
          class="px-3 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0 cursor-pointer"
          :class="
            statusFilter === tab.value
              ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
              : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground'
          "
          @click="statusFilter = tab.value"
        >
          {{ tab.label }}
        </button>
      </div>

      <Button
        type="button"
        size="sm"
        class="h-9 gap-1.5 text-xs font-semibold rounded-lg shrink-0"
        @click="openCreate"
      >
        <Plus class="h-3.5 w-3.5" />
        <span>{{ t('reminders.addReminder') }}</span>
      </Button>
    </div>

    <!-- Reminder List -->
    <div class="flex-1 min-h-0 overflow-y-auto relative">
      <div
        v-if="isLoading"
        class="absolute inset-0 flex items-center justify-center bg-background/50 backdrop-blur-[1px] z-10"
      >
        <div class="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 class="h-5 w-5 animate-spin text-primary" />
          <span>{{ t('common.loading') }}</span>
        </div>
      </div>

      <div
        v-if="!isLoading && reminders.length === 0"
        class="h-full min-h-[280px] rounded-xl border border-dashed border-border/60 bg-muted/5 flex flex-col items-center justify-center p-8 text-center"
      >
        <div class="p-3 rounded-lg bg-primary/10 text-primary mb-3">
          <Bell class="h-6 w-6" />
        </div>
        <h3 class="text-sm font-semibold mb-1">{{ t('reminders.emptyTitle') }}</h3>
        <p class="text-xs text-muted-foreground max-w-sm mb-4">
          {{ t('reminders.emptyDesc') }}
        </p>
        <Button size="sm" class="gap-1.5 text-xs font-semibold rounded-lg" @click="openCreate">
          <Plus class="h-3.5 w-3.5" />
          <span>{{ t('reminders.addReminder') }}</span>
        </Button>
      </div>

      <div v-else class="space-y-2.5 pb-4">
        <div
          v-for="rem in reminders"
          :key="rem.id"
          class="rounded-xl border border-border/50 bg-card p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-border transition-colors"
        >
          <div class="space-y-1.5 min-w-0 flex-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span
                class="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold"
                :class="statusBadgeClass(rem.status)"
              >
                <CheckCircle2 v-if="rem.status === 'SENT'" class="h-3 w-3" />
                <XCircle v-else-if="rem.status === 'FAILED'" class="h-3 w-3" />
                <Ban v-else-if="rem.status === 'CANCELLED'" class="h-3 w-3" />
                <Clock v-else class="h-3 w-3" />
                <span>{{ t(`reminders.status.${rem.status.toLowerCase()}`) }}</span>
              </span>

              <span class="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                {{ t(`reminders.target.${rem.targetType.toLowerCase()}`) }}
              </span>

              <span
                v-if="rem.recurrenceRule"
                class="inline-flex items-center gap-1 rounded-md bg-primary/10 text-primary px-1.5 py-0.5 text-[10px] font-medium"
                :title="rem.recurrenceRule"
              >
                <Repeat class="h-2.5 w-2.5" />
                <span>{{ t('reminders.recurring') }}</span>
              </span>
            </div>

            <h3 class="text-sm font-semibold text-foreground break-words">
              {{ rem.title }}
            </h3>

            <div class="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span class="inline-flex items-center gap-1">
                <Clock class="h-3.5 w-3.5" />
                <span>{{ formatScheduled(rem) }}</span>
                <span class="text-[11px] opacity-75">({{ rem.timezone }})</span>
              </span>
            </div>

            <p v-if="rem.lastError" class="text-[11px] text-destructive break-words">
              {{ rem.lastError }}
            </p>
          </div>

          <div class="flex items-center gap-1.5 shrink-0 flex-wrap">
            <Button
              v-if="rem.targetId && (rem.targetType === 'TASK' || rem.targetType === 'BOOKMARK')"
              type="button"
              variant="outline"
              size="sm"
              class="h-8 text-xs gap-1 rounded-lg"
              @click="openTarget(rem)"
            >
              <ExternalLink class="h-3.5 w-3.5" />
              <span>{{ t('common.view') }}</span>
            </Button>

            <DropdownMenu v-if="rem.status === 'PENDING' || rem.status === 'SENT'">
              <DropdownMenuTrigger as-child>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="h-8 text-xs gap-1 rounded-lg"
                  :disabled="snoozeMutation.isPending.value"
                >
                  <AlarmClock class="h-3.5 w-3.5" />
                  <span>{{ t('reminders.snooze.button') }}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" class="w-44">
                <DropdownMenuItem class="text-xs cursor-pointer" @click="handleSnooze(rem, '15m')">
                  {{ t('reminders.snooze.15m') }}
                </DropdownMenuItem>
                <DropdownMenuItem class="text-xs cursor-pointer" @click="handleSnooze(rem, '1h')">
                  {{ t('reminders.snooze.1h') }}
                </DropdownMenuItem>
                <DropdownMenuItem class="text-xs cursor-pointer" @click="handleSnooze(rem, '3h')">
                  {{ t('reminders.snooze.3h') }}
                </DropdownMenuItem>
                <DropdownMenuItem class="text-xs cursor-pointer" @click="handleSnooze(rem, 'tomorrow_morning')">
                  {{ t('reminders.snooze.tomorrowMorning') }}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              class="h-8 w-8 rounded-lg"
              :title="t('reminders.deliveries.title')"
              @click="openDeliveries(rem)"
            >
              <History class="h-3.5 w-3.5" />
            </Button>

            <Button
              v-if="rem.status === 'PENDING'"
              type="button"
              variant="ghost"
              size="icon"
              class="h-8 w-8 rounded-lg"
              :title="t('common.edit')"
              @click="openEdit(rem)"
            >
              <Pencil class="h-3.5 w-3.5" />
            </Button>

            <Button
              v-if="rem.status === 'PENDING'"
              type="button"
              variant="ghost"
              size="icon"
              class="h-8 w-8 rounded-lg text-destructive hover:text-destructive hover:bg-destructive/10"
              :title="t('reminders.cancelAction')"
              :disabled="cancelMutation.isPending.value"
              @click="handleCancel(rem)"
            >
              <Ban class="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </div>

    <PaginationBar
      v-if="meta"
      v-model:page="page"
      :total-pages="meta.totalPages"
      :total="meta.total"
      :disabled="isLoading"
    />

    <ReminderFormDialog
      v-model:open="isFormOpen"
      :reminder-to-edit="reminderToEdit"
      :is-submitting="createMutation.isPending.value || updateMutation.isPending.value"
      @submit="handleSubmit"
    />

    <ReminderDeliveriesDialog
      v-model:open="isDeliveriesOpen"
      :reminder="deliveriesReminder"
    />
  </div>
</template>
