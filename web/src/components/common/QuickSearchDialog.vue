<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { refDebounced } from '@vueuse/core'
import {
  Search,
  X,
  Loader2,
  KanbanSquare,
  Bookmark as BookmarkIcon,
  Settings as SettingsIcon,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  SearchX,
  ArrowRight,
} from 'lucide-vue-next'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import {
  searchAll,
  type TaskSearchResult,
  type BookmarkSearchResult,
} from '@/features/search/api/search.api'
import { useUiStore } from '@/stores/ui.store'

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
}>()

const router = useRouter()
const uiStore = useUiStore()
const { t, locale } = useI18n()

// Đảm bảo locale của Quick Search luôn đồng bộ với uiStore
watch(
  () => uiStore.currentLocale,
  (newLocale) => {
    locale.value = newLocale
  },
  { immediate: true },
)

const searchQuery = ref('')
const debouncedQuery = refDebounced(searchQuery, 250)
const isSearching = ref(false)
const inputRef = ref<HTMLInputElement | null>(null)
const listContainerRef = ref<HTMLDivElement | null>(null)

const tasks = ref<TaskSearchResult[]>([])
const bookmarks = ref<BookmarkSearchResult[]>([])

const activeIndex = ref(0)

interface NavigationItem {
  type: 'navigation'
  id: string
  title: string
  route: string
  icon: any
}

interface SelectableItem {
  type: 'task' | 'bookmark' | 'navigation'
  id: string
  data: any
  action: () => void
}

const staticNavItems: NavigationItem[] = [
  {
    type: 'navigation',
    id: 'nav-tasks',
    title: 'nav.tasks',
    route: '/tasks',
    icon: KanbanSquare,
  },
  {
    type: 'navigation',
    id: 'nav-bookmarks',
    title: 'nav.bookmarks',
    route: '/bookmarks',
    icon: BookmarkIcon,
  },
  {
    type: 'navigation',
    id: 'nav-settings',
    title: 'nav.settings',
    route: '/settings',
    icon: SettingsIcon,
  },
]

const matchedNavItems = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  if (!query) {
    return staticNavItems
  }
  return staticNavItems.filter((item) => {
    const label = t(item.title).toLowerCase()
    return (
      label.includes(query) ||
      item.route.toLowerCase().includes(query) ||
      (query.includes('task') && item.id.includes('tasks')) ||
      (query.includes('cong viec') && item.id.includes('tasks')) ||
      (query.includes('công việc') && item.id.includes('tasks')) ||
      (query.includes('bookmark') && item.id.includes('bookmarks')) ||
      (query.includes('dau trang') && item.id.includes('bookmarks')) ||
      (query.includes('dấu trang') && item.id.includes('bookmarks')) ||
      (query.includes('setting') && item.id.includes('settings')) ||
      (query.includes('cai dat') && item.id.includes('settings')) ||
      (query.includes('cài đặt') && item.id.includes('settings'))
    )
  })
})

const flatItems = computed<SelectableItem[]>(() => {
  const list: SelectableItem[] = []

  // Khi có từ khóa tìm kiếm: ưu tiên Tasks -> Bookmarks -> Navigation
  if (searchQuery.value.trim().length > 0) {
    for (const task of tasks.value) {
      list.push({
        type: 'task',
        id: `task-${task.id}`,
        data: task,
        action: () => {
          closeDialog()
          router.push(`/tasks?taskId=${encodeURIComponent(task.id)}`)
        },
      })
    }

    for (const bookmark of bookmarks.value) {
      list.push({
        type: 'bookmark',
        id: `bookmark-${bookmark.id}`,
        data: bookmark,
        action: () => {
          closeDialog()
          router.push(`/bookmarks?bookmarkId=${encodeURIComponent(bookmark.id)}`)
        },
      })
    }

    for (const nav of matchedNavItems.value) {
      list.push({
        type: 'navigation',
        id: nav.id,
        data: nav,
        action: () => {
          closeDialog()
          router.push(nav.route)
        },
      })
    }
  } else {
    // Khi rỗng: hiển thị danh sách điều hướng nhanh
    for (const nav of matchedNavItems.value) {
      list.push({
        type: 'navigation',
        id: nav.id,
        data: nav,
        action: () => {
          closeDialog()
          router.push(nav.route)
        },
      })
    }
  }

  return list
})

watch(flatItems, () => {
  if (activeIndex.value >= flatItems.value.length) {
    activeIndex.value = Math.max(0, flatItems.value.length - 1)
  }
})

// Trigger search when query changes
watch(debouncedQuery, async (query) => {
  const term = query.trim()
  if (!term) {
    tasks.value = []
    bookmarks.value = []
    isSearching.value = false
    return
  }

  isSearching.value = true
  try {
    const res = await searchAll({ q: term, type: 'all', limit: 15 })
    tasks.value = res.tasks || []
    bookmarks.value = res.bookmarks || []
    activeIndex.value = 0
  } catch (err) {
    console.error('Lỗi tìm kiếm nhanh:', err)
    tasks.value = []
    bookmarks.value = []
  } finally {
    isSearching.value = false
  }
})

// Khi mở dialog: reset search & focus
watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      searchQuery.value = ''
      tasks.value = []
      bookmarks.value = []
      activeIndex.value = 0
      nextTick(() => {
        setTimeout(() => {
          inputRef.value?.focus()
        }, 50)
      })
    }
  },
)

function closeDialog() {
  emit('update:open', false)
}

function handleKeyDown(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (flatItems.value.length > 0) {
      activeIndex.value = (activeIndex.value + 1) % flatItems.value.length
      scrollToActive()
    }
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (flatItems.value.length > 0) {
      activeIndex.value =
        (activeIndex.value - 1 + flatItems.value.length) % flatItems.value.length
      scrollToActive()
    }
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const current = flatItems.value[activeIndex.value]
    if (current) {
      current.action()
    }
  } else if (e.key === 'Escape') {
    e.preventDefault()
    closeDialog()
  }
}

function scrollToActive() {
  nextTick(() => {
    const activeEl = listContainerRef.value?.querySelector('[data-active="true"]')
    if (activeEl instanceof HTMLElement) {
      activeEl.scrollIntoView({ block: 'nearest' })
    }
  })
}

function formatDate(isoDate: string | null): string {
  if (!isoDate) return ''
  try {
    const d = new Date(isoDate)
    return d.toLocaleDateString(uiStore.currentLocale === 'vi' ? 'vi-VN' : 'en-US', {
      month: 'short',
      day: 'numeric',
    })
  } catch {
    return ''
  }
}

function openExternalUrl(e: MouseEvent, url: string) {
  e.stopPropagation()
  window.open(url, '_blank', 'noopener,noreferrer')
}
</script>

<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent
      class="p-0 max-w-2xl overflow-hidden gap-0 border-border/80 bg-background/95 backdrop-blur-md shadow-2xl rounded-2xl"
      :show-close-button="false"
    >
      <DialogHeader class="sr-only">
        <DialogTitle>{{ t('quickSearch.placeholder') }}</DialogTitle>
        <DialogDescription>{{ t('quickSearch.tip') }}</DialogDescription>
      </DialogHeader>

      <!-- Thanh tìm kiếm Header -->
      <div class="flex items-center px-4 h-13 border-b border-border/60 gap-3">
        <Search class="h-4 w-4 text-muted-foreground shrink-0" />
        <input
          ref="inputRef"
          v-model="searchQuery"
          type="text"
          class="flex-1 bg-transparent border-0 outline-none text-sm text-foreground placeholder:text-muted-foreground/70 font-sans"
          :placeholder="t('quickSearch.placeholder')"
          @keydown="handleKeyDown"
        />

        <div class="flex items-center gap-1.5 shrink-0">
          <Loader2 v-if="isSearching" class="h-4 w-4 animate-spin text-muted-foreground" />
          <button
            v-else-if="searchQuery"
            type="button"
            class="h-6 w-6 rounded-md hover:bg-muted/80 flex items-center justify-center text-muted-foreground transition-colors cursor-pointer"
            @click="searchQuery = ''"
          >
            <X class="h-3.5 w-3.5" />
          </button>
          <kbd
            class="pointer-events-none hidden sm:inline-flex h-5 select-none items-center rounded border border-border/60 bg-muted/50 px-1.5 text-[10px] font-sans font-medium text-muted-foreground"
          >
            ESC
          </kbd>
        </div>
      </div>

      <!-- Danh sách kết quả -->
      <div
        ref="listContainerRef"
        class="max-h-[380px] overflow-y-auto p-2 scroll-py-2 divide-y divide-border/20"
      >
        <!-- Khi đang tìm kiếm lần đầu và chưa có kết quả nào -->
        <div
          v-if="isSearching && tasks.length === 0 && bookmarks.length === 0"
          class="py-12 text-center text-sm text-muted-foreground flex flex-col items-center justify-center gap-2"
        >
          <Loader2 class="h-5 w-5 animate-spin text-primary" />
          <span>{{ t('quickSearch.searching') }}</span>
        </div>

        <!-- Trạng thái không có kết quả -->
        <div
          v-else-if="
            searchQuery.trim().length > 0 &&
            !isSearching &&
            tasks.length === 0 &&
            bookmarks.length === 0 &&
            matchedNavItems.length === 0
          "
          class="py-12 text-center flex flex-col items-center justify-center px-4"
        >
          <div class="h-10 w-10 rounded-full bg-muted/60 flex items-center justify-center text-muted-foreground mb-3">
            <SearchX class="h-5 w-5" />
          </div>
          <p class="text-sm font-medium text-foreground">
            {{ t('quickSearch.noResults', { query: searchQuery }) }}
          </p>
          <p class="text-xs text-muted-foreground mt-1 max-w-sm">
            {{ t('quickSearch.noResultsTip') }}
          </p>
        </div>

        <template v-else>
          <!-- Nhóm: Công việc (Tasks) -->
          <div v-if="tasks.length > 0" class="py-2 first:pt-1">
            <div class="px-2 py-1 text-xs font-semibold text-muted-foreground flex items-center justify-between">
              <span>{{ t('quickSearch.tasksGroup') }}</span>
              <span class="text-[10px] font-normal text-muted-foreground/70">{{ tasks.length }}</span>
            </div>
            <div class="space-y-0.5 mt-1">
              <div
                v-for="task in tasks"
                :key="task.id"
                :data-active="flatItems[activeIndex]?.id === `task-${task.id}`"
                class="group flex items-start gap-3 px-3 py-2 rounded-lg cursor-pointer transition-colors text-sm select-none"
                :class="
                  flatItems[activeIndex]?.id === `task-${task.id}`
                    ? 'bg-accent text-accent-foreground shadow-xs'
                    : 'hover:bg-muted/60 text-foreground'
                "
                @click="
                  closeDialog();
                  router.push(`/tasks?taskId=${encodeURIComponent(task.id)}`);
                "
                @mouseenter="
                  activeIndex = flatItems.findIndex((it) => it.id === `task-${task.id}`)
                "
              >
                <div class="mt-0.5 shrink-0">
                  <CheckCircle2
                    v-if="task.isCompleted"
                    class="h-4 w-4 text-emerald-500"
                  />
                  <Circle
                    v-else
                    class="h-4 w-4 text-muted-foreground/70"
                  />
                </div>
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-2">
                    <span
                      class="font-medium truncate text-sm"
                      :class="{ 'line-through text-muted-foreground': task.isCompleted }"
                    >
                      {{ task.title }}
                    </span>
                    <span
                      v-if="task.dueAt"
                      class="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-sm bg-muted text-muted-foreground shrink-0"
                    >
                      <Clock class="h-2.5 w-2.5" />
                      {{ formatDate(task.dueAt) }}
                    </span>
                  </div>
                  <p
                    v-if="task.snippet"
                    class="text-xs text-muted-foreground truncate mt-0.5"
                  >
                    {{ task.snippet }}
                  </p>
                </div>
                <ArrowRight class="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground shrink-0 self-center" />
              </div>
            </div>
          </div>

          <!-- Nhóm: Dấu trang (Bookmarks) -->
          <div v-if="bookmarks.length > 0" class="py-2 first:pt-1">
            <div class="px-2 py-1 text-xs font-semibold text-muted-foreground flex items-center justify-between">
              <span>{{ t('quickSearch.bookmarksGroup') }}</span>
              <span class="text-[10px] font-normal text-muted-foreground/70">{{ bookmarks.length }}</span>
            </div>
            <div class="space-y-0.5 mt-1">
              <div
                v-for="bookmark in bookmarks"
                :key="bookmark.id"
                :data-active="flatItems[activeIndex]?.id === `bookmark-${bookmark.id}`"
                class="group flex items-start gap-3 px-3 py-2 rounded-lg cursor-pointer transition-colors text-sm select-none"
                :class="
                  flatItems[activeIndex]?.id === `bookmark-${bookmark.id}`
                    ? 'bg-accent text-accent-foreground shadow-xs'
                    : 'hover:bg-muted/60 text-foreground'
                "
                @click="
                  closeDialog();
                  router.push(`/bookmarks?bookmarkId=${encodeURIComponent(bookmark.id)}`);
                "
                @mouseenter="
                  activeIndex = flatItems.findIndex((it) => it.id === `bookmark-${bookmark.id}`)
                "
              >
                <div class="mt-0.5 shrink-0 h-4 w-4 rounded overflow-hidden flex items-center justify-center bg-muted/60">
                  <img
                    v-if="bookmark.faviconUrl"
                    :src="bookmark.faviconUrl"
                    class="h-3.5 w-3.5 object-contain"
                    alt=""
                    @error="($event.target as HTMLElement).style.display = 'none'"
                  />
                  <BookmarkIcon v-else class="h-3.5 w-3.5 text-muted-foreground" />
                </div>
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-2">
                    <span class="font-medium truncate text-sm">
                      {{ bookmark.title || bookmark.url }}
                    </span>
                  </div>
                  <p class="text-xs text-muted-foreground/80 truncate mt-0.5">
                    {{ bookmark.url }}
                  </p>
                  <p
                    v-if="bookmark.snippet"
                    class="text-xs text-muted-foreground truncate mt-0.5"
                  >
                    {{ bookmark.snippet }}
                  </p>
                </div>
                <button
                  type="button"
                  :title="t('quickSearch.openExternalLink')"
                  class="h-6 w-6 rounded hover:bg-background/80 flex items-center justify-center text-muted-foreground transition-colors shrink-0 self-center"
                  @click="openExternalUrl($event, bookmark.url)"
                >
                  <ExternalLink class="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>

          <!-- Nhóm: Điều hướng (Navigation) -->
          <div v-if="matchedNavItems.length > 0" class="py-2 first:pt-1">
            <div class="px-2 py-1 text-xs font-semibold text-muted-foreground">
              {{ t('quickSearch.navigationGroup') }}
            </div>
            <div class="space-y-0.5 mt-1">
              <div
                v-for="nav in matchedNavItems"
                :key="nav.id"
                :data-active="flatItems[activeIndex]?.id === nav.id"
                class="group flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer transition-colors text-sm select-none"
                :class="
                  flatItems[activeIndex]?.id === nav.id
                    ? 'bg-accent text-accent-foreground shadow-xs'
                    : 'hover:bg-muted/60 text-foreground'
                "
                @click="
                  closeDialog();
                  router.push(nav.route);
                "
                @mouseenter="
                  activeIndex = flatItems.findIndex((it) => it.id === nav.id)
                "
              >
                <component
                  :is="nav.icon"
                  class="h-4 w-4 text-muted-foreground shrink-0 group-hover:text-foreground transition-colors"
                />
                <span class="flex-1 font-medium text-sm">
                  {{ t(nav.title) }}
                </span>
                <span class="text-[11px] text-muted-foreground/60 font-sans">
                  {{ nav.route }}
                </span>
                <ArrowRight class="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground shrink-0" />
              </div>
            </div>
          </div>
        </template>
      </div>

      <!-- Footer với hướng dẫn phím tắt -->
      <div class="px-4 py-2.5 bg-muted/30 border-t border-border/50 flex items-center text-[11px] text-muted-foreground select-none">
        <div class="flex items-center gap-4">
          <span class="flex items-center gap-1.5">
            <kbd class="h-4 px-1 rounded border border-border/60 bg-background font-sans text-[10px]">↵</kbd>
            <span>{{ t('quickSearch.select') }}</span>
          </span>
          <span class="flex items-center gap-1.5">
            <kbd class="h-4 px-1 rounded border border-border/60 bg-background font-sans text-[10px]">↑↓</kbd>
            <span>{{ t('quickSearch.navigate') }}</span>
          </span>
          <span class="flex items-center gap-1.5">
            <kbd class="h-4 px-1 rounded border border-border/60 bg-background font-sans text-[10px]">ESC</kbd>
            <span>{{ t('quickSearch.close') }}</span>
          </span>
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>
