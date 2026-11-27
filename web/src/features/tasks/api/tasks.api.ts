import { http } from '@/lib/api/http-client'
import type {
  BoardColumnDto,
  BoardDto,
  ChecklistItemDto,
  CreateChecklistItemInput,
  CreateColumnInput,
  CreateTaskInput,
  MoveTaskInput,
  TaskDto,
  TasksListResponse,
  TasksQueryParams,
  UpdateChecklistItemInput,
  UpdateColumnInput,
  UpdateTaskInput,
} from '../types/task.types'

// Lấy danh sách Boards (kèm các Column)
export async function listBoards(): Promise<BoardDto[]> {
  const { data } = await http.get<BoardDto[]>('/boards')
  return data
}

// Lấy danh sách Tasks (có lọc theo boardId, columnId, search...)
export async function listTasks(params: TasksQueryParams): Promise<TasksListResponse> {
  const { data } = await http.get<TasksListResponse>('/tasks', { params })
  return data
}

// Lấy chi tiết một Task theo ID
export async function getTask(id: string): Promise<TaskDto> {
  const { data } = await http.get<TaskDto>(`/tasks/${id}`)
  return data
}

// Tạo Task mới
export async function createTask(input: CreateTaskInput): Promise<TaskDto> {
  const { data } = await http.post<TaskDto>('/tasks', input)
  return data
}

// Cập nhật Task
export async function updateTask(id: string, input: UpdateTaskInput): Promise<TaskDto> {
  const { data } = await http.patch<TaskDto>(`/tasks/${id}`, input)
  return data
}

// Xóa Task
export async function deleteTask(id: string): Promise<void> {
  await http.delete(`/tasks/${id}`)
}

// Lưu trữ Task
export async function archiveTask(id: string): Promise<TaskDto> {
  const { data } = await http.post<TaskDto>(`/tasks/${id}/archive`)
  return data
}

// Khôi phục Task đã lưu trữ
export async function restoreTask(id: string): Promise<TaskDto> {
  const { data } = await http.post<TaskDto>(`/tasks/${id}/restore`)
  return data
}

// Di chuyển Task (Đổi cột hoặc đổi thứ tự)
export async function moveTask(id: string, input: MoveTaskInput): Promise<TaskDto> {
  const { data } = await http.post<TaskDto>(`/tasks/${id}/move`, input)
  return data
}

// Thêm mục việc mới vào Checklist của Task
export async function addChecklistItem(
  taskId: string,
  input: CreateChecklistItemInput,
): Promise<ChecklistItemDto> {
  const { data } = await http.post<ChecklistItemDto>(`/tasks/${taskId}/checklist`, input)
  return data
}

// Cập nhật mục Checklist (đánh dấu hoàn thành, đổi text)
export async function updateChecklistItem(
  itemId: string,
  input: UpdateChecklistItemInput,
): Promise<ChecklistItemDto> {
  const { data } = await http.patch<ChecklistItemDto>(`/checklist-items/${itemId}`, input)
  return data
}

// Xóa một mục Checklist
export async function deleteChecklistItem(itemId: string): Promise<void> {
  await http.delete(`/checklist-items/${itemId}`)
}

// Tạo Cột mới cho Board
export async function createColumn(
  boardId: string,
  input: CreateColumnInput,
): Promise<BoardColumnDto> {
  const { data } = await http.post<BoardColumnDto>(`/boards/${boardId}/columns`, input)
  return data
}

// Cập nhật Cột (đổi tên hoặc đổi vị trí)
export async function updateColumn(
  columnId: string,
  input: UpdateColumnInput,
): Promise<BoardColumnDto> {
  const { data } = await http.patch<BoardColumnDto>(`/columns/${columnId}`, input)
  return data
}

// Xóa Cột
export async function deleteColumn(columnId: string): Promise<void> {
  await http.delete(`/columns/${columnId}`)
}
