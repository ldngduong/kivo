<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Download, FileText, Loader2, Paperclip, Trash2, Upload } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { getApiErrorMessage } from '@/lib/api/api-error'
import {
  deleteAttachment,
  listAttachments,
  uploadAttachment,
  type AttachmentDto,
} from '@/lib/api/attachments.api'
import { resolveImageUrl } from '../utils/task.utils'

const props = defineProps<{
  taskId?: string
  noteId?: string
}>()

const { t } = useI18n()
const { confirm } = useConfirmDialog()

const attachments = ref<AttachmentDto[]>([])
const isLoading = ref(false)
const isUploading = ref(false)
const deletingId = ref<string | null>(null)
const errorMsg = ref('')
const fileInputRef = ref<HTMLInputElement | null>(null)
let fetchSeq = 0

function currentTargetKey() {
  return `${props.taskId ?? ''}:${props.noteId ?? ''}`
}

async function fetchAttachments() {
  if (!props.taskId && !props.noteId) {
    attachments.value = []
    return
  }
  const seq = ++fetchSeq
  isLoading.value = true
  errorMsg.value = ''
  try {
    const data = await listAttachments({
      taskId: props.taskId,
      noteId: props.noteId,
    })
    if (seq === fetchSeq) {
      attachments.value = data
    }
  } catch (err) {
    if (seq === fetchSeq) {
      errorMsg.value = getApiErrorMessage(err, t('common.error'))
    }
  } finally {
    if (seq === fetchSeq) {
      isLoading.value = false
    }
  }
}

watch(
  () => [props.taskId, props.noteId],
  () => {
    void fetchAttachments()
  },
  { immediate: true },
)

async function handleFileSelect(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || isUploading.value) return
  const targetKey = currentTargetKey()
  isUploading.value = true
  errorMsg.value = ''
  try {
    const created = await uploadAttachment(file, {
      taskId: props.taskId,
      noteId: props.noteId,
    })
    if (currentTargetKey() === targetKey) {
      attachments.value = [created, ...attachments.value]
    }
  } catch (err) {
    if (currentTargetKey() === targetKey) {
      errorMsg.value = getApiErrorMessage(err, t('tasks.form.uploadFailed'))
    }
  } finally {
    isUploading.value = false
  }
}

async function handleDelete(item: AttachmentDto) {
  if (deletingId.value) return
  const confirmed = await confirm({
    title: t('common.delete'),
    description: t('attachments.deleteConfirm', { name: item.filename }),
    confirmLabel: t('common.delete'),
    variant: 'destructive',
  })
  if (!confirmed) return
  deletingId.value = item.id
  errorMsg.value = ''
  try {
    await deleteAttachment(item.id)
    attachments.value = attachments.value.filter((a) => a.id !== item.id)
  } catch (err) {
    errorMsg.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    deletingId.value = null
  }
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
</script>

<template>
  <div class="pt-2 border-t border-border/30 space-y-2">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
        <Paperclip class="h-3 w-3" />
        <span>{{ t('attachments.title') }} ({{ attachments.length }})</span>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        class="h-6 px-2 text-[11px] gap-1"
        :disabled="isUploading"
        @click="fileInputRef?.click()"
      >
        <Loader2 v-if="isUploading" class="h-3 w-3 animate-spin" />
        <Upload v-else class="h-3 w-3" />
        <span>{{ t('attachments.upload') }}</span>
      </Button>
    </div>

    <p v-if="errorMsg" class="text-[11px] text-destructive">{{ errorMsg }}</p>

    <div v-if="isLoading" class="flex items-center gap-1.5 text-[11px] text-muted-foreground">
      <Loader2 class="h-3 w-3 animate-spin" />
      <span>{{ t('common.loading') }}</span>
    </div>

    <div v-else-if="attachments.length > 0" class="space-y-1 max-h-28 overflow-y-auto pr-1">
      <div
        v-for="item in attachments"
        :key="item.id"
        class="flex items-center justify-between gap-2 rounded-md border border-border/40 bg-background/70 px-2 py-1 text-[11px]"
      >
        <div class="flex items-center gap-1.5 min-w-0 flex-1">
          <FileText class="h-3 w-3 shrink-0 text-muted-foreground" />
          <span class="truncate font-medium text-foreground">{{ item.filename }}</span>
          <span class="text-[10px] text-muted-foreground shrink-0">{{ formatSize(item.sizeBytes) }}</span>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <a
            :href="resolveImageUrl(item.downloadUrl)"
            target="_blank"
            rel="noopener noreferrer"
            class="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
            :title="t('attachments.download')"
            :aria-label="t('attachments.download')"
          >
            <Download class="h-3 w-3" />
          </a>
          <button
            type="button"
            class="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive cursor-pointer disabled:opacity-50"
            :title="t('common.delete')"
            :aria-label="t('common.delete')"
            :disabled="deletingId === item.id"
            @click="handleDelete(item)"
          >
            <Loader2 v-if="deletingId === item.id" class="h-3 w-3 animate-spin" />
            <Trash2 v-else class="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>

    <input
      ref="fileInputRef"
      type="file"
      accept=".pdf,.md,.markdown,.txt,.csv,.json,.yaml,.yml,.zip,image/jpeg,image/png,image/webp,image/gif"
      class="hidden"
      @change="handleFileSelect"
    />
  </div>
</template>
