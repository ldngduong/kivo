<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Archive, CheckSquare2, MoreHorizontal, Trash2 } from 'lucide-vue-next'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { TaskDto, TaskPriority } from '../types/task.types'

const props = defineProps<{
  task: TaskDto
}>()

const emit = defineEmits<{
  archive: [taskId: string]
  delete: [taskId: string]
  edit: [task: TaskDto]
}>()

const { t, locale } = useI18n()

// Màu sắc và pill styling theo Priority (màu trơn, không viền)
const priorityConfig = computed<Record<TaskPriority, { label: string; class: string }>>(() => ({
  URGENT: {
    label: t('tasks.priority.urgent'),
    class: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-400',
  },
  HIGH: {
    label: t('tasks.priority.high'),
    class: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-400',
  },
  MEDIUM: {
    label: t('tasks.priority.medium'),
    class: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-400',
  },
  LOW: {
    label: t('tasks.priority.low'),
    class: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
}))

const currentPriority = computed(
  () => priorityConfig.value[props.task.priority] || priorityConfig.value.MEDIUM,
)

// Tính toán ngày hết hạn (kèm giờ nếu có) - hiển thị góc trên cùng bên phải theo mẫu
const dueInfo = computed(() => {
  if (!props.task.dueAt) return null
  const due = new Date(props.task.dueAt)
  const now = new Date()
  const isOverdue = due.getTime() < now.getTime() && !props.task.isCompleted
  const isVi = locale.value === 'vi'

  const hours = due.getHours()
  const minutes = due.getMinutes()
  const hasSpecificTime = !(hours === 23 && minutes === 59) && !(hours === 0 && minutes === 0)
  const timeFormatted = hasSpecificTime
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
    : ''

  // Tính chênh lệch ngày dựa trên start of day
  const dueStartOfDay = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime()
  const todayStartOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const diffDays = Math.round((dueStartOfDay - todayStartOfDay) / (1000 * 60 * 60 * 24))

  const overdueLabel = t('tasks.detail.overdue') || 'Đã quá hạn'

  let text = ''
  if (diffDays < 0) {
    if (diffDays === -1) {
      const base = isVi ? 'Hôm qua' : 'Yesterday'
      text = hasSpecificTime ? `${base}, ${timeFormatted}` : base
    } else {
      const dateFormatted = due.toLocaleDateString(isVi ? 'vi-VN' : 'en-US', {
        month: 'numeric',
        day: 'numeric',
      })
      text = hasSpecificTime ? `${dateFormatted} • ${timeFormatted}` : dateFormatted
    }
    text = `${text} (${overdueLabel})`
  } else if (diffDays === 0) {
    const base = isVi ? 'Hôm nay' : 'Today'
    const fullDate = hasSpecificTime ? `${base}, ${timeFormatted}` : base
    text = isOverdue ? `${fullDate} (${overdueLabel})` : fullDate
  } else if (diffDays === 1) {
    const base = isVi ? 'Ngày mai' : 'Tomorrow'
    text = hasSpecificTime ? `${base}, ${timeFormatted}` : base
  } else if (diffDays <= 30) {
    text = hasSpecificTime
      ? (isVi ? `${diffDays} ngày nữa • ${timeFormatted}` : `${diffDays}d left • ${timeFormatted}`)
      : (isVi ? `${diffDays} ngày nữa` : `${diffDays} days left`)
  } else {
    const dateFormatted = due.toLocaleDateString(isVi ? 'vi-VN' : 'en-US', {
      month: 'numeric',
      day: 'numeric',
    })
    text = hasSpecificTime ? `${dateFormatted} • ${timeFormatted}` : dateFormatted
  }

  return {
    text,
    isOverdue,
  }
})

// Tiến độ checklist
const checklistStats = computed(() => {
  if (!props.task.checklist || props.task.checklist.length === 0) return null
  const total = props.task.checklist.length
  const completed = props.task.checklist.filter((i) => i.completed).length
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0
  return {
    total,
    completed,
    percent,
    label: `${completed}/${total}`,
    allDone: completed === total && total > 0,
  }
})
</script>

<template>
  <div
    class="group relative rounded-lg bg-card p-3.5 transition-all hover:border-border hover:shadow-md cursor-grab active:cursor-grabbing select-none"
    @click="emit('edit', task)"
  >
    <!-- Hàng trên: Tiêu đề (trái) + Nút Menu 3 chấm (phải) -->
    <div class="flex items-start justify-between gap-2">
      <h4 class="text-sm font-bold leading-snug break-words text-foreground transition-all flex-1 min-w-0">
        {{ task.title }}
      </h4>

      <div class="shrink-0" @click.stop>
        <!-- Menu thao tác nhanh ba chấm -->
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <button
              type="button"
              class="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <MoreHorizontal class="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="w-36">
            <DropdownMenuItem @click="emit('edit', task)" class="cursor-pointer text-xs">
              {{ t('common.edit') }}
            </DropdownMenuItem>
            <DropdownMenuItem @click="emit('archive', task.id)" class="cursor-pointer text-xs">
              <Archive class="mr-2 h-3.5 w-3.5" />
              <span>{{ t('tasks.detail.archive') }}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              @click="emit('delete', task.id)"
              class="cursor-pointer text-xs text-destructive focus:text-destructive"
            >
              <Trash2 class="mr-2 h-3.5 w-3.5" />
              {{ t('common.delete') }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>

    <!-- Mô tả (Subtitle): font êm mắt, tối đa 2 dòng -->
    <p
      v-if="task.description"
      class="mt-1.5 text-xs text-muted-foreground leading-relaxed line-clamp-2"
    >
      {{ task.description }}
    </p>

    <!-- Thanh tiến độ công việc (theo mẫu ảnh 2, liền mạch KHÔNG có viền / gạch phân cách) -->
    <div v-if="checklistStats" class="mt-3">
      <div
        class="h-1.5 w-full bg-muted/60 rounded-full relative overflow-visible"
        :title="`${checklistStats.completed}/${checklistStats.total} (${checklistStats.percent}%)`"
      >
        <div
          class="h-full rounded-full transition-all duration-300 relative"
          :class="checklistStats.allDone ? 'bg-emerald-500' : 'bg-primary'"
          :style="{ width: `${checklistStats.percent}%` }"
        >
          <!-- Núm tròn chỉ báo vị trí tiến độ như mẫu ảnh 2 -->
          <span
            v-if="checklistStats.percent > 0 && checklistStats.percent < 100"
            class="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-2 h-2 rounded-full bg-white shadow-xs border border-primary/40 ring-1 ring-primary/20"
          />
        </div>
      </div>
    </div>

    <!-- Hàng dưới cùng: Badge độ ưu tiên (trái, màu trơn, không viền) + Tiến độ & Hạn chót (phải) -->
    <div class="mt-3 flex items-center justify-between gap-2">
      <!-- Badge độ ưu tiên (màu trơn, không viền) -->
      <span
        class="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium"
        :class="currentPriority.class"
      >
        {{ currentPriority.label }}
      </span>

      <!-- Phía phải: Số việc con hoàn thành & Thời gian / Hạn chót cùng dòng -->
      <div class="flex items-center gap-2 text-[11px] font-medium shrink-0">
        <span
          v-if="checklistStats"
          class="inline-flex items-center gap-1"
          :class="checklistStats.allDone ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-muted-foreground'"
        >
          <CheckSquare2 class="h-3 w-3" />
          <span>{{ checklistStats.label }}</span>
        </span>

        <!-- Thời gian / Hạn chót -->
        <span
          v-if="dueInfo"
          :class="dueInfo.isOverdue ? 'text-destructive font-semibold' : 'text-muted-foreground'"
        >
          {{ dueInfo.text }}
        </span>
      </div>
    </div>
  </div>
</template>
