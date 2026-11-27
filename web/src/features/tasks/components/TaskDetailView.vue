<script setup lang="ts">
import { ref, computed, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { AlignLeft, Archive, Calendar as CalendarIcon, Pencil, Trash2 } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import TaskChecklist from './TaskChecklist.vue'
import TaskCoverSection from './TaskCoverSection.vue'
import { formatColumnName } from '../utils/task.utils'
import { uploadImage } from '@/lib/api/storage.api'
import { getApiErrorMessage } from '@/lib/api/api-error'
import type { BoardColumnDto, TaskDto, TaskPriority } from '../types/task.types'

const props = defineProps<{
  task: TaskDto
  columns: BoardColumnDto[]
}>()

const emit = defineEmits<{
  edit: []
  archive: []
  delete: []
  preview: [url: string]
  updateImage: [imageUrl: string | null]
}>()

const { t, locale } = useI18n()

const coverFile = ref<File | null>(null)
const localCoverUrl = ref<string | null>(null)
const isUploadingCover = ref(false)
const coverError = ref('')
const fileInputRef = ref<HTMLInputElement | null>(null)

const priorityLabels = computed<Record<TaskPriority, { label: string; textClass: string }>>(() => ({
  URGENT: { label: t('tasks.priority.urgent'), textClass: 'text-rose-500 font-semibold' },
  HIGH: { label: t('tasks.priority.high'), textClass: 'text-amber-500 font-semibold' },
  MEDIUM: { label: t('tasks.priority.medium'), textClass: 'text-indigo-500 font-medium' },
  LOW: { label: t('tasks.priority.low'), textClass: 'text-slate-400 font-medium' },
}))

const currentPriorityInfo = computed(
  () => priorityLabels.value[props.task.priority] || priorityLabels.value.MEDIUM,
)

const currentColumnName = computed(() => {
  const col = props.columns.find((c) => c.id === props.task.columnId)
  return col ? formatColumnName(col.name, t) : ''
})

const formattedDueDate = computed(() => {
  if (!props.task.dueAt) return null
  const date = new Date(props.task.dueAt)
  const isVi = locale.value === 'vi'
  const dateStr = date.toLocaleDateString(isVi ? 'vi-VN' : 'en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const hours = date.getHours()
  const minutes = date.getMinutes()
  const hasSpecificTime = !(hours === 23 && minutes === 59) && !(hours === 0 && minutes === 0)
  if (hasSpecificTime) {
    const timeStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
    return `${timeStr} - ${dateStr}`
  }
  return dateStr
})

const isOverdue = computed(() => {
  if (!props.task.dueAt || props.task.isCompleted) return false
  return new Date(props.task.dueAt) < new Date()
})

function clearLocalCover() {
  if (localCoverUrl.value) {
    URL.revokeObjectURL(localCoverUrl.value)
  }
  coverFile.value = null
  localCoverUrl.value = null
}

function handleCoverSelect(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  coverError.value = ''
  clearLocalCover()
  coverFile.value = file
  localCoverUrl.value = URL.createObjectURL(file)
  target.value = ''
}

async function handleConfirmCoverUpload() {
  if (!coverFile.value) return
  try {
    coverError.value = ''
    isUploadingCover.value = true
    const { url } = await uploadImage(coverFile.value)
    // Chỉ gửi updateImage để backend xóa ảnh cũ sau khi cập nhật DB thành công
    emit('updateImage', url)
    clearLocalCover()
  } catch (err) {
    coverError.value = getApiErrorMessage(err, t('tasks.form.uploadFailed'))
  } finally {
    isUploadingCover.value = false
  }
}

function handleRemoveCover() {
  coverError.value = ''
  clearLocalCover()
  // Backend sẽ tự dọn ảnh cũ trên R2 sau khi cập nhật task thành công
  emit('updateImage', null)
}

onUnmounted(() => {
  clearLocalCover()
})

defineExpose({ clearLocalCover })
</script>

<template>
  <div class="flex-1 min-h-0 overflow-y-auto overscroll-contain">
    <div class="p-5 sm:p-6 pb-6 md:h-full md:flex md:flex-col">
      <!-- Bố cục responsive dùng chung markup nhờ `contents` trên mobile và 2 cột `md:grid-cols-12` trên desktop -->
      <div class="flex flex-col gap-4 md:grid md:grid-cols-12 md:gap-6 md:items-stretch md:flex-1 md:min-h-0">
        <!-- Cột trái (Desktop): Tiêu đề + Checklist -->
        <div class="contents md:flex md:flex-col md:col-span-7 md:h-full md:min-h-0 md:space-y-4">
          <div class="order-2 md:order-none space-y-1 shrink-0">
            <h2 class="text-xl sm:text-2xl font-bold tracking-tight text-foreground leading-snug break-words">
              {{ task.title }}
            </h2>
          </div>

          <TaskChecklist
            :task-id="task.id"
            :items="task.checklist || []"
            class="order-5 md:order-none md:flex-1 md:min-h-0 flex flex-col"
          />
        </div>

        <!-- Cột phải (Desktop): Ảnh bìa -> Mô tả -> Chi tiết -> Thao tác -->
        <div class="contents md:flex md:flex-col md:col-span-5 md:border-l md:border-border/40 md:pl-6 md:h-full md:min-h-0 md:space-y-4">
          <!-- Ảnh bìa -->
          <div class="order-1 md:order-none shrink-0 space-y-1.5">
            <TaskCoverSection
              :image-url="task.imageUrl"
              :local-cover-url="localCoverUrl"
              :is-uploading="isUploadingCover"
              @select-file="fileInputRef?.click()"
              @preview="(url) => emit('preview', url)"
              @confirm-upload="handleConfirmCoverUpload"
              @cancel-local="clearLocalCover"
              @remove-cover="handleRemoveCover"
            />
            <p v-if="coverError" class="text-xs text-destructive">
              {{ coverError }}
            </p>
          </div>

          <!-- Mô tả -->
          <div class="order-4 md:order-2 md:flex-1 md:min-h-0 flex flex-col space-y-1.5 shrink-0 md:shrink">
            <div class="flex items-center gap-2 text-xs font-semibold text-foreground shrink-0">
              <AlignLeft class="h-3.5 w-3.5 text-muted-foreground" />
              <span>{{ t('tasks.detail.description') }}</span>
            </div>
            <div
              v-if="task.description"
              class="md:flex-1 md:min-h-0 rounded-lg border border-border/40 bg-muted/20 p-2 sm:p-2.5"
            >
              <ScrollArea class="max-h-24 md:h-full md:max-h-52 pr-2">
                <p class="text-xs text-foreground/85 whitespace-pre-wrap leading-relaxed select-text">
                  {{ task.description }}
                </p>
              </ScrollArea>
            </div>
            <p v-else class="text-xs text-muted-foreground/60 italic pl-1">
              {{ t('tasks.detail.noDescription') }}
            </p>
          </div>

          <!-- Thông tin chi tiết (dùng chung cho cả Mobile & Desktop) -->
          <div class="order-3 md:order-3 shrink-0 rounded-lg border border-border/40 bg-muted/20 p-2.5 md:rounded-none md:border-0 md:border-t md:border-border/30 md:bg-transparent md:p-0 md:pt-2 space-y-2 md:space-y-3 text-xs">
            <h4 class="hidden md:block text-xs font-semibold text-foreground">
              {{ t('tasks.detail.title') }}
            </h4>

            <div class="grid grid-cols-2 gap-2 md:grid-cols-1 md:gap-2.5">
              <div class="flex items-center justify-between">
                <span class="text-muted-foreground text-[11px] md:text-xs font-normal">
                  {{ t('tasks.detail.status') }}
                </span>
                <span class="font-medium text-foreground text-xs">
                  {{ currentColumnName }}
                </span>
              </div>

              <div class="flex items-center justify-between">
                <span class="text-muted-foreground text-[11px] md:text-xs font-normal">
                  {{ t('tasks.detail.priority') }}
                </span>
                <span :class="currentPriorityInfo.textClass" class="text-xs font-medium">
                  {{ currentPriorityInfo.label }}
                </span>
              </div>
            </div>

            <div class="flex items-center justify-between pt-1.5 border-t border-border/30 md:border-t-0 md:pt-0">
              <span class="text-muted-foreground text-[11px] md:text-xs font-normal">
                {{ t('tasks.detail.dueDate') }}
              </span>
              <span
                v-if="task.dueAt"
                class="font-medium text-foreground inline-flex items-center gap-1.5 text-xs"
                :class="isOverdue ? 'text-destructive font-semibold' : ''"
              >
                <CalendarIcon class="h-3.5 w-3.5 text-muted-foreground" />
                {{ formattedDueDate }}
                <span v-if="isOverdue" class="text-xs text-destructive ml-0.5">({{ t('tasks.detail.overdue') }})</span>
              </span>
              <span v-else class="text-muted-foreground italic font-normal text-xs">--</span>
            </div>
          </div>

          <!-- Thao tác: Sticky ở đáy -->
          <div class="order-6 md:order-4 pt-3 border-t border-border/40 grid grid-cols-3 gap-2 sticky bottom-0 bg-background/95 backdrop-blur-md z-10 shrink-0">
            <Button
              type="button"
              variant="default"
              class="justify-center gap-1.5 text-xs font-medium h-9 md:h-8.5 rounded-lg px-2 shadow-xs transition-all cursor-pointer"
              @click="emit('edit')"
            >
              <Pencil class="h-3.5 w-3.5 shrink-0" />
              <span class="truncate">{{ t('tasks.detail.edit') }}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              class="justify-center gap-1.5 text-xs font-medium h-9 md:h-8.5 rounded-lg px-2 hover:bg-muted transition-all cursor-pointer border-border/70"
              @click="emit('archive')"
            >
              <Archive class="h-3.5 w-3.5 shrink-0" />
              <span class="truncate">{{ t('tasks.detail.archive') }}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              class="justify-center gap-1.5 text-xs font-medium h-9 md:h-8.5 px-2 rounded-lg text-destructive hover:text-destructive hover:bg-destructive/10 border-destructive/30 hover:border-destructive/50 transition-all cursor-pointer"
              @click="emit('delete')"
            >
              <Trash2 class="h-3.5 w-3.5 shrink-0" />
              <span class="truncate">{{ t('tasks.detail.delete') }}</span>
            </Button>
          </div>
        </div>
      </div>
    </div>

    <input
      ref="fileInputRef"
      type="file"
      accept="image/jpeg,image/png,image/webp,image/gif"
      class="hidden"
      @change="handleCoverSelect"
    />
  </div>
</template>
