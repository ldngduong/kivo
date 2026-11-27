export interface Workspace {
  id: string
  name: string
  createdAt: string
  taskCount?: number
  boardCount?: number
  bookmarkCount?: number
}

export interface CreateWorkspaceInput {
  name: string
}

export interface UpdateWorkspaceInput {
  name?: string
}
