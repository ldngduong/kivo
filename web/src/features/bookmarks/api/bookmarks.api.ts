import { http } from '@/lib/api/http-client'
import type {
  BookmarkDto,
  BookmarkCollectionDto,
  BookmarkReaderDto,
  BookmarkTagDto,
  BookmarksListResponse,
  BookmarksQueryParams,
  CreateBookmarkInput,
  CreateCollectionInput,
  UpdateBookmarkInput,
  UpdateCollectionInput,
  ExtractMetadataResponse,
} from '../types/bookmark.types'

export async function listBookmarks(params?: BookmarksQueryParams): Promise<BookmarksListResponse> {
  const { data } = await http.get<BookmarksListResponse>('/bookmarks', { params })
  return data
}

export async function getBookmark(id: string): Promise<BookmarkDto> {
  const { data } = await http.get<BookmarkDto>(`/bookmarks/${id}`)
  return data
}

export async function createBookmark(input: CreateBookmarkInput): Promise<BookmarkDto> {
  const { data } = await http.post<BookmarkDto>('/bookmarks', input)
  return data
}

export async function updateBookmark(id: string, input: UpdateBookmarkInput): Promise<BookmarkDto> {
  const { data } = await http.patch<BookmarkDto>(`/bookmarks/${id}`, input)
  return data
}

export async function deleteBookmark(id: string): Promise<void> {
  await http.delete(`/bookmarks/${id}`)
}

export async function refreshBookmarkPreview(id: string): Promise<BookmarkDto> {
  const { data } = await http.post<BookmarkDto>(`/bookmarks/${id}/refresh-preview`)
  return data
}

export async function extractBookmarkMetadata(url: string): Promise<ExtractMetadataResponse> {
  const { data } = await http.post<ExtractMetadataResponse>('/bookmarks/extract', { url })
  return data
}

export async function listCollections(): Promise<BookmarkCollectionDto[]> {
  const { data } = await http.get<BookmarkCollectionDto[]>('/bookmark-collections')
  return data
}

export async function createCollection(input: CreateCollectionInput): Promise<BookmarkCollectionDto> {
  const { data } = await http.post<BookmarkCollectionDto>('/bookmark-collections', input)
  return data
}

export async function updateCollection(id: string, input: UpdateCollectionInput): Promise<BookmarkCollectionDto> {
  const { data } = await http.patch<BookmarkCollectionDto>(`/bookmark-collections/${id}`, input)
  return data
}

export async function deleteCollection(id: string): Promise<void> {
  await http.delete(`/bookmark-collections/${id}`)
}

export async function listBookmarkTags(): Promise<BookmarkTagDto[]> {
  const { data } = await http.get<BookmarkTagDto[]>('/tags')
  return data
}

export async function getBookmarkReader(id: string): Promise<BookmarkReaderDto> {
  const { data } = await http.get<BookmarkReaderDto>(`/bookmarks/${id}/reader`)
  return data
}

export async function captureBookmarkSnapshot(id: string): Promise<BookmarkReaderDto> {
  const { data } = await http.post<BookmarkReaderDto>(`/bookmarks/${id}/snapshot`)
  return data
}
