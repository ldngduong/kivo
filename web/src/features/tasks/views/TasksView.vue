<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { refDebounced } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { Archive, Search, Loader2, KanbanSquare, Clock } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import PaginationBar from '@/components/common/PaginationBar.vue'
import KanbanBoard from '../components/KanbanBoard.vue'
import TaskTimeline from '../components/TaskTimeline.vue'
import TaskFormDialog from '../components/TaskFormDialog.vue'
import ArchivedTasksDialog from '../components/ArchivedTasksDialog.vue'
import { getTask } from '../api/tasks.api'
import { useBoards, useTasks } from '../queries/task.queries'
import {
  useArchiveTask,
  useCreateTask,
  useDeleteTask,
  useMoveTask,
  useUpdateTask,
} from '../mutations/task.mutations'
import type { TaskDto, TaskPriority, TasksQueryParams } from '../types/task.types'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

// Lấy danh sách Boards
const { data: boards, isLoading: isBoardsLoading } = useBoards()

// Chọn Board hiện tại (mặc định là board đầu tiên)
const activeBoardId = ref<string>('')
const currentBoard = computed(() => {
  if (!boards.value || boards.value.length === 0) return null
  if (activeBoardId.value) {
    return boards.value.find((b) => b.id === activeBoardId.value) || boards.value[0] || null
  }
  return boards.value[0] || null
})

// Bộ lọc tìm kiếm & Chế độ xem (Kanban / Timeline)
const searchQuery = ref('')
const debouncedSearch = refDebounced(searchQuery, 350)
const activeView = ref<'kanban' | 'timeline'>('kanban')
const page = ref(1)

watch([debouncedSearch, () => currentBoard.value?.id], () => {
  page.value = 1
})

const queryParams = computed<TasksQueryParams>(() => ({
  boardId: currentBoard.value?.id || '',
  search: debouncedSearch.value.trim() || undefined,
  status: 'all',
  page: page.value,
  limit: 100,
}))

// Lấy danh sách Tasks từ server
const { data: tasksResponse, isLoading: isTasksLoading } = useTasks(queryParams)
const tasks = computed(() => tasksResponse.value?.data || [])
const tasksMeta = computed(() => tasksResponse.value?.meta)

// Mutations
const createTaskMutation = useCreateTask()
const updateTaskMutation = useUpdateTask()
const deleteTaskMutation = useDeleteTask()
const moveTaskMutation = useMoveTask()
const archiveTaskMutation = useArchiveTask()

// Modal Form & Archive State
const isFormOpen = ref(false)
const isArchivedOpen = ref(false)
const taskToEdit = ref<TaskDto | null>(null)
const defaultColumnId = ref<string | undefined>(undefined)

// Đảm bảo dữ liệu taskToEdit luôn đồng bộ tức thì với cache server khi checklist thay đổi
const activeTaskToEdit = computed(() => {
  if (!taskToEdit.value) return null
  return tasks.value.find((t) => t.id === taskToEdit.value?.id) || taskToEdit.value
})

function openCreateModal(columnId?: string) {
  taskToEdit.value = null
  defaultColumnId.value = columnId
  isFormOpen.value = true
}

function openEditModal(task: TaskDto) {
  taskToEdit.value = task
  defaultColumnId.value = task.columnId
  isFormOpen.value = true
}

// Tự động mở chi tiết Task khi truy cập qua liên kết có ?taskId=...
// Nếu task nằm ở trang khác hoặc bảng khác ngoài danh sách đang hiển thị, gọi API lấy trực tiếp theo ID.
const openingTaskId = ref<string | null>(null)
watch(
  [() => route.query.taskId, tasks, isTasksLoading],
  async ([taskIdQuery, taskList, loading]) => {
    if (
      !taskIdQuery ||
      typeof taskIdQuery !== 'string' ||
      isFormOpen.value ||
      openingTaskId.value === taskIdQuery
    ) {
      return
    }
    const target = taskList.find((t) => t.id === taskIdQuery)
    if (target) {
      openEditModal(target)
      return
    }
    if (!loading) {
      openingTaskId.value = taskIdQuery
      try {
        const fetched = await getTask(taskIdQuery)
        if (fetched.boardId && fetched.boardId !== activeBoardId.value) {
          activeBoardId.value = fetched.boardId
        }
        openEditModal(fetched)
      } catch (err) {
        console.warn('Không thể mở task từ liên kết:', err)
      } finally {
        openingTaskId.value = null
      }
    }
  },
  { immediate: true },
)

watch(isFormOpen, (open) => {
  if (!open && route.query.taskId) {
    const { taskId: _ignored, ...rest } = route.query
    router.replace({ query: rest })
  }
})

async function handleFormSubmit(values: {
  title: string
  description?: string
  imageUrl?: string | null
  columnId: string
  priority: TaskPriority
  dueAt?: string | null
}) {
  if (!currentBoard.value) return

  if (taskToEdit.value) {
    // Chỉnh sửa task cũ
    await updateTaskMutation.mutateAsync({
      id: taskToEdit.value.id,
      input: {
        title: values.title,
        description: values.description,
        imageUrl: values.imageUrl,
        columnId: values.columnId,
        priority: values.priority,
        dueAt: values.dueAt,
      },
    })
  } else {
    // Tạo task mới
    await createTaskMutation.mutateAsync({
      boardId: currentBoard.value.id,
      columnId: values.columnId,
      title: values.title,
      description: values.description,
      imageUrl: values.imageUrl || undefined,
      priority: values.priority,
      dueAt: values.dueAt,
    })
    isFormOpen.value = false
  }
}

function handleUpdateImage(taskId: string, imageUrl: string | null) {
  updateTaskMutation.mutate({
    id: taskId,
    input: { imageUrl },
  })
}

function handleDeleteTask(taskId: string) {
  deleteTaskMutation.mutate(taskId)
}

function handleArchiveTask(taskId: string) {
  archiveTaskMutation.mutate(taskId)
}

function handleMoveTask(payload: {
  taskId: string
  targetColumnId: string
  newIndex: number
  afterTaskId?: string
  beforeTaskId?: string
}) {
  moveTaskMutation.mutate({
    id: payload.taskId,
    input: {
      columnId: payload.targetColumnId,
      index: payload.newIndex,
      afterTaskId: payload.afterTaskId,
      beforeTaskId: payload.beforeTaskId,
    },
  })
}
</script>

<template>
  <div class="h-full flex flex-col space-y-4">
    <!-- Thanh điều khiển trên cùng (Bộ lọc, Tìm kiếm, Chuyển View Kanban / Timeline, Kho lưu trữ) -->
    <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-1">
      <div class="flex items-center gap-2.5 w-full sm:w-auto">
        <!-- Ô tìm kiếm -->
        <div class="relative w-full sm:w-64">
          <Search class="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            v-model="searchQuery"
            :placeholder="t('tasks.searchPlaceholder')"
            class="pl-8 h-9 text-xs rounded-lg"
          />
        </div>

        <!-- Chuyển đổi View: Bảng Kanban / Dòng thời gian Timeline -->
        <div class="flex items-center h-9 p-0.5 rounded-lg border border-border/60 bg-muted/30 shrink-0">
          <button
            type="button"
            class="h-full flex items-center gap-1.5 px-2.5 text-xs font-medium rounded-md transition-all cursor-pointer"
            :class="activeView === 'kanban'
              ? 'bg-background text-foreground shadow-2xs font-semibold'
              : 'text-muted-foreground hover:text-foreground'"
            @click="activeView = 'kanban'"
          >
            <KanbanSquare class="h-3.5 w-3.5" />
            <span class="hidden sm:inline">{{ t('tasks.views.kanban') }}</span>
          </button>
          <button
            type="button"
            class="h-full flex items-center gap-1.5 px-2.5 text-xs font-medium rounded-md transition-all cursor-pointer"
            :class="activeView === 'timeline'
              ? 'bg-background text-foreground shadow-2xs font-semibold'
              : 'text-muted-foreground hover:text-foreground'"
            @click="activeView = 'timeline'"
          >
            <Clock class="h-3.5 w-3.5" />
            <span class="hidden sm:inline">{{ t('tasks.views.timeline') }}</span>
          </button>
        </div>
      </div>

      <!-- Bên phải: Nút Kho lưu trữ -->
      <div class="flex items-center gap-2 w-full sm:w-auto justify-end">
        <Button
          type="button"
          variant="outline"
          class="h-9 gap-1.5 text-xs font-semibold rounded-lg hover:bg-muted"
          :disabled="!currentBoard"
          @click="isArchivedOpen = true"
        >
          <Archive class="h-3.5 w-3.5 text-muted-foreground" />
          <span>{{ t('tasks.archive') }}</span>
        </Button>
      </div>
    </div>

    <!-- Vùng hiển thị Nội dung chính: Kanban Board HOẶC Timeline View -->
    <div class="flex-1 min-h-0 relative">
      <!-- Loading State -->
      <div
        v-if="isBoardsLoading || isTasksLoading"
        class="absolute inset-0 flex items-center justify-center bg-background/50 backdrop-blur-[1px] z-10"
      >
        <div class="flex items-center gap-2.5 text-sm text-muted-foreground">
          <Loader2 class="h-5 w-5 animate-spin text-primary" />
          <span>{{ t('tasks.syncing') }}</span>
        </div>
      </div>

      <!-- Khi có Board: Render Kanban Board HOẶC Timeline View -->
      <template v-if="currentBoard">
        <KanbanBoard
          v-if="activeView === 'kanban'"
          :board="currentBoard"
          :tasks="tasks"
          @add-task="openCreateModal"
          @archive-task="handleArchiveTask"
          @delete-task="handleDeleteTask"
          @edit-task="openEditModal"
          @move-task="handleMoveTask"
        />

        <TaskTimeline
          v-else-if="activeView === 'timeline'"
          :board="currentBoard"
          :tasks="tasks"
          @add-task="openCreateModal"
          @edit-task="openEditModal"
        />
      </template>

      <!-- Trạng thái trống nếu chưa có Board nào -->
      <div
        v-else-if="!isBoardsLoading"
        class="h-full flex flex-col items-center justify-center text-center p-8 border border-dashed rounded-xl border-border/50"
      >
        <div class="h-12 w-12 rounded-full bg-muted/60 flex items-center justify-center mb-3">
          <KanbanSquare class="h-6 w-6 text-muted-foreground" />
        </div>
        <h3 class="text-base font-semibold text-foreground">{{ t('tasks.noBoard') }}</h3>
        <p class="text-xs text-muted-foreground mt-1 max-w-sm">
          {{ t('tasks.noBoardDesc') }}
        </p>
      </div>
    </div>

    <PaginationBar
      v-if="tasksMeta"
      v-model:page="page"
      :total-pages="tasksMeta.totalPages"
      :total="tasksMeta.total"
      :disabled="isTasksLoading"
    />

    <!-- Modal Form Thêm / Sửa / Xem chi tiết Task -->
    <TaskFormDialog
      v-if="currentBoard"
      v-model:open="isFormOpen"
      :columns="currentBoard.columns"
      :default-column-id="defaultColumnId"
      :task-to-edit="activeTaskToEdit"
      :is-submitting="createTaskMutation.isPending.value || updateTaskMutation.isPending.value"
      @submit="handleFormSubmit"
      @delete="handleDeleteTask"
      @archive="handleArchiveTask"
      @update-image="handleUpdateImage"
    />

    <!-- Modal Kho lưu trữ công việc (Archived Tasks) -->
    <ArchivedTasksDialog
      v-if="currentBoard"
      v-model:open="isArchivedOpen"
      :board-id="currentBoard.id"
    />
  </div>
</template>
