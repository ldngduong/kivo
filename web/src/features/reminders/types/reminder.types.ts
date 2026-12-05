export type ReminderTargetType = 'TASK' | 'BOOKMARK' | 'STANDALONE'
export type ReminderStatus = 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED' | 'CANCELLED'

export interface ReminderDto {
  id: string
  title: string
  targetType: ReminderTargetType
  targetId: string | null
  scheduledAt: string
  timezone: string
  status: ReminderStatus
  isAutoDue?: boolean
  recurrenceRule?: string | null
  recurrenceEndAt?: string | null
  lastError: string | null
  sentAt: string | null
  cancelledAt: string | null
  createdAt: string
  updatedAt: string
}

export interface ReminderDeliveryDto {
  id: string
  channelId: string
  channelType: 'EMAIL' | 'TELEGRAM'
  status: 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED'
  attemptCount: number
  lastError: string | null
  sentAt: string | null
  createdAt: string
}

export interface RemindersQueryParams {
  status?: ReminderStatus
  targetType?: ReminderTargetType
  page?: number
  limit?: number
}

export interface RemindersListResponse {
  data: ReminderDto[]
  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export interface CreateReminderInput {
  title: string
  targetType: ReminderTargetType
  targetId?: string
  scheduledAtLocal: string
  timezone: string
  recurrenceRule?: string | null
  recurrenceEndAt?: string | null
}

export interface UpdateReminderInput {
  title?: string
  scheduledAtLocal?: string
  timezone?: string
  recurrenceRule?: string | null
  recurrenceEndAt?: string | null
}

export interface SnoozeReminderInput {
  preset: '15m' | '1h' | '3h' | 'tomorrow_morning' | 'custom'
  scheduledAtLocal?: string
  timezone?: string
}
