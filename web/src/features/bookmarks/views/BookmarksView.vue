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
  X,
} from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import PaginationBar from '@/components/common/PaginationBar.vue'
import BookmarkCard from '../components/BookmarkCard.vue'
import BookmarkListItem from '../components/BookmarkListItem.vue'
import BookmarkFormDialog from '../components/BookmarkFormDialog.vue'
import CollectionDialog from '../components/CollectionDialog.vue'
import { getBookmark } from '../api/bookmarks.api'
import { useBookmarks, useBookmarkCollections } from '../queries/bookmark.queries'
import {
  useCreateBookmark,
  useUpdateBookmark,
  useDeleteBookmark,
  useRefreshBookmarkPreview,
  useCreateCollection,
  useUpdateCollection,
  useDeleteCollection,
} from '../mutations/bookmark.mutations'
import type {
  BookmarkDto,
  BookmarksQueryParams,
  CreateBookmarkInput,
  UpdateBookmarkInput,
} from '../types/bookmark.types'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

// Chế độ xem: Grid / List
const activeView = ref<'grid' | 'list'>('grid')

// Tìm kiếm & Phân trang
const searchQuery = ref('')
const debouncedSearch = refDebounced(searchQuery, 350)
const page = ref(1)

// Bộ lọc Collection: 'all' | 'uncategorized' | <collectionId>
const selectedCollection = ref<string>('all')

// Bộ lọc Tag
const selectedTag = ref<string | null>(null)

watch([debouncedSearch, selectedCollection, selectedTag], () => {
  page.value = 1
})

// Modal Forms
const isBookmarkFormOpen = ref(false)
const isCollectionDialogOpen = ref(false)
const bookmarkToEdit = ref<BookmarkDto | null>(null)

// Lấy danh sách Collections
const { data: collectionsData, isLoading: isCollectionsLoading } = useBookmarkCollections()
const collections = computed(() => collectionsData.value || [])

// Query params cho API Bookmarks
const queryParams = computed<BookmarksQueryParams>(() => {
  const params: BookmarksQueryParams = {
    search: debouncedSearch.value.trim() || undefined,
    page: page.value,
    limit: 100,
  }

  // Nếu chọn collection cụ thể (không phải 'all' và không phải 'uncategorized')
  if (selectedCollection.value && selectedCollection.value !== 'all' && selectedCollection.value !== 'uncategorized') {
    params.collectionId = selectedCollection.value
  }

  if (selectedTag.value) {
    params.tag = selectedTag.value
  }

  return params
})

// Lấy danh sách Bookmarks từ server
const { data: bookmarksResponse, isLoading: isBookmarksLoading } = useBookmarks(queryParams)
const bookmarksMeta = computed(() => bookmarksResponse.value?.meta)

// Lọc bookmarks (xử lý thêm trường hợp 'uncategorized' ở client để chính xác nhất)
const bookmarks = computed(() => {
  const items = bookmarksResponse.value?.data || []
  if (selectedCollection.value === 'uncategorized') {
    return items.filter((b) => !b.collectionId)
  }
  return items
})

// Đếm số lượng
const totalCount = computed(() => bookmarksResponse.value?.meta?.total ?? bookmarks.value.length)
const uncategorizedCount = computed(() => {
  const all = bookmarksResponse.value?.data || []
  return all.filter((b) => !b.collectionId).length
})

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
      isBookmarkFormOpen.value ||
      openingBookmarkId.value === bookmarkIdQuery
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
      } catch (err) {
        console.warn('Không thể mở bookmark từ liên kết:', err)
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
    router.replace({ query: rest })
  }
})

async function handleBookmarkFormSubmit(values: CreateBookmarkInput | UpdateBookmarkInput) {
  if (bookmarkToEdit.value) {
    await updateBookmarkMutation.mutateAsync({
      id: bookmarkToEdit.value.id,
      input: values as UpdateBookmarkInput,
    })
  } else {
    await createBookmarkMutation.mutateAsync(values as CreateBookmarkInput)
  }
  isBookmarkFormOpen.value = false
}

async function handleDeleteBookmark(id: string) {
  if (confirm(t('bookmarks.deleteConfirm'))) {
    await deleteBookmarkMutation.mutateAsync(id)
  }
}

async function handleRefreshPreview(id: string) {
  await refreshPreviewMutation.mutateAsync(id)
}

// Actions Collection
async function handleCreateCollection(name: string) {
  await createCollectionMutation.mutateAsync({ name })
}

async function handleUpdateCollection(payload: { id: string; name: string }) {
  await updateCollectionMutation.mutateAsync({
    id: payload.id,
    input: { name: payload.name },
  })
}

async function handleDeleteCollection(id: string) {
  await deleteCollectionMutation.mutateAsync(id)
  if (selectedCollection.value === id) {
    selectedCollection.value = 'all'
  }
}

function handleSelectTag(tag: string) {
  selectedTag.value = selectedTag.value === tag ? null : tag
}
</script>

<template>
  <div class="h-full flex flex-col space-y-3.5 select-none w-full">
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
          class="text-[10px] rounded-full px-1.5 py-0.2"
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
          class="text-[10px] rounded-full px-1.5 py-0.2"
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
          class="text-[10px] rounded-full px-1.5 py-0.2"
          :class="selectedCollection === col.id ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-background/80 text-muted-foreground'"
        >
          {{ col.bookmarkCount }}
        </span>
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
  </div>
</template>
