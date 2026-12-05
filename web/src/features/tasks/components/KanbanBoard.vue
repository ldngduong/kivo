<script setup lang="ts">
import { ref, computed, nextTick, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Plus, X } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from '@/components/ui/carousel'
import BoardColumn from './BoardColumn.vue'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { getApiErrorMessage } from '@/lib/api/api-error'
import {
  useCreateColumn,
  useUpdateColumn,
  useDeleteColumn,
  useReorderColumns,
} from '../mutations/task.mutations'
import type { BoardDto, TaskDto } from '../types/task.types'

const { t } = useI18n()
const { confirm, alert: showAlert } = useConfirmDialog()

const props = defineProps<{
  board: BoardDto
  tasks: TaskDto[]
  rollbackNonce?: number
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
}>()

// Mutations quản lý cột
const createColumnMutation = useCreateColumn()
const updateColumnMutation = useUpdateColumn()
const deleteColumnMutation = useDeleteColumn()
const reorderColumnsMutation = useReorderColumns()
const columnError = ref('')

// Nhóm và sắp xếp task theo columnId một lần bằng computed
const tasksByColumn = computed(() => {
  const map = new Map<string, TaskDto[]>()
  for (const col of props.board.columns) {
    map.set(col.id, [])
  }
  for (const task of props.tasks) {
    const bucket = map.get(task.columnId)
    if (bucket) {
      bucket.push(task)
    }
  }
  for (const bucket of map.values()) {
    bucket.sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt))
  }
  return map
})

function getColumnTasks(columnId: string): TaskDto[] {
  return tasksByColumn.value.get(columnId) ?? []
}

// ==========================================
// THÊM CỘT MỚI
// ==========================================
const isAddingColumn = ref(false)
const newColumnName = ref('')
const newColumnInputRef = ref<InstanceType<typeof Input> | null>(null)

function startAddColumn() {
  newColumnName.value = ''
  columnError.value = ''
  isAddingColumn.value = true
  nextTick(() => {
    newColumnInputRef.value?.focus()
  })
}

async function saveNewColumn() {
  const name = newColumnName.value.trim()
  if (!name || createColumnMutation.isPending.value) return
  columnError.value = ''

  try {
    await createColumnMutation.mutateAsync({
      boardId: props.board.id,
      input: {
        name,
        position: props.board.columns.length,
      },
    })
    newColumnName.value = ''
    isAddingColumn.value = false
  } catch (err) {
    columnError.value = getApiErrorMessage(err, t('common.error'))
  }
}

function cancelAddColumn() {
  newColumnName.value = ''
  isAddingColumn.value = false
}

// ==========================================
// ĐỔI TÊN & XÓA CỘT
// ==========================================
function handleRenameColumn(payload: { id: string; name: string }) {
  columnError.value = ''
  updateColumnMutation.mutate(
    {
      id: payload.id,
      input: { name: payload.name },
    },
    {
      onError: (err) => {
        columnError.value = getApiErrorMessage(err, t('common.error'))
      },
    },
  )
}

function handleToggleDoneColumn(payload: { id: string; isDoneColumn: boolean }) {
  columnError.value = ''
  updateColumnMutation.mutate(
    {
      id: payload.id,
      input: { isDoneColumn: payload.isDoneColumn },
    },
    {
      onError: (err) => {
        columnError.value = getApiErrorMessage(err, t('common.error'))
      },
    },
  )
}

function handleMoveColumn(payload: { id: string; direction: 'left' | 'right' }) {
  const ids = props.board.columns.map((c) => c.id)
  const index = ids.indexOf(payload.id)
  if (index === -1) return
  const targetIndex = payload.direction === 'left' ? index - 1 : index + 1
  if (targetIndex < 0 || targetIndex >= ids.length) return
  const [moved] = ids.splice(index, 1)
  if (!moved) return
  ids.splice(targetIndex, 0, moved)
  columnError.value = ''
  reorderColumnsMutation.mutate(
    {
      boardId: props.board.id,
      columnIds: ids,
    },
    {
      onError: (err) => {
        columnError.value = getApiErrorMessage(err, t('common.error'))
      },
    },
  )
}

async function handleDeleteColumn(columnId: string) {
  const colTasks = getColumnTasks(columnId)
  if (colTasks.length > 0) {
    await showAlert({
      title: t('tasks.deleteColumn'),
      description: t('tasks.columnNotEmptyAlert'),
    })
    return
  }

  const confirmed = await confirm({
    title: t('tasks.deleteColumn'),
    description: t('tasks.confirmDeleteColumn'),
    confirmLabel: t('common.delete'),
    variant: 'destructive',
  })
  if (!confirmed) return

  columnError.value = ''
  deleteColumnMutation.mutate(columnId, {
    onError: (err) => {
      columnError.value = getApiErrorMessage(err, t('common.error'))
    },
  })
}

// ==========================================
// CAROUSEL KÉO NGANG (EMBLA CAROUSEL TRÊN CẢ PC & MOBILE)
// ==========================================
const emblaApi = ref<CarouselApi | null>(null)
const isDraggingCard = ref(false)

const columnBasisClass = computed(() => {
  if (props.board.columns.length <= 3) {
    return 'basis-[86vw] sm:basis-[340px] md:basis-1/2 lg:basis-1/3'
  }
  return 'basis-[86vw] sm:basis-[320px] md:basis-[330px] lg:basis-[340px] xl:basis-[360px]'
})

const carouselOptions = computed(() => ({
  align: 'start' as const,
  containScroll: 'trimSnaps' as const,
  dragFree: true,
  watchDrag: (_embla: unknown, event: MouseEvent | TouchEvent) => {
    const target = event.target as HTMLElement | null
    if (!target) return true

    if (target.closest('.task-card-wrapper') || target.closest('[data-task-id]')) {
      return false
    }

    if (target.closest('button, input, textarea, select, [role="button"], [role="menuitem"], a')) {
      return false
    }

    if (isDraggingCard.value) {
      return false
    }

    return true
  },
}))

watch(
  () => props.board.columns.length,
  () => {
    nextTick(() => {
      emblaApi.value?.reInit()
    })
  },
)

// ==========================================
// TỰ ĐỘNG CHUYỂN CỘT KHI KÉO TASK SÁT MÉP MÀN HÌNH
// ==========================================
const boardContainerRef = ref<HTMLElement | null>(null)
let currentPointerX = 0
let lastEdgeScrollTime = 0
let edgeScrollRafId: number | null = null

function onPointerMove(e: PointerEvent) {
  currentPointerX = e.clientX
}

function onTouchMove(e: TouchEvent) {
  if (e.touches && e.touches[0]) {
    currentPointerX = e.touches[0].clientX
  }
}

function checkEdgeScroll() {
  if (!isDraggingCard.value || !emblaApi.value) {
    edgeScrollRafId = null
    return
  }

  const now = Date.now()
  const edgeThreshold = 90

  const rect = boardContainerRef.value?.getBoundingClientRect()
  const leftEdge = rect ? rect.left : 0
  const rightEdge = rect ? rect.right : window.innerWidth

  if (now - lastEdgeScrollTime > 500) {
    if (currentPointerX > 0 && currentPointerX <= leftEdge + edgeThreshold) {
      if (emblaApi.value.canScrollPrev()) {
        emblaApi.value.scrollPrev()
        lastEdgeScrollTime = now
      }
    } else if (currentPointerX >= rightEdge - edgeThreshold && currentPointerX <= window.innerWidth) {
      if (emblaApi.value.canScrollNext()) {
        emblaApi.value.scrollNext()
        lastEdgeScrollTime = now
      }
    }
  }

  edgeScrollRafId = requestAnimationFrame(checkEdgeScroll)
}

function handleDragStart() {
  isDraggingCard.value = true
  lastEdgeScrollTime = Date.now()
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('touchmove', onTouchMove, { passive: true })
  window.addEventListener('pointerup', handleDragEnd, { passive: true })
  window.addEventListener('touchend', handleDragEnd, { passive: true })
  window.addEventListener('touchcancel', handleDragEnd, { passive: true })
  edgeScrollRafId = requestAnimationFrame(checkEdgeScroll)
}

function handleDragEnd() {
  if (!isDraggingCard.value) return
  isDraggingCard.value = false
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('touchmove', onTouchMove)
  window.removeEventListener('pointerup', handleDragEnd)
  window.removeEventListener('touchend', handleDragEnd)
  window.removeEventListener('touchcancel', handleDragEnd)
  if (edgeScrollRafId !== null) {
    cancelAnimationFrame(edgeScrollRafId)
    edgeScrollRafId = null
  }
  currentPointerX = 0
}

onUnmounted(() => {
  handleDragEnd()
})
</script>

<template>
  <div
    ref="boardContainerRef"
    class="flex-1 h-full w-full flex flex-col min-h-0 select-none relative group/kanban"
  >
    <div
      v-if="columnError"
      class="mb-2 flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs text-destructive"
    >
      <span>{{ columnError }}</span>
      <button
        type="button"
        :aria-label="t('common.cancel')"
        class="p-0.5 rounded hover:bg-destructive/15 cursor-pointer"
        @click="columnError = ''"
      >
        <X class="h-3.5 w-3.5" />
      </button>
    </div>

    <Carousel
      class="flex-1 h-full w-full flex flex-col min-h-0"
      :opts="carouselOptions"
      @init-api="(api) => (emblaApi = api)"
    >
      <CarouselContent class="h-full items-stretch pb-2">
        <CarouselItem
          v-for="(col, colIndex) in board.columns"
          :key="col.id"
          :class="columnBasisClass"
          class="shrink-0 h-full flex flex-col"
        >
          <BoardColumn
            :column="col"
            :tasks="getColumnTasks(col.id)"
            :rollback-nonce="rollbackNonce"
            :can-move-left="colIndex > 0"
            :can-move-right="colIndex < board.columns.length - 1"
            @add-task="(colId) => emit('addTask', colId)"
            @archive-task="(id) => emit('archiveTask', id)"
            @delete-task="(id) => emit('deleteTask', id)"
            @edit-task="(task) => emit('editTask', task)"
            @toggle-complete="(task) => emit('toggleComplete', task)"
            @move-task="(payload) => emit('moveTask', payload)"
            @rename-column="handleRenameColumn"
            @toggle-done-column="handleToggleDoneColumn"
            @move-column="handleMoveColumn"
            @delete-column="handleDeleteColumn"
            @drag-start="handleDragStart"
            @drag-end="handleDragEnd"
          />
        </CarouselItem>

        <CarouselItem
          class="basis-[86vw] sm:basis-[280px] md:basis-[300px] shrink-0 h-full flex flex-col justify-start"
        >
          <div
            v-if="isAddingColumn"
            class="border border-border/60 rounded-lg bg-card p-3 shadow-xs space-y-2.5"
          >
            <Input
              ref="newColumnInputRef"
              v-model="newColumnName"
              :placeholder="t('tasks.columnNamePlaceholder')"
              class="h-8 text-xs font-semibold rounded-md bg-background"
              :disabled="createColumnMutation.isPending.value"
              @keydown.enter.prevent="saveNewColumn"
              @keydown.esc.prevent="cancelAddColumn"
            />

            <div class="flex items-center gap-1.5 justify-end">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                class="h-7 text-xs rounded-md"
                :disabled="createColumnMutation.isPending.value"
                @click="cancelAddColumn"
              >
                {{ t('common.cancel') }}
              </Button>
              <Button
                type="button"
                size="sm"
                class="h-7 text-xs font-medium rounded-md"
                :disabled="!newColumnName.trim() || createColumnMutation.isPending.value"
                @click="saveNewColumn"
              >
                {{ createColumnMutation.isPending.value ? t('common.loading') : t('common.create') }}
              </Button>
            </div>
          </div>

          <button
            v-else
            type="button"
            class="w-full py-4 px-3 border border-dashed border-border/60 hover:border-border rounded-lg bg-muted/10 hover:bg-muted/25 flex items-center justify-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground transition-all cursor-pointer"
            @click="startAddColumn"
          >
            <Plus class="h-4 w-4" />
            <span>{{ t('tasks.addColumn') }}</span>
          </button>
        </CarouselItem>
      </CarouselContent>

      <CarouselPrevious
        class="flex left-1 md:-left-3.5 top-1/2 -translate-y-1/2 z-30 size-8 md:size-8.5 rounded-full shadow-md bg-background/90 backdrop-blur-md hover:bg-background border border-border/80 transition-all opacity-90 hover:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/kanban:opacity-100 disabled:opacity-0 disabled:pointer-events-none"
      />
      <CarouselNext
        class="flex right-1 md:-right-3.5 top-1/2 -translate-y-1/2 z-30 size-8 md:size-8.5 rounded-full shadow-md bg-background/90 backdrop-blur-md hover:bg-background border border-border/80 transition-all opacity-90 hover:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/kanban:opacity-100 disabled:opacity-0 disabled:pointer-events-none"
      />
    </Carousel>
  </div>
</template>
