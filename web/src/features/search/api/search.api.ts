import { http } from '@/lib/api/http-client'

export interface TaskSearchResult {
  id: string
  title: string
  boardId: string
  columnId: string
  isCompleted: boolean
  dueAt: string | null
  snippet: string | null
}

export interface BookmarkSearchResult {
  id: string
  title: string | null
  url: string
  faviconUrl: string | null
  snippet: string | null
}

export interface ReminderSearchResult {
  id: string
  title: string
  targetType: string
  targetId: string | null
  scheduledAt: string
  status: string
}

export interface NoteSearchResult {
  id: string
  title: string
  isPinned: boolean
  snippet: string | null
  updatedAt: string
}

export interface SearchResponse {
  query: string
  tasks: TaskSearchResult[]
  bookmarks: BookmarkSearchResult[]
  reminders?: ReminderSearchResult[]
  notes?: NoteSearchResult[]
}

export interface SearchParams {
  q: string
  type?: 'all' | 'tasks' | 'bookmarks' | 'reminders' | 'notes'
  includeArchived?: boolean
  limit?: number
}

export async function searchAll(params: SearchParams): Promise<SearchResponse> {
  const { data } = await http.get<SearchResponse>('/search', { params })
  return data
}
