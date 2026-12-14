<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Eye, ImageIcon, Trash2, Upload, Loader2, Check } from 'lucide-vue-next'
import { onClickOutside } from '@vueuse/core'
import { Button } from '@/components/ui/button'
import {
  extractImageFromDataTransfer,
  hasDraggedFiles,
  resolveImageUrl,
} from '../utils/task.utils'

const { t } = useI18n()

const props = defineProps<{
  imageUrl?: string | null
  localCoverUrl?: string | null
  isUploading?: boolean
}>()

const emit = defineEmits<{
  selectFile: []
  dropFile: [file: File]
  invalidFile: []
  preview: [url: string]
  confirmUpload: []
  cancelLocal: []
  removeCover: []
}>()

// Trạng thái bật/tắt overlay trên thiết bị cảm ứng (Mobile)
const showMobileActions = ref(false)
const coverRef = ref<HTMLElement | null>(null)
const isDragOver = ref(false)
let dragDepth = 0

function handleCoverClick() {
  showMobileActions.value = !showMobileActions.value
}

function handleDragEnter(event: DragEvent) {
  if (props.isUploading || !hasDraggedFiles(event)) return
  event.preventDefault()
  dragDepth += 1
  isDragOver.value = true
}

function handleDragOver(event: DragEvent) {
  if (props.isUploading || !hasDraggedFiles(event)) return
  event.preventDefault()
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy'
  }
  isDragOver.value = true
}

function handleDragLeave(event: DragEvent) {
  if (!isDragOver.value) return
  event.preventDefault()
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) {
    isDragOver.value = false
  }
}

function handleDrop(event: DragEvent) {
  event.preventDefault()
  dragDepth = 0
  isDragOver.value = false
  if (props.isUploading) return
  const { file, hadFiles } = extractImageFromDataTransfer(event.dataTransfer)
  if (file) {
    showMobileActions.value = false
    emit('dropFile', file)
  } else if (hadFiles) {
    emit('invalidFile')
  }
}

// Bấm ra ngoài ảnh bìa thì tự động ẩn các nút thao tác trên mobile
onClickOutside(coverRef, () => {
  showMobileActions.value = false
})
</script>

<template>
  <div
    class="space-y-2.5"
    @dragenter="handleDragEnter"
    @dragover="handleDragOver"
    @dragleave="handleDragLeave"
    @drop="handleDrop"
  >
    <!-- Trường hợp 1: Đang chọn ảnh cục bộ mới trong Detail View (chưa lưu) -->
    <div v-if="localCoverUrl" class="space-y-2">
      <div
        class="relative group/cover overflow-hidden rounded-lg border-2 bg-muted/20 cursor-pointer shadow-xs transition-all"
        :class="isDragOver ? 'border-primary ring-2 ring-primary/25' : 'border-primary/40'"
        :title="t('tasks.checklist.viewImage')"
        @click="emit('preview', localCoverUrl)"
      >
        <img
          :src="localCoverUrl"
          :alt="t('tasks.form.coverLabel')"
          class="w-full h-32 sm:h-40 md:h-auto md:aspect-video object-cover"
        />
        <div
          v-if="isDragOver"
          class="absolute inset-0 bg-primary/25 backdrop-blur-[2px] flex flex-col items-center justify-center gap-1.5 text-white pointer-events-none"
        >
          <Upload class="h-5 w-5 drop-shadow" />
          <span class="text-xs font-semibold drop-shadow">{{ t('tasks.form.dropCoverReplace') }}</span>
        </div>
        <div
          v-else
          class="absolute inset-0 bg-black/30 opacity-0 group-hover/cover:opacity-100 transition-opacity flex items-center justify-center text-white"
        >
          <Eye class="h-5 w-5 drop-shadow" />
        </div>
      </div>

      <div class="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          class="flex-1 h-8 rounded-lg text-xs font-medium gap-1.5"
          :disabled="isUploading"
          @click="emit('confirmUpload')"
        >
          <Loader2 v-if="isUploading" class="h-3.5 w-3.5 animate-spin" />
          <Check v-else class="h-3.5 w-3.5" />
          <span>{{ isUploading ? t('common.loading') : (t('tasks.form.uploadCover') || 'Lưu ảnh bìa') }}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          class="h-8 px-3 rounded-lg text-xs"
          :disabled="isUploading"
          @click="emit('cancelLocal')"
        >
          {{ t('common.cancel') }}
        </Button>
      </div>
    </div>

    <!-- Trường hợp 2: Đã có ảnh bìa trên máy chủ -->
    <div v-else-if="imageUrl" class="space-y-2">
      <div
        ref="coverRef"
        class="relative group/cover overflow-hidden rounded-lg border bg-muted/20 cursor-pointer shadow-xs select-none transition-all"
        :class="isDragOver ? 'border-primary ring-2 ring-primary/25' : 'border-border/40'"
        @click="handleCoverClick"
      >
        <img
          :src="resolveImageUrl(imageUrl)"
          :alt="t('tasks.form.coverLabel')"
          class="w-full h-32 sm:h-40 md:h-auto md:aspect-video object-cover transition-transform duration-300 group-hover/cover:scale-102"
        />

        <!-- Overlay kéo thả ảnh để thay ảnh bìa -->
        <div
          v-if="isDragOver"
          class="absolute inset-0 bg-primary/25 backdrop-blur-[2px] border-2 border-dashed border-primary rounded-lg flex flex-col items-center justify-center gap-1.5 text-white pointer-events-none z-10"
        >
          <Upload class="h-5 w-5 drop-shadow" />
          <span class="text-xs font-semibold drop-shadow">{{ t('tasks.form.dropCoverReplace') }}</span>
        </div>

        <!-- Overlay mờ: hiện khi hover trên Desktop HOẶC khi ấn vào ảnh trên Mobile -->
        <div
          v-else
          class="absolute inset-0 bg-black/50 backdrop-blur-[2px] transition-all duration-200 flex items-center justify-center gap-2.5 p-3"
          :class="showMobileActions ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none sm:group-hover/cover:opacity-100 sm:group-hover/cover:pointer-events-auto'"
          @click.self.stop="showMobileActions = false"
        >
          <!-- Nút 1: Xem ảnh phóng to (Mắt) -->
          <button
            type="button"
            class="h-8.5 px-3 rounded-full bg-white/20 hover:bg-white/35 text-white backdrop-blur-md border border-white/30 flex items-center gap-1.5 text-xs font-medium cursor-pointer shadow-md transition-all active:scale-95"
            :title="t('tasks.checklist.viewImage')"
            @click.stop="emit('preview', imageUrl)"
          >
            <Eye class="h-3.5 w-3.5 drop-shadow" />
            <span>{{ t('common.view') || 'Xem' }}</span>
          </button>

          <!-- Nút 2: Thay đổi ảnh -->
          <button
            type="button"
            class="h-8.5 px-3 rounded-full bg-white/20 hover:bg-white/35 text-white backdrop-blur-md border border-white/30 flex items-center gap-1.5 text-xs font-medium cursor-pointer shadow-md transition-all active:scale-95"
            :title="t('tasks.form.changeCover')"
            @click.stop="emit('selectFile')"
          >
            <Upload class="h-3.5 w-3.5 drop-shadow" />
            <span>{{ t('tasks.form.changeCover') }}</span>
          </button>

          <!-- Nút 3: Xóa ảnh ở góc trên bên phải -->
          <button
            type="button"
            class="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 hover:bg-destructive text-white transition-colors cursor-pointer shadow-xs"
            :title="t('tasks.form.removeCover')"
            :aria-label="t('tasks.form.removeCover')"
            @click.stop="emit('removeCover')"
          >
            <Trash2 class="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>

    <!-- Trường hợp 3: Chưa có ảnh bìa -> Khu vực bấm chọn hoặc kéo thả ảnh -->
    <div
      v-else
      class="rounded-lg border border-dashed p-3 text-center transition-all cursor-pointer"
      :class="
        isDragOver
          ? 'border-primary bg-primary/10 ring-2 ring-primary/20'
          : 'border-border/60 hover:bg-muted/30'
      "
      @click="emit('selectFile')"
    >
      <div class="flex items-center justify-center gap-2.5">
        <div
          class="p-1.5 rounded-md shrink-0 transition-colors"
          :class="isDragOver ? 'bg-primary/15 text-primary' : 'bg-muted/60 text-muted-foreground'"
        >
          <Upload v-if="isDragOver" class="h-4 w-4" />
          <ImageIcon v-else class="h-4 w-4" />
        </div>
        <div class="text-left space-y-0.5">
          <p class="text-xs font-medium" :class="isDragOver ? 'text-primary' : 'text-foreground'">
            {{ isDragOver ? t('tasks.form.dropCoverReplace') : t('tasks.form.addCover') }}
          </p>
          <p class="text-[11px] text-muted-foreground">
            {{ t('tasks.form.dropCoverHint') }} · {{ t('tasks.form.supportedFormats') }}
          </p>
        </div>
      </div>
    </div>
  </div>
</template>
