import { useQuery } from '@tanstack/vue-query'
import { computed, type Ref } from 'vue'
import { listBookmarks, listCollections, getBookmark } from '../api/bookmarks.api'
import { bookmarkKeys } from './bookmark.keys'
import type { BookmarksQueryParams } from '../types/bookmark.types'

// Hook lấy danh sách Collections
export function useBookmarkCollections() {
  return useQuery({
    queryKey: bookmarkKeys.collections,
    queryFn: listCollections,
  })
}

// Hook lấy danh sách Bookmarks theo điều kiện lọc
export function useBookmarks(params: Ref<BookmarksQueryParams>) {
  return useQuery({
    queryKey: computed(() => bookmarkKeys.list(params.value)),
    queryFn: () => listBookmarks(params.value),
  })
}

// Hook lấy chi tiết một Bookmark
export function useBookmark(id: Ref<string>) {
  return useQuery({
    queryKey: computed(() => bookmarkKeys.detail(id.value)),
    queryFn: () => getBookmark(id.value),
    enabled: computed(() => Boolean(id.value)),
  })
}
