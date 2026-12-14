<script setup lang="ts">
import { ref, shallowRef, computed, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { ArrowLeft, Bookmark, Check, Loader2, Tag, Upload, X } from 'lucide-vue-next'
import { CalendarDate } from '@internationalized/date'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import TaskDetailView from './TaskDetailView.vue'
import TaskDueDatePicker from './TaskDueDatePicker.vue'
import TaskCoverLightbox from './TaskCoverLightbox.vue'
import { createTaskSchema } from '../schemas/task.schema'
import {
  extractImageFromDataTransfer,
  formatColumnName,
  hasDraggedFiles,
  isSupportedRasterImage,
  resolveImageUrl,
} from '../utils/task.utils'
import { uploadImage } from '@/lib/api/storage.api'
import { getApiErrorMessage } from '@/lib/api/api-error'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import type { BoardColumnDto, TaskDto, TaskLabelDto, TaskPriority } from '../types/task.types'
import type { BookmarkDto } from '@/features/bookmarks/types/bookmark.types'

const props = defineProps<{
  open: boolean
  columns: BoardColumnDto[]
  labels?: TaskLabelDto[]
  workspaceBookmarks?: BookmarkDto[]
  defaultColumnId?: string
  taskToEdit?: TaskDto | null
  isSubmitting?: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  submit: [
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
  ]
  delete: [taskId: string]
  archive: [taskId: string]
  toggleComplete: [task: TaskDto]
  addReminder: [task: TaskDto]
  updateImage: [taskId: string, imageUrl: string | null]
}>()

const { t } = useI18n()

const isEditing = ref(false)
const previewCoverUrl = ref<string | null>(null)
const formCoverFile = ref<File | null>(null)
const formLocalCoverUrl = ref<string | null>(null)
const formCoverError = ref('')
const formSubmitError = ref('')
const isSubmittingFormCover = ref(false)
const formCoverFileInputRef = ref<HTMLInputElement | null>(null)

const selectedDate = shallowRef<CalendarDate | undefined>(undefined)
const selectedTime = ref('')
const recurrencePreset = ref<string>('none')
const customRecurrenceRule = ref('')
const recurrenceAnchor = ref<'DUE_DATE' | 'COMPLETION_DATE'>('DUE_DATE')
const selectedLabelIds = ref<string[]>([])
const selectedBookmarkIds = ref<string[]>([])
const bookmarkSearch = ref('')

const RECURRENCE_PRESET_VALUES = new Set([
  'FREQ=DAILY',
  'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
  'FREQ=WEEKLY',
  'FREQ=MONTHLY',
])

function toggleLabelId(id: string) {
  if (selectedLabelIds.value.includes(id)) {
    selectedLabelIds.value = selectedLabelIds.value.filter((x) => x !== id)
  } else {
    selectedLabelIds.value = [...selectedLabelIds.value, id]
  }
}

function toggleBookmarkId(id: string) {
  if (selectedBookmarkIds.value.includes(id)) {
    selectedBookmarkIds.value = selectedBookmarkIds.value.filter((x) => x !== id)
  } else {
    selectedBookmarkIds.value = [...selectedBookmarkIds.value, id]
  }
}

const taskValidationSchema = computed(() => toTypedSchema(createTaskSchema(t)))

const { handleSubmit, defineField, errors, resetForm, setFieldValue } = useForm({
  validationSchema: taskValidationSchema,
  initialValues: {
    title: '',
    description: '',
    imageUrl: '' as string | null,
    columnId: props.defaultColumnId || props.columns[0]?.id || '',
    priority: 'MEDIUM' as TaskPriority,
    dueAt: '',
  },
})

const [title, titleAttrs] = defineField('title')
const [description, descriptionAttrs] = defineField('description')
const [imageUrl] = defineField('imageUrl')
const [columnId] = defineField('columnId')
const [priority] = defineField('priority')

function clearFormCoverLocal() {
  if (formLocalCoverUrl.value) {
    URL.revokeObjectURL(formLocalCoverUrl.value)
  }
  formCoverFile.value = null
  formLocalCoverUrl.value = null
}

function syncFormFromTask(task: TaskDto) {
  selectedLabelIds.value = (task.labels || []).map((l) => l.id)
  selectedBookmarkIds.value = [...(task.bookmarkIds || [])]
  bookmarkSearch.value = ''
  if (!task.recurrenceRule) {
    recurrencePreset.value = 'none'
    customRecurrenceRule.value = ''
  } else if (RECURRENCE_PRESET_VALUES.has(task.recurrenceRule)) {
    recurrencePreset.value = task.recurrenceRule
    customRecurrenceRule.value = ''
  } else {
    recurrencePreset.value = 'custom'
    customRecurrenceRule.value = task.recurrenceRule
  }
  recurrenceAnchor.value =
    task.recurrenceAnchor === 'COMPLETION_DATE' ? 'COMPLETION_DATE' : 'DUE_DATE'
  if (task.dueAt) {
    const d = new Date(task.dueAt)
    selectedDate.value = new CalendarDate(d.getFullYear(), d.getMonth() + 1, d.getDate())
    const hours = d.getHours()
    const minutes = d.getMinutes()
    const hasSpecificTime = !(hours === 23 && minutes === 59)
    selectedTime.value = hasSpecificTime
      ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
      : ''
  } else {
    selectedDate.value = undefined
    selectedTime.value = ''
  }
  resetForm({
    values: {
      title: task.title,
      description: task.description || '',
      imageUrl: task.imageUrl || null,
      columnId: task.columnId,
      priority: task.priority,
      dueAt: '',
    },
  })
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) {
      previewCoverUrl.value = null
      return
    }
    formCoverError.value = ''
    formSubmitError.value = ''
    clearFormCoverLocal()

    if (props.taskToEdit) {
      isEditing.value = false
      syncFormFromTask(props.taskToEdit)
    } else {
      isEditing.value = true
      selectedDate.value = undefined
      selectedTime.value = ''
      recurrencePreset.value = 'none'
      customRecurrenceRule.value = ''
      recurrenceAnchor.value = 'DUE_DATE'
      selectedLabelIds.value = []
      selectedBookmarkIds.value = []
      bookmarkSearch.value = ''
      resetForm({
        values: {
          title: '',
          description: '',
          imageUrl: null,
          columnId: props.defaultColumnId || props.columns[0]?.id || '',
          priority: 'MEDIUM',
          dueAt: '',
        },
      })
    }
  },
  { immediate: true },
)

const { confirm } = useConfirmDialog()

watch(isEditing, (editing) => {
  if (editing && props.taskToEdit) {
    formCoverError.value = ''
    formSubmitError.value = ''
    clearFormCoverLocal()
    syncFormFromTask(props.taskToEdit)
  }
})

watch(
  () => props.taskToEdit?.imageUrl,
  (newImg) => {
    if (newImg !== undefined) {
      setFieldValue('imageUrl', newImg)
    }
  },
)

const isFormCoverDragOver = ref(false)
let formCoverDragDepth = 0

function applyFormCoverFile(file: File) {
  if (!isSupportedRasterImage(file)) {
    formCoverError.value = t('tasks.form.invalidImageType')
    return
  }
  formCoverError.value = ''
  clearFormCoverLocal()
  formCoverFile.value = file
  formLocalCoverUrl.value = URL.createObjectURL(file)
}

function handleFormCoverSelect(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (!file) return
  applyFormCoverFile(file)
}

function handleFormCoverDragEnter(event: DragEvent) {
  if (!hasDraggedFiles(event)) return
  event.preventDefault()
  formCoverDragDepth += 1
  isFormCoverDragOver.value = true
}

function handleFormCoverDragOver(event: DragEvent) {
  if (!hasDraggedFiles(event)) return
  event.preventDefault()
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy'
  }
  isFormCoverDragOver.value = true
}

function handleFormCoverDragLeave(event: DragEvent) {
  if (!isFormCoverDragOver.value) return
  event.preventDefault()
  formCoverDragDepth = Math.max(0, formCoverDragDepth - 1)
  if (formCoverDragDepth === 0) {
    isFormCoverDragOver.value = false
  }
}

function handleFormCoverDrop(event: DragEvent) {
  event.preventDefault()
  formCoverDragDepth = 0
  isFormCoverDragOver.value = false
  const { file, hadFiles } = extractImageFromDataTransfer(event.dataTransfer)
  if (file) {
    applyFormCoverFile(file)
  } else if (hadFiles) {
    formCoverError.value = t('tasks.form.invalidImageType')
  }
}

function handleRemoveFormCover() {
  formCoverError.value = ''
  clearFormCoverLocal()
  setFieldValue('imageUrl', null)
}

async function handleDelete() {
  if (!props.taskToEdit) return
  const confirmed = await confirm({
    title: t('common.delete'),
    description: t('tasks.detail.deleteConfirm'),
    confirmLabel: t('common.delete'),
    variant: 'destructive',
  })
  if (confirmed) {
    emit('delete', props.taskToEdit.id)
    emit('update:open', false)
  }
}

function handleArchive() {
  if (!props.taskToEdit) return
  emit('archive', props.taskToEdit.id)
  emit('update:open', false)
}

function toDueAtIso(date: CalendarDate | undefined, time: string): string | null {
  if (!date) return null
  let hours = 23
  let minutes = 59
  let seconds = 59
  if (time) {
    const parts = time.split(':').map(Number)
    if (parts.length >= 2 && !isNaN(parts[0]!) && !isNaN(parts[1]!)) {
      hours = parts[0]!
      minutes = parts[1]!
      seconds = 0
    }
  }
  return new Date(date.year, date.month - 1, date.day, hours, minutes, seconds).toISOString()
}

const onSubmit = handleSubmit(async (values) => {
  if (props.isSubmitting || isSubmittingFormCover.value) return
  formCoverError.value = ''
  formSubmitError.value = ''
  let finalImageUrl: string | null = values.imageUrl || null

  if (formCoverFile.value) {
    try {
      isSubmittingFormCover.value = true
      const { url } = await uploadImage(formCoverFile.value)
      finalImageUrl = url
    } catch (err) {
      // Dừng submit để không làm mất ảnh cũ hoặc lưu sai khi upload thất bại
      formCoverError.value = getApiErrorMessage(err, t('tasks.form.uploadFailed'))
      return
    } finally {
      isSubmittingFormCover.value = false
    }
  }

  const resolvedRecurrence =
    recurrencePreset.value === 'none'
      ? null
      : recurrencePreset.value === 'custom'
        ? customRecurrenceRule.value.trim() || null
        : recurrencePreset.value

  emit(
    'submit',
    {
      title: values.title,
      description: props.taskToEdit
        ? (values.description ? values.description : null)
        : (values.description || undefined),
      imageUrl: finalImageUrl,
      columnId: values.columnId,
      priority: values.priority as TaskPriority,
      dueAt: toDueAtIso(selectedDate.value, selectedTime.value),
      recurrenceRule: resolvedRecurrence,
      recurrenceAnchor: resolvedRecurrence ? recurrenceAnchor.value : null,
      labelIds: selectedLabelIds.value,
      bookmarkIds: selectedBookmarkIds.value,
    },
    {
      onSuccess: () => {
        clearFormCoverLocal()
        if (props.taskToEdit) {
          isEditing.value = false
        }
      },
      onError: (err) => {
        formSubmitError.value = getApiErrorMessage(err, t('common.error'))
      },
    },
  )
})

onUnmounted(() => {
  clearFormCoverLocal()
})
</script>

<template>
  <Dialog :open="open" @update:open="(val) => emit('update:open', val)">
    <DialogContent
      :show-close-button="true"
      class="!max-w-[1020px] !w-[94vw] max-h-[88dvh] flex flex-col p-0 gap-0 select-none border-border/60 overflow-hidden rounded-lg shadow-xl"
    >
      <TaskDetailView
        v-if="taskToEdit && !isEditing"
        :task="taskToEdit"
        :columns="columns"
        :workspace-bookmarks="workspaceBookmarks"
        @edit="isEditing = true"
        @archive="handleArchive"
        @delete="handleDelete"
        @toggle-complete="emit('toggleComplete', taskToEdit)"
        @add-reminder="emit('addReminder', taskToEdit)"
        @preview="(url) => (previewCoverUrl = url)"
        @update-image="(url) => taskToEdit && emit('updateImage', taskToEdit.id, url)"
      />

      <ScrollArea v-else class="flex-1 min-h-0 max-h-[88dvh]">
        <div class="p-5 sm:p-6 space-y-4">
          <DialogHeader class="pr-8">
            <div v-if="taskToEdit" class="pb-1">
              <button
                type="button"
                class="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                @click="isEditing = false"
              >
                <ArrowLeft class="h-4 w-4" />
                <span>{{ t('tasks.detail.back') }}</span>
              </button>
            </div>

            <DialogTitle class="text-lg sm:text-xl font-bold">
              {{ taskToEdit ? t('tasks.form.editTitle') : t('tasks.form.createTitle') }}
            </DialogTitle>
            <DialogDescription class="text-xs">
              {{ taskToEdit ? t('tasks.form.editDesc') : t('tasks.form.createDesc') }}
            </DialogDescription>
          </DialogHeader>

          <form @submit.prevent="onSubmit" class="space-y-4 py-1">
            <div class="space-y-1.5">
              <Label for="task-title" class="text-xs font-medium">{{ t('tasks.form.titleLabel') }}</Label>
              <Input
                id="task-title"
                :placeholder="t('tasks.form.titlePlaceholder')"
                v-model="title"
                v-bind="titleAttrs"
                class="rounded-lg h-9"
                :class="{ 'border-destructive focus-visible:ring-destructive': errors.title }"
              />
              <p v-if="errors.title" class="text-xs text-destructive">{{ errors.title }}</p>
            </div>

            <div
              class="space-y-1.5"
              @dragenter="handleFormCoverDragEnter"
              @dragover="handleFormCoverDragOver"
              @dragleave="handleFormCoverDragLeave"
              @drop="handleFormCoverDrop"
            >
              <Label class="text-xs font-medium">{{ t('tasks.form.coverLabel') }}</Label>

              <div
                v-if="formLocalCoverUrl || imageUrl"
                class="flex items-center gap-3 p-2 rounded-lg border transition-all"
                :class="
                  isFormCoverDragOver
                    ? 'border-primary bg-primary/10 ring-2 ring-primary/20'
                    : 'border-border/50 bg-muted/20'
                "
              >
                <img
                  :src="formLocalCoverUrl || resolveImageUrl(imageUrl)"
                  alt="Cover Preview"
                  class="w-16 h-12 object-cover rounded-md border border-border/40 shadow-xs shrink-0"
                />
                <div class="flex-1 min-w-0 text-xs space-y-0.5">
                  <span class="text-foreground truncate block font-medium">
                    {{ formCoverFile ? formCoverFile.name : t('tasks.form.coverLabel') }}
                  </span>
                  <span class="text-[11px] text-muted-foreground block truncate">
                    {{ isFormCoverDragOver ? t('tasks.form.dropCoverReplace') : t('tasks.form.dropCoverHint') }}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  class="h-7 px-2 text-xs rounded-md shrink-0"
                  @click="formCoverFileInputRef?.click()"
                >
                  <Upload class="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  class="text-destructive hover:bg-destructive/10 h-7 px-2 text-xs rounded-md shrink-0"
                  @click="handleRemoveFormCover"
                >
                  <X class="h-3.5 w-3.5 mr-1" />
                  {{ t('tasks.form.removeCover') }}
                </Button>
              </div>

              <div
                v-else
                class="rounded-lg border border-dashed p-3 flex items-center justify-between gap-3 transition-all cursor-pointer"
                :class="
                  isFormCoverDragOver
                    ? 'border-primary bg-primary/10 ring-2 ring-primary/20'
                    : 'border-border/60 hover:bg-muted/30'
                "
                @click="formCoverFileInputRef?.click()"
              >
                <div class="flex items-center gap-2.5 min-w-0">
                  <div
                    class="p-1.5 rounded-md shrink-0 transition-colors"
                    :class="isFormCoverDragOver ? 'bg-primary/15 text-primary' : 'bg-muted/60 text-muted-foreground'"
                  >
                    <Upload class="h-4 w-4" />
                  </div>
                  <div class="min-w-0">
                    <p
                      class="text-xs font-medium truncate"
                      :class="isFormCoverDragOver ? 'text-primary' : 'text-foreground'"
                    >
                      {{ isFormCoverDragOver ? t('tasks.form.dropCoverReplace') : t('tasks.form.dropCoverHint') }}
                    </p>
                    <p class="text-[11px] text-muted-foreground">
                      {{ t('tasks.form.supportedFormats') }}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="h-8 text-xs gap-1.5 rounded-lg shrink-0"
                  @click.stop="formCoverFileInputRef?.click()"
                >
                  <Upload class="h-3.5 w-3.5" />
                  <span>{{ t('tasks.form.uploadCover') }}</span>
                </Button>
              </div>

              <p v-if="formCoverError" class="text-xs text-destructive">{{ formCoverError }}</p>

              <input
                ref="formCoverFileInputRef"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                class="hidden"
                @change="handleFormCoverSelect"
              />
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="space-y-1.5 min-w-0">
                <Label class="text-xs font-medium">{{ t('tasks.form.statusLabel') }}</Label>
                <Select v-model="columnId">
                  <SelectTrigger class="w-full h-9 rounded-lg">
                    <SelectValue :placeholder="t('tasks.form.statusPlaceholder')" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem v-for="col in columns" :key="col.id" :value="col.id">
                      {{ formatColumnName(col.name, t) }}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <p v-if="errors.columnId" class="text-xs text-destructive">{{ errors.columnId }}</p>
              </div>

              <div class="space-y-1.5 min-w-0">
                <Label class="text-xs font-medium">{{ t('tasks.form.priorityLabel') }}</Label>
                <Select v-model="priority">
                  <SelectTrigger class="w-full h-9 rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LOW">{{ t('tasks.priority.low') }}</SelectItem>
                    <SelectItem value="MEDIUM">{{ t('tasks.priority.medium') }}</SelectItem>
                    <SelectItem value="HIGH">{{ t('tasks.priority.high') }}</SelectItem>
                    <SelectItem value="URGENT">{{ t('tasks.priority.urgent') }}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div class="space-y-1.5">
              <Label class="text-xs font-medium">{{ t('tasks.form.dueLabel') }}</Label>
              <TaskDueDatePicker v-model:date="selectedDate" v-model:time="selectedTime" />
              <p class="text-[11px] text-muted-foreground/70">
                {{ t('tasks.form.dateHelp') }}
              </p>
            </div>

            <!-- Lặp lại định kỳ (Recurrence) -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div class="space-y-1.5 min-w-0">
                <Label class="text-xs font-medium">{{ t('tasks.form.recurrenceLabel') }}</Label>
                <Select v-model="recurrencePreset">
                  <SelectTrigger class="w-full h-9 rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{{ t('reminders.recurrence.none') }}</SelectItem>
                    <SelectItem value="FREQ=DAILY">{{ t('reminders.recurrence.daily') }}</SelectItem>
                    <SelectItem value="FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR">{{ t('reminders.recurrence.weekdays') }}</SelectItem>
                    <SelectItem value="FREQ=WEEKLY">{{ t('reminders.recurrence.weekly') }}</SelectItem>
                    <SelectItem value="FREQ=MONTHLY">{{ t('reminders.recurrence.monthly') }}</SelectItem>
                    <SelectItem value="custom">{{ t('reminders.recurrence.custom') }}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div v-if="recurrencePreset !== 'none'" class="space-y-1.5 min-w-0">
                <Label class="text-xs font-medium">{{ t('tasks.form.recurrenceAnchorLabel') }}</Label>
                <Select v-model="recurrenceAnchor">
                  <SelectTrigger class="w-full h-9 rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DUE_DATE">{{ t('tasks.form.anchorDueDate') }}</SelectItem>
                    <SelectItem value="COMPLETION_DATE">{{ t('tasks.form.anchorCompletionDate') }}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Input
              v-if="recurrencePreset === 'custom'"
              v-model="customRecurrenceRule"
              placeholder="FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH"
              class="h-8.5 text-xs font-mono rounded-lg"
            />

            <div class="space-y-1.5">
              <Label for="task-desc" class="text-xs font-medium">{{ t('tasks.form.descLabel') }}</Label>
              <Textarea
                id="task-desc"
                :placeholder="t('tasks.form.descPlaceholder')"
                rows="3"
                v-model="description"
                v-bind="descriptionAttrs"
                class="rounded-lg text-xs sm:text-sm"
              />
            </div>

            <!-- Chọn Labels -->
            <div v-if="labels && labels.length > 0" class="space-y-1.5">
              <Label class="text-xs font-medium flex items-center gap-1.5">
                <Tag class="h-3.5 w-3.5 text-muted-foreground" />
                <span>{{ t('tasks.labels.listTitle') }}</span>
              </Label>
              <div class="flex items-center gap-1.5 flex-wrap">
                <button
                  v-for="label in labels"
                  :key="label.id"
                  type="button"
                  class="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium border transition-colors cursor-pointer"
                  :class="
                    selectedLabelIds.includes(label.id)
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border/50 bg-muted/30 text-muted-foreground hover:text-foreground'
                  "
                  @click="toggleLabelId(label.id)"
                >
                  <span class="h-2 w-2 rounded-full shrink-0" :style="{ backgroundColor: label.color }" />
                  <span>{{ label.name }}</span>
                  <Check v-if="selectedLabelIds.includes(label.id)" class="h-3 w-3 text-primary" />
                </button>
              </div>
            </div>

            <!-- Liên kết Bookmarks -->
            <div v-if="workspaceBookmarks && workspaceBookmarks.length > 0" class="space-y-1.5">
              <Label class="text-xs font-medium flex items-center gap-1.5">
                <Bookmark class="h-3.5 w-3.5 text-muted-foreground" />
                <span>{{ t('tasks.linkedBookmarks') }} ({{ selectedBookmarkIds.length }})</span>
              </Label>
              <Input
                v-model="bookmarkSearch"
                :placeholder="t('bookmarks.searchPlaceholder')"
                class="h-8 text-xs rounded-lg"
              />
              <div class="max-h-28 overflow-y-auto rounded-lg border border-border/50 divide-y divide-border/30">
                <button
                  v-for="bm in workspaceBookmarks.filter((b) => {
                    const q = bookmarkSearch.trim().toLowerCase()
                    if (!q) return true
                    return (
                      (b.title || '').toLowerCase().includes(q) ||
                      b.url.toLowerCase().includes(q)
                    )
                  }).slice(0, 30)"
                  :key="bm.id"
                  type="button"
                  class="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs hover:bg-muted/40 transition-colors cursor-pointer"
                  @click="toggleBookmarkId(bm.id)"
                >
                  <span class="truncate">{{ bm.title || bm.url }}</span>
                  <Check
                    v-if="selectedBookmarkIds.includes(bm.id)"
                    class="h-3.5 w-3.5 text-primary shrink-0"
                  />
                </button>
              </div>
            </div>

            <div
              v-if="!taskToEdit"
              class="pt-1 border-t border-border/30 text-xs text-muted-foreground/70 italic"
            >
              {{ t('tasks.checklist.savePrompt') }}
            </div>

            <p v-if="formSubmitError" class="text-xs text-destructive">
              {{ formSubmitError }}
            </p>

            <DialogFooter class="pt-3 border-t border-border/30 flex-row items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                class="h-8.5 rounded-lg text-xs"
                @click="taskToEdit ? (isEditing = false) : emit('update:open', false)"
              >
                {{ t('common.cancel') }}
              </Button>
              <Button
                type="submit"
                class="h-8.5 rounded-lg text-xs font-medium"
                :disabled="isSubmitting || isSubmittingFormCover"
              >
                <Loader2 v-if="isSubmitting || isSubmittingFormCover" class="h-3.5 w-3.5 animate-spin mr-1.5" />
                <span>{{ taskToEdit ? t('common.save') : t('common.create') }}</span>
              </Button>
            </DialogFooter>
          </form>
        </div>
      </ScrollArea>
    </DialogContent>
  </Dialog>

  <TaskCoverLightbox :image-url="previewCoverUrl" @close="previewCoverUrl = null" />
</template>
