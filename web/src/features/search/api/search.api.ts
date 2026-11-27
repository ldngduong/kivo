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

export interface SearchResponse {
  query: string
  tasks: TaskSearchResult[]
  bookmarks: BookmarkSearchResult[]
}

export interface SearchParams {
  q: string
  type?: 'all' | 'tasks' | 'bookmarks'
  limit?: number
}

export async function searchAll(params: SearchParams): Promise<SearchResponse> {
  const { data } = await http.get<SearchResponse>('/search', { params })
  return data
}
