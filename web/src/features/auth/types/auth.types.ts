export interface CurrentUser {
  id: string
  email: string
  displayName: string
  timezone: string
  preferredLocale?: 'vi' | 'en'
  workspace: {
    id: string
    name: string
  }
  workspaces?: Array<{
    id: string
    name: string
  }>
  createdAt: string
}

export interface UpdateProfileInput {
  displayName?: string
  timezone?: string
  preferredLocale?: 'vi' | 'en'
}

export interface ChangePasswordInput {
  currentPassword: string
  newPassword: string
}

export interface SetupStatusResponse {
  installed: boolean
  requiresInstallToken?: boolean
}

export interface LoginInput {
  email: string
  password: string
}

export interface SetupInput {
  email: string
  password: string
  displayName: string
  timezone: string
  setupToken?: string
}
