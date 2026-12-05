<script setup lang="ts">
import { ref, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { copyToClipboard } from '@/lib/clipboard'
import {
  AlertCircle,
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  CheckSquare2,
  Copy,
  ExternalLink,
  Loader2,
  MoreHorizontal,
  Pencil,
  RotateCw,
  Star,
  Trash2,
} from 'lucide-vue-next'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { BookmarkDto, BookmarkCollectionDto } from '../types/bookmark.types'

const props = defineProps<{
  bookmark: BookmarkDto
  collections?: BookmarkCollectionDto[]
}>()

const emit = defineEmits<{
  edit: [bookmark: BookmarkDto]
  delete: [id: string]
  refresh: [id: string]
  'open-reader': [bookmark: BookmarkDto]
  'toggle-favorite': [bookmark: BookmarkDto]
  'toggle-read': [bookmark: BookmarkDto]
  'create-task': [bookmark: BookmarkDto]
  'add-reminder': [bookmark: BookmarkDto]
  'select-tag': [tag: string]
  'select-collection': [collectionId: string]
}>()

const { t } = useI18n()
const copied = ref(false)

function extractDomain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

let copyTimer: ReturnType<typeof setTimeout> | null = null

onUnmounted(() => {
  if (copyTimer) clearTimeout(copyTimer)
})

function openUrl() {
  window.open(props.bookmark.url, '_blank', 'noopener,noreferrer')
}

async function copyUrl() {
  const ok = await copyToClipboard(props.bookmark.url)
  if (!ok) return
  copied.value = true
  if (copyTimer) clearTimeout(copyTimer)
  copyTimer = setTimeout(() => {
    copied.value = false
  }, 2000)
}

function getCollectionName(id: string | null) {
  if (!id || !props.collections) return null
  return props.collections.find((c) => c.id === id)?.name || null
}
</script>

<template>
  <div
    class="rounded-lg bg-card p-3 border border-border/40 hover:border-border hover:shadow-xs transition-all select-none flex items-center justify-between gap-3 group cursor-pointer"
    @click="openUrl"
  >
    <!-- Trái: Info (Title, Domain, Description) -->
    <div class="flex items-center gap-3 min-w-0 flex-1">
      <div class="min-w-0 flex-1 space-y-0.5">
        <div class="flex items-center gap-2">
          <h4 class="text-xs font-bold truncate text-foreground group-hover:text-primary transition-colors">
            {{ bookmark.title || extractDomain(bookmark.url) }}
          </h4>
          <span class="text-[11px] text-muted-foreground truncate hidden sm:inline">
            • {{ extractDomain(bookmark.url) }}
          </span>
          <Loader2
            v-if="bookmark.previewStatus === 'PENDING'"
            class="h-3 w-3 animate-spin text-muted-foreground shrink-0"
            :title="t('bookmarks.previewPending')"
          />
          <button
            v-else-if="bookmark.previewStatus === 'FAILED'"
            type="button"
            class="inline-flex items-center gap-0.5 text-[10px] text-amber-600 dark:text-amber-400 hover:underline shrink-0 cursor-pointer"
            :title="bookmark.previewError || t('bookmarks.previewFailed')"
            @click.stop="emit('refresh', bookmark.id)"
          >
            <AlertCircle class="h-3 w-3" />
          </button>
        </div>
        <p
          v-if="bookmark.description"
          class="text-[11px] text-muted-foreground truncate max-w-xl"
        >
          {{ bookmark.description }}
        </p>
      </div>
    </div>

    <!-- Giữa / Phải: Collection & Tags -->
    <div class="flex items-center gap-2 shrink-0">
      <!-- Collection badge -->
      <span
        v-if="bookmark.collectionId && getCollectionName(bookmark.collectionId)"
        class="hidden md:inline-block rounded-md px-1.5 py-0.5 text-[10px] font-semibold bg-primary/10 text-primary hover:bg-primary/20 transition-colors truncate max-w-[120px] cursor-pointer"
        @click.stop="emit('select-collection', bookmark.collectionId!)"
      >
        {{ getCollectionName(bookmark.collectionId) }}
      </span>

      <!-- Tags -->
      <div class="hidden lg:flex items-center gap-1">
        <span
          v-for="tag in bookmark.tags.slice(0, 2)"
          :key="tag"
          class="rounded-md px-1.5 py-0.5 text-[10px] font-medium bg-muted hover:bg-muted/80 transition-colors text-muted-foreground truncate max-w-[80px] cursor-pointer"
          @click.stop="emit('select-tag', tag)"
        >
          #{{ tag }}
        </span>
      </div>

      <!-- Quick actions: Favorite, Reader, Open -->
      <button
        type="button"
        class="p-1 rounded hover:bg-muted transition-colors cursor-pointer"
        :class="bookmark.isFavorite ? 'text-amber-400' : 'text-muted-foreground hover:text-amber-400'"
        :title="t('bookmarks.reader.favorite')"
        @click.stop="emit('toggle-favorite', bookmark)"
      >
        <Star class="h-3.5 w-3.5" :class="bookmark.isFavorite ? 'fill-amber-400' : ''" />
      </button>
      <button
        type="button"
        class="p-1 rounded hover:bg-muted text-muted-foreground hover:text-primary cursor-pointer"
        :title="t('bookmarks.reader.open')"
        @click.stop="emit('open-reader', bookmark)"
      >
        <BookOpen class="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        class="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
        :title="t('bookmarks.openInNewTab')"
        @click.stop="openUrl"
      >
        <ExternalLink class="h-3.5 w-3.5" />
      </button>

      <!-- 3-dots Menu -->
      <div @click.stop>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <button
              type="button"
              class="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <MoreHorizontal class="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="w-48 rounded-lg">
            <DropdownMenuItem @click="emit('open-reader', bookmark)" class="cursor-pointer text-xs gap-2">
              <BookOpen class="h-3.5 w-3.5 text-muted-foreground" />
              <span>{{ t('bookmarks.reader.open') }}</span>
            </DropdownMenuItem>
            <DropdownMenuItem @click="emit('toggle-read', bookmark)" class="cursor-pointer text-xs gap-2">
              <CheckCircle2 class="h-3.5 w-3.5 text-muted-foreground" />
              <span>{{ bookmark.isRead ? t('bookmarks.reader.markUnread') : t('bookmarks.reader.markRead') }}</span>
            </DropdownMenuItem>
            <DropdownMenuItem @click="openUrl" class="cursor-pointer text-xs gap-2">
              <ExternalLink class="h-3.5 w-3.5 text-muted-foreground" />
              <span>{{ t('bookmarks.openInNewTab') }}</span>
            </DropdownMenuItem>
            <DropdownMenuItem @click="copyUrl" class="cursor-pointer text-xs gap-2">
              <Check v-if="copied" class="h-3.5 w-3.5 text-emerald-500" />
              <Copy v-else class="h-3.5 w-3.5 text-muted-foreground" />
              <span>{{ copied ? t('bookmarks.copied') : t('bookmarks.copyLink') }}</span>
            </DropdownMenuItem>
            <DropdownMenuItem @click="emit('refresh', bookmark.id)" class="cursor-pointer text-xs gap-2">
              <RotateCw class="h-3.5 w-3.5 text-muted-foreground" />
              <span>{{ t('bookmarks.refreshPreview') }}</span>
            </DropdownMenuItem>
            <DropdownMenuItem @click="emit('create-task', bookmark)" class="cursor-pointer text-xs gap-2">
              <CheckSquare2 class="h-3.5 w-3.5 text-muted-foreground" />
              <span>{{ t('bookmarks.createTaskFromBookmark') }}</span>
            </DropdownMenuItem>
            <DropdownMenuItem @click="emit('add-reminder', bookmark)" class="cursor-pointer text-xs gap-2">
              <Bell class="h-3.5 w-3.5 text-muted-foreground" />
              <span>{{ t('reminders.shortLabel') }}</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem @click="emit('edit', bookmark)" class="cursor-pointer text-xs gap-2">
              <Pencil class="h-3.5 w-3.5 text-muted-foreground" />
              <span>{{ t('common.edit') }}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              @click="emit('delete', bookmark.id)"
              class="cursor-pointer text-xs gap-2 text-destructive focus:text-destructive"
            >
              <Trash2 class="h-3.5 w-3.5" />
              <span>{{ t('common.delete') }}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  </div>
</template>
