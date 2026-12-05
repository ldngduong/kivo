import type { BookmarksQueryParams } from '../types/bookmark.types'

export const bookmarkKeys = {
  all: ['bookmarks'] as const,
  lists: () => [...bookmarkKeys.all, 'list'] as const,
  list: (workspaceId: string, params: BookmarksQueryParams) =>
    [...bookmarkKeys.lists(), workspaceId, params] as const,
  details: () => [...bookmarkKeys.all, 'detail'] as const,
  detail: (workspaceId: string, id: string) =>
    [...bookmarkKeys.details(), workspaceId, id] as const,
  collectionsAll: ['bookmark-collections'] as const,
  collections: (workspaceId: string) => ['bookmark-collections', workspaceId] as const,
  tagsAll: ['bookmark-tags'] as const,
  tags: (workspaceId: string) => ['bookmark-tags', workspaceId] as const,
}
