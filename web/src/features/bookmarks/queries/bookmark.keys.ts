import type { BookmarksQueryParams } from '../types/bookmark.types'

export const bookmarkKeys = {
  all: ['bookmarks'] as const,
  lists: () => [...bookmarkKeys.all, 'list'] as const,
  list: (params: BookmarksQueryParams) => [...bookmarkKeys.lists(), params] as const,
  details: () => [...bookmarkKeys.all, 'detail'] as const,
  detail: (id: string) => [...bookmarkKeys.details(), id] as const,
  collections: ['bookmark-collections'] as const,
}
