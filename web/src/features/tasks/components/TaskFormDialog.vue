<script setup lang="ts">
import { ref, shallowRef, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { ArrowLeft, Loader2, Upload, X } from 'lucide-vue-next'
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
import { taskSchema } from '../schemas/task.schema'
import { formatColumnName, resolveImageUrl } from '../utils/task.utils'
import { uploadImage } from '@/lib/api/storage.api'
import { getApiErrorMessage } from '@/lib/api/api-error'
import type { BoardColumnDto, TaskDto, TaskPriority } from '../types/task.types'

const props = defineProps<{
  open: boolean
  columns: BoardColumnDto[]
  defaultColumnId?: string
  taskToEdit?: TaskDto | null
  isSubmitting?: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  submit: [values: {
    title: string
    description?: string
    imageUrl?: string | null
    columnId: string
    priority: TaskPriority
    dueAt?: string | null
  }]
  delete: [taskId: string]
  archive: [taskId: string]
  updateImage: [taskId: string, imageUrl: string | null]
}>()

const { t } = useI18n()

const isEditing = ref(false)
const previewCoverUrl = ref<string | null>(null)
const formCoverFile = ref<File | null>(null)
const formLocalCoverUrl = ref<string | null>(null)
const formCoverError = ref('')
const isSubmittingFormCover = ref(false)
const formCoverFileInputRef = ref<HTMLInputElement | null>(null)

const selectedDate = shallowRef<CalendarDate | undefined>(undefined)
const selectedTime = ref('')

const { handleSubmit, defineField, errors, resetForm, setFieldValue } = useForm({
  validationSchema: toTypedSchema(taskSchema),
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

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) {
      previewCoverUrl.value = null
      return
    }
    formCoverError.value = ''
    clearFormCoverLocal()

    if (props.taskToEdit) {
      isEditing.value = false
      if (props.taskToEdit.dueAt) {
        const d = new Date(props.taskToEdit.dueAt)
        selectedDate.value = new CalendarDate(d.getFullYear(), d.getMonth() + 1, d.getDate())
        const hours = d.getHours()
        const minutes = d.getMinutes()
        const hasSpecificTime = !(hours === 23 && minutes === 59) && !(hours === 0 && minutes === 0)
        selectedTime.value = hasSpecificTime
          ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
          : ''
      } else {
        selectedDate.value = undefined
        selectedTime.value = ''
      }
      resetForm({
        values: {
          title: props.taskToEdit.title,
          description: props.taskToEdit.description || '',
          imageUrl: props.taskToEdit.imageUrl || null,
          columnId: props.taskToEdit.columnId,
          priority: props.taskToEdit.priority,
          dueAt: '',
        },
      })
    } else {
      isEditing.value = true
      selectedDate.value = undefined
      selectedTime.value = ''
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
)

watch(
  () => props.taskToEdit?.imageUrl,
  (newImg) => {
    if (newImg !== undefined) {
      setFieldValue('imageUrl', newImg)
    }
  },
)

function handleFormCoverSelect(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  formCoverError.value = ''
  clearFormCoverLocal()
  formCoverFile.value = file
  formLocalCoverUrl.value = URL.createObjectURL(file)
  target.value = ''
}

function handleRemoveFormCover() {
  formCoverError.value = ''
  clearFormCoverLocal()
  setFieldValue('imageUrl', null)
}

function handleDelete() {
  if (!props.taskToEdit) return
  if (confirm(t('tasks.detail.deleteConfirm'))) {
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
  formCoverError.value = ''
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

  emit('submit', {
    title: values.title,
    description: values.description || undefined,
    imageUrl: finalImageUrl,
    columnId: values.columnId,
    priority: values.priority as TaskPriority,
    dueAt: toDueAtIso(selectedDate.value, selectedTime.value),
  })

  clearFormCoverLocal()

  if (props.taskToEdit) {
    isEditing.value = false
  }
})

onUnmounted(() => {
  clearFormCoverLocal()
})
</script>

<template>
  <Dialog :open="open" @update:open="(val) => emit('update:open', val)">
    <DialogContent
      :show-close-button="false"
      class="!max-w-[1020px] !w-[94vw] max-h-[88vh] flex flex-col p-0 gap-0 select-none border-border/60 overflow-hidden rounded-lg shadow-xl"
    >
      <TaskDetailView
        v-if="taskToEdit && !isEditing"
        :task="taskToEdit"
        :columns="columns"
        @edit="isEditing = true"
        @archive="handleArchive"
        @delete="handleDelete"
        @preview="(url) => (previewCoverUrl = url)"
        @update-image="(url) => emit('updateImage', taskToEdit!.id, url)"
      />

      <ScrollArea v-else class="flex-1 min-h-0 max-h-[88vh]">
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

            <div class="space-y-1.5">
              <Label class="text-xs font-medium">{{ t('tasks.form.coverLabel') }}</Label>

              <div
                v-if="formLocalCoverUrl || imageUrl"
                class="flex items-center gap-3 p-2 rounded-lg border border-border/50 bg-muted/20"
              >
                <img
                  :src="formLocalCoverUrl || resolveImageUrl(imageUrl)"
                  alt="Cover Preview"
                  class="w-16 h-12 object-cover rounded-md border border-border/40 shadow-xs"
                />
                <div class="flex-1 min-w-0 text-xs">
                  <span class="text-foreground truncate block font-medium">
                    {{ formCoverFile ? formCoverFile.name : t('tasks.form.coverLabel') }}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  class="text-destructive hover:bg-destructive/10 h-7 px-2 text-xs rounded-md"
                  @click="handleRemoveFormCover"
                >
                  <X class="h-3.5 w-3.5 mr-1" />
                  {{ t('tasks.form.removeCover') }}
                </Button>
              </div>

              <div v-else class="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="h-8.5 text-xs gap-1.5 rounded-lg"
                  @click="formCoverFileInputRef?.click()"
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

            <div
              v-if="!taskToEdit"
              class="pt-1 border-t border-border/30 text-xs text-muted-foreground/70 italic"
            >
              {{ t('tasks.checklist.savePrompt') }}
            </div>

            <DialogFooter class="pt-3 border-t border-border/30 flex items-center justify-end gap-2">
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
