<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ExternalLink, X } from 'lucide-vue-next'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { resolveImageUrl } from '../utils/task.utils'

defineProps<{
  imageUrl: string | null
}>()

const emit = defineEmits<{
  close: []
}>()

const { t } = useI18n()
</script>

<template>
  <Dialog :open="Boolean(imageUrl)" @update:open="(val) => { if (!val) emit('close') }">
    <DialogContent
      :show-close-button="false"
      class="!max-w-4xl !w-[94vw] sm:!w-auto !p-0 !bg-transparent !border-0 !shadow-none !rounded-none flex flex-col items-center justify-center gap-3 select-none"
    >
      <DialogTitle class="sr-only">{{ t('tasks.form.coverLabel') }}</DialogTitle>
      <DialogDescription class="sr-only">{{ t('tasks.lightbox.openOriginal') }}</DialogDescription>
      <div class="relative max-w-4xl w-full max-h-[90vh] flex flex-col items-center gap-3">
        <button
          type="button"
          class="absolute -top-11 right-0 p-2 rounded-full bg-white/20 hover:bg-white/30 text-white transition-colors cursor-pointer shadow-md"
          :title="t('tasks.lightbox.close')"
          @click="emit('close')"
        >
          <X class="h-5 w-5" />
        </button>

        <div class="w-full flex items-center justify-center max-h-[85vh] overflow-hidden rounded-lg bg-black/60 border border-white/10 shadow-2xl">
          <img
            :src="imageUrl?.startsWith('blob:') ? imageUrl : resolveImageUrl(imageUrl)"
            alt="Preview"
            class="w-full sm:w-auto max-h-[82vh] object-contain rounded-lg select-none"
          />
        </div>

        <div
          v-if="imageUrl && !imageUrl.startsWith('blob:')"
          class="flex items-center justify-end w-full px-2 text-xs text-white/70"
        >
          <a
            :href="resolveImageUrl(imageUrl)"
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
</template>
