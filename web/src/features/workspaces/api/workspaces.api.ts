import { http } from '@/lib/api/http-client'
import type {
  Workspace,
  CreateWorkspaceInput,
  UpdateWorkspaceInput,
} from '../types/workspace.types'

export async function getWorkspaces(): Promise<Workspace[]> {
  const { data } = await http.get<Workspace[]>('/workspaces')
  return data
}

export async function getCurrentWorkspace(): Promise<Workspace> {
  const { data } = await http.get<Workspace>('/workspaces/current')
  return data
}

export async function createWorkspace(
  input: CreateWorkspaceInput,
): Promise<Workspace> {
  const { data } = await http.post<Workspace>('/workspaces', input)
  return data
}

export async function updateWorkspace(
  id: string,
  input: UpdateWorkspaceInput,
): Promise<Workspace> {
  const { data } = await http.patch<Workspace>(`/workspaces/${id}`, input)
  return data
}

export async function deleteWorkspace(id: string): Promise<void> {
  await http.delete(`/workspaces/${id}`)
}
