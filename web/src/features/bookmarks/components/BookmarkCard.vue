<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ExternalLink,
  MoreHorizontal,
  Pencil,
  Trash2,
  Copy,
  RotateCw,
  Check,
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

function openUrl() {
  window.open(props.bookmark.url, '_blank', 'noopener,noreferrer')
}

async function copyUrl() {
  try {
    await navigator.clipboard.writeText(props.bookmark.url)
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 2000)
  } catch (err) {
    console.error('Không thể sao chép liên kết:', err)
  }
}

function getCollectionName(id: string | null) {
  if (!id || !props.collections) return null
  return props.collections.find((c) => c.id === id)?.name || null
}
</script>

<template>
  <div
    class="rounded-lg bg-card p-3.5 border border-border/40 hover:border-border hover:shadow-md transition-all select-none flex flex-col justify-between group cursor-pointer"
    @click="openUrl"
  >
    <div class="space-y-2.5">
      <!-- Ảnh bìa xem trước nếu có -->
      <div
        v-if="bookmark.imageUrl"
        class="h-32 w-full rounded-md overflow-hidden bg-muted/40 border border-border/20 shrink-0"
      >
        <img
          :src="bookmark.imageUrl"
          :alt="bookmark.title || 'Bookmark preview'"
          class="h-full w-full object-cover group-hover:scale-102 transition-transform duration-300"
          loading="lazy"
          @error="(e: any) => (e.target.style.display = 'none')"
        />
      </div>

      <!-- Hàng Header: Domain (trái) + Menu 3 chấm (phải) -->
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-semibold text-muted-foreground truncate">
          {{ extractDomain(bookmark.url) }}
        </span>

        <!-- Menu thao tác 3 chấm -->
        <div class="shrink-0" @click.stop>
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <button
                type="button"
                class="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <MoreHorizontal class="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="w-44 rounded-lg">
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

      <!-- Tiêu đề bookmark -->
      <h4 class="text-xs font-bold leading-snug break-words text-foreground group-hover:text-primary transition-colors line-clamp-2">
        {{ bookmark.title || extractDomain(bookmark.url) }}
      </h4>

      <!-- Mô tả tóm tắt nếu có -->
      <p
        v-if="bookmark.description"
        class="text-[11px] text-muted-foreground leading-relaxed line-clamp-2"
      >
        {{ bookmark.description }}
      </p>
    </div>

    <!-- Hàng dưới cùng: Tags & Collection & External Link icon -->
    <div class="mt-3 pt-2.5 border-t border-border/20 flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5 flex-wrap min-w-0">
        <!-- Collection badge -->
        <span
          v-if="bookmark.collectionId && getCollectionName(bookmark.collectionId)"
          class="rounded-md px-1.5 py-0.5 text-[10px] font-semibold bg-primary/10 text-primary hover:bg-primary/20 transition-colors truncate max-w-[120px] cursor-pointer"
          @click.stop="emit('select-collection', bookmark.collectionId!)"
        >
          {{ getCollectionName(bookmark.collectionId) }}
        </span>

        <!-- Tags -->
        <span
          v-for="tag in bookmark.tags.slice(0, 3)"
          :key="tag"
          class="rounded-md px-1.5 py-0.5 text-[10px] font-medium bg-muted hover:bg-muted/80 transition-colors text-muted-foreground truncate max-w-[80px] cursor-pointer"
          @click.stop="emit('select-tag', tag)"
        >
          #{{ tag }}
        </span>
        <span
          v-if="bookmark.tags.length > 3"
          class="text-[10px] text-muted-foreground"
        >
          +{{ bookmark.tags.length - 3 }}
        </span>
      </div>

      <ExternalLink class="h-3.5 w-3.5 text-muted-foreground opacity-40 group-hover:opacity-100 group-hover:text-primary transition-all shrink-0" />
    </div>
  </div>
</template>
