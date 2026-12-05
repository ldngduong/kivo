import { http } from '@/lib/api/http-client'

export interface InboxItemDto {
  id: string
  content: string
  url: string | null
  source: 'WEB' | 'CLIPPER' | 'API'
  processedAt: string | null
  convertedType: 'TASK' | 'BOOKMARK' | 'NOTE' | null
  convertedId: string | null
  createdAt: string
  updatedAt: string
}

export interface InboxListResponse {
  data: InboxItemDto[]
  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export async function listInbox(status: 'unprocessed' | 'processed' | 'all' = 'unprocessed'): Promise<InboxListResponse> {
  const { data } = await http.get<InboxListResponse>('/inbox', {
    params: { status, limit: 50 },
  })
  return data
}

export async function createInboxItem(input: { content: string; url?: string }): Promise<InboxItemDto> {
  const { data } = await http.post<InboxItemDto>('/inbox', input)
  return data
}

export async function deleteInboxItem(id: string): Promise<void> {
  await http.delete(`/inbox/${id}`)
}

export async function convertInboxItem(
  id: string,
  target: 'TASK' | 'BOOKMARK' | 'NOTE',
): Promise<InboxItemDto> {
  const { data } = await http.post<InboxItemDto>(`/inbox/${id}/convert`, { target })
  return data
}
