<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  CheckSquare2,
  Plus,
  Trash2,
  Loader2,
  ImageIcon,
  X,
  ExternalLink,
  Eye,
} from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { ScrollArea } from '@/components/ui/scroll-area'
import { uploadImage } from '@/lib/api/storage.api'
import {
  useAddChecklistItem,
  useDeleteChecklistItem,
  useUpdateChecklistItem,
} from '../mutations/task.mutations'
import { resolveImageUrl } from '../utils/task.utils'
import type { ChecklistItemDto } from '../types/task.types'

const props = defineProps<{
  taskId: string
  items: ChecklistItemDto[]
}>()

const { t } = useI18n()

const addMutation = useAddChecklistItem()
const updateMutation = useUpdateChecklistItem()
const deleteMutation = useDeleteChecklistItem()

const newItemText = ref('')
const selectedItemFile = ref<File | null>(null)
const localPreviewUrl = ref<string | null>(null)
const isSubmittingNew = ref(false)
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

// Khi chọn file ảnh: chỉ tạo preview cục bộ, KHÔNG upload lên máy chủ ngay
function handleFileSelected(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  if (localPreviewUrl.value) {
    URL.revokeObjectURL(localPreviewUrl.value)
  }
  selectedItemFile.value = file
  localPreviewUrl.value = URL.createObjectURL(file)
  if (target) target.value = ''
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

  try {
    isSubmittingNew.value = true
    let uploadedImageUrl: string | undefined = undefined

    // Upload ảnh chỉ khi thực sự bấm Thêm
    if (selectedItemFile.value) {
      try {
        const { url } = await uploadImage(selectedItemFile.value)
        uploadedImageUrl = url
      } catch (uploadErr) {
        console.error('Lỗi khi tải ảnh việc con:', uploadErr)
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
    console.error('Lỗi khi thêm checklist item:', err)
  } finally {
    isSubmittingNew.value = false
  }
}

// Đối với việc con đã tồn tại: khi chọn ảnh mới cho mục này
async function handleItemImageUpload(event: Event, item: ChecklistItemDto) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  try {
    const { url } = await uploadImage(file)
    updateMutation.mutate({
      itemId: item.id,
      input: { imageUrl: url },
    })
  } catch (err) {
    console.error('Lỗi khi cập nhật ảnh cho mục việc con:', err)
  } finally {
    if (target) target.value = ''
  }
}

function handleRemoveItemImage(item: ChecklistItemDto) {
  updateMutation.mutate({
    itemId: item.id,
    input: { imageUrl: null },
  })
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
      onError: () => {
        // Hoàn tác nếu gọi API thất bại
        target.completed = !nextVal
      },
    },
  )
}

function handleDelete(itemId: string) {
  const prevItems = [...localItems.value]
  localItems.value = localItems.value.filter((i) => i.id !== itemId)
  deleteMutation.mutate(itemId, {
    onError: () => {
      localItems.value = prevItems
    },
  })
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

        <span
          v-if="totalCount > 0"
          class="text-xs font-semibold"
          :class="percentage === 100 ? 'text-emerald-500' : 'text-muted-foreground'"
        >
          {{ completedCount }}/{{ totalCount }} ({{ percentage }}%)
        </span>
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
          class="group flex items-center justify-between gap-3 p-2 rounded-lg hover:bg-muted/40 transition-colors border border-border/20 hover:border-border/60"
        >
          <div class="flex items-center gap-3 flex-1 min-w-0">
            <Checkbox
              :checked="item.completed"
              :model-value="item.completed"
              class="size-4.5 cursor-pointer"
              @update:checked="(val) => handleToggle(item, Boolean(val))"
              @update:model-value="(val) => handleToggle(item, Boolean(val))"
              @click.stop="handleToggle(item, !item.completed)"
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
                class="absolute -top-1.5 -right-1.5 bg-destructive text-destructive-foreground rounded-full p-1 opacity-0 group-hover/thumb:opacity-100 transition-opacity shadow-sm cursor-pointer"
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
          </div>

          <!-- Các nút thao tác hover: Đính kèm ảnh + Xóa -->
          <div class="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
            <!-- Nút đính ảnh nếu chưa có -->
            <button
              v-if="!item.imageUrl"
              type="button"
              class="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
              :title="t('tasks.checklist.attachImageForSubtask')"
              @click="itemFileInputRefs[item.id]?.click()"
            >
              <ImageIcon class="h-4 w-4" />
            </button>
            <input
              :ref="(el) => { itemFileInputRefs[item.id] = el as HTMLInputElement }"
              type="file"
              accept="image/*"
              class="hidden"
              @change="(e) => handleItemImageUpload(e, item)"
            />

            <!-- Nút xóa mục -->
            <Button
              type="button"
              variant="ghost"
              size="icon"
              class="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg"
              @click="handleDelete(item.id)"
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

    <!-- Khối thêm mục việc mới: Luôn hiển thị rõ ràng ngay bên dưới danh sách subtasks -->
    <div class="pt-3 pb-1 space-y-2 md:mt-auto shrink-0 border-t border-border/20 bg-background">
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
        />

        <!-- Nút chọn ảnh việc con -->
        <button
          type="button"
          class="h-8.5 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-border/60 hover:bg-muted/60 text-muted-foreground hover:text-foreground transition-colors cursor-pointer flex-shrink-0 text-xs font-medium shadow-xs"
          :class="{ 'border-primary text-primary bg-primary/5': Boolean(localPreviewUrl) }"
          :title="t('tasks.checklist.attachImage')"
          :disabled="isAdding"
          @click="fileInputRef?.click()"
        >
          <ImageIcon class="h-3.5 w-3.5" />
          <span class="hidden sm:inline">{{ localPreviewUrl ? t('tasks.checklist.imageSelected') : t('tasks.checklist.image') }}</span>
        </button>
        <input
          ref="fileInputRef"
          type="file"
          accept="image/*"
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
    </div>

    <!-- Lightbox Modal Phóng to xem ảnh (Dùng Dialog chuẩn để click ngoài & Esc tự đóng độc lập) -->
    <Dialog :open="Boolean(previewImageUrl)" @update:open="(val) => { if (!val) previewImageUrl = null }">
      <DialogContent
        :show-close-button="false"
        class="!max-w-4xl !w-[94vw] sm:!w-auto !p-0 !bg-transparent !border-0 !shadow-none !rounded-none flex flex-col items-center justify-center gap-3 select-none"
      >
        <div class="relative max-w-4xl w-full max-h-[90vh] flex flex-col items-center gap-3">
          <button
            type="button"
            class="absolute -top-11 right-0 p-2 rounded-full bg-white/20 hover:bg-white/30 text-white transition-colors cursor-pointer shadow-md"
            :title="t('tasks.lightbox.close')"
            @click="previewImageUrl = null"
          >
            <X class="h-5 w-5" />
          </button>

          <div class="w-full flex items-center justify-center max-h-[85vh] overflow-hidden rounded-lg bg-black/60 border border-white/10 shadow-2xl">
            <img
              :src="previewImageUrl?.startsWith('blob:') ? previewImageUrl : resolveImageUrl(previewImageUrl)"
              alt="Preview"
              class="w-full sm:w-auto max-h-[82vh] object-contain rounded-lg select-none"
            />
          </div>

          <div
            v-if="previewImageUrl && !previewImageUrl.startsWith('blob:')"
            class="flex items-center justify-end w-full px-2 text-xs text-white/70"
          >
            <a
              :href="resolveImageUrl(previewImageUrl)"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1 hover:text-white underline cursor-pointer"
            >
              <ExternalLink class="h-3.5 w-3.5" />
              {{ t('tasks.lightbox.openOriginal') }}
            </a>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  </div>
</template>
