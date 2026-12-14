<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  CheckSquare2,
  Plus,
  Trash2,
  Loader2,
  ImageIcon,
  Sparkles,
  X,
  Eye,
} from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { ScrollArea } from '@/components/ui/scroll-area'
import { http } from '@/lib/api/http-client'
import { uploadImage } from '@/lib/api/storage.api'
import { getApiErrorMessage } from '@/lib/api/api-error'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import TaskCoverLightbox from './TaskCoverLightbox.vue'
import {
  useAddChecklistItem,
  useDeleteChecklistItem,
  useUpdateChecklistItem,
} from '../mutations/task.mutations'
import {
  extractImageFromDataTransfer,
  hasDraggedFiles,
  isSupportedRasterImage,
  resolveImageUrl,
} from '../utils/task.utils'
import type { ChecklistItemDto } from '../types/task.types'

const props = defineProps<{
  taskId: string
  items: ChecklistItemDto[]
}>()

const { t } = useI18n()
const { confirm } = useConfirmDialog()

const addMutation = useAddChecklistItem()
const updateMutation = useUpdateChecklistItem()
const deleteMutation = useDeleteChecklistItem()

const newItemText = ref('')
const selectedItemFile = ref<File | null>(null)
const localPreviewUrl = ref<string | null>(null)
const isSubmittingNew = ref(false)
const isSuggestingAi = ref(false)
const aiSuggestions = ref<string[]>([])
const checklistError = ref('')
const fileInputRef = ref<HTMLInputElement | null>(null)
const itemFileInputRefs = ref<Record<string, HTMLInputElement | null>>({})

// Image Lightbox Preview modal
const previewImageUrl = ref<string | null>(null)

const isAdding = computed(() => addMutation.isPending.value || isSubmittingNew.value)

// Sao chép danh sách mục việc con để cập nhật optimistic UI tức thì
const localItems = ref<ChecklistItemDto[]>([])

watch(
  () => props.items,
  (newItems) => {
    localItems.value = (newItems || []).map((i) => ({ ...i }))
  },
  { immediate: true, deep: true },
)

// Sắp xếp các mục theo vị trí (position)
const sortedItems = computed(() => {
  return [...localItems.value].sort((a, b) => a.position - b.position)
})

const totalCount = computed(() => localItems.value.length)
const completedCount = computed(() => localItems.value.filter((i) => i.completed).length)
const percentage = computed(() => {
  if (totalCount.value === 0) return 0
  return Math.round((completedCount.value / totalCount.value) * 100)
})

const isNewItemDragOver = ref(false)
let newItemDragDepth = 0
const dragOverItemId = ref<string | null>(null)
const itemDragDepths = new Map<string, number>()

function stageNewItemFile(file: File) {
  if (!isSupportedRasterImage(file)) {
    checklistError.value = t('tasks.form.invalidImageType')
    return
  }
  checklistError.value = ''
  if (localPreviewUrl.value) {
    URL.revokeObjectURL(localPreviewUrl.value)
  }
  selectedItemFile.value = file
  localPreviewUrl.value = URL.createObjectURL(file)
}

// Khi chọn file ảnh: chỉ tạo preview cục bộ, KHÔNG upload lên máy chủ ngay
function handleFileSelected(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (target) target.value = ''
  if (!file) return
  stageNewItemFile(file)
}

function handleNewItemDragEnter(event: DragEvent) {
  if (isAdding.value || !hasDraggedFiles(event)) return
  event.preventDefault()
  newItemDragDepth += 1
  isNewItemDragOver.value = true
}

function handleNewItemDragOver(event: DragEvent) {
  if (isAdding.value || !hasDraggedFiles(event)) return
  event.preventDefault()
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy'
  }
  isNewItemDragOver.value = true
}

function handleNewItemDragLeave(event: DragEvent) {
  if (!isNewItemDragOver.value) return
  event.preventDefault()
  newItemDragDepth = Math.max(0, newItemDragDepth - 1)
  if (newItemDragDepth === 0) {
    isNewItemDragOver.value = false
  }
}

function handleNewItemDrop(event: DragEvent) {
  event.preventDefault()
  newItemDragDepth = 0
  isNewItemDragOver.value = false
  if (isAdding.value) return
  const { file, hadFiles } = extractImageFromDataTransfer(event.dataTransfer)
  if (file) {
    stageNewItemFile(file)
  } else if (hadFiles) {
    checklistError.value = t('tasks.form.invalidImageType')
  }
}

function handleNewItemPaste(event: ClipboardEvent) {
  if (isAdding.value) return
  const { file } = extractImageFromDataTransfer(event.clipboardData)
  if (file) {
    event.preventDefault()
    stageNewItemFile(file)
  }
}

function handleRemoveSelectedFile() {
  if (localPreviewUrl.value) {
    URL.revokeObjectURL(localPreviewUrl.value)
  }
  selectedItemFile.value = null
  localPreviewUrl.value = null
}

// Khi người dùng bấm "Thêm": lúc này mới upload ảnh lên lưu trữ đám mây và lưu việc con
async function handleAddItem() {
  const text = newItemText.value.trim()
  if (!text || isAdding.value) return

  checklistError.value = ''

  try {
    isSubmittingNew.value = true
    let uploadedImageUrl: string | undefined = undefined

    // Upload ảnh chỉ khi thực sự bấm Thêm — nếu upload thất bại thì dừng để không mất ảnh đính kèm
    if (selectedItemFile.value) {
      try {
        const { url } = await uploadImage(selectedItemFile.value)
        uploadedImageUrl = url
      } catch (uploadErr) {
        checklistError.value = getApiErrorMessage(uploadErr, t('tasks.form.uploadFailed'))
        return
      }
    }

    await addMutation.mutateAsync({
      taskId: props.taskId,
      input: {
        text,
        imageUrl: uploadedImageUrl,
      },
    })

    newItemText.value = ''
    handleRemoveSelectedFile()
  } catch (err) {
    checklistError.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    isSubmittingNew.value = false
  }
}

const acceptingSuggestion = ref<string | null>(null)
const uploadingItemId = ref<string | null>(null)

watch(
  () => props.taskId,
  () => {
    aiSuggestions.value = []
    checklistError.value = ''
    acceptingSuggestion.value = null
    uploadingItemId.value = null
    isNewItemDragOver.value = false
    newItemDragDepth = 0
    dragOverItemId.value = null
    itemDragDepths.clear()
  },
)

// Đối với việc con đã tồn tại: upload file ảnh mới (qua chọn file hoặc kéo-thả)
async function uploadFileForItem(file: File, item: ChecklistItemDto) {
  if (!isSupportedRasterImage(file)) {
    checklistError.value = t('tasks.form.invalidImageType')
    return
  }
  if (uploadingItemId.value) return

  checklistError.value = ''
  uploadingItemId.value = item.id

  try {
    const { url } = await uploadImage(file)
    await updateMutation.mutateAsync({
      itemId: item.id,
      input: { imageUrl: url },
    })
  } catch (err) {
    checklistError.value = getApiErrorMessage(err, t('tasks.form.uploadFailed'))
  } finally {
    uploadingItemId.value = null
  }
}

async function handleItemImageUpload(event: Event, item: ChecklistItemDto) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (target) target.value = ''
  if (!file) return
  await uploadFileForItem(file, item)
}

function handleItemDragEnter(event: DragEvent, itemId: string) {
  if (uploadingItemId.value || !hasDraggedFiles(event)) return
  event.preventDefault()
  const next = (itemDragDepths.get(itemId) ?? 0) + 1
  itemDragDepths.set(itemId, next)
  dragOverItemId.value = itemId
}

function handleItemDragOver(event: DragEvent, itemId: string) {
  if (uploadingItemId.value || !hasDraggedFiles(event)) return
  event.preventDefault()
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy'
  }
  dragOverItemId.value = itemId
}

function handleItemDragLeave(event: DragEvent, itemId: string) {
  const prev = itemDragDepths.get(itemId) ?? 0
  if (prev === 0) return
  event.preventDefault()
  const next = Math.max(0, prev - 1)
  itemDragDepths.set(itemId, next)
  if (next === 0 && dragOverItemId.value === itemId) {
    dragOverItemId.value = null
  }
}

async function handleItemDrop(event: DragEvent, item: ChecklistItemDto) {
  event.preventDefault()
  itemDragDepths.set(item.id, 0)
  if (dragOverItemId.value === item.id) {
    dragOverItemId.value = null
  }
  if (uploadingItemId.value) return
  const { file, hadFiles } = extractImageFromDataTransfer(event.dataTransfer)
  if (file) {
    await uploadFileForItem(file, item)
  } else if (hadFiles) {
    checklistError.value = t('tasks.form.invalidImageType')
  }
}

function handleRemoveItemImage(item: ChecklistItemDto) {
  checklistError.value = ''
  updateMutation.mutate(
    {
      itemId: item.id,
      input: { imageUrl: null },
    },
    {
      onError: (err) => {
        checklistError.value = getApiErrorMessage(err, t('common.error'))
      },
    },
  )
}

function handleToggle(item: ChecklistItemDto, forceValue?: boolean) {
  const target = localItems.value.find((i) => i.id === item.id)
  if (!target) return
  const nextVal = forceValue !== undefined ? forceValue : !target.completed
  if (target.completed === nextVal) return

  // Cập nhật trạng thái ngay lập tức trên UI (optimistic)
  target.completed = nextVal

  updateMutation.mutate(
    {
      itemId: item.id,
      input: { completed: nextVal },
    },
    {
      onError: (err) => {
        // Hoàn tác nếu gọi API thất bại
        target.completed = !nextVal
        checklistError.value = getApiErrorMessage(err, t('common.error'))
      },
    },
  )
}

async function handleDelete(item: ChecklistItemDto) {
  const confirmed = await confirm({
    title: t('tasks.checklist.deleteItem'),
    description: t('tasks.checklist.deleteConfirm', { text: item.text }),
    confirmLabel: t('common.delete'),
    variant: 'destructive',
  })
  if (!confirmed) return

  const itemId = item.id
  const removedIndex = localItems.value.findIndex((i) => i.id === itemId)
  if (removedIndex === -1) return
  const removedItem = localItems.value[removedIndex]
  if (!removedItem) return

  localItems.value = localItems.value.filter((i) => i.id !== itemId)
  deleteMutation.mutate(itemId, {
    onError: (err) => {
      if (!localItems.value.some((i) => i.id === removedItem.id)) {
        const next = [...localItems.value]
        next.splice(Math.min(removedIndex, next.length), 0, removedItem)
        localItems.value = next
      }
      checklistError.value = getApiErrorMessage(err, t('common.error'))
    },
  })
}

async function handleSuggestAiChecklist() {
  if (isSuggestingAi.value) return
  isSuggestingAi.value = true
  checklistError.value = ''
  try {
    const { data } = await http.post<{ suggestions: string[] }>(
      `/ai/tasks/${props.taskId}/suggest-checklist`,
    )
    aiSuggestions.value = data.suggestions || []
  } catch (err) {
    checklistError.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    isSuggestingAi.value = false
  }
}

async function handleAcceptAiSuggestion(text: string) {
  if (acceptingSuggestion.value) return
  acceptingSuggestion.value = text
  checklistError.value = ''
  try {
    await addMutation.mutateAsync({
      taskId: props.taskId,
      input: { text },
    })
    aiSuggestions.value = aiSuggestions.value.filter((s) => s !== text)
  } catch (err) {
    checklistError.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    acceptingSuggestion.value = null
  }
}

onUnmounted(() => {
  if (localPreviewUrl.value) {
    URL.revokeObjectURL(localPreviewUrl.value)
  }
})
</script>

<template>
  <div class="space-y-4 pt-4 border-t border-border/40 select-none flex flex-col md:flex-1 md:min-h-0">
    <!-- Header: Tiêu đề + Tiến độ % -->
    <div class="space-y-2 shrink-0">
      <div class="flex items-center justify-between text-xs">
        <div class="flex items-center gap-2 font-semibold text-sm text-foreground">
          <CheckSquare2 class="h-4 w-4 text-primary" />
          <span>{{ t('tasks.checklist.title') }}</span>
        </div>

        <div class="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="h-6.5 px-2 text-[11px] gap-1 text-primary hover:text-primary"
            :disabled="isSuggestingAi"
            @click="handleSuggestAiChecklist"
          >
            <Loader2 v-if="isSuggestingAi" class="h-3 w-3 animate-spin" />
            <Sparkles v-else class="h-3 w-3" />
            <span>{{ t('tasks.checklist.aiSuggest') }}</span>
          </Button>

          <span
            v-if="totalCount > 0"
            class="text-xs font-semibold"
            :class="percentage === 100 ? 'text-emerald-500' : 'text-muted-foreground'"
          >
            {{ completedCount }}/{{ totalCount }} ({{ percentage }}%)
          </span>
        </div>
      </div>

      <!-- Gợi ý từ AI (Draft suggestions) -->
      <div
        v-if="aiSuggestions.length > 0"
        class="rounded-lg border border-primary/25 bg-primary/5 p-2.5 space-y-1.5"
      >
        <div class="flex items-center justify-between text-[11px] font-semibold text-primary">
          <span class="flex items-center gap-1">
            <Sparkles class="h-3 w-3" />
            {{ t('tasks.checklist.aiDraftTitle') }}
          </span>
          <button
            type="button"
            :aria-label="t('common.cancel')"
            class="text-muted-foreground hover:text-foreground cursor-pointer"
            @click="aiSuggestions = []"
          >
            <X class="h-3 w-3" />
          </button>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="suggestion in aiSuggestions"
            :key="suggestion"
            type="button"
            :disabled="acceptingSuggestion === suggestion"
            class="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background px-2 py-1 text-[11px] text-foreground hover:border-primary hover:text-primary transition-colors cursor-pointer text-left disabled:opacity-50"
            @click="handleAcceptAiSuggestion(suggestion)"
          >
            <Loader2 v-if="acceptingSuggestion === suggestion" class="h-3 w-3 shrink-0 animate-spin" />
            <Plus v-else class="h-3 w-3 shrink-0" />
            <span>{{ suggestion }}</span>
          </button>
        </div>
      </div>

      <!-- Thanh tiến độ (Progress bar) -->
      <div
        v-if="totalCount > 0"
        class="h-2 w-full bg-muted/60 rounded-full overflow-hidden"
      >
        <div
          class="h-full transition-all duration-300 rounded-full"
          :class="percentage === 100 ? 'bg-emerald-500' : 'bg-primary'"
          :style="{ width: `${percentage}%` }"
        />
      </div>
    </div>

    <!-- Danh sách các mục việc con: Trên desktop chiếm flex-1 có thanh cuộn riêng, trên mobile cuộn mượt cùng toàn bộ dialog -->
    <ScrollArea
      v-if="sortedItems.length > 0"
      class="pr-2 md:flex-1 md:min-h-0"
    >
      <div class="space-y-2 py-0.5">
        <div
          v-for="item in sortedItems"
          :key="item.id"
          class="group relative flex items-center justify-between gap-3 p-2 rounded-lg transition-all border"
          :class="
            dragOverItemId === item.id
              ? 'border-primary bg-primary/10 ring-1 ring-primary/40'
              : 'border-border/20 hover:bg-muted/40 hover:border-border/60'
          "
          @dragenter="(e) => handleItemDragEnter(e, item.id)"
          @dragover="(e) => handleItemDragOver(e, item.id)"
          @dragleave="(e) => handleItemDragLeave(e, item.id)"
          @drop="(e) => handleItemDrop(e, item)"
        >
          <div class="flex items-center gap-3 flex-1 min-w-0">
            <Checkbox
              :model-value="item.completed"
              class="size-4.5 cursor-pointer"
              @update:model-value="(val) => handleToggle(item, Boolean(val))"
              @click.stop
            />

            <!-- Ảnh thumbnail của việc con nếu có: bấm để xem ảnh phóng to -->
            <div v-if="item.imageUrl" class="relative group/thumb flex-shrink-0">
              <div
                class="w-12 h-12 rounded-lg overflow-hidden border border-border/60 bg-muted/30 cursor-pointer relative shadow-xs hover:ring-2 hover:ring-primary/60 transition-all"
                :title="t('tasks.checklist.viewImage')"
                @click.stop="previewImageUrl = item.imageUrl"
              >
                <img
                  :src="resolveImageUrl(item.imageUrl)"
                  alt="Subtask attachment"
                  class="w-full h-full object-cover"
                />
                <div class="absolute inset-0 bg-black/30 opacity-0 group-hover/thumb:opacity-100 transition-opacity flex items-center justify-center text-white">
                  <Eye class="h-4 w-4 drop-shadow" />
                </div>
              </div>

              <!-- Nút xóa ảnh việc con -->
              <button
                type="button"
                class="absolute -top-1.5 -right-1.5 bg-destructive text-destructive-foreground rounded-full p-1 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/thumb:opacity-100 focus-visible:opacity-100 transition-opacity shadow-sm cursor-pointer"
                :title="t('tasks.checklist.removeImage')"
                @click.stop="handleRemoveItemImage(item)"
              >
                <X class="h-3 w-3" />
              </button>
            </div>

            <span
              class="text-xs sm:text-sm break-words select-text transition-all leading-relaxed cursor-pointer flex-1"
              :class="item.completed ? 'line-through text-muted-foreground/60' : 'text-foreground'"
              @click="handleToggle(item, !item.completed)"
            >
              {{ item.text }}
            </span>

            <span
              v-if="dragOverItemId === item.id"
              class="inline-flex items-center gap-1 rounded-md bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary shrink-0 pointer-events-none"
            >
              <ImageIcon class="h-3 w-3" />
              <span>{{ t('tasks.checklist.dropImageHere') }}</span>
            </span>
            <Loader2
              v-else-if="uploadingItemId === item.id"
              class="h-3.5 w-3.5 animate-spin text-primary shrink-0"
            />
          </div>

          <!-- Các nút thao tác: Đính kèm ảnh + Xóa -->
          <div class="flex items-center gap-1 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex-shrink-0">
            <!-- Nút đính ảnh nếu chưa có -->
            <button
              v-if="!item.imageUrl"
              type="button"
              class="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
              :title="t('tasks.checklist.attachImageForSubtask')"
              :disabled="uploadingItemId === item.id"
              @click="itemFileInputRefs[item.id]?.click()"
            >
              <ImageIcon class="h-4 w-4" />
            </button>
            <input
              :ref="(el) => { itemFileInputRefs[item.id] = el as HTMLInputElement }"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              class="hidden"
              @change="(e) => handleItemImageUpload(e, item)"
            />

            <!-- Nút xóa mục -->
            <Button
              type="button"
              variant="ghost"
              size="icon"
              class="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg"
              @click="handleDelete(item)"
            >
              <Trash2 class="h-3.5 w-3.5" />
              <span class="sr-only">{{ t('tasks.checklist.deleteItem') }}</span>
            </Button>
          </div>
        </div>
      </div>
    </ScrollArea>

    <!-- Trạng thái trống nếu chưa có item nào -->
    <p
      v-else
      class="text-xs text-muted-foreground/80 italic py-1"
    >
      {{ t('tasks.checklist.empty') }}
    </p>

    <!-- Khối thêm mục việc mới: Hỗ trợ kéo-thả hoặc dán ảnh trực tiếp -->
    <div
      class="pt-3 pb-1 space-y-2 md:mt-auto shrink-0 border-t transition-all rounded-lg"
      :class="
        isNewItemDragOver
          ? 'border-2 border-dashed border-primary bg-primary/5 px-2.5 pb-2.5 ring-2 ring-primary/15'
          : 'border-border/20 bg-background'
      "
      @dragenter="handleNewItemDragEnter"
      @dragover="handleNewItemDragOver"
      @dragleave="handleNewItemDragLeave"
      @drop="handleNewItemDrop"
    >
      <div
        v-if="isNewItemDragOver"
        class="flex items-center justify-center gap-1.5 text-xs font-medium text-primary py-1 pointer-events-none"
      >
        <ImageIcon class="h-3.5 w-3.5" />
        <span>{{ t('tasks.checklist.dropImageHere') }}</span>
      </div>

      <!-- Preview ảnh cục bộ trước khi thêm việc (xem trước trực tiếp không cần mạng) -->
      <div
        v-if="localPreviewUrl"
        class="flex items-center gap-3 p-2 rounded-lg bg-muted/40 border border-border/50 text-xs text-foreground shadow-xs"
      >
        <div
          class="w-10 h-10 rounded-md overflow-hidden border border-border cursor-pointer relative group/preview flex-shrink-0 shadow-xs"
          :title="t('tasks.checklist.viewImage')"
          @click="previewImageUrl = localPreviewUrl"
        >
          <img
            :src="localPreviewUrl"
            alt="Preview ảnh đính kèm"
            class="w-full h-full object-cover"
          />
          <div class="absolute inset-0 bg-black/30 opacity-0 group-hover/preview:opacity-100 transition-opacity flex items-center justify-center text-white">
            <Eye class="h-3.5 w-3.5" />
          </div>
        </div>
        <div class="flex-1 min-w-0">
          <span class="text-xs text-foreground font-medium block truncate">{{ selectedItemFile?.name }}</span>
        </div>
        <button
          type="button"
          class="text-muted-foreground hover:text-destructive p-1.5 rounded-md hover:bg-muted cursor-pointer transition-colors"
          :title="t('tasks.checklist.removeImage')"
          @click="handleRemoveSelectedFile"
        >
          <X class="h-3.5 w-3.5" />
        </button>
      </div>

      <!-- Ô thêm mục việc mới kèm nút tải ảnh -->
      <div class="flex items-center gap-2">
        <Input
          v-model="newItemText"
          :placeholder="t('tasks.checklist.addPlaceholder')"
          class="h-8.5 text-xs sm:text-sm bg-background flex-1 rounded-lg shadow-xs"
          :disabled="isAdding"
          @keydown.enter.prevent="handleAddItem"
          @paste="handleNewItemPaste"
        />

        <!-- Nút chọn ảnh việc con -->
        <button
          type="button"
          class="h-8.5 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-border/60 hover:bg-muted/60 text-muted-foreground hover:text-foreground transition-colors cursor-pointer flex-shrink-0 text-xs font-medium shadow-xs"
          :class="{ 'border-primary text-primary bg-primary/5': Boolean(localPreviewUrl) }"
          :title="`${t('tasks.checklist.attachImage')} (${t('tasks.checklist.dropImageHint')})`"
          :disabled="isAdding"
          @click="fileInputRef?.click()"
        >
          <ImageIcon class="h-3.5 w-3.5" />
          <span class="hidden sm:inline">{{ localPreviewUrl ? t('tasks.checklist.imageSelected') : t('tasks.checklist.image') }}</span>
        </button>
        <input
          ref="fileInputRef"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          class="hidden"
          @change="handleFileSelected"
        />

        <Button
          type="button"
          size="sm"
          class="h-8.5 px-3.5 text-xs sm:text-sm gap-1.5 flex-shrink-0 font-medium rounded-lg shadow-xs"
          :disabled="!newItemText.trim() || isAdding"
          @click="handleAddItem"
        >
          <Loader2 v-if="isAdding" class="h-3.5 w-3.5 animate-spin" />
          <Plus v-else class="h-3.5 w-3.5" />
          <span>{{ t('tasks.checklist.add') }}</span>
        </Button>
      </div>

      <p class="text-[11px] text-muted-foreground/75">
        {{ t('tasks.checklist.dropImageHint') }}
      </p>

      <p v-if="checklistError" class="text-xs text-destructive">
        {{ checklistError }}
      </p>
    </div>

    <TaskCoverLightbox :image-url="previewImageUrl" @close="previewImageUrl = null" />
  </div>
</template>
