<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import {
  Bookmark,
  CheckSquare,
  FileText,
  Inbox,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-vue-next'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { getApiErrorMessage } from '@/lib/api/api-error'
import { useWorkspaceStore } from '@/stores/workspace.store'
import {
  convertInboxItem,
  createInboxItem,
  deleteInboxItem,
  listInbox,
  type InboxItemDto,
} from '../api/inbox.api'

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
}>()

const { t } = useI18n()
const router = useRouter()
const queryClient = useQueryClient()
const workspaceStore = useWorkspaceStore()

const isMac =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)

const draftText = ref('')
const isSaving = ref(false)
const busyIds = ref<Set<string>>(new Set())
const errorMsg = ref('')

const { data: inboxRes, isLoading } = useQuery({
  queryKey: computed(() => ['inbox', workspaceStore.currentWorkspaceId]),
  queryFn: () => listInbox('unprocessed'),
  enabled: computed(() => Boolean(workspaceStore.currentWorkspaceId)),
})

const items = computed(() => inboxRes.value?.data ?? [])

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      errorMsg.value = ''
      nextTick(() => {
        const el = document.getElementById('kivo-inbox-input')
        el?.focus()
      })
    }
  },
)

function extractSafeHttpUrl(text: string): string | undefined {
  const match = /https?:\/\/[^\s<>()]+/i.exec(text)
  if (!match?.[0]) return undefined
  const trimmed = match[0].replace(/[.,;:!?'"]+$/, '')
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined
    if (parsed.username || parsed.password) return undefined
    return parsed.toString()
  } catch {
    return undefined
  }
}

function hasUrl(item: InboxItemDto): boolean {
  return Boolean(item.url || extractSafeHttpUrl(item.content))
}

function markBusy(id: string, busy: boolean) {
  const next = new Set(busyIds.value)
  if (busy) next.add(id)
  else next.delete(id)
  busyIds.value = next
}

async function handleCapture() {
  const content = draftText.value.trim()
  if (!content || isSaving.value) return
  isSaving.value = true
  errorMsg.value = ''
  try {
    await createInboxItem({ content, url: extractSafeHttpUrl(content) })
    draftText.value = ''
    await queryClient.invalidateQueries({ queryKey: ['inbox'] })
  } catch (err) {
    errorMsg.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    isSaving.value = false
  }
}

async function handleConvert(item: InboxItemDto, target: 'TASK' | 'BOOKMARK' | 'NOTE') {
  if (busyIds.value.has(item.id)) return
  markBusy(item.id, true)
  errorMsg.value = ''
  try {
    const converted = await convertInboxItem(item.id, target)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['inbox'] }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['agenda'] }),
      queryClient.invalidateQueries({ queryKey: ['bookmarks'] }),
      queryClient.invalidateQueries({ queryKey: ['bookmark-collections'] }),
      queryClient.invalidateQueries({ queryKey: ['bookmark-tags'] }),
      queryClient.invalidateQueries({ queryKey: ['notes'] }),
    ])
    if (converted.convertedId) {
      emit('update:open', false)
      if (target === 'TASK') {
        void router.push(`/tasks?taskId=${encodeURIComponent(converted.convertedId)}`)
      } else if (target === 'BOOKMARK') {
        void router.push(`/bookmarks?bookmarkId=${encodeURIComponent(converted.convertedId)}`)
      } else {
        void router.push(`/notes?noteId=${encodeURIComponent(converted.convertedId)}`)
      }
    }
  } catch (err) {
    errorMsg.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    markBusy(item.id, false)
  }
}

async function handleDelete(id: string) {
  if (busyIds.value.has(id)) return
  markBusy(id, true)
  errorMsg.value = ''
  try {
    await deleteInboxItem(id)
    await queryClient.invalidateQueries({ queryKey: ['inbox'] })
  } catch (err) {
    errorMsg.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    markBusy(id, false)
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="(v) => emit('update:open', v)">
    <DialogContent class="sm:max-w-lg max-h-[85dvh] flex flex-col gap-3 rounded-xl">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2 text-base font-bold">
          <Inbox class="h-4 w-4 text-primary" />
          <span>{{ t('inbox.title') }}</span>
          <span v-if="items.length > 0" class="text-xs font-normal text-muted-foreground">({{ items.length }})</span>
        </DialogTitle>
        <DialogDescription class="text-xs">
          {{ t('inbox.subtitle') }}
        </DialogDescription>
      </DialogHeader>

      <div class="space-y-2">
        <Textarea
          id="kivo-inbox-input"
          v-model="draftText"
          rows="2"
          :placeholder="t('inbox.placeholder')"
          class="text-xs sm:text-sm rounded-lg"
          @keydown.ctrl.enter.prevent="handleCapture"
          @keydown.meta.enter.prevent="handleCapture"
        />
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] text-muted-foreground">
            {{ isMac ? '⌘+Enter • ⌥+N' : 'Ctrl+Enter • Alt+N' }}
          </span>
          <Button
            type="button"
            size="sm"
            class="h-8 text-xs gap-1.5"
            :disabled="!draftText.trim() || isSaving"
            @click="handleCapture"
          >
            <Loader2 v-if="isSaving" class="h-3.5 w-3.5 animate-spin" />
            <Plus v-else class="h-3.5 w-3.5" />
            <span>{{ t('inbox.captureButton') }}</span>
          </Button>
        </div>
      </div>

      <p v-if="errorMsg" class="text-xs text-destructive bg-destructive/10 px-3 py-2 rounded-lg">
        {{ errorMsg }}
      </p>

      <div class="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
        <div v-if="isLoading" class="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 class="h-4 w-4 animate-spin text-primary" />
          <span>{{ t('common.loading') }}</span>
        </div>

        <div v-else-if="items.length === 0" class="py-8 text-center text-xs text-muted-foreground">
          {{ t('inbox.empty') }}
        </div>

        <div
          v-for="item in items"
          :key="item.id"
          class="rounded-lg border border-border/50 bg-muted/20 p-3 space-y-2"
        >
          <p class="text-xs text-foreground whitespace-pre-wrap break-words select-text">{{ item.content }}</p>
          <div class="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-border/30">
            <div class="flex items-center gap-1 flex-wrap">
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="h-6.5 px-2 text-[11px] gap-1"
                :disabled="busyIds.has(item.id)"
                @click="handleConvert(item, 'TASK')"
              >
                <CheckSquare class="h-3 w-3" />
                <span>{{ t('inbox.toTask') }}</span>
              </Button>
              <Button
                v-if="hasUrl(item)"
                type="button"
                variant="outline"
                size="sm"
                class="h-6.5 px-2 text-[11px] gap-1"
                :disabled="busyIds.has(item.id)"
                @click="handleConvert(item, 'BOOKMARK')"
              >
                <Bookmark class="h-3 w-3" />
                <span>{{ t('inbox.toBookmark') }}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="h-6.5 px-2 text-[11px] gap-1"
                :disabled="busyIds.has(item.id)"
                @click="handleConvert(item, 'NOTE')"
              >
                <FileText class="h-3 w-3" />
                <span>{{ t('inbox.toNote') }}</span>
              </Button>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              :aria-label="t('common.delete')"
              class="h-6.5 w-6.5 text-muted-foreground hover:text-destructive"
              :disabled="busyIds.has(item.id)"
              @click="handleDelete(item.id)"
            >
              <Loader2 v-if="busyIds.has(item.id)" class="h-3 w-3 animate-spin" />
              <Trash2 v-else class="h-3 w-3" />
            </Button>
          </div>
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>
