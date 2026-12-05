<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import {
  AlertCircle,
  Bell,
  CalendarDays,
  Circle,
  Clock,
  Loader2,
  RefreshCw,
  Repeat,
} from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { getApiErrorMessage } from '@/lib/api/api-error'
import {
  completeAgendaTask,
  getAgenda,
  snoozeAgendaReminder,
  type AgendaReminderDto,
  type AgendaTaskDto,
} from '../api/agenda.api'

const { t, locale } = useI18n()
const router = useRouter()
const queryClient = useQueryClient()

const selectedWorkspaceId = ref<string>('all')
const busyIds = ref<Set<string>>(new Set())
const actionError = ref('')

const { data: agenda, isLoading, isFetching, isError, refetch } = useQuery({
  queryKey: computed(() => ['agenda', selectedWorkspaceId.value]),
  queryFn: () => getAgenda(selectedWorkspaceId.value === 'all' ? undefined : selectedWorkspaceId.value),
})

const workspaces = computed(() => agenda.value?.workspaces ?? [])
const overdueTasks = computed(() => agenda.value?.overdueTasks ?? [])
const todayTasks = computed(() => agenda.value?.todayTasks ?? [])
const upcomingTasks = computed(() => agenda.value?.upcomingTasks ?? [])
const pendingReminders = computed(() => agenda.value?.pendingReminders ?? [])

const priorityClasses: Record<string, string> = {
  URGENT: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
  HIGH: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  MEDIUM: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
  LOW: 'bg-slate-500/15 text-slate-600 dark:text-slate-400',
}

function priorityLabel(priority: string): string {
  const key = priority.toLowerCase()
  if (['urgent', 'high', 'medium', 'low'].includes(key)) {
    return t(`tasks.priority.${key}`)
  }
  return priority
}

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString(locale.value === 'vi' ? 'vi-VN' : 'en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function markBusy(id: string, busy: boolean) {
  const next = new Set(busyIds.value)
  if (busy) next.add(id)
  else next.delete(id)
  busyIds.value = next
}

function openTask(task: AgendaTaskDto) {
  void router.push(
    `/tasks?workspaceId=${encodeURIComponent(task.workspaceId)}&taskId=${encodeURIComponent(task.id)}`,
  )
}

function openReminder(rem: AgendaReminderDto) {
  void router.push(`/reminders?workspaceId=${encodeURIComponent(rem.workspaceId)}`)
}

async function handleCompleteTask(task: AgendaTaskDto) {
  if (busyIds.value.has(task.id)) return
  markBusy(task.id, true)
  actionError.value = ''
  try {
    await completeAgendaTask(task.workspaceId, task.id)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['agenda'] }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['reminders'] }),
    ])
  } catch (err) {
    actionError.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    markBusy(task.id, false)
  }
}

async function handleSnooze(rem: AgendaReminderDto, preset: '1h' | 'tomorrow_morning') {
  if (busyIds.value.has(rem.id)) return
  markBusy(rem.id, true)
  actionError.value = ''
  try {
    await snoozeAgendaReminder(rem.workspaceId, rem.id, preset)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['agenda'] }),
      queryClient.invalidateQueries({ queryKey: ['reminders'] }),
    ])
  } catch (err) {
    actionError.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    markBusy(rem.id, false)
  }
}
</script>

<template>
  <div class="h-full flex flex-col space-y-4 select-none w-full">
    <!-- Top bar -->
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-border/30">
      <div>
        <h2 class="text-lg font-bold tracking-tight text-foreground">{{ t('agenda.title') }}</h2>
        <p class="text-xs text-muted-foreground mt-0.5">
          {{ t('agenda.subtitle', { tz: agenda?.timezone || 'UTC' }) }}
        </p>
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        class="h-8.5 text-xs gap-1.5 self-start sm:self-auto"
        :disabled="isFetching"
        @click="refetch()"
      >
        <RefreshCw class="h-3.5 w-3.5" :class="isFetching ? 'animate-spin' : ''" />
        <span>{{ t('agenda.refresh') }}</span>
      </Button>
    </div>

    <p
      v-if="actionError || isError"
      class="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
    >
      {{ actionError || t('common.error') }}
    </p>

    <!-- Cross-workspace filter pills -->
    <div v-if="workspaces.length > 1" class="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
      <button
        type="button"
        class="px-2.5 py-1 rounded-md text-xs font-medium shrink-0 cursor-pointer transition-colors"
        :class="
          selectedWorkspaceId === 'all'
            ? 'bg-primary text-primary-foreground font-semibold'
            : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground'
        "
        @click="selectedWorkspaceId = 'all'"
      >
        {{ t('agenda.allWorkspaces') }}
      </button>
      <button
        v-for="ws in workspaces"
        :key="ws.id"
        type="button"
        class="px-2.5 py-1 rounded-md text-xs font-medium shrink-0 cursor-pointer transition-colors"
        :class="
          selectedWorkspaceId === ws.id
            ? 'bg-primary text-primary-foreground font-semibold'
            : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground'
        "
        @click="selectedWorkspaceId = ws.id"
      >
        {{ ws.name }}
      </button>
    </div>

    <div v-if="isLoading" class="flex-1 flex items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 class="h-5 w-5 animate-spin text-primary" />
      <span>{{ t('common.loading') }}</span>
    </div>

    <div v-else class="flex-1 overflow-y-auto space-y-5 pb-6">
      <!-- Overdue -->
      <section v-if="overdueTasks.length > 0" class="space-y-2">
        <div class="flex items-center gap-2 text-xs font-bold text-rose-600 dark:text-rose-400">
          <AlertCircle class="h-4 w-4" />
          <span>{{ t('agenda.overdue') }} ({{ overdueTasks.length }})</span>
        </div>
        <div class="space-y-1.5">
          <div
            v-for="task in overdueTasks"
            :key="task.id"
            class="flex items-center justify-between gap-3 rounded-lg border border-rose-500/30 bg-rose-500/5 px-3 py-2.5 hover:border-rose-500/50 transition-colors cursor-pointer"
            @click="openTask(task)"
          >
            <div class="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                :aria-label="t('tasks.detail.completed')"
                class="text-muted-foreground hover:text-emerald-500 shrink-0 cursor-pointer"
                :disabled="busyIds.has(task.id)"
                @click.stop="handleCompleteTask(task)"
              >
                <Loader2 v-if="busyIds.has(task.id)" class="h-4 w-4 animate-spin" />
                <Circle v-else class="h-4 w-4" />
              </button>
              <div class="min-w-0 flex-1">
                <p class="text-xs font-semibold text-foreground truncate">{{ task.title }}</p>
                <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[11px] text-muted-foreground">
                  <span class="rounded bg-muted px-1.5 py-0.25 text-[10px] truncate max-w-[140px]">{{ task.workspaceName }}</span>
                  <span class="text-rose-600 dark:text-rose-400 font-medium">{{ formatDateTime(task.dueAt) }}</span>
                  <Repeat v-if="task.recurrenceRule" class="h-3 w-3 text-primary" />
                </div>
              </div>
            </div>
            <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0" :class="priorityClasses[task.priority]">
              {{ priorityLabel(task.priority) }}
            </span>
          </div>
        </div>
      </section>

      <!-- Today -->
      <section class="space-y-2">
        <div class="flex items-center gap-2 text-xs font-bold text-foreground">
          <CalendarDays class="h-4 w-4 text-primary" />
          <span>{{ t('agenda.today') }} ({{ todayTasks.length }})</span>
        </div>
        <div v-if="todayTasks.length === 0" class="rounded-lg border border-dashed border-border/50 p-4 text-xs text-muted-foreground text-center">
          {{ t('agenda.emptyToday') }}
        </div>
        <div v-else class="space-y-1.5">
          <div
            v-for="task in todayTasks"
            :key="task.id"
            class="flex items-center justify-between gap-3 rounded-lg border border-border/50 bg-card px-3 py-2.5 hover:border-border transition-colors cursor-pointer"
            @click="openTask(task)"
          >
            <div class="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                :aria-label="t('tasks.detail.completed')"
                class="text-muted-foreground hover:text-emerald-500 shrink-0 cursor-pointer"
                :disabled="busyIds.has(task.id)"
                @click.stop="handleCompleteTask(task)"
              >
                <Loader2 v-if="busyIds.has(task.id)" class="h-4 w-4 animate-spin" />
                <Circle v-else class="h-4 w-4" />
              </button>
              <div class="min-w-0 flex-1">
                <p class="text-xs font-semibold text-foreground truncate">{{ task.title }}</p>
                <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[11px] text-muted-foreground">
                  <span class="rounded bg-muted px-1.5 py-0.25 text-[10px] truncate max-w-[140px]">{{ task.workspaceName }}</span>
                  <span>{{ formatDateTime(task.dueAt) }}</span>
                  <span v-if="task.checklistTotal > 0">{{ task.checklistDone }}/{{ task.checklistTotal }}</span>
                </div>
              </div>
            </div>
            <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0" :class="priorityClasses[task.priority]">
              {{ priorityLabel(task.priority) }}
            </span>
          </div>
        </div>
      </section>

      <!-- Upcoming 7 days -->
      <section class="space-y-2">
        <div class="flex items-center gap-2 text-xs font-bold text-foreground">
          <Clock class="h-4 w-4 text-sky-500" />
          <span>{{ t('agenda.upcoming') }} ({{ upcomingTasks.length }})</span>
        </div>
        <div v-if="upcomingTasks.length === 0" class="rounded-lg border border-dashed border-border/50 p-4 text-xs text-muted-foreground text-center">
          {{ t('agenda.emptyUpcoming') }}
        </div>
        <div v-else class="space-y-1.5">
          <div
            v-for="task in upcomingTasks"
            :key="task.id"
            class="flex items-center justify-between gap-3 rounded-lg border border-border/40 bg-card px-3 py-2 hover:border-border transition-colors cursor-pointer"
            @click="openTask(task)"
          >
            <div class="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                :aria-label="t('tasks.detail.completed')"
                class="text-muted-foreground hover:text-emerald-500 shrink-0 cursor-pointer"
                :disabled="busyIds.has(task.id)"
                @click.stop="handleCompleteTask(task)"
              >
                <Loader2 v-if="busyIds.has(task.id)" class="h-4 w-4 animate-spin" />
                <Circle v-else class="h-4 w-4" />
              </button>
              <div class="min-w-0 flex-1">
                <p class="text-xs font-medium text-foreground truncate">{{ task.title }}</p>
                <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[11px] text-muted-foreground">
                  <span class="rounded bg-muted px-1.5 py-0.25 text-[10px] truncate max-w-[140px]">{{ task.workspaceName }}</span>
                  <span>{{ formatDateTime(task.dueAt) }}</span>
                </div>
              </div>
            </div>
            <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0" :class="priorityClasses[task.priority]">
              {{ priorityLabel(task.priority) }}
            </span>
          </div>
        </div>
      </section>

      <!-- Pending Reminders -->
      <section class="space-y-2">
        <div class="flex items-center gap-2 text-xs font-bold text-foreground">
          <Bell class="h-4 w-4 text-amber-500" />
          <span>{{ t('agenda.pendingReminders') }} ({{ pendingReminders.length }})</span>
        </div>
        <div v-if="pendingReminders.length === 0" class="rounded-lg border border-dashed border-border/50 p-4 text-xs text-muted-foreground text-center">
          {{ t('agenda.emptyReminders') }}
        </div>
        <div v-else class="space-y-1.5">
          <div
            v-for="rem in pendingReminders"
            :key="rem.id"
            class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/40 bg-card px-3 py-2 hover:border-border transition-colors cursor-pointer"
            @click="openReminder(rem)"
          >
            <div class="min-w-0 flex-1">
              <p class="text-xs font-medium text-foreground truncate">{{ rem.title }}</p>
              <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[11px] text-muted-foreground">
                <span class="rounded bg-muted px-1.5 py-0.25 text-[10px] truncate max-w-[140px]">{{ rem.workspaceName }}</span>
                <span>{{ formatDateTime(rem.scheduledAt) }}</span>
                <Repeat v-if="rem.recurrenceRule" class="h-3 w-3 text-primary" />
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0" @click.stop>
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="h-6.5 px-2 text-[11px]"
                :disabled="busyIds.has(rem.id)"
                @click="handleSnooze(rem, '1h')"
              >
                +1h
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="h-6.5 px-2 text-[11px]"
                :disabled="busyIds.has(rem.id)"
                @click="handleSnooze(rem, 'tomorrow_morning')"
              >
                {{ t('reminders.snooze.tomorrowMorning') }}
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
