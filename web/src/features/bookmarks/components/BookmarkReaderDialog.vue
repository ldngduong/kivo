<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  BookOpen,
  CheckCircle2,
  Circle,
  ExternalLink,
  Loader2,
  RefreshCw,
  Sparkles,
  Star,
} from 'lucide-vue-next'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { renderMarkdown } from '@/lib/markdown'
import { getApiErrorMessage } from '@/lib/api/api-error'
import { http } from '@/lib/api/http-client'
import { captureBookmarkSnapshot, getBookmarkReader } from '../api/bookmarks.api'
import type { BookmarkDto, BookmarkReaderDto } from '../types/bookmark.types'

const props = defineProps<{
  open: boolean
  bookmark: BookmarkDto | null
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  toggleRead: [bookmark: BookmarkDto]
  toggleFavorite: [bookmark: BookmarkDto]
  snapshotUpdated: [bookmarkId: string]
}>()

const { t } = useI18n()

const isLoading = ref(false)
const isCapturing = ref(false)
const isSummarizing = ref(false)
const errorMessage = ref('')
const reader = ref<BookmarkReaderDto | null>(null)
const fallbackSummary = ref('')
const suggestedTags = ref<string[]>([])
let loadSeq = 0

const renderedHtml = computed(() => renderMarkdown(reader.value?.markdownContent))
const effectiveSummary = computed(() => reader.value?.aiSummary || fallbackSummary.value)

async function loadReader() {
  if (!props.bookmark) return
  const seq = ++loadSeq
  const targetId = props.bookmark.id
  isLoading.value = true
  errorMessage.value = ''
  fallbackSummary.value = ''
  suggestedTags.value = []
  try {
    const data = await getBookmarkReader(targetId)
    if (seq === loadSeq && props.bookmark?.id === targetId) {
      reader.value = data
    }
  } catch (err) {
    if (seq === loadSeq && props.bookmark?.id === targetId) {
      errorMessage.value = getApiErrorMessage(err, t('common.error'))
    }
  } finally {
    if (seq === loadSeq) {
      isLoading.value = false
    }
  }
}

watch(
  () => [props.open, props.bookmark?.id] as const,
  ([isOpen]) => {
    if (isOpen && props.bookmark) {
      void loadReader()
    } else {
      loadSeq += 1
      reader.value = null
      fallbackSummary.value = ''
      errorMessage.value = ''
      suggestedTags.value = []
    }
  },
)

async function handleCaptureSnapshot() {
  if (!props.bookmark || isCapturing.value) return
  const targetId = props.bookmark.id
  isCapturing.value = true
  errorMessage.value = ''
  try {
    const data = await captureBookmarkSnapshot(targetId)
    if (props.bookmark?.id === targetId) {
      reader.value = data
    }
    emit('snapshotUpdated', targetId)
  } catch (err) {
    if (props.bookmark?.id === targetId) {
      errorMessage.value = getApiErrorMessage(err, t('common.error'))
    }
  } finally {
    isCapturing.value = false
  }
}

async function handleAiSummarize() {
  if (!props.bookmark || isSummarizing.value) return
  const targetId = props.bookmark.id
  isSummarizing.value = true
  errorMessage.value = ''
  try {
    const { data } = await http.post<{ summary: string; suggestedTags: string[] }>(
      `/ai/bookmarks/${targetId}/summarize`,
      undefined,
      { timeout: 60_000 },
    )
    if (props.bookmark?.id === targetId) {
      if (reader.value) {
        reader.value = { ...reader.value, aiSummary: data.summary }
      } else {
        fallbackSummary.value = data.summary
      }
      suggestedTags.value = data.suggestedTags || []
    }
    emit('snapshotUpdated', targetId)
  } catch (err) {
    if (props.bookmark?.id === targetId) {
      errorMessage.value = getApiErrorMessage(err, t('common.error'))
    }
  } finally {
    isSummarizing.value = false
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="(v) => emit('update:open', v)">
    <DialogContent
      class="!max-w-3xl !w-[94vw] max-h-[88dvh] flex flex-col p-0 gap-0 overflow-hidden rounded-xl"
    >
      <DialogHeader class="px-5 py-4 border-b border-border/40 pr-12 shrink-0">
        <DialogTitle class="text-base sm:text-lg font-bold leading-snug break-words">
          {{ bookmark?.title || bookmark?.url }}
        </DialogTitle>
        <DialogDescription class="text-xs flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
          <a
            v-if="bookmark"
            :href="bookmark.url"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-1 text-primary hover:underline truncate max-w-full sm:max-w-md"
          >
            <ExternalLink class="h-3 w-3 shrink-0" />
            <span class="truncate">{{ bookmark.url }}</span>
          </a>
          <span v-if="reader?.readingMinutes" class="text-muted-foreground">
            • {{ reader.readingMinutes }} {{ t('bookmarks.reader.minRead') }} ({{ reader.wordCount }} {{ t('bookmarks.reader.words') }})
          </span>
        </DialogDescription>
      </DialogHeader>

      <!-- Action toolbar -->
      <div
        v-if="bookmark"
        class="px-5 py-2.5 border-b border-border/30 bg-muted/20 flex flex-wrap items-center justify-between gap-2 shrink-0"
      >
        <div class="flex items-center gap-1.5 flex-wrap">
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="h-7.5 text-xs gap-1.5"
            @click="emit('toggleFavorite', bookmark)"
          >
            <Star
              class="h-3.5 w-3.5"
              :class="bookmark.isFavorite ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground'"
            />
            <span>{{ bookmark.isFavorite ? t('bookmarks.reader.favorited') : t('bookmarks.reader.favorite') }}</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            class="h-7.5 text-xs gap-1.5"
            @click="emit('toggleRead', bookmark)"
          >
            <CheckCircle2 v-if="bookmark.isRead" class="h-3.5 w-3.5 text-emerald-500" />
            <Circle v-else class="h-3.5 w-3.5 text-muted-foreground" />
            <span>{{ bookmark.isRead ? t('bookmarks.reader.read') : t('bookmarks.reader.markRead') }}</span>
          </Button>
        </div>

        <div class="flex items-center gap-1.5 flex-wrap">
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="h-7.5 text-xs gap-1.5"
            :disabled="isSummarizing"
            @click="handleAiSummarize"
          >
            <Loader2 v-if="isSummarizing" class="h-3.5 w-3.5 animate-spin" />
            <Sparkles v-else class="h-3.5 w-3.5 text-primary" />
            <span>{{ t('bookmarks.reader.aiSummarize') }}</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            class="h-7.5 text-xs gap-1.5"
            :disabled="isCapturing"
            @click="handleCaptureSnapshot"
          >
            <Loader2 v-if="isCapturing" class="h-3.5 w-3.5 animate-spin" />
            <RefreshCw v-else class="h-3.5 w-3.5" />
            <span>{{ reader?.markdownContent ? t('bookmarks.reader.refreshSnapshot') : t('bookmarks.reader.captureSnapshot') }}</span>
          </Button>
        </div>
      </div>

      <!-- Content body -->
      <div class="flex-1 min-h-0 overflow-y-auto px-5 sm:px-7 py-5 space-y-4">
        <div
          v-if="errorMessage"
          class="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs"
        >
          {{ errorMessage }}
        </div>

        <!-- AI Summary Banner -->
        <div
          v-if="effectiveSummary"
          class="rounded-lg border border-primary/25 bg-primary/5 p-3.5 space-y-2"
        >
          <div class="flex items-center gap-1.5 text-xs font-semibold text-primary">
            <Sparkles class="h-3.5 w-3.5" />
            <span>{{ t('bookmarks.reader.aiSummaryTitle') }}</span>
          </div>
          <div class="text-xs text-foreground/90 whitespace-pre-line leading-relaxed select-text">
            {{ effectiveSummary }}
          </div>
          <div v-if="suggestedTags.length > 0" class="flex items-center gap-1.5 flex-wrap pt-1">
            <span
              v-for="tag in suggestedTags"
              :key="tag"
              class="rounded px-1.5 py-0.5 text-[10px] font-medium bg-background border border-border/60 text-muted-foreground"
            >
              #{{ tag }}
            </span>
          </div>
        </div>

        <div v-if="isLoading" class="py-12 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 class="h-4 w-4 animate-spin text-primary" />
          <span>{{ t('common.loading') }}</span>
        </div>

        <article
          v-else-if="renderedHtml"
          class="kivo-prose text-sm text-foreground/90 leading-relaxed select-text space-y-3"
          v-html="renderedHtml"
        />

        <div
          v-else
          class="py-12 text-center flex flex-col items-center justify-center gap-3 text-muted-foreground"
        >
          <BookOpen class="h-8 w-8 opacity-40" />
          <p class="text-sm font-medium text-foreground">{{ t('bookmarks.reader.noSnapshotTitle') }}</p>
          <p class="text-xs max-w-sm">{{ t('bookmarks.reader.noSnapshotDesc') }}</p>
          <Button
            type="button"
            size="sm"
            class="h-8 text-xs gap-1.5"
            :disabled="isCapturing"
            @click="handleCaptureSnapshot"
          >
            <Loader2 v-if="isCapturing" class="h-3.5 w-3.5 animate-spin" />
            <RefreshCw v-else class="h-3.5 w-3.5" />
            <span>{{ t('bookmarks.reader.captureSnapshot') }}</span>
          </Button>
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.kivo-prose :deep(h1) {
  font-size: 1.35rem;
  font-weight: 700;
  margin-top: 1.25rem;
  margin-bottom: 0.5rem;
}
.kivo-prose :deep(h2) {
  font-size: 1.15rem;
  font-weight: 700;
  margin-top: 1rem;
  margin-bottom: 0.4rem;
}
.kivo-prose :deep(h3) {
  font-size: 1rem;
  font-weight: 600;
  margin-top: 0.85rem;
  margin-bottom: 0.3rem;
}
.kivo-prose :deep(p) {
  margin-bottom: 0.75rem;
}
.kivo-prose :deep(ul) {
  padding-left: 1.25rem;
  margin-bottom: 0.75rem;
  list-style: disc;
}
.kivo-prose :deep(ol) {
  padding-left: 1.25rem;
  margin-bottom: 0.75rem;
  list-style: decimal;
}
.kivo-prose :deep(blockquote) {
  border-left: 3px solid var(--border);
  padding-left: 0.85rem;
  color: var(--muted-foreground);
  margin: 0.75rem 0;
}
.kivo-prose :deep(pre) {
  background: color-mix(in oklab, var(--muted) 70%, transparent);
  padding: 0.75rem;
  border-radius: 0.5rem;
  overflow-x: auto;
  font-size: 0.8rem;
  margin: 0.75rem 0;
}
.kivo-prose :deep(img) {
  max-width: 100%;
  height: auto;
  border-radius: 0.5rem;
  margin: 0.75rem 0;
}
.kivo-prose :deep(table) {
  display: block;
  overflow-x: auto;
  width: 100%;
  border-collapse: collapse;
  margin: 0.75rem 0;
}
.kivo-prose :deep(a) {
  color: var(--primary);
  text-decoration: underline;
}
</style>
