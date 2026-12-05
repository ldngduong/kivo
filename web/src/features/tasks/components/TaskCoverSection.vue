<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Eye, ImageIcon, Trash2, Upload, Loader2, Check } from 'lucide-vue-next'
import { onClickOutside } from '@vueuse/core'
import { Button } from '@/components/ui/button'
import { resolveImageUrl } from '../utils/task.utils'

const { t } = useI18n()

defineProps<{
  imageUrl?: string | null
  localCoverUrl?: string | null
  isUploading?: boolean
}>()

const emit = defineEmits<{
  selectFile: []
  preview: [url: string]
  confirmUpload: []
  cancelLocal: []
  removeCover: []
}>()

// Trạng thái bật/tắt overlay trên thiết bị cảm ứng (Mobile)
const showMobileActions = ref(false)
const coverRef = ref<HTMLElement | null>(null)

function handleCoverClick() {
  showMobileActions.value = !showMobileActions.value
}

// Bấm ra ngoài ảnh bìa thì tự động ẩn các nút thao tác trên mobile
onClickOutside(coverRef, () => {
  showMobileActions.value = false
})
</script>

<template>
  <div class="space-y-2.5">
    <!-- Trường hợp 1: Đang chọn ảnh cục bộ mới trong Detail View (chưa lưu) -->
    <div v-if="localCoverUrl" class="space-y-2">
      <div
        class="relative group/cover overflow-hidden rounded-lg border-2 border-primary/40 bg-muted/20 cursor-pointer shadow-xs"
        :title="t('tasks.checklist.viewImage')"
        @click="emit('preview', localCoverUrl)"
      >
        <img
          :src="localCoverUrl"
          :alt="t('tasks.form.coverLabel')"
          class="w-full h-32 sm:h-40 md:h-auto md:aspect-video object-cover"
        />
        <div class="absolute inset-0 bg-black/30 opacity-0 group-hover/cover:opacity-100 transition-opacity flex items-center justify-center text-white">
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
        class="relative group/cover overflow-hidden rounded-lg border border-border/40 bg-muted/20 cursor-pointer shadow-xs select-none"
        @click="handleCoverClick"
      >
        <img
          :src="resolveImageUrl(imageUrl)"
          :alt="t('tasks.form.coverLabel')"
          class="w-full h-32 sm:h-40 md:h-auto md:aspect-video object-cover transition-transform duration-300 group-hover/cover:scale-102"
        />

        <!-- Overlay mờ: hiện khi hover trên Desktop HOẶC khi ấn vào ảnh trên Mobile -->
        <div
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

          <!-- Nút 2: Thay đổi ảnh (Đặt cạnh mắt theo yêu cầu) -->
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

    <!-- Trường hợp 3: Chưa có ảnh bìa -> Nút chọn ảnh cục bộ gọn gàng -->
    <div
      v-else
      class="rounded-lg border border-dashed border-border/60 p-3 text-center hover:bg-muted/30 transition-colors cursor-pointer"
      @click="emit('selectFile')"
    >
      <div class="flex items-center justify-center gap-2.5">
        <div class="p-1.5 rounded-md bg-muted/60 text-muted-foreground shrink-0">
          <ImageIcon class="h-4 w-4" />
        </div>
        <div class="text-left space-y-0.5">
          <p class="text-xs font-medium text-foreground">
            {{ t('tasks.form.addCover') }}
          </p>
          <p class="text-[11px] text-muted-foreground">{{ t('tasks.form.supportedFormats') }}</p>
        </div>
      </div>
    </div>
  </div>
</template>
