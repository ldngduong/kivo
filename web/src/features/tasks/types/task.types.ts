export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'

export interface BoardColumnDto {
  id: string
  name: string
  position: number
  isDoneColumn?: boolean
  taskCount?: number
}

export interface CreateBoardInput {
  name: string
  columns?: string[]
}

export interface UpdateBoardInput {
  name?: string
  position?: number
}

export interface CreateLabelInput {
  name: string
  color: string
}

export interface UpdateLabelInput {
  name?: string
  color?: string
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
  startAt?: string | null
  dueAt: string | null
  recurrenceRule?: string | null
  recurrenceAnchor?: string | null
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
  startAt?: string | null
  dueAt?: string | null
  recurrenceRule?: string | null
  recurrenceAnchor?: 'DUE_DATE' | 'COMPLETION_DATE' | null
  labelIds?: string[]
  bookmarkIds?: string[]
}

export interface UpdateTaskInput {
  title?: string
  description?: string | null
  imageUrl?: string | null
  priority?: TaskPriority
  startAt?: string | null
  dueAt?: string | null
  recurrenceRule?: string | null
  recurrenceAnchor?: 'DUE_DATE' | 'COMPLETION_DATE' | null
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
  isDoneColumn?: boolean
}

export interface UpdateColumnInput {
  name?: string
  position?: number
  isDoneColumn?: boolean
}

export type TaskDueFilter = 'overdue' | 'today' | 'upcoming' | 'none'

export interface TasksQueryParams {
  boardId?: string
  columnId?: string
  labelId?: string
  priority?: TaskPriority
  due?: TaskDueFilter
  status?: 'open' | 'completed' | 'all'
  search?: string
  archived?: boolean
  page?: number
  limit?: number
}
