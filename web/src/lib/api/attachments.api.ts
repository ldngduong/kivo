import { http } from '@/lib/api/http-client'

export interface AttachmentDto {
  id: string
  taskId: string | null
  noteId: string | null
  filename: string
  mimeType: string
  sizeBytes: number
  downloadUrl: string
  createdAt: string
}

export async function listAttachments(params: {
  taskId?: string
  noteId?: string
}): Promise<AttachmentDto[]> {
  const { data } = await http.get<AttachmentDto[]>('/attachments', { params })
  return data
}

export async function uploadAttachment(
  file: File,
  target: { taskId?: string; noteId?: string },
): Promise<AttachmentDto> {
  const form = new FormData()
  form.append('file', file)
  if (target.taskId) form.append('taskId', target.taskId)
  if (target.noteId) form.append('noteId', target.noteId)
  const { data } = await http.post<AttachmentDto>('/attachments', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}

export async function deleteAttachment(id: string): Promise<void> {
  await http.delete(`/attachments/${id}`)
}
