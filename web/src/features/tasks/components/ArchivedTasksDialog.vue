<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { refDebounced } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import {
  RotateCcw,
  Trash2,
  Search,
  CheckSquare2,
  Calendar,
  Loader2,
  FolderOpen,
} from 'lucide-vue-next'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import PaginationBar from '@/components/common/PaginationBar.vue'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { getApiErrorMessage } from '@/lib/api/api-error'
import { useTasks } from '../queries/task.queries'
import { useDeleteTask, useRestoreTask } from '../mutations/task.mutations'
import type { TaskDto, TasksQueryParams } from '../types/task.types'

const props = defineProps<{
  open: boolean
  boardId?: string
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
}>()

const { t, locale } = useI18n()
const { confirm } = useConfirmDialog()

const searchQuery = ref('')
const debouncedSearch = refDebounced(searchQuery, 350)
const page = ref(1)
const actionError = ref('')

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      searchQuery.value = ''
      page.value = 1
      actionError.value = ''
    }
  },
)

watch([debouncedSearch, () => props.boardId], () => {
  page.value = 1
})

const queryParams = computed<TasksQueryParams>(() => ({
  boardId: props.boardId || '',
  archived: true,
  search: debouncedSearch.value.trim() || undefined,
  page: page.value,
  limit: 100,
}))

const { data: response, isLoading } = useTasks(queryParams, {
  enabled: computed(() => props.open && Boolean(props.boardId)),
})
const archivedTasks = computed<TaskDto[]>(() => response.value?.data || [])
const archivedMeta = computed(() => response.value?.meta)

const restoreMutation = useRestoreTask()
const deleteMutation = useDeleteTask()

function handleRestore(taskId: string) {
  actionError.value = ''
  restoreMutation.mutate(taskId, {
    onError: (err) => {
      actionError.value = getApiErrorMessage(err, t('common.error'))
    },
  })
}

async function handleDelete(taskId: string) {
  const confirmed = await confirm({
    title: t('tasks.archivedTasksDialog.deletePermanently'),
    description: t('tasks.archivedTasksDialog.deleteConfirm'),
    confirmLabel: t('common.delete'),
    variant: 'destructive',
  })
  if (!confirmed) return
  actionError.value = ''
  deleteMutation.mutate(taskId, {
    onError: (err) => {
      actionError.value = getApiErrorMessage(err, t('common.error'))
    },
  })
}

function formatDate(dateStr?: string | null) {
  if (!dateStr) return ''
  try {
    const d = new Date(dateStr)
    if (Number.isNaN(d.getTime())) return ''
    return d.toLocaleDateString(locale.value === 'vi' ? 'vi-VN' : 'en-US', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
  } catch {
    return ''
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="(val) => emit('update:open', val)">
    <DialogContent class="sm:max-w-2xl w-[92vw] max-h-[85dvh] flex flex-col p-0 gap-0 overflow-hidden rounded-lg select-none shadow-xl border-border/60">
      <!-- Header -->
      <DialogHeader class="p-5 pb-3 border-b border-border/40">
        <div class="flex items-center gap-3">
          <div>
            <DialogTitle class="text-base sm:text-lg font-bold text-foreground">
              {{ t('tasks.archivedTasksDialog.title') }}
            </DialogTitle>
            <DialogDescription class="text-xs text-muted-foreground mt-0.5">
              {{ t('tasks.archivedTasksDialog.description') }}
            </DialogDescription>
          </div>
        </div>

        <!-- Ô tìm kiếm trong kho lưu trữ -->
        <div class="relative mt-3">
          <Search class="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            v-model="searchQuery"
            :placeholder="t('tasks.archivedTasksDialog.searchPlaceholder')"
            class="pl-9 h-8.5 text-xs rounded-lg"
          />
        </div>
      </DialogHeader>

      <!-- Danh sách task đã lưu trữ -->
      <div class="flex-1 overflow-y-auto p-5 space-y-2.5 scrollbar-thin scrollbar-thumb-muted-foreground/20 scrollbar-track-transparent">
        <p v-if="actionError" class="text-xs text-destructive bg-destructive/10 border border-destructive/25 rounded-lg px-3 py-2">
          {{ actionError }}
        </p>
        <!-- Đang tải -->
        <div v-if="isLoading" class="flex items-center justify-center py-12 text-muted-foreground">
          <Loader2 class="h-6 w-6 animate-spin mr-2" />
          <span class="text-xs">{{ t('tasks.archivedTasksDialog.loading') }}</span>
        </div>

        <!-- Trống -->
        <div
          v-else-if="archivedTasks.length === 0"
          class="flex flex-col items-center justify-center py-16 text-center text-muted-foreground"
        >
          <div class="h-11 w-11 rounded-lg bg-muted/40 flex items-center justify-center mb-3">
            <FolderOpen class="h-5 w-5 text-muted-foreground/60" />
          </div>
          <p class="text-sm font-semibold text-foreground">{{ t('tasks.archivedTasksDialog.emptyTitle') }}</p>
          <p class="text-xs text-muted-foreground mt-1 max-w-xs">
            {{ t('tasks.archivedTasksDialog.emptyDesc') }}
          </p>
        </div>

        <!-- Danh sách card task đã lưu trữ -->
        <div
          v-for="task in archivedTasks"
          :key="task.id"
          class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 rounded-lg border border-border/40 hover:border-border/80 bg-card hover:bg-muted/20 transition-all shadow-2xs"
        >
          <div class="space-y-1.5 flex-1 min-w-0">
            <h4 class="text-sm font-semibold text-foreground break-words leading-snug">
              {{ task.title }}
            </h4>

            <div class="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <!-- Ngày lưu trữ -->
              <span v-if="task.archivedAt" class="flex items-center gap-1">
                <Calendar class="h-3.5 w-3.5" />
                <span>{{ t('tasks.archivedTasksDialog.archivedAt', { date: formatDate(task.archivedAt) }) }}</span>
              </span>

              <!-- Tiến độ việc con -->
              <span
                v-if="task.checklist && task.checklist.length > 0"
                class="flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400"
              >
                <CheckSquare2 class="h-3.5 w-3.5" />
                <span>
                  {{ t('tasks.archivedTasksDialog.subtasks', { completed: task.checklist.filter((i) => i.completed).length, total: task.checklist.length }) }}
                </span>
              </span>
            </div>
          </div>

          <!-- Các nút hành động -->
          <div class="flex items-center gap-2 self-end sm:self-center flex-shrink-0">
            <!-- Nút Khôi phục -->
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="h-8 text-xs font-semibold gap-1.5 rounded-lg hover:bg-primary/10 hover:text-primary hover:border-primary/40"
              :disabled="restoreMutation.isPending.value"
              @click="handleRestore(task.id)"
            >
              <RotateCcw class="h-3.5 w-3.5" />
              <span>{{ t('tasks.archivedTasksDialog.restore') }}</span>
            </Button>

            <!-- Nút Xóa vĩnh viễn -->
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-8 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg p-2"
              :title="t('tasks.archivedTasksDialog.deletePermanently')"
              :aria-label="t('tasks.archivedTasksDialog.deletePermanently')"
              :disabled="deleteMutation.isPending.value"
              @click="handleDelete(task.id)"
            >
              <Trash2 class="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      <PaginationBar
        v-if="archivedMeta"
        v-model:page="page"
        :total-pages="archivedMeta.totalPages"
        :total="archivedMeta.total"
        :disabled="isLoading"
      />
    </DialogContent>
  </Dialog>
</template>
