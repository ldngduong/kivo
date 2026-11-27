export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'

export interface BoardColumnDto {
  id: string
  name: string
  position: number
  taskCount?: number
}

export interface BoardDto {
  id: string
  name: string
  position: number
  columns: BoardColumnDto[]
  createdAt: string
  updatedAt: string
}

export interface TaskLabelDto {
  id: string
  name: string
  color: string
}

export interface ChecklistItemDto {
  id: string
  text: string
  imageUrl: string | null
  completed: boolean
  position: number
}

export interface CreateChecklistItemInput {
  text: string
  imageUrl?: string | null
  position?: number
}

export interface UpdateChecklistItemInput {
  text?: string
  imageUrl?: string | null
  completed?: boolean
  position?: number
}

export interface TaskDto {
  id: string
  boardId: string
  columnId: string
  title: string
  description: string | null
  imageUrl: string | null
  priority: TaskPriority
  position: number
  dueAt: string | null
  completedAt: string | null
  isCompleted: boolean
  archivedAt: string | null
  isArchived: boolean
  labels: TaskLabelDto[]
  checklist: ChecklistItemDto[]
  bookmarkIds: string[]
  createdAt: string
  updatedAt: string
}

export interface TasksListResponse {
  data: TaskDto[]
  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export interface CreateTaskInput {
  boardId: string
  columnId: string
  title: string
  description?: string
  imageUrl?: string | null
  priority?: TaskPriority
  dueAt?: string | null
  labelIds?: string[]
  bookmarkIds?: string[]
}

export interface UpdateTaskInput {
  title?: string
  description?: string | null
  imageUrl?: string | null
  priority?: TaskPriority
  dueAt?: string | null
  isCompleted?: boolean
  columnId?: string
  labelIds?: string[]
  bookmarkIds?: string[]
}

export interface MoveTaskInput {
  columnId: string
  index: number
  afterTaskId?: string
  beforeTaskId?: string
}

export interface CreateColumnInput {
  name: string
  position?: number
}

export interface UpdateColumnInput {
  name?: string
  position?: number
}

export interface TasksQueryParams {
  boardId?: string
  columnId?: string
  labelId?: string
  status?: 'open' | 'completed' | 'all'
  search?: string
  archived?: boolean
  page?: number
  limit?: number
}
