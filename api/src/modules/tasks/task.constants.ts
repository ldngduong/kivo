/** Task priorities, mirroring the Prisma enum (kept dependency-free for DTOs). */
export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type TaskPriorityValue = (typeof TASK_PRIORITIES)[number];

/** Filter values for `GET /tasks?status=`; mapped onto `completedAt`. */
export const TASK_STATUS_FILTERS = ['open', 'completed', 'all'] as const;
export type TaskStatusFilter = (typeof TASK_STATUS_FILTERS)[number];

/** Filter values for `GET /tasks?due=`. */
export const TASK_DUE_FILTERS = [
  'overdue',
  'today',
  'upcoming',
  'none',
] as const;
export type TaskDueFilter = (typeof TASK_DUE_FILTERS)[number];

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;
export const LABEL_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
