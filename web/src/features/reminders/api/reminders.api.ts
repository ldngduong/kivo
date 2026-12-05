import { http } from '@/lib/api/http-client'
import type {
  CreateReminderInput,
  ReminderDeliveryDto,
  ReminderDto,
  RemindersListResponse,
  RemindersQueryParams,
  SnoozeReminderInput,
  UpdateReminderInput,
} from '../types/reminder.types'

export async function listReminders(params?: RemindersQueryParams): Promise<RemindersListResponse> {
  const { data } = await http.get<RemindersListResponse>('/reminders', { params })
  return data
}

export async function createReminder(input: CreateReminderInput): Promise<ReminderDto> {
  const { data } = await http.post<ReminderDto>('/reminders', input)
  return data
}

export async function updateReminder(id: string, input: UpdateReminderInput): Promise<ReminderDto> {
  const { data } = await http.patch<ReminderDto>(`/reminders/${id}`, input)
  return data
}

export async function cancelReminder(id: string): Promise<void> {
  await http.delete(`/reminders/${id}`)
}

export async function snoozeReminder(id: string, input: SnoozeReminderInput): Promise<ReminderDto> {
  const { data } = await http.post<ReminderDto>(`/reminders/${id}/snooze`, input)
  return data
}

export async function listReminderDeliveries(id: string): Promise<ReminderDeliveryDto[]> {
  const { data } = await http.get<ReminderDeliveryDto[]>(`/reminders/${id}/deliveries`)
  return data
}
