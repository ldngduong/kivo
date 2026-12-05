import { http } from '@/lib/api/http-client'
import type {
  CreateNoteInput,
  NoteDto,
  NotesListResponse,
  UpdateNoteInput,
} from '../types/note.types'

export async function listNotes(params?: {
  search?: string
  tag?: string
  pinned?: boolean
  archived?: boolean
  page?: number
  limit?: number
}): Promise<NotesListResponse> {
  const { data } = await http.get<NotesListResponse>('/notes', { params })
  return data
}

export async function getNote(id: string): Promise<NoteDto> {
  const { data } = await http.get<NoteDto>(`/notes/${id}`)
  return data
}

export async function createNote(input: CreateNoteInput): Promise<NoteDto> {
  const { data } = await http.post<NoteDto>('/notes', input)
  return data
}

export async function updateNote(id: string, input: UpdateNoteInput): Promise<NoteDto> {
  const { data } = await http.patch<NoteDto>(`/notes/${id}`, input)
  return data
}

export async function deleteNote(id: string): Promise<void> {
  await http.delete(`/notes/${id}`)
}

export async function archiveNote(id: string): Promise<NoteDto> {
  const { data } = await http.post<NoteDto>(`/notes/${id}/archive`)
  return data
}

export async function restoreNote(id: string): Promise<NoteDto> {
  const { data } = await http.post<NoteDto>(`/notes/${id}/restore`)
  return data
}
