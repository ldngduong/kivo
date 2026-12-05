<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { refDebounced } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import {
  Search,
  Plus,
  Loader2,
  LayoutGrid,
  List,
  FolderKanban,
  Bookmark as BookmarkIcon,
  Star,
  BookOpen,
  X,
} from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import PaginationBar from '@/components/common/PaginationBar.vue'
import BookmarkCard from '../components/BookmarkCard.vue'
import BookmarkListItem from '../components/BookmarkListItem.vue'
import BookmarkFormDialog from '../components/BookmarkFormDialog.vue'
import BookmarkReaderDialog from '../components/BookmarkReaderDialog.vue'
import CollectionDialog from '../components/CollectionDialog.vue'
import ReminderFormDialog from '@/features/reminders/components/ReminderFormDialog.vue'
import { getBookmark } from '../api/bookmarks.api'
import { useWorkspaceStore } from '@/stores/workspace.store'
import {
  useBookmarks,
  useBookmarkCollections,
  useBookmarkTags,
} from '../queries/bookmark.queries'
import {
  useCreateBookmark,
  useUpdateBookmark,
  useDeleteBookmark,
  useRefreshBookmarkPreview,
  useCreateCollection,
  useUpdateCollection,
  useDeleteCollection,
} from '../mutations/bookmark.mutations'
import { useBoards } from '@/features/tasks/queries/task.queries'
import { useCreateTask } from '@/features/tasks/mutations/task.mutations'
import { useCreateReminder } from '@/features/reminders/mutations/reminder.mutations'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { getApiErrorMessage } from '@/lib/api/api-error'
import { useQueryClient } from '@tanstack/vue-query'
import { bookmarkKeys } from '../queries/bookmark.keys'
import type {
  BookmarkDto,
  BookmarksQueryParams,
  CreateBookmarkInput,
  UpdateBookmarkInput,
} from '../types/bookmark.types'
import type { CreateReminderInput, UpdateReminderInput } from '@/features/reminders/types/reminder.types'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const workspaceStore = useWorkspaceStore()
const queryClient = useQueryClient()
const { confirm } = useConfirmDialog()
const actionError = ref('')

// Deep-link workspace switch
watch(
  () => route.query.workspaceId,
  (wsId) => {
    if (typeof wsId === 'string' && wsId) {
      if (wsId !== workspaceStore.currentWorkspaceId) {
        workspaceStore.switchWorkspace(wsId)
      }
      const { workspaceId: _ignored, ...rest } = route.query
      void router.replace({ query: rest })
    }
  },
  { immediate: true },
)

// Chế độ xem: Grid / List
const activeView = ref<'grid' | 'list'>('grid')

// Tìm kiếm & Phân trang
const searchQuery = ref('')
const debouncedSearch = refDebounced(searchQuery, 350)
const page = ref(1)

// Bộ lọc Collection: 'all' | 'uncategorized' | <collectionId>
const selectedCollection = ref<string>('all')

// Bộ lọc Tag & Read/Favorite
const selectedTag = ref<string | null>(null)
const filterUnreadOnly = ref(false)
const filterFavoritesOnly = ref(false)

const isReaderOpen = ref(false)
const readerBookmark = ref<BookmarkDto | null>(null)

watch([debouncedSearch, selectedCollection, selectedTag, filterUnreadOnly, filterFavoritesOnly], () => {
  page.value = 1
})

// Modal Forms
const isBookmarkFormOpen = ref(false)
const isCollectionDialogOpen = ref(false)
const bookmarkToEdit = ref<BookmarkDto | null>(null)

// Lấy danh sách Collections & Tags
const { data: collectionsData, isLoading: isCollectionsLoading } = useBookmarkCollections()
const collections = computed(() => collectionsData.value || [])
const { data: tagsData } = useBookmarkTags()
const allTags = computed(() => tagsData.value || [])
const { data: boardsData } = useBoards()
const createTaskMutation = useCreateTask()
const createReminderMutation = useCreateReminder()
const isReminderDialogOpen = ref(false)
const reminderTargetBookmark = ref<BookmarkDto | null>(null)

watch(
  () => workspaceStore.currentWorkspaceId,
  () => {
    selectedCollection.value = 'all'
    selectedTag.value = null
    searchQuery.value = ''
    filterUnreadOnly.value = false
    filterFavoritesOnly.value = false
    page.value = 1
    isBookmarkFormOpen.value = false
    isCollectionDialogOpen.value = false
    isReaderOpen.value = false
    readerBookmark.value = null
    isReminderDialogOpen.value = false
    reminderTargetBookmark.value = null
    bookmarkToEdit.value = null
    actionError.value = ''
  },
)

// Query params cho API Bookmarks
const queryParams = computed<BookmarksQueryParams>(() => {
  const params: BookmarksQueryParams = {
    search: debouncedSearch.value.trim() || undefined,
    page: page.value,
    limit: 100,
  }

  if (selectedCollection.value === 'uncategorized') {
    params.uncategorized = true
  } else if (selectedCollection.value && selectedCollection.value !== 'all') {
    params.collectionId = selectedCollection.value
  }

  if (selectedTag.value) {
    params.tag = selectedTag.value
  }
  if (filterUnreadOnly.value) {
    params.isRead = false
  }
  if (filterFavoritesOnly.value) {
    params.isFavorite = true
  }

  return params
})

// Query gọn (limit=1) lấy tổng số bookmark toàn workspace để đếm badge 'Tất cả' và 'Chưa phân loại' chính xác
const summaryParams = ref<BookmarksQueryParams>({ page: 1, limit: 1 })
const { data: summaryResponse } = useBookmarks(summaryParams)

// Lấy danh sách Bookmarks từ server
const { data: bookmarksResponse, isLoading: isBookmarksLoading } = useBookmarks(queryParams)
const bookmarksMeta = computed(() => bookmarksResponse.value?.meta)
const bookmarks = computed(() => bookmarksResponse.value?.data || [])

// Đếm số lượng chính xác theo toàn workspace
const categorizedCount = computed(() =>
  collections.value.reduce((sum, c) => sum + c.bookmarkCount, 0),
)
const totalCount = computed(
  () => summaryResponse.value?.meta?.total ?? bookmarksResponse.value?.meta?.total ?? 0,
)
const uncategorizedCount = computed(() =>
  Math.max(0, totalCount.value - categorizedCount.value),
)

// Mutations
const createBookmarkMutation = useCreateBookmark()
const updateBookmarkMutation = useUpdateBookmark()
const deleteBookmarkMutation = useDeleteBookmark()
const refreshPreviewMutation = useRefreshBookmarkPreview()
const createCollectionMutation = useCreateCollection()
const updateCollectionMutation = useUpdateCollection()
const deleteCollectionMutation = useDeleteCollection()

// Actions Bookmark
function openCreateModal() {
  bookmarkToEdit.value = null
  isBookmarkFormOpen.value = true
}

function openEditModal(bookmark: BookmarkDto) {
  bookmarkToEdit.value = bookmark
  isBookmarkFormOpen.value = true
}

// Tự động mở chi tiết Bookmark khi truy cập qua liên kết có ?bookmarkId=...
// Nếu nằm ngoài danh sách hiện tại (trang khác), tải trực tiếp theo ID.
const openingBookmarkId = ref<string | null>(null)
watch(
  [() => route.query.bookmarkId, bookmarks, isBookmarksLoading],
  async ([bookmarkIdQuery, bookmarkList, loading]) => {
    if (
      !bookmarkIdQuery ||
      typeof bookmarkIdQuery !== 'string' ||
      openingBookmarkId.value === bookmarkIdQuery ||
      (isBookmarkFormOpen.value && bookmarkToEdit.value?.id === bookmarkIdQuery)
    ) {
      return
    }
    const target = bookmarkList.find((b) => b.id === bookmarkIdQuery)
    if (target) {
      openEditModal(target)
      return
    }
    if (!loading) {
      openingBookmarkId.value = bookmarkIdQuery
      try {
        const fetched = await getBookmark(bookmarkIdQuery)
        openEditModal(fetched)
      } catch {
        const { bookmarkId: _ignored, ...rest } = route.query
        void router.replace({ query: rest })
      } finally {
        openingBookmarkId.value = null
      }
    }
  },
  { immediate: true },
)

watch(isBookmarkFormOpen, (open) => {
  if (!open && route.query.bookmarkId) {
    const { bookmarkId: _ignored, ...rest } = route.query
    void router.replace({ query: rest })
  }
})

async function handleBookmarkFormSubmit(values: CreateBookmarkInput | UpdateBookmarkInput) {
  actionError.value = ''
  try {
    if (bookmarkToEdit.value) {
      await updateBookmarkMutation.mutateAsync({
        id: bookmarkToEdit.value.id,
        input: values as UpdateBookmarkInput,
      })
    } else {
      await createBookmarkMutation.mutateAsync(values as CreateBookmarkInput)
    }
    isBookmarkFormOpen.value = false
  } catch (err) {
    actionError.value = getApiErrorMessage(err, t('common.error'))
  }
}

async function handleDeleteBookmark(id: string) {
  const confirmed = await confirm({
    title: t('common.delete'),
    description: t('bookmarks.deleteConfirm'),
    confirmLabel: t('common.delete'),
    variant: 'destructive',
  })
  if (!confirmed) return
  actionError.value = ''
  try {
    await deleteBookmarkMutation.mutateAsync(id)
  } catch (err) {
    actionError.value = getApiErrorMessage(err, t('common.error'))
  }
}

async function handleRefreshPreview(id: string) {
  actionError.value = ''
  try {
    await refreshPreviewMutation.mutateAsync(id)
  } catch (err) {
    actionError.value = getApiErrorMessage(err, t('common.error'))
  }
}

// Actions Collection
async function handleCreateCollection(name: string) {
  actionError.value = ''
  try {
    await createCollectionMutation.mutateAsync({ name })
  } catch (err) {
    actionError.value = getApiErrorMessage(err, t('common.error'))
  }
}

async function handleUpdateCollection(payload: { id: string; name: string }) {
  actionError.value = ''
  try {
    await updateCollectionMutation.mutateAsync({
      id: payload.id,
      input: { name: payload.name },
    })
  } catch (err) {
    actionError.value = getApiErrorMessage(err, t('common.error'))
  }
}

async function handleDeleteCollection(id: string) {
  actionError.value = ''
  try {
    await deleteCollectionMutation.mutateAsync(id)
    if (selectedCollection.value === id) {
      selectedCollection.value = 'all'
    }
  } catch (err) {
    actionError.value = getApiErrorMessage(err, t('common.error'))
  }
}

function handleSelectTag(tag: string) {
  selectedTag.value = selectedTag.value === tag ? null : tag
}

function handleOpenReader(bookmark: BookmarkDto) {
  readerBookmark.value = bookmark
  isReaderOpen.value = true
}

function handleSnapshotUpdated() {
  void queryClient.invalidateQueries({ queryKey: bookmarkKeys.lists() })
}

async function handleToggleFavorite(bookmark: BookmarkDto) {
  actionError.value = ''
  try {
    const updated = await updateBookmarkMutation.mutateAsync({
      id: bookmark.id,
      input: { isFavorite: !bookmark.isFavorite },
    })
    if (readerBookmark.value?.id === updated.id) {
      readerBookmark.value = updated
    }
  } catch (err) {
    actionError.value = getApiErrorMessage(err, t('common.error'))
  }
}

async function handleToggleRead(bookmark: BookmarkDto) {
  actionError.value = ''
  try {
    const updated = await updateBookmarkMutation.mutateAsync({
      id: bookmark.id,
      input: { isRead: !bookmark.isRead },
    })
    if (readerBookmark.value?.id === updated.id) {
      readerBookmark.value = updated
    }
  } catch (err) {
    actionError.value = getApiErrorMessage(err, t('common.error'))
  }
}

async function handleCreateTaskFromBookmark(bookmark: BookmarkDto) {
  const board = boardsData.value?.[0]
  const column = board?.columns?.[0]
  if (!board || !column) {
    actionError.value = t('tasks.noBoardDesc')
    return
  }
  actionError.value = ''
  try {
    const created = await createTaskMutation.mutateAsync({
      boardId: board.id,
      columnId: column.id,
      title: (bookmark.title || bookmark.url).slice(0, 160),
      description: bookmark.description || bookmark.url,
      bookmarkIds: [bookmark.id],
    })
    void router.push(`/tasks?taskId=${encodeURIComponent(created.id)}`)
  } catch (err) {
    actionError.value = getApiErrorMessage(err, t('common.error'))
  }
}

function handleOpenBookmarkReminder(bookmark: BookmarkDto) {
  reminderTargetBookmark.value = bookmark
  isReminderDialogOpen.value = true
}

async function handleCreateBookmarkReminder(
  payload: CreateReminderInput | UpdateReminderInput,
  callbacks: { onSuccess: () => void; onError: (err: unknown) => void },
) {
  try {
    await createReminderMutation.mutateAsync(payload as CreateReminderInput)
    callbacks.onSuccess()
  } catch (err) {
    callbacks.onError(err)
  }
}
</script>

<template>
  <div class="h-full flex flex-col space-y-3.5 select-none w-full">
    <div
      v-if="actionError"
      class="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
    >
      <span>{{ actionError }}</span>
      <button
        type="button"
        :aria-label="t('common.cancel')"
        class="p-0.5 rounded hover:bg-destructive/15 cursor-pointer"
        @click="actionError = ''"
      >
        <X class="h-3.5 w-3.5" />
      </button>
    </div>

    <!-- Thanh điều khiển trên cùng (Tìm kiếm, View Grid/List, Quản lý Collection, Thêm Bookmark) -->
    <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-0.5">
      <div class="flex items-center gap-2.5 w-full sm:w-auto">
        <!-- Ô tìm kiếm -->
        <div class="relative w-full sm:w-64">
          <Search class="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            v-model="searchQuery"
            :placeholder="t('bookmarks.searchPlaceholder')"
            class="pl-8 h-9 text-xs rounded-lg"
          />
        </div>

        <!-- Chuyển đổi View: Lưới (Grid) / Danh sách (List) -->
        <div class="flex items-center h-9 p-0.5 rounded-lg border border-border/60 bg-muted/30 shrink-0">
          <button
            type="button"
            class="h-full flex items-center gap-1.5 px-2.5 text-xs font-medium rounded-md transition-all cursor-pointer"
            :class="activeView === 'grid'
              ? 'bg-background text-foreground shadow-2xs font-semibold'
              : 'text-muted-foreground hover:text-foreground'"
            @click="activeView = 'grid'"
          >
            <LayoutGrid class="h-3.5 w-3.5" />
            <span class="hidden sm:inline">{{ t('bookmarks.views.grid') }}</span>
          </button>
          <button
            type="button"
            class="h-full flex items-center gap-1.5 px-2.5 text-xs font-medium rounded-md transition-all cursor-pointer"
            :class="activeView === 'list'
              ? 'bg-background text-foreground shadow-2xs font-semibold'
              : 'text-muted-foreground hover:text-foreground'"
            @click="activeView = 'list'"
          >
            <List class="h-3.5 w-3.5" />
            <span class="hidden sm:inline">{{ t('bookmarks.views.list') }}</span>
          </button>
        </div>
      </div>

      <!-- Bên phải: Quản lý bộ sưu tập & Thêm Bookmark -->
      <div class="flex items-center gap-2 w-full sm:w-auto justify-end">
        <Button
          type="button"
          variant="outline"
          class="h-9 gap-1.5 text-xs font-semibold rounded-lg hover:bg-muted"
          @click="isCollectionDialogOpen = true"
        >
          <FolderKanban class="h-3.5 w-3.5 text-muted-foreground" />
          <span>{{ t('bookmarks.manageCollections') }}</span>
        </Button>

        <Button
          type="button"
          class="h-9 gap-1.5 text-xs font-semibold rounded-lg"
          @click="openCreateModal"
        >
          <Plus class="h-3.5 w-3.5" />
          <span>{{ t('bookmarks.addBookmark') }}</span>
        </Button>
      </div>
    </div>

    <!-- Thanh lọc Bộ sưu tập (Pill Tabs nằm ngang) -->
    <div class="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs scrollbar-none">
      <!-- Tất cả -->
      <button
        type="button"
        class="px-2.5 py-1 rounded-md text-xs font-medium transition-all shrink-0 cursor-pointer flex items-center gap-1.5"
        :class="selectedCollection === 'all'
          ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
          : 'bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground border border-border/30'"
        @click="selectedCollection = 'all'"
      >
        <span>{{ t('bookmarks.all') }}</span>
        <span
          class="text-[10px] rounded-full px-1.5 py-0.5"
          :class="selectedCollection === 'all' ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-background/80 text-muted-foreground'"
        >
          {{ totalCount }}
        </span>
      </button>

      <!-- Chưa phân loại -->
      <button
        type="button"
        class="px-2.5 py-1 rounded-md text-xs font-medium transition-all shrink-0 cursor-pointer flex items-center gap-1.5"
        :class="selectedCollection === 'uncategorized'
          ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
          : 'bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground border border-border/30'"
        @click="selectedCollection = 'uncategorized'"
      >
        <span>{{ t('bookmarks.uncategorized') }}</span>
        <span
          v-if="uncategorizedCount > 0"
          class="text-[10px] rounded-full px-1.5 py-0.5"
          :class="selectedCollection === 'uncategorized' ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-background/80 text-muted-foreground'"
        >
          {{ uncategorizedCount }}
        </span>
      </button>

      <!-- Từng Collection -->
      <button
        v-for="col in collections"
        :key="col.id"
        type="button"
        class="px-2.5 py-1 rounded-md text-xs font-medium transition-all shrink-0 cursor-pointer flex items-center gap-1.5"
        :class="selectedCollection === col.id
          ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
          : 'bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground border border-border/30'"
        @click="selectedCollection = col.id"
      >
        <span>{{ col.name }}</span>
        <span
          class="text-[10px] rounded-full px-1.5 py-0.5"
          :class="selectedCollection === col.id ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-background/80 text-muted-foreground'"
        >
          {{ col.bookmarkCount }}
        </span>
      </button>

      <!-- Nút lọc Unread & Favorites -->
      <button
        type="button"
        class="px-2.5 py-1 rounded-md text-xs font-medium transition-all shrink-0 cursor-pointer flex items-center gap-1.5"
        :class="filterUnreadOnly
          ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/40 font-semibold'
          : 'bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground border border-border/30'"
        @click="filterUnreadOnly = !filterUnreadOnly"
      >
        <BookOpen class="h-3 w-3" />
        <span>{{ t('bookmarks.reader.unreadOnly') }}</span>
      </button>
      <button
        type="button"
        class="px-2.5 py-1 rounded-md text-xs font-medium transition-all shrink-0 cursor-pointer flex items-center gap-1.5"
        :class="filterFavoritesOnly
          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/40 font-semibold'
          : 'bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground border border-border/30'"
        @click="filterFavoritesOnly = !filterFavoritesOnly"
      >
        <Star class="h-3 w-3" :class="filterFavoritesOnly ? 'fill-amber-400 text-amber-400' : ''" />
        <span>{{ t('bookmarks.reader.favoritesOnly') }}</span>
      </button>

      <!-- Badge lọc tag đang kích hoạt nếu có -->
      <div
        v-if="selectedTag"
        class="ml-auto flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 text-xs shrink-0"
      >
        <span>#{{ selectedTag }}</span>
        <button
          type="button"
          class="hover:opacity-75 cursor-pointer"
          @click="selectedTag = null"
        >
          <X class="h-3 w-3" />
        </button>
      </div>
    </div>

    <!-- Thanh lọc nhanh theo toàn bộ Tags của workspace -->
    <div v-if="allTags.length > 0" class="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px] scrollbar-none">
      <button
        v-for="tagItem in allTags.slice(0, 25)"
        :key="tagItem.id"
        type="button"
        class="px-2 py-0.5 rounded-md transition-colors shrink-0 cursor-pointer flex items-center gap-1"
        :class="
          selectedTag === tagItem.name
            ? 'bg-sky-500/20 text-sky-600 dark:text-sky-400 font-semibold'
            : 'bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground'
        "
        @click="handleSelectTag(tagItem.name)"
      >
        <span>#{{ tagItem.name }}</span>
        <span class="text-[10px] opacity-70">{{ tagItem.bookmarkCount }}</span>
      </button>
    </div>

    <!-- Vùng hiển thị Nội dung chính -->
    <div class="flex-1 min-h-0 relative overflow-y-auto">
      <!-- Loading State -->
      <div
        v-if="isBookmarksLoading || isCollectionsLoading"
        class="absolute inset-0 flex items-center justify-center bg-background/50 backdrop-blur-[1px] z-10"
      >
        <div class="flex items-center gap-2.5 text-sm text-muted-foreground">
          <Loader2 class="h-5 w-5 animate-spin text-primary" />
          <span>{{ t('common.syncing') }}</span>
        </div>
      </div>

      <!-- Empty State -->
      <div
        v-if="!isBookmarksLoading && bookmarks.length === 0"
        class="h-full min-h-[300px] rounded-lg border border-dashed border-border/60 bg-muted/5 flex flex-col items-center justify-center p-8 text-center select-none"
      >
        <div class="p-3 rounded-lg bg-primary/10 text-primary mb-3">
          <BookmarkIcon class="h-6 w-6" />
        </div>
        <h3 class="text-sm font-semibold mb-1">{{ t('bookmarks.emptyTitle') }}</h3>
        <p class="text-xs text-muted-foreground max-w-sm mb-4">
          {{ t('bookmarks.emptyDesc') }}
        </p>
        <Button
          size="sm"
          class="gap-1.5 text-xs font-semibold rounded-lg"
          @click="openCreateModal"
        >
          <Plus class="h-3.5 w-3.5" />
          <span>{{ t('bookmarks.addBookmark') }}</span>
        </Button>
      </div>

      <!-- Chế độ Grid View -->
      <div
        v-else-if="activeView === 'grid'"
        class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3.5 pb-6"
      >
        <BookmarkCard
          v-for="bookmark in bookmarks"
          :key="bookmark.id"
          :bookmark="bookmark"
          :collections="collections"
          @edit="openEditModal"
          @delete="handleDeleteBookmark"
          @refresh="handleRefreshPreview"
          @open-reader="handleOpenReader"
          @toggle-favorite="handleToggleFavorite"
          @toggle-read="handleToggleRead"
          @create-task="handleCreateTaskFromBookmark"
          @add-reminder="handleOpenBookmarkReminder"
          @select-tag="handleSelectTag"
          @select-collection="(id: string) => (selectedCollection = id)"
        />
      </div>

      <!-- Chế độ List View -->
      <div
        v-else-if="activeView === 'list'"
        class="space-y-2 pb-6"
      >
        <BookmarkListItem
          v-for="bookmark in bookmarks"
          :key="bookmark.id"
          :bookmark="bookmark"
          :collections="collections"
          @edit="openEditModal"
          @delete="handleDeleteBookmark"
          @refresh="handleRefreshPreview"
          @open-reader="handleOpenReader"
          @toggle-favorite="handleToggleFavorite"
          @toggle-read="handleToggleRead"
          @create-task="handleCreateTaskFromBookmark"
          @add-reminder="handleOpenBookmarkReminder"
          @select-tag="handleSelectTag"
          @select-collection="(id: string) => (selectedCollection = id)"
        />
      </div>
    </div>

    <PaginationBar
      v-if="bookmarksMeta"
      v-model:page="page"
      :total-pages="bookmarksMeta.totalPages"
      :total="bookmarksMeta.total"
      :disabled="isBookmarksLoading"
    />

    <!-- Dialog Thêm / Chỉnh sửa Bookmark -->
    <BookmarkFormDialog
      v-model:open="isBookmarkFormOpen"
      :bookmark-to-edit="bookmarkToEdit"
      :collections="collections"
      :default-collection-id="selectedCollection !== 'all' && selectedCollection !== 'uncategorized' ? selectedCollection : undefined"
      :is-submitting="createBookmarkMutation.isPending.value || updateBookmarkMutation.isPending.value"
      @submit="handleBookmarkFormSubmit"
    />

    <!-- Dialog Quản lý Collections -->
    <CollectionDialog
      v-model:open="isCollectionDialogOpen"
      :collections="collections"
      :is-creating="createCollectionMutation.isPending.value"
      :is-updating="updateCollectionMutation.isPending.value"
      :is-deleting="deleteCollectionMutation.isPending.value"
      @create="handleCreateCollection"
      @update="handleUpdateCollection"
      @delete="handleDeleteCollection"
    />

    <!-- Dialog Reader Mode -->
    <BookmarkReaderDialog
      v-model:open="isReaderOpen"
      :bookmark="readerBookmark"
      @toggle-favorite="handleToggleFavorite"
      @toggle-read="handleToggleRead"
      @snapshot-updated="handleSnapshotUpdated"
    />

    <!-- Dialog tạo nhắc hẹn cho Bookmark -->
    <ReminderFormDialog
      v-model:open="isReminderDialogOpen"
      :preset-target="
        reminderTargetBookmark
          ? {
              targetType: 'BOOKMARK',
              targetId: reminderTargetBookmark.id,
              title: (reminderTargetBookmark.title || reminderTargetBookmark.url).slice(0, 160),
            }
          : null
      "
      :is-submitting="createReminderMutation.isPending.value"
      @submit="handleCreateBookmarkReminder"
    />
  </div>
</template>
