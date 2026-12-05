export interface NoteDto {
  id: string
  title: string
  content: string
  isPinned: boolean
  archivedAt: string | null
  isArchived: boolean
  tags: string[]
  taskIds: string[]
  bookmarkIds: string[]
  createdAt: string
  updatedAt: string
}

export interface NotesListResponse {
  data: NoteDto[]
  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export interface CreateNoteInput {
  title: string
  content?: string
  isPinned?: boolean
  tags?: string[]
  taskIds?: string[]
  bookmarkIds?: string[]
}

export interface UpdateNoteInput {
  title?: string
  content?: string
  isPinned?: boolean
  tags?: string[]
  taskIds?: string[]
  bookmarkIds?: string[]
  expectedUpdatedAt?: string
}
