export interface BookmarkDto {
  id: string
  url: string
  title: string | null
  description: string | null
  imageUrl: string | null
  faviconUrl: string | null
  previewStatus: 'PENDING' | 'READY' | 'FAILED' | 'MANUAL'
  previewError: string | null
  collectionId: string | null
  tags: string[]
  taskIds: string[]
  isRead?: boolean
  isFavorite?: boolean
  aiSummary?: string | null
  hasSnapshot?: boolean
  lastPreviewAt: string | null
  createdAt: string
  updatedAt: string
}

export interface BookmarkTagDto {
  id: string
  name: string
  color: string | null
  bookmarkCount: number
}

export interface BookmarkCollectionDto {
  id: string
  name: string
  position: number
  bookmarkCount: number
  createdAt: string
}

export interface CreateBookmarkInput {
  url: string
  title?: string
  description?: string
  imageUrl?: string | null
  faviconUrl?: string | null
  collectionId?: string
  tags?: string[]
}

export interface UpdateBookmarkInput {
  url?: string
  title?: string | null
  description?: string | null
  imageUrl?: string | null
  faviconUrl?: string | null
  collectionId?: string | null
  isRead?: boolean
  isFavorite?: boolean
  tags?: string[]
}

export interface CreateCollectionInput {
  name: string
  position?: number
}

export interface UpdateCollectionInput {
  name?: string
  position?: number
}

export interface BookmarksQueryParams {
  collectionId?: string
  uncategorized?: boolean
  tag?: string
  isRead?: boolean
  isFavorite?: boolean
  search?: string
  page?: number
  limit?: number
}

export interface BookmarksListResponse {
  data: BookmarkDto[]
  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export interface ExtractMetadataResponse {
  success: boolean
  title: string | null
  description: string | null
  imageUrl: string | null
  faviconUrl: string | null
  error?: string | null
}

export interface BookmarkReaderDto {
  bookmarkId: string
  title: string | null
  url: string
  markdownContent: string | null
  contentText: string | null
  wordCount: number | null
  readingMinutes: number | null
  capturedAt: string | null
  aiSummary: string | null
}
