<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'

const props = defineProps<{
  page: number
  totalPages: number
  total: number
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:page': [page: number]
}>()

const { t } = useI18n()

function goTo(target: number) {
  if (props.disabled) return
  if (target < 1 || target > props.totalPages || target === props.page) return
  emit('update:page', target)
}
</script>

<template>
  <div
    v-if="totalPages > 1"
    class="flex items-center justify-between gap-2 pt-2 text-xs text-muted-foreground select-none shrink-0"
  >
    <span>
      {{ t('common.pageOf', { page, totalPages, total }) }}
    </span>
    <div class="flex items-center gap-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        class="h-7 px-2 text-xs gap-1"
        :disabled="disabled || page <= 1"
        @click="goTo(page - 1)"
      >
        <ChevronLeft class="h-3.5 w-3.5" />
        <span>{{ t('common.previous') }}</span>
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        class="h-7 px-2 text-xs gap-1"
        :disabled="disabled || page >= totalPages"
        @click="goTo(page + 1)"
      >
        <span>{{ t('common.next') }}</span>
        <ChevronRight class="h-3.5 w-3.5" />
      </Button>
    </div>
  </div>
</template>
