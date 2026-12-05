<script setup lang="ts">
import { ref, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Plus,
  MoreHorizontal,
  Pencil,
  Trash2,
  Check,
  X,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
} from 'lucide-vue-next'
import { VueDraggable } from 'vue-draggable-plus'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ScrollArea } from '@/components/ui/scroll-area'
import TaskCard from './TaskCard.vue'
import { formatColumnName } from '../utils/task.utils'
import type { BoardColumnDto, TaskDto } from '../types/task.types'

const { t } = useI18n()

const props = defineProps<{
  column: BoardColumnDto
  tasks: TaskDto[]
  rollbackNonce?: number
  canMoveLeft?: boolean
  canMoveRight?: boolean
}>()

const emit = defineEmits<{
  addTask: [columnId: string]
  archiveTask: [taskId: string]
  deleteTask: [taskId: string]
  editTask: [task: TaskDto]
  toggleComplete: [task: TaskDto]
  moveTask: [
    event: {
      taskId: string
      targetColumnId: string
      newIndex: number
      afterTaskId?: string
      beforeTaskId?: string
    },
  ]
  renameColumn: [event: { id: string; name: string }]
  toggleDoneColumn: [event: { id: string; isDoneColumn: boolean }]
  moveColumn: [event: { id: string; direction: 'left' | 'right' }]
  deleteColumn: [columnId: string]
  dragStart: []
  dragEnd: []
}>()

// Quản lý mảng task cục bộ để vue-draggable-plus cập nhật ngay lập tức khi kéo thả (chống giật lag)
const localTasks = ref<TaskDto[]>([...props.tasks])
const isDragging = ref(false)

watch(
  [() => props.tasks, () => props.rollbackNonce],
  ([newTasks]) => {
    if (!isDragging.value) {
      localTasks.value = [...newTasks]
    }
  },
  { deep: true, immediate: true },
)

// Trạng thái đổi tên cột inline
const isEditingTitle = ref(false)
const titleInput = ref('')
const titleInputRef = ref<InstanceType<typeof Input> | null>(null)

function startRename() {
  titleInput.value = formatColumnName(props.column.name, t)
  isEditingTitle.value = true
  nextTick(() => {
    titleInputRef.value?.focus()
    titleInputRef.value?.select()
  })
}

function saveRename() {
  if (!isEditingTitle.value) return
  const trimmed = titleInput.value.trim()
  const currentDisplayName = formatColumnName(props.column.name, t)
  if (trimmed && trimmed !== currentDisplayName && trimmed !== props.column.name) {
    emit('renameColumn', { id: props.column.id, name: trimmed })
  }
  isEditingTitle.value = false
}

function cancelRename() {
  isEditingTitle.value = false
}

function handleDeleteColumn() {
  emit('deleteColumn', props.column.id)
}

function onDragStart() {
  isDragging.value = true
  emit('dragStart')
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function onDragEnd(event: any) {
  isDragging.value = false
  emit('dragEnd')

  const taskId = event.item?.getAttribute('data-task-id')
  const targetColumnId = event.to?.getAttribute('data-column-id')

  let newIndex: number | undefined
  let afterTaskId: string | undefined
  let beforeTaskId: string | undefined

  if (targetColumnId === props.column.id) {
    const found = localTasks.value.findIndex((t) => t.id === taskId)
    if (found !== -1) {
      newIndex = found
      afterTaskId = found > 0 ? localTasks.value[found - 1]?.id : undefined
      beforeTaskId =
        found < localTasks.value.length - 1 ? localTasks.value[found + 1]?.id : undefined
    }
  } else if (event.to) {
    const itemEls = Array.from(event.to.querySelectorAll('[data-task-id]')) as HTMLElement[]
    const domIdx = itemEls.findIndex((el) => el.getAttribute('data-task-id') === taskId)
    if (domIdx !== -1) {
      newIndex = domIdx
      afterTaskId =
        domIdx > 0 ? (itemEls[domIdx - 1]?.getAttribute('data-task-id') ?? undefined) : undefined
      beforeTaskId =
        domIdx < itemEls.length - 1
          ? (itemEls[domIdx + 1]?.getAttribute('data-task-id') ?? undefined)
          : undefined
    }
  }

  if (newIndex === undefined) {
    newIndex = event.newDraggableIndex ?? event.newIndex
  }

  if (
    taskId &&
    targetColumnId &&
    typeof newIndex === 'number' &&
    !(event.from === event.to && event.oldIndex === newIndex)
  ) {
    emit('moveTask', {
      taskId,
      targetColumnId,
      newIndex,
      afterTaskId,
      beforeTaskId,
    })
  }
}
</script>

<template>
  <div class="flex-1 min-w-0 flex flex-col rounded-lg bg-neutral-50 dark:bg-muted/10 border border-border/40 backdrop-blur-sm h-full overflow-hidden select-none shadow-2xs">
    <!-- Header của Cột -->
    <div class="p-3 border-b border-border/30 flex items-center justify-between flex-shrink-0 h-11">
      <!-- Khi đang sửa tên cột -->
      <div v-if="isEditingTitle" class="flex items-center gap-1.5 flex-1 min-w-0 pr-1">
        <Input
          ref="titleInputRef"
          v-model="titleInput"
          class="h-7 text-xs font-semibold px-2 py-0 rounded-md bg-background"
          :placeholder="t('tasks.columnNamePlaceholder')"
          @keydown.enter.prevent="saveRename"
          @keydown.esc.prevent="cancelRename"
          @blur="saveRename"
        />
        <button
          type="button"
          class="p-1 rounded hover:bg-muted text-primary cursor-pointer shrink-0"
          :title="t('common.save')"
          :aria-label="t('common.save')"
          @mousedown.prevent="saveRename"
        >
          <Check class="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          class="p-1 rounded hover:bg-muted text-muted-foreground cursor-pointer shrink-0"
          :title="t('common.cancel')"
          :aria-label="t('common.cancel')"
          @mousedown.prevent="cancelRename"
        >
          <X class="h-3.5 w-3.5" />
        </button>
      </div>

      <!-- Khi ở trạng thái hiển thị bình thường -->
      <template v-else>
        <div class="flex items-center gap-2 min-w-0 flex-1">
          <CheckCircle2
            v-if="column.isDoneColumn"
            class="h-3.5 w-3.5 text-emerald-500 shrink-0"
            :title="t('tasks.doneColumnBadge')"
          />
          <h3
            class="text-xs sm:text-sm font-semibold text-foreground truncate cursor-pointer hover:text-primary transition-colors"
            :title="`${formatColumnName(column.name, t)} (${t('tasks.renameColumnHint')})`"
            @dblclick="startRename"
          >
            {{ formatColumnName(column.name, t) }}
          </h3>
          <span class="px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-muted text-muted-foreground shrink-0">
            {{ localTasks.length }}
          </span>
        </div>

        <div class="flex items-center gap-0.5 shrink-0">
          <!-- Nút thêm nhanh task vào cột này -->
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="h-7 w-7 text-muted-foreground hover:text-foreground rounded-md"
            :title="t('tasks.addTask')"
            :aria-label="t('tasks.addTask')"
            @click="emit('addTask', column.id)"
          >
            <Plus class="h-3.5 w-3.5" />
            <span class="sr-only">{{ t('tasks.addTask') }}</span>
          </Button>

          <!-- Menu tùy chọn cột (Đổi tên, Xóa cột) -->
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                class="h-7 w-7 text-muted-foreground hover:text-foreground rounded-md"
                :aria-label="t('common.actions')"
              >
                <MoreHorizontal class="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="w-48 text-xs rounded-lg select-none">
              <DropdownMenuItem class="cursor-pointer gap-2" @click="startRename">
                <Pencil class="h-3.5 w-3.5" />
                <span>{{ t('tasks.renameColumn') }}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                class="cursor-pointer gap-2"
                @click="emit('toggleDoneColumn', { id: column.id, isDoneColumn: !column.isDoneColumn })"
              >
                <CheckCircle2 class="h-3.5 w-3.5" :class="column.isDoneColumn ? 'text-emerald-500' : ''" />
                <span>{{ column.isDoneColumn ? t('tasks.unmarkDoneColumn') : t('tasks.markDoneColumn') }}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                v-if="canMoveLeft"
                class="cursor-pointer gap-2"
                @click="emit('moveColumn', { id: column.id, direction: 'left' })"
              >
                <ArrowLeft class="h-3.5 w-3.5" />
                <span>{{ t('tasks.moveColumnLeft') }}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                v-if="canMoveRight"
                class="cursor-pointer gap-2"
                @click="emit('moveColumn', { id: column.id, direction: 'right' })"
              >
                <ArrowRight class="h-3.5 w-3.5" />
                <span>{{ t('tasks.moveColumnRight') }}</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                class="cursor-pointer gap-2 text-destructive focus:text-destructive"
                @click="handleDeleteColumn"
              >
                <Trash2 class="h-3.5 w-3.5" />
                <span>{{ t('tasks.deleteColumn') }}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </template>
    </div>

    <!-- Vùng danh sách công việc sử dụng ScrollArea -->
    <ScrollArea class="flex-1 min-h-0 h-full">
      <VueDraggable
        v-model="localTasks"
        group="kanban-tasks"
        :animation="180"
        ghost-class="opacity-30"
        :swap-threshold="0.65"
        :invert-swap="true"
        :empty-insert-threshold="100"
        :force-fallback="true"
        :fallback-on-body="true"
        :fallback-tolerance="3"
        :delay="150"
        :delay-on-touch-only="true"
        :touch-start-threshold="5"
        :data-column-id="column.id"
        class="p-2.5 flex-1 min-h-full flex flex-col gap-2.5 cursor-default"
        @start="onDragStart"
        @end="onDragEnd"
      >
        <div
          v-for="task in localTasks"
          :key="task.id"
          :data-task-id="task.id"
          class="task-card-wrapper"
          @dragstart.stop.prevent
        >
          <TaskCard
            :task="task"
            @archive="(id) => emit('archiveTask', id)"
            @delete="(id) => emit('deleteTask', id)"
            @edit="(t) => emit('editTask', t)"
            @toggle-complete="(t) => emit('toggleComplete', t)"
          />
        </div>

        <!-- Trạng thái trống nếu cột chưa có task -->
        <div
          v-if="localTasks.length === 0"
          class="h-24 rounded-lg border border-dashed border-border/40 flex items-center justify-center text-xs text-muted-foreground/60 select-none pointer-events-none"
        >
          {{ t('tasks.dragDropHint') }}
        </div>
      </VueDraggable>
    </ScrollArea>
  </div>
</template>
