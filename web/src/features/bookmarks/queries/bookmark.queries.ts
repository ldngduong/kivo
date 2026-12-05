import { useQuery } from '@tanstack/vue-query'
import { computed, type Ref } from 'vue'
import { useWorkspaceStore } from '@/stores/workspace.store'
import { listBookmarks, listCollections, listBookmarkTags, getBookmark } from '../api/bookmarks.api'
import { bookmarkKeys } from './bookmark.keys'
import type { BookmarksQueryParams } from '../types/bookmark.types'

// Hook lấy danh sách Collections
export function useBookmarkCollections() {
  const workspaceStore = useWorkspaceStore()
  return useQuery({
    queryKey: computed(() => bookmarkKeys.collections(workspaceStore.currentWorkspaceId)),
    queryFn: listCollections,
  })
}

export function useBookmarkTags() {
  const workspaceStore = useWorkspaceStore()
  return useQuery({
    queryKey: computed(() => bookmarkKeys.tags(workspaceStore.currentWorkspaceId)),
    queryFn: listBookmarkTags,
  })
}

// Hook lấy danh sách Bookmarks theo điều kiện lọc (tự động poll mỗi 3s nếu còn preview PENDING)
export function useBookmarks(params: Ref<BookmarksQueryParams>) {
  const workspaceStore = useWorkspaceStore()
  return useQuery({
    queryKey: computed(() => bookmarkKeys.list(workspaceStore.currentWorkspaceId, params.value)),
    queryFn: () => listBookmarks(params.value),
    refetchInterval: (query) => {
      const items = query.state.data?.data
      if (items && items.some((b) => b.previewStatus === 'PENDING')) {
        return 3000
      }
      return false
    },
  })
}

// Hook lấy chi tiết một Bookmark
export function useBookmark(id: Ref<string>) {
  const workspaceStore = useWorkspaceStore()
  return useQuery({
    queryKey: computed(() => bookmarkKeys.detail(workspaceStore.currentWorkspaceId, id.value)),
    queryFn: () => getBookmark(id.value),
    enabled: computed(() => Boolean(id.value)),
  })
}
