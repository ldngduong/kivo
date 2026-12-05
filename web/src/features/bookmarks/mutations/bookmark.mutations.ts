import { useMutation, useQueryClient } from '@tanstack/vue-query'
import {
  createBookmark,
  updateBookmark,
  deleteBookmark,
  refreshBookmarkPreview,
  createCollection,
  updateCollection,
  deleteCollection,
} from '../api/bookmarks.api'
import { bookmarkKeys } from '../queries/bookmark.keys'
import type {
  CreateBookmarkInput,
  UpdateBookmarkInput,
  CreateCollectionInput,
  UpdateCollectionInput,
} from '../types/bookmark.types'

export function useCreateBookmark() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateBookmarkInput) => createBookmark(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.all })
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.collectionsAll })
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.tagsAll })
    },
  })
}

export function useUpdateBookmark() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateBookmarkInput }) =>
      updateBookmark(id, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.all })
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.collectionsAll })
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.tagsAll })
    },
  })
}

export function useDeleteBookmark() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteBookmark(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.all })
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.collectionsAll })
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.tagsAll })
    },
  })
}

export function useRefreshBookmarkPreview() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => refreshBookmarkPreview(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.all })
    },
  })
}

export function useCreateCollection() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateCollectionInput) => createCollection(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.collectionsAll })
    },
  })
}

export function useUpdateCollection() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateCollectionInput }) =>
      updateCollection(id, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.collectionsAll })
    },
  })
}

export function useDeleteCollection() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteCollection(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.all })
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.collectionsAll })
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.tagsAll })
    },
  })
}
