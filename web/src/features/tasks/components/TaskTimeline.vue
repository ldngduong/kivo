<script setup lang="ts">
import { ref, computed, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  CheckCircle2,
  AlertCircle,
  Plus,
} from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { formatColumnName } from '../utils/task.utils'
import type { BoardDto, TaskDto, TaskPriority } from '../types/task.types'

const { t, locale } = useI18n()

const props = defineProps<{
  board: BoardDto
  tasks: TaskDto[]
}>()

const emit = defineEmits<{
  editTask: [task: TaskDto]
  addTask: [columnId: string]
  updateDates: [taskId: string, dates: { startAt: string; dueAt: string }]
}>()

// Chiều rộng mỗi cột ngày (px) và chiều cao mỗi hàng task (px)
const DAY_WIDTH = 72
const ROW_HEIGHT = 42
const totalDays = 18

// Kéo di chuyển / kéo giãn thanh Timeline bar theo ngày
const dragState = ref<{
  taskId: string
  mode: 'move' | 'resize'
  startX: number
  deltaDays: number
  origStart: Date
  origDue: Date
  origDueHours: number
  origDueMinutes: number
  origDueSeconds: number
} | null>(null)
let didDrag = false
let activeMoveHandler: ((e: PointerEvent) => void) | null = null
let activeUpHandler: (() => void) | null = null
let activeCancelHandler: (() => void) | null = null

function detachDragListeners() {
  if (activeMoveHandler) {
    window.removeEventListener('pointermove', activeMoveHandler)
    activeMoveHandler = null
  }
  if (activeUpHandler) {
    window.removeEventListener('pointerup', activeUpHandler)
    activeUpHandler = null
  }
  if (activeCancelHandler) {
    window.removeEventListener('pointercancel', activeCancelHandler)
    activeCancelHandler = null
  }
}

onUnmounted(() => {
  detachDragListeners()
  dragState.value = null
})

function resolveTaskDates(task: TaskDto): {
  start: Date
  due: Date
  dueHours: number
  dueMinutes: number
  dueSeconds: number
} {
  const rawDue = task.dueAt ? new Date(task.dueAt) : new Date(task.createdAt || today)
  const dueHours = task.dueAt ? rawDue.getHours() : 23
  const dueMinutes = task.dueAt ? rawDue.getMinutes() : 59
  const dueSeconds = task.dueAt ? rawDue.getSeconds() : 59

  const due = new Date(rawDue)
  due.setHours(0, 0, 0, 0)

  let start = task.startAt
    ? new Date(task.startAt)
    : task.createdAt
      ? new Date(task.createdAt)
      : new Date(due)
  start.setHours(0, 0, 0, 0)
  if (start.getTime() > due.getTime()) {
    start = new Date(due)
  }
  return { start, due, dueHours, dueMinutes, dueSeconds }
}

function beginBarDrag(event: PointerEvent, task: TaskDto, mode: 'move' | 'resize') {
  if (event.button !== 0) return
  event.stopPropagation()
  detachDragListeners()

  const { start, due, dueHours, dueMinutes, dueSeconds } = resolveTaskDates(task)
  didDrag = false
  dragState.value = {
    taskId: task.id,
    mode,
    startX: event.clientX,
    deltaDays: 0,
    origStart: start,
    origDue: due,
    origDueHours: dueHours,
    origDueMinutes: dueMinutes,
    origDueSeconds: dueSeconds,
  }

  activeMoveHandler = (e: PointerEvent) => {
    if (!dragState.value) return
    const dx = e.clientX - dragState.value.startX
    if (Math.abs(dx) > 5) didDrag = true
    dragState.value.deltaDays = Math.round(dx / DAY_WIDTH)
  }

  activeCancelHandler = () => {
    detachDragListeners()
    dragState.value = null
    didDrag = false
  }

  activeUpHandler = () => {
    detachDragListeners()
    const state = dragState.value
    dragState.value = null
    if (!state || state.deltaDays === 0) return

    const newStart = new Date(state.origStart)
    const newDue = new Date(state.origDue)
    if (state.mode === 'move') {
      newStart.setDate(newStart.getDate() + state.deltaDays)
      newDue.setDate(newDue.getDate() + state.deltaDays)
    } else {
      newDue.setDate(newDue.getDate() + state.deltaDays)
      if (newDue.getTime() < newStart.getTime()) {
        newDue.setTime(newStart.getTime())
      }
    }
    newDue.setHours(state.origDueHours, state.origDueMinutes, state.origDueSeconds, 0)
    emit('updateDates', state.taskId, {
      startAt: newStart.toISOString(),
      dueAt: newDue.toISOString(),
    })
  }

  window.addEventListener('pointermove', activeMoveHandler)
  window.addEventListener('pointerup', activeUpHandler)
  window.addEventListener('pointercancel', activeCancelHandler)
}

function handleBarClick(task: TaskDto) {
  if (didDrag) {
    didDrag = false
    return
  }
  emit('editTask', task)
}

// Quản lý mốc ngày bắt đầu của cửa sổ Timeline
const today = new Date()
today.setHours(0, 0, 0, 0)

const windowStartOffset = ref(-3)

const windowStartDate = computed(() => {
  const d = new Date(today)
  d.setDate(d.getDate() + windowStartOffset.value)
  return d
})

const days = computed(() => {
  const result: Array<{
    date: Date
    dayNumber: number
    dayName: string
    isToday: boolean
    isWeekend: boolean
    isoStr: string
  }> = []

  const isVi = locale.value === 'vi'

  for (let i = 0; i < totalDays; i++) {
    const d = new Date(windowStartDate.value)
    d.setDate(d.getDate() + i)

    const isToday = d.getTime() === today.getTime()
    const dayOfWeek = d.getDay()
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6

    const dayName = isVi
      ? dayOfWeek === 0
        ? 'CN'
        : `T${dayOfWeek + 1}`
      : d.toLocaleDateString('en-US', { weekday: 'short' })

    const localIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    result.push({
      date: d,
      dayNumber: d.getDate(),
      dayName,
      isToday,
      isWeekend,
      isoStr: localIso,
    })
  }

  return result
})

const windowRangeLabel = computed(() => {
  const first = days.value[0]?.date
  const last = days.value[days.value.length - 1]?.date
  if (!first || !last) return ''
  const loc = locale.value === 'vi' ? 'vi-VN' : 'en-US'
  const fmt = new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short' })
  return `${fmt.format(first)} — ${fmt.format(last)}`
})

function prevWindow() {
  windowStartOffset.value -= 7
}

function nextWindow() {
  windowStartOffset.value += 7
}

function resetToToday() {
  windowStartOffset.value = -3
}

const collapsedGroups = ref<Record<string, boolean>>({})

function toggleGroup(columnId: string) {
  collapsedGroups.value[columnId] = !collapsedGroups.value[columnId]
}

const priorityConfig: Record<
  TaskPriority,
  { labelKey: string; bgClass: string; dotClass: string; barBg: string }
> = {
  URGENT: {
    labelKey: 'tasks.priority.urgent',
    bgClass: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
    dotClass: 'bg-rose-500',
    barBg: 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/50 text-rose-700 dark:text-rose-300',
  },
  HIGH: {
    labelKey: 'tasks.priority.high',
    bgClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    dotClass: 'bg-amber-500',
    barBg: 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/50 text-amber-700 dark:text-amber-300',
  },
  MEDIUM: {
    labelKey: 'tasks.priority.medium',
    bgClass: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
    dotClass: 'bg-blue-500',
    barBg: 'bg-blue-500/15 hover:bg-blue-500/25 border-blue-500/50 text-blue-700 dark:text-blue-300',
  },
  LOW: {
    labelKey: 'tasks.priority.low',
    bgClass: 'bg-slate-500/15 text-slate-600 dark:text-slate-400',
    dotClass: 'bg-slate-400',
    barBg: 'bg-slate-500/15 hover:bg-slate-500/25 border-slate-500/40 text-slate-700 dark:text-slate-300',
  },
}

interface BarGeometry {
  left: number
  width: number
  isNoDueDate: boolean
  isVisible: boolean
  clippedLeft: boolean
  clippedRight: boolean
}

function getTaskBarCoordinates(task: TaskDto): BarGeometry {
  const windowStart = windowStartDate.value.getTime()
  const oneDayMs = 1000 * 60 * 60 * 24
  const trackWidth = totalDays * DAY_WIDTH

  let taskDue = task.dueAt ? new Date(task.dueAt) : null
  if (taskDue) {
    taskDue.setHours(0, 0, 0, 0)
  }

  let taskStart = task.startAt
    ? new Date(task.startAt)
    : task.createdAt
      ? new Date(task.createdAt)
      : new Date(today)
  taskStart.setHours(0, 0, 0, 0)

  if (dragState.value && dragState.value.taskId === task.id) {
    taskStart = new Date(dragState.value.origStart)
    taskDue = new Date(dragState.value.origDue)
    if (dragState.value.mode === 'move') {
      taskStart.setDate(taskStart.getDate() + dragState.value.deltaDays)
      taskDue.setDate(taskDue.getDate() + dragState.value.deltaDays)
    } else {
      taskDue.setDate(taskDue.getDate() + dragState.value.deltaDays)
      if (taskDue.getTime() < taskStart.getTime()) {
        taskDue.setTime(taskStart.getTime())
      }
    }
  }

  if (!taskDue) {
    const diffDays = Math.round((taskStart.getTime() - windowStart) / oneDayMs)
    const rawLeft = diffDays * DAY_WIDTH + 6
    const rawWidth = DAY_WIDTH - 12
    const isVisible = diffDays >= 0 && diffDays < totalDays
    return {
      left: Math.max(0, rawLeft),
      width: rawWidth,
      isNoDueDate: true,
      isVisible,
      clippedLeft: false,
      clippedRight: false,
    }
  }

  if (taskStart.getTime() > taskDue.getTime()) {
    taskStart = new Date(taskDue)
  }

  const diffStartDays = Math.round((taskStart.getTime() - windowStart) / oneDayMs)
  const diffDueDays = Math.round((taskDue.getTime() - windowStart) / oneDayMs)
  const durationDays = Math.max(1, diffDueDays - diffStartDays + 1)

  const rawLeft = diffStartDays * DAY_WIDTH + 6
  const rawWidth = Math.max(DAY_WIDTH * 0.85, durationDays * DAY_WIDTH - 12)
  const rawRight = rawLeft + rawWidth

  const isVisible = rawRight > 0 && rawLeft < trackWidth
  if (!isVisible) {
    return {
      left: 0,
      width: 0,
      isNoDueDate: false,
      isVisible: false,
      clippedLeft: false,
      clippedRight: false,
    }
  }

  // Cắt gọn thanh bar vào trong phạm vi khung lưới để không bao giờ tràn đè sang cột trái
  const clippedLeft = rawLeft < 0
  const clippedRight = rawRight > trackWidth
  const left = clippedLeft ? 0 : rawLeft
  const right = clippedRight ? trackWidth : rawRight
  const width = Math.max(36, right - left)

  return {
    left,
    width,
    isNoDueDate: false,
    isVisible: true,
    clippedLeft,
    clippedRight,
  }
}

function isTaskOverdue(task: TaskDto): boolean {
  if (!task.dueAt || task.isCompleted) return false
  return new Date(task.dueAt).getTime() < Date.now()
}

function formatTaskTooltip(task: TaskDto): string {
  if (!task.dueAt) return task.title
  const loc = locale.value === 'vi' ? 'vi-VN' : 'en-US'
  return `${task.title} (${new Date(task.dueAt).toLocaleDateString(loc)})`
}

const groupedColumns = computed(() => {
  return props.board.columns.map((col) => {
    const colTasks = props.tasks
      .filter((item) => item.columnId === col.id)
      .sort((a, b) => a.position - b.position)
      .map((task) => ({
        task,
        bar: getTaskBarCoordinates(task),
        overdue: isTaskOverdue(task),
      }))

    const isDone =
      Boolean(col.isDoneColumn) ||
      col.name.toLowerCase().includes('done') ||
      col.name.toLowerCase().includes('hoàn thành')

    return {
      column: col,
      items: colTasks,
      isDone,
    }
  })
})
</script>

<template>
  <div class="flex-1 h-full w-full flex flex-col min-h-0 bg-background border border-border/50 rounded-lg overflow-hidden select-none">
    <!-- Thanh điều khiển Timeline -->
    <div class="p-3 border-b border-border/40 flex flex-wrap items-center justify-between gap-3 bg-muted/20 flex-shrink-0">
      <div class="flex items-center gap-2">
        <div class="flex items-center rounded-lg border border-border/60 bg-background p-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="h-7 w-7 rounded-md text-muted-foreground hover:text-foreground"
            :title="t('tasks.timeline.prevWeek')"
            :aria-label="t('tasks.timeline.prevWeek')"
            @click="prevWindow"
          >
            <ChevronLeft class="h-4 w-4" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="h-7 px-2.5 text-xs font-semibold rounded-md"
            @click="resetToToday"
          >
            {{ t('common.today') }}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="h-7 w-7 rounded-md text-muted-foreground hover:text-foreground"
            :title="t('tasks.timeline.nextWeek')"
            :aria-label="t('tasks.timeline.nextWeek')"
            @click="nextWindow"
          >
            <ChevronRight class="h-4 w-4" />
          </Button>
        </div>

        <span class="text-xs font-medium text-muted-foreground ml-1">
          {{ windowRangeLabel }}
        </span>
      </div>

      <!-- Chú thích trạng thái -->
      <div class="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span class="flex items-center gap-1.5">
          <span class="w-2.5 h-2.5 rounded-full bg-rose-500" />
          <span class="text-[11px]">{{ t('tasks.priority.urgent') }}</span>
        </span>
        <span class="flex items-center gap-1.5">
          <span class="w-2.5 h-2.5 rounded-full bg-amber-500" />
          <span class="text-[11px]">{{ t('tasks.priority.high') }}</span>
        </span>
        <span class="flex items-center gap-1.5">
          <span class="w-2.5 h-2.5 rounded-full bg-blue-500" />
          <span class="text-[11px]">{{ t('tasks.priority.medium') }}</span>
        </span>
        <span class="flex items-center gap-1.5">
          <span class="w-2.5 h-2.5 rounded-full bg-emerald-500" />
          <span class="text-[11px]">{{ t('tasks.columns.done') }}</span>
        </span>
      </div>
    </div>

    <!-- Khung chính Timeline -->
    <div class="flex-1 min-h-0 overflow-auto relative scrollbar-thin scrollbar-thumb-muted-foreground/20">
      <div class="min-w-fit flex flex-col">
        <!-- 1. HEADER NGÀY THÁNG -->
        <div class="sticky top-0 z-30 flex items-stretch border-b border-border/50 bg-background">
          <!-- Cột tiêu đề task (Bên trái, cố định, nền đặc hoàn toàn) -->
          <div class="sticky left-0 z-40 w-44 sm:w-64 lg:w-80 flex-shrink-0 p-3 flex items-center justify-between gap-2 border-r border-border/50 bg-background font-semibold text-xs text-foreground shadow-[1px_0_0_0_var(--border)]">
            <span class="truncate">{{ t('tasks.title') }}</span>
            <span class="text-[11px] text-muted-foreground font-normal shrink-0">
              {{ t('tasks.timeline.taskCount', { count: props.tasks.length }) }}
            </span>
          </div>

          <!-- Dòng các ngày trên thước đo -->
          <div class="flex">
            <div
              v-for="d in days"
              :key="d.isoStr"
              :style="{ width: `${DAY_WIDTH}px` }"
              class="border-r border-border/30 p-1.5 text-center flex flex-col items-center justify-center shrink-0 transition-colors"
              :class="d.isToday ? 'bg-primary/10 font-bold' : d.isWeekend ? 'bg-muted/15' : ''"
            >
              <span
                class="text-[10px] uppercase font-semibold leading-none"
                :class="d.isToday ? 'text-primary' : 'text-muted-foreground'"
              >
                {{ d.dayName }}
              </span>
              <span
                class="text-xs mt-1 w-6 h-6 flex items-center justify-center rounded-full"
                :class="d.isToday ? 'bg-primary text-primary-foreground font-bold shadow-2xs' : 'text-foreground font-medium'"
              >
                {{ d.dayNumber }}
              </span>
            </div>
          </div>
        </div>

        <!-- 2. DANH SÁCH NHÓM CỘT VÀ CÁC THANH TIMELINE BAR -->
        <div
          v-for="group in groupedColumns"
          :key="group.column.id"
          class="flex flex-col border-b border-border/40"
        >
          <!-- Hàng tiêu đề nhóm -->
          <div
            class="flex items-stretch bg-muted/40 hover:bg-muted/60 transition-colors cursor-pointer border-b border-border/30 h-9"
            @click="toggleGroup(group.column.id)"
          >
            <!-- Phần bên trái cố định, nền đặc hoàn toàn -->
            <div class="sticky left-0 z-20 h-full w-44 sm:w-64 lg:w-80 flex-shrink-0 px-3 flex items-center justify-between gap-2 border-r border-border/40 bg-muted">
              <div class="flex items-center gap-2 min-w-0">
                <ChevronDown
                  class="h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 shrink-0"
                  :class="collapsedGroups[group.column.id] ? '-rotate-90' : ''"
                />
                <span class="text-xs font-semibold text-foreground truncate">
                  {{ formatColumnName(group.column.name, t) }}
                </span>
                <span class="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-background text-foreground border border-border/40 shrink-0">
                  {{ group.items.length }}
                </span>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                class="h-6 w-6 rounded hover:bg-background shrink-0"
                :title="t('tasks.addTask')"
                :aria-label="t('tasks.addTask')"
                @click.stop="emit('addTask', group.column.id)"
              >
                <Plus class="h-3 w-3" />
              </Button>
            </div>

            <!-- Khoảng trống thước đo bên phải ở hàng Header nhóm -->
            <div
              :style="{ width: `${days.length * DAY_WIDTH}px` }"
              class="h-full bg-muted/20 shrink-0"
            />
          </div>

          <!-- Các dòng Task trong nhóm -->
          <div v-if="!collapsedGroups[group.column.id]">
            <div
              v-for="{ task, bar, overdue } in group.items"
              :key="task.id"
              :style="{ height: `${ROW_HEIGHT}px` }"
              class="flex items-stretch border-b border-border/20 group hover:bg-muted/15 transition-colors"
            >
              <!-- Cột trái: Nền đặc 100% ở cả trạng thái thường lẫn hover để không bao giờ lộ bar phía sau -->
              <div
                class="sticky left-0 z-20 w-44 sm:w-64 lg:w-80 flex-shrink-0 px-3 flex items-center justify-between gap-2 border-r border-border/40 bg-background group-hover:bg-accent transition-colors cursor-pointer"
                @click="emit('editTask', task)"
              >
                <div class="flex items-center gap-2 min-w-0 flex-1">
                  <CheckCircle2
                    v-if="group.isDone || task.completedAt"
                    class="h-3.5 w-3.5 text-emerald-500 shrink-0"
                  />
                  <span
                    v-else
                    class="w-2 h-2 rounded-full shrink-0"
                    :class="priorityConfig[task.priority]?.dotClass"
                  />

                  <span
                    class="text-xs truncate font-medium text-foreground group-hover:text-primary transition-colors"
                    :class="group.isDone || task.completedAt ? 'line-through text-muted-foreground/70' : ''"
                  >
                    {{ task.title }}
                  </span>
                </div>

                <!-- Badge độ ưu tiên compact -->
                <div class="flex items-center gap-1.5 shrink-0">
                  <span
                    v-if="task.checklist && task.checklist.length > 0"
                    class="text-[10px] text-muted-foreground font-medium"
                  >
                    {{ task.checklist.filter((i) => i.completed).length }}/{{ task.checklist.length }}
                  </span>

                  <span
                    class="hidden sm:inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold"
                    :class="priorityConfig[task.priority]?.bgClass"
                  >
                    {{ t(priorityConfig[task.priority]?.labelKey || '') }}
                  </span>
                </div>
              </div>

              <!-- Cột phải: Cô lập stacking context (isolate z-0) + overflow-hidden chặn mọi tràn lấn -->
              <div
                :style="{ width: `${days.length * DAY_WIDTH}px` }"
                class="relative z-0 isolate overflow-hidden h-full shrink-0 flex items-center"
              >
                <!-- Kẻ sọc mờ từng cột ngày -->
                <div
                  v-for="d in days"
                  :key="d.isoStr"
                  :style="{ width: `${DAY_WIDTH}px` }"
                  class="h-full border-r border-border/20 shrink-0 pointer-events-none"
                  :class="d.isToday ? 'bg-primary/5' : d.isWeekend ? 'bg-muted/5' : ''"
                />

                <!-- Thanh Bar Task trên Timeline -->
                <div
                  v-if="bar.isVisible"
                  :style="{
                    left: `${bar.left}px`,
                    width: `${bar.width}px`,
                  }"
                  class="absolute h-7 rounded-md border text-xs px-2 pr-3 flex items-center justify-between gap-1.5 overflow-hidden transition-shadow shadow-2xs cursor-grab active:cursor-grabbing touch-none z-10 hover:shadow-xs"
                  :class="[
                    group.isDone || task.completedAt
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                      : overdue
                        ? 'bg-rose-500/20 border-rose-500/60 text-rose-700 dark:text-rose-300 font-semibold'
                        : priorityConfig[task.priority]?.barBg,
                    bar.clippedLeft ? 'rounded-l-none border-l-2 border-l-current/40' : '',
                    bar.clippedRight ? 'rounded-r-none border-r-2 border-r-current/40' : '',
                    dragState?.taskId === task.id ? 'ring-2 ring-primary/60 z-10' : '',
                  ]"
                  :title="formatTaskTooltip(task)"
                  @pointerdown="beginBarDrag($event, task, 'move')"
                  @click="handleBarClick(task)"
                >
                  <div class="flex items-center gap-1.5 min-w-0 truncate">
                    <span class="truncate font-medium text-[11px]">
                      {{ task.title }}
                    </span>
                  </div>

                  <div class="flex items-center gap-1 shrink-0 text-[10px] opacity-85">
                    <span
                      v-if="overdue"
                      class="font-bold flex items-center gap-0.5 text-rose-600 dark:text-rose-400"
                    >
                      <AlertCircle class="h-3 w-3 shrink-0" />
                      <span v-if="bar.width >= 115">{{ t('tasks.detail.overdue') }}</span>
                    </span>
                    <span v-else-if="task.checklist && task.checklist.length > 0 && bar.width >= 90">
                      {{ task.checklist.filter((i) => i.completed).length }}/{{ task.checklist.length }}
                    </span>
                  </div>

                  <!-- Tay cầm kéo giãn hạn chót ở mép phải -->
                  <div
                    class="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize touch-none rounded-r-md hover:bg-primary/40 transition-colors"
                    @pointerdown.stop="beginBarDrag($event, task, 'resize')"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
