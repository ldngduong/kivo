import { http } from '@/lib/api/http-client'
import type {
  ChangePasswordInput,
  CurrentUser,
  LoginInput,
  SetupInput,
  SetupStatusResponse,
  UpdateProfileInput,
} from '../types/auth.types'

export async function getSetupStatus(): Promise<SetupStatusResponse> {
  const { data } = await http.get<SetupStatusResponse>('/auth/setup-status')
  return data
}

export async function setupApi(input: SetupInput): Promise<CurrentUser> {
  const { data } = await http.post<CurrentUser>('/auth/setup', input)
  return data
}

export async function getCurrentUser(): Promise<CurrentUser> {
  const { data } = await http.get<CurrentUser>('/auth/me')
  return data
}

export async function updateMeApi(input: UpdateProfileInput): Promise<CurrentUser> {
  const { data } = await http.patch<CurrentUser>('/auth/me', input)
  return data
}

export async function changePasswordApi(input: ChangePasswordInput): Promise<void> {
  await http.post('/auth/password', input)
}

export async function loginApi(input: LoginInput): Promise<CurrentUser> {
  const { data } = await http.post<CurrentUser>('/auth/login', input)
  return data
}

export async function logoutApi(): Promise<void> {
  await http.post('/auth/logout')
}
