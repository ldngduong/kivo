<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { useConfirmDialogState } from '@/composables/useConfirmDialog'

const { t } = useI18n()
const { state, onConfirm, onCancel, onOpenChange } = useConfirmDialogState()

const resolvedTitle = computed(() => {
  if (state.title) return state.title
  if (state.mode === 'alert') return t('common.noticeTitle')
  return state.variant === 'destructive'
    ? t('common.confirmDeleteTitle')
    : t('common.confirmActionTitle')
})

const resolvedConfirmLabel = computed(() => {
  if (state.confirmLabel) return state.confirmLabel
  if (state.mode === 'alert') return t('common.ok')
  return state.variant === 'destructive' ? t('common.delete') : t('common.confirm')
})

const resolvedCancelLabel = computed(() => state.cancelLabel || t('common.cancel'))
</script>

<template>
  <AlertDialog :open="state.open" @update:open="onOpenChange">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ resolvedTitle }}</AlertDialogTitle>
        <AlertDialogDescription class="whitespace-pre-line">
          {{ state.description }}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel
          v-if="state.mode === 'confirm'"
          class="cursor-pointer"
          @click="onCancel"
        >
          {{ resolvedCancelLabel }}
        </AlertDialogCancel>
        <Button
          type="button"
          :variant="state.mode === 'confirm' ? state.variant : 'default'"
          class="cursor-pointer"
          @click="onConfirm"
        >
          {{ resolvedConfirmLabel }}
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
