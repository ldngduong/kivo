<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { refDebounced } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import {
  Archive,
  Search,
  Loader2,
  KanbanSquare,
  Clock,
  Tag,
  Plus,
  X,
} from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import PaginationBar from '@/components/common/PaginationBar.vue'
import BoardSwitcher from '../components/BoardSwitcher.vue'
import KanbanBoard from '../components/KanbanBoard.vue'
import TaskTimeline from '../components/TaskTimeline.vue'
import TaskFormDialog from '../components/TaskFormDialog.vue'
import ArchivedTasksDialog from '../components/ArchivedTasksDialog.vue'
import LabelManagerDialog from '../components/LabelManagerDialog.vue'
import ReminderFormDialog from '@/features/reminders/components/ReminderFormDialog.vue'
import { getTask } from '../api/tasks.api'
import { useWorkspaceStore } from '@/stores/workspace.store'
import { useBoards, useLabels, useTasks } from '../queries/task.queries'
import {
  useArchiveTask,
  useCreateTask,
  useDeleteTask,
  useMoveTask,
  useUpdateTask,
} from '../mutations/task.mutations'
import { useBookmarks } from '@/features/bookmarks/queries/bookmark.queries'
import { useCreateReminder } from '@/features/reminders/mutations/reminder.mutations'
import { getApiErrorMessage } from '@/lib/api/api-error'
import type {
  TaskDto,
  TaskDueFilter,
  TaskPriority,
  TasksQueryParams,
} from '../types/task.types'
import type { CreateReminderInput, UpdateReminderInput } from '@/features/reminders/types/reminder.types'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const workspaceStore = useWorkspaceStore()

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

const boardSwitcherRef = ref<InstanceType<typeof BoardSwitcher> | null>(null)

// Lấy danh sách Boards, Labels, và Bookmarks của workspace
const { data: boards, isLoading: isBoardsLoading, isError: isBoardsError } = useBoards()
const { data: labelsData } = useLabels()
const labels = computed(() => labelsData.value || [])

const workspaceBookmarksParams = ref({ page: 1, limit: 100 })
const { data: workspaceBookmarksRes } = useBookmarks(workspaceBookmarksParams)
const workspaceBookmarks = computed(() => workspaceBookmarksRes.value?.data || [])

// Chọn Board hiện tại (mặc định là board đầu tiên)
const activeBoardId = ref<string>('')
const currentBoard = computed(() => {
  if (!boards.value || boards.value.length === 0) return null
  if (activeBoardId.value) {
    return boards.value.find((b) => b.id === activeBoardId.value) || boards.value[0] || null
  }
  return boards.value[0] || null
})

// Bộ lọc tìm kiếm, trạng thái, độ ưu tiên, nhãn, hạn chót & Chế độ xem
const searchQuery = ref('')
const debouncedSearch = refDebounced(searchQuery, 350)
const activeView = ref<'kanban' | 'timeline'>('kanban')
const statusFilter = ref<'all' | 'open' | 'completed'>('all')
const priorityFilter = ref<'ALL' | TaskPriority>('ALL')
const labelFilter = ref<string>('ALL')
const dueFilter = ref<'ALL' | TaskDueFilter>('ALL')
const page = ref(1)
const rollbackNonce = ref(0)
const actionError = ref('')

// Reset bộ lọc nhãn nếu nhãn đang lọc bị xóa
watch(labels, (list) => {
  if (labelFilter.value !== 'ALL' && !list.some((l) => l.id === labelFilter.value)) {
    labelFilter.value = 'ALL'
  }
})

const hasActiveFilters = computed(
  () =>
    statusFilter.value !== 'all' ||
    priorityFilter.value !== 'ALL' ||
    labelFilter.value !== 'ALL' ||
    dueFilter.value !== 'ALL' ||
    Boolean(searchQuery.value.trim()),
)

function clearFilters() {
  searchQuery.value = ''
  statusFilter.value = 'all'
  priorityFilter.value = 'ALL'
  labelFilter.value = 'ALL'
  dueFilter.value = 'ALL'
}

watch(
  [debouncedSearch, () => currentBoard.value?.id, statusFilter, priorityFilter, labelFilter, dueFilter],
  () => {
    page.value = 1
  },
)

const queryParams = computed<TasksQueryParams>(() => ({
  boardId: currentBoard.value?.id || '',
  search: debouncedSearch.value.trim() || undefined,
  status: statusFilter.value,
  priority: priorityFilter.value === 'ALL' ? undefined : priorityFilter.value,
  labelId: labelFilter.value === 'ALL' ? undefined : labelFilter.value,
  due: dueFilter.value === 'ALL' ? undefined : dueFilter.value,
  page: page.value,
  limit: 100,
}))

// Lấy danh sách Tasks từ server
const { data: tasksResponse, isLoading: isTasksLoading, isError: isTasksError } = useTasks(queryParams)
const tasks = computed(() => tasksResponse.value?.data || [])
const tasksMeta = computed(() => tasksResponse.value?.meta)

// Mutations
const createTaskMutation = useCreateTask()
const updateTaskMutation = useUpdateTask()
const deleteTaskMutation = useDeleteTask()
const moveTaskMutation = useMoveTask()
const archiveTaskMutation = useArchiveTask()
const createReminderMutation = useCreateReminder()

// Modal Form, Archive, Labels & Quick Reminder State
const isFormOpen = ref(false)
const isArchivedOpen = ref(false)
const isLabelsOpen = ref(false)
const isReminderDialogOpen = ref(false)
const reminderTargetTask = ref<TaskDto | null>(null)
const taskToEdit = ref<TaskDto | null>(null)
const defaultColumnId = ref<string | undefined>(undefined)

// Đảm bảo dữ liệu taskToEdit luôn đồng bộ tức thì với cache server khi checklist thay đổi
const activeTaskToEdit = computed(() => {
  if (!taskToEdit.value) return null
  return tasks.value.find((t) => t.id === taskToEdit.value?.id) || taskToEdit.value
})

function openCreateModal(columnId?: string) {
  actionError.value = ''
  taskToEdit.value = null
  defaultColumnId.value = columnId
  isFormOpen.value = true
}

function openEditModal(task: TaskDto) {
  actionError.value = ''
  taskToEdit.value = task
  defaultColumnId.value = task.columnId
  isFormOpen.value = true
}

function openReminderForTask(task: TaskDto) {
  reminderTargetTask.value = task
  isReminderDialogOpen.value = true
}

async function handleCreateTaskReminder(
  payload: CreateReminderInput | UpdateReminderInput,
  callbacks: { onSuccess: () => void; onError: (err: unknown) => void },
) {
  try {
    await createReminderMutation.mutateAsync(payload as CreateReminderInput)
    callbacks.onSuccess()
  } catch (err) {
    callbacks.onError(err)
  }
}

watch(
  () => workspaceStore.currentWorkspaceId,
  () => {
    activeBoardId.value = ''
    isFormOpen.value = false
    isArchivedOpen.value = false
    isLabelsOpen.value = false
    isReminderDialogOpen.value = false
    reminderTargetTask.value = null
    taskToEdit.value = null
    actionError.value = ''
    clearFilters()
    page.value = 1
  },
)

// Tự động mở chi tiết Task khi truy cập qua liên kết có ?taskId=...
const openingTaskId = ref<string | null>(null)
watch(
  [() => route.query.taskId, tasks, isTasksLoading],
  async ([taskIdQuery, taskList, loading]) => {
    if (
      !taskIdQuery ||
      typeof taskIdQuery !== 'string' ||
      openingTaskId.value === taskIdQuery ||
      (isFormOpen.value && taskToEdit.value?.id === taskIdQuery)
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
      } catch {
        const { taskId: _ignored, ...rest } = route.query
        void router.replace({ query: rest })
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
    void router.replace({ query: rest })
  }
})

async function handleFormSubmit(
  values: {
    title: string
    description?: string | null
    imageUrl?: string | null
    columnId: string
    priority: TaskPriority
    dueAt?: string | null
    recurrenceRule?: string | null
    recurrenceAnchor?: 'DUE_DATE' | 'COMPLETION_DATE' | null
    labelIds: string[]
    bookmarkIds: string[]
  },
  callbacks?: {
    onSuccess?: () => void
    onError?: (error: unknown) => void
  },
) {
  if (!currentBoard.value) return

  try {
    if (taskToEdit.value) {
      const updated = await updateTaskMutation.mutateAsync({
        id: taskToEdit.value.id,
        input: {
          title: values.title,
          description: values.description,
          imageUrl: values.imageUrl,
          columnId: values.columnId,
          priority: values.priority,
          dueAt: values.dueAt,
          recurrenceRule: values.recurrenceRule,
          recurrenceAnchor: values.recurrenceAnchor,
          labelIds: values.labelIds,
          bookmarkIds: values.bookmarkIds,
        },
      })
      taskToEdit.value = updated
      callbacks?.onSuccess?.()
    } else {
      await createTaskMutation.mutateAsync({
        boardId: currentBoard.value.id,
        columnId: values.columnId,
        title: values.title,
        description: values.description || undefined,
        imageUrl: values.imageUrl || undefined,
        priority: values.priority,
        dueAt: values.dueAt,
        recurrenceRule: values.recurrenceRule || undefined,
        recurrenceAnchor: values.recurrenceAnchor || undefined,
        labelIds: values.labelIds.length ? values.labelIds : undefined,
        bookmarkIds: values.bookmarkIds.length ? values.bookmarkIds : undefined,
      })
      callbacks?.onSuccess?.()
      isFormOpen.value = false
    }
  } catch (err) {
    callbacks?.onError?.(err)
  }
}

function handleUpdateTimelineDates(taskId: string, dates: { startAt: string; dueAt: string }) {
  actionError.value = ''
  updateTaskMutation.mutate(
    {
      id: taskId,
      input: { startAt: dates.startAt, dueAt: dates.dueAt },
    },
    {
      onError: (err) => {
        actionError.value = getApiErrorMessage(err, t('common.error'))
      },
    },
  )
}

function handleToggleComplete(task: TaskDto) {
  actionError.value = ''
  updateTaskMutation.mutate(
    {
      id: task.id,
      input: { isCompleted: !task.isCompleted },
    },
    {
      onSuccess: (updated) => {
        if (taskToEdit.value?.id === updated.id) {
          taskToEdit.value = updated
        }
      },
      onError: (err) => {
        actionError.value = getApiErrorMessage(err, t('common.error'))
      },
    },
  )
}

function handleUpdateImage(taskId: string, imageUrl: string | null) {
  actionError.value = ''
  updateTaskMutation.mutate(
    {
      id: taskId,
      input: { imageUrl },
    },
    {
      onSuccess: (updated) => {
        if (taskToEdit.value?.id === updated.id) {
          taskToEdit.value = updated
        }
      },
      onError: (err) => {
        actionError.value = getApiErrorMessage(err, t('common.error'))
      },
    },
  )
}

function handleDeleteTask(taskId: string) {
  actionError.value = ''
  deleteTaskMutation.mutate(taskId, {
    onError: (err) => {
      actionError.value = getApiErrorMessage(err, t('common.error'))
    },
  })
}

function handleArchiveTask(taskId: string) {
  actionError.value = ''
  archiveTaskMutation.mutate(taskId, {
    onError: (err) => {
      actionError.value = getApiErrorMessage(err, t('common.error'))
    },
  })
}

function handleMoveTask(payload: {
  taskId: string
  targetColumnId: string
  newIndex: number
  afterTaskId?: string
  beforeTaskId?: string
}) {
  actionError.value = ''
  moveTaskMutation.mutate(
    {
      id: payload.taskId,
      input: {
        columnId: payload.targetColumnId,
        index: payload.newIndex,
        afterTaskId: payload.afterTaskId,
        beforeTaskId: payload.beforeTaskId,
      },
    },
    {
      onError: (err) => {
        rollbackNonce.value += 1
        actionError.value = getApiErrorMessage(err, t('common.error'))
      },
    },
  )
}
</script>

<template>
  <div class="h-full flex flex-col space-y-3">
    <!-- Thanh điều khiển trên cùng: Combobox chọn Board, Tìm kiếm, Chuyển View, Labels, Kho lưu trữ -->
    <div class="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-2.5">
      <div class="flex flex-wrap items-center gap-2 w-full lg:w-auto">
        <!-- Combobox chọn / tạo / quản lý Board (giống WorkspaceSwitcher) -->
        <BoardSwitcher
          ref="boardSwitcherRef"
          :boards="boards || []"
          :active-board-id="currentBoard?.id || ''"
          @select="(id) => (activeBoardId = id)"
        />

        <!-- Ô tìm kiếm -->
        <div class="relative flex-1 min-w-[140px] sm:flex-none sm:w-56">
          <Search class="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            v-model="searchQuery"
            :placeholder="t('tasks.searchPlaceholder')"
            class="pl-8 h-9 text-xs rounded-lg"
          />
        </div>

        <!-- Chuyển đổi View: Kanban / Timeline -->
        <div class="flex items-center h-9 p-0.5 rounded-lg border border-border/60 bg-muted/30 shrink-0">
          <button
            type="button"
            :aria-label="t('tasks.views.kanban')"
            :title="t('tasks.views.kanban')"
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
            :aria-label="t('tasks.views.timeline')"
            :title="t('tasks.views.timeline')"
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

      <!-- Bên phải: Quản lý nhãn & Kho lưu trữ -->
      <div class="flex items-center gap-2 w-full lg:w-auto justify-end">
        <Button
          type="button"
          variant="outline"
          class="h-9 gap-1.5 text-xs font-semibold rounded-lg hover:bg-muted"
          @click="isLabelsOpen = true"
        >
          <Tag class="h-3.5 w-3.5 text-muted-foreground" />
          <span>{{ t('tasks.labels.button') }}</span>
        </Button>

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

    <!-- Thanh bộ lọc nhanh: Trạng thái, Độ ưu tiên, Nhãn, Hạn chót -->
    <div class="flex flex-wrap items-center gap-2 text-xs">
      <Select v-model="statusFilter">
        <SelectTrigger class="h-8 text-xs rounded-lg w-auto min-w-[115px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all" class="text-xs">{{ t('tasks.statusAll') }}</SelectItem>
          <SelectItem value="open" class="text-xs">{{ t('tasks.statusOpen') }}</SelectItem>
          <SelectItem value="completed" class="text-xs">{{ t('tasks.statusCompleted') }}</SelectItem>
        </SelectContent>
      </Select>

      <Select v-model="priorityFilter">
        <SelectTrigger class="h-8 text-xs rounded-lg w-auto min-w-[125px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL" class="text-xs">{{ t('tasks.filters.allPriorities') }}</SelectItem>
          <SelectItem value="URGENT" class="text-xs">{{ t('tasks.priority.urgent') }}</SelectItem>
          <SelectItem value="HIGH" class="text-xs">{{ t('tasks.priority.high') }}</SelectItem>
          <SelectItem value="MEDIUM" class="text-xs">{{ t('tasks.priority.medium') }}</SelectItem>
          <SelectItem value="LOW" class="text-xs">{{ t('tasks.priority.low') }}</SelectItem>
        </SelectContent>
      </Select>

      <Select v-if="labels.length > 0" v-model="labelFilter">
        <SelectTrigger class="h-8 text-xs rounded-lg w-auto min-w-[125px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL" class="text-xs">{{ t('tasks.filters.allLabels') }}</SelectItem>
          <SelectItem v-for="lbl in labels" :key="lbl.id" :value="lbl.id" class="text-xs">
            {{ lbl.name }}
          </SelectItem>
        </SelectContent>
      </Select>

      <Select v-model="dueFilter">
        <SelectTrigger class="h-8 text-xs rounded-lg w-auto min-w-[125px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL" class="text-xs">{{ t('tasks.filters.allDue') }}</SelectItem>
          <SelectItem value="overdue" class="text-xs">{{ t('tasks.filters.overdue') }}</SelectItem>
          <SelectItem value="today" class="text-xs">{{ t('tasks.filters.today') }}</SelectItem>
          <SelectItem value="upcoming" class="text-xs">{{ t('tasks.filters.upcoming') }}</SelectItem>
          <SelectItem value="none" class="text-xs">{{ t('tasks.filters.noDue') }}</SelectItem>
        </SelectContent>
      </Select>

      <Button
        v-if="hasActiveFilters"
        type="button"
        variant="ghost"
        size="sm"
        class="h-8 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
        @click="clearFilters"
      >
        <X class="h-3.5 w-3.5" />
        <span>{{ t('tasks.filters.clear') }}</span>
      </Button>
    </div>

    <div
      v-if="actionError || isBoardsError || isTasksError"
      class="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
    >
      <span>{{ actionError || t('common.error') }}</span>
      <button
        v-if="actionError"
        type="button"
        :aria-label="t('common.cancel')"
        class="p-0.5 rounded hover:bg-destructive/15 cursor-pointer"
        @click="actionError = ''"
      >
        <X class="h-3.5 w-3.5" />
      </button>
    </div>

    <!-- Vùng hiển thị Nội dung chính: Kanban Board HOẶC Timeline View -->
    <div class="flex-1 min-h-0 relative isolate">
      <div
        v-if="isBoardsLoading || isTasksLoading"
        class="absolute inset-0 flex items-center justify-center bg-background/60 backdrop-blur-[1px] z-[45]"
      >
        <div class="flex items-center gap-2.5 text-sm text-muted-foreground">
          <Loader2 class="h-5 w-5 animate-spin text-primary" />
          <span>{{ t('tasks.syncing') }}</span>
        </div>
      </div>

      <template v-if="currentBoard">
        <KanbanBoard
          v-if="activeView === 'kanban'"
          :board="currentBoard"
          :tasks="tasks"
          :rollback-nonce="rollbackNonce"
          @add-task="openCreateModal"
          @archive-task="handleArchiveTask"
          @delete-task="handleDeleteTask"
          @edit-task="openEditModal"
          @toggle-complete="handleToggleComplete"
          @move-task="handleMoveTask"
        />

        <TaskTimeline
          v-else-if="activeView === 'timeline'"
          :board="currentBoard"
          :tasks="tasks"
          @add-task="openCreateModal"
          @edit-task="openEditModal"
          @update-dates="handleUpdateTimelineDates"
        />
      </template>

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
        <Button
          type="button"
          size="sm"
          class="mt-4 h-9 gap-1.5 text-xs rounded-lg"
          @click="boardSwitcherRef?.openCreate()"
        >
          <Plus class="h-3.5 w-3.5" />
          <span>{{ t('tasks.boards.createTitle') }}</span>
        </Button>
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
      :labels="labels"
      :workspace-bookmarks="workspaceBookmarks"
      :default-column-id="defaultColumnId"
      :task-to-edit="activeTaskToEdit"
      :is-submitting="createTaskMutation.isPending.value || updateTaskMutation.isPending.value"
      @submit="handleFormSubmit"
      @delete="handleDeleteTask"
      @archive="handleArchiveTask"
      @toggle-complete="handleToggleComplete"
      @add-reminder="openReminderForTask"
      @update-image="handleUpdateImage"
    />

    <!-- Modal Kho lưu trữ công việc -->
    <ArchivedTasksDialog
      v-if="currentBoard"
      v-model:open="isArchivedOpen"
      :board-id="currentBoard.id"
    />

    <!-- Modal Quản lý Nhãn -->
    <LabelManagerDialog v-model:open="isLabelsOpen" :labels="labels" />

    <!-- Modal Tạo Nhắc Hẹn nhanh từ Task -->
    <ReminderFormDialog
      v-model:open="isReminderDialogOpen"
      :preset-target="
        reminderTargetTask
          ? {
              targetType: 'TASK',
              targetId: reminderTargetTask.id,
              title: reminderTargetTask.title.slice(0, 160),
            }
          : null
      "
      :is-submitting="createReminderMutation.isPending.value"
      @submit="handleCreateTaskReminder"
    />
  </div>
</template>
