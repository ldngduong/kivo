import { http } from '@/lib/api/http-client'

export interface ProviderStatus {
  configured: boolean
  hint: string | null
  source: 'user' | 'instance' | 'none'
}

export interface R2ProviderStatus extends ProviderStatus {
  bucket: string | null
  accountIdHint: string | null
  accessKeyIdHint: string | null
  publicBaseUrl: string | null
}

export interface FirecrawlProviderStatus extends ProviderStatus {
  apiUrl: string | null
}

export interface AiProviderStatus extends ProviderStatus {
  enabled: boolean
  provider: string | null
  baseUrl: string | null
  model: string | null
}

export interface ProviderSettingsResponse {
  email: ProviderStatus & { from: string | null; notificationEmail: string | null }
  r2: R2ProviderStatus
  firecrawl: FirecrawlProviderStatus
  ai?: AiProviderStatus
}

export interface UpdateAiInput {
  provider?: 'openai' | 'anthropic' | 'ollama' | 'openai-compatible'
  apiKey?: string
  baseUrl?: string
  model?: string
  enabled?: boolean
}

export interface UpdateR2Input {
  accountId?: string
  accessKeyId?: string
  secretAccessKey?: string
  bucket?: string
  publicBaseUrl?: string
}

export interface UpdateFirecrawlInput {
  apiKey?: string
  apiUrl?: string
}

export interface UpdateEmailInput {
  apiKey?: string
  from?: string
  notificationEmail?: string | null
}

export interface ProviderTestResponse {
  delivered: boolean
  message?: string
}

export interface ReminderItem {
  id: string
  title: string
  targetType: string
  targetId: string | null
  scheduledAt: string
  timezone: string
  status: string
  lastError: string | null
}

export async function getProviderSettings(): Promise<ProviderSettingsResponse> {
  const { data } = await http.get<ProviderSettingsResponse>('/settings/providers')
  return data
}

export async function updateR2Settings(r2: UpdateR2Input): Promise<ProviderSettingsResponse> {
  const { data } = await http.put<ProviderSettingsResponse>('/settings/providers', { r2 })
  return data
}

export async function updateEmailSettings(email: UpdateEmailInput): Promise<ProviderSettingsResponse> {
  const { data } = await http.put<ProviderSettingsResponse>('/settings/providers', { email })
  return data
}

export async function clearProviderSettings(provider: 'email' | 'r2' | 'firecrawl' | 'ai'): Promise<ProviderSettingsResponse> {
  const { data } = await http.delete<ProviderSettingsResponse>(`/settings/providers/${provider}`)
  return data
}

export async function clearR2Settings(): Promise<ProviderSettingsResponse> {
  return clearProviderSettings('r2')
}

export async function clearFirecrawlSettings(): Promise<ProviderSettingsResponse> {
  return clearProviderSettings('firecrawl')
}

export async function clearAiSettings(): Promise<ProviderSettingsResponse> {
  return clearProviderSettings('ai')
}

export async function updateFirecrawlSettings(firecrawl: UpdateFirecrawlInput): Promise<ProviderSettingsResponse> {
  const { data } = await http.put<ProviderSettingsResponse>('/settings/providers', { firecrawl })
  return data
}

export async function updateAiSettings(ai: UpdateAiInput): Promise<ProviderSettingsResponse> {
  const { data } = await http.put<ProviderSettingsResponse>('/settings/providers', { ai })
  return data
}

export async function testEmail(): Promise<ProviderTestResponse> {
  const { data } = await http.post<ProviderTestResponse>('/settings/providers/email/test')
  return data
}

export async function testFirecrawl(url?: string): Promise<ProviderTestResponse> {
  const { data } = await http.post<ProviderTestResponse>('/settings/providers/firecrawl/test', { url })
  return data
}

export interface RemindersListResponse {
  data: ReminderItem[]
  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export async function getReminders(params?: {
  status?: string
  page?: number
  limit?: number
}): Promise<RemindersListResponse> {
  const { data } = await http.get<RemindersListResponse>('/reminders', { params })
  return data
}

export async function deleteReminder(id: string): Promise<void> {
  await http.delete(`/reminders/${id}`)
}
