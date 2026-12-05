import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { ApiError } from './api-error'

interface ExtendedAxiosRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean
}

export const httpClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  withCredentials: true,
  timeout: 15_000,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Danh sách endpoint không đính kèm X-Workspace-Id và không được tự động refresh
const AUTH_BYPASS_URLS = [
  '/auth/login',
  '/auth/setup',
  '/auth/setup-status',
  '/auth/refresh',
  '/auth/logout',
]

// Tự động đính kèm ngôn ngữ (Accept-Language) và Workspace ID vào request
httpClient.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    // Đính kèm ngôn ngữ của người dùng
    const currentLocale = localStorage.getItem('kivo-locale') || 'vi'
    config.headers['Accept-Language'] = currentLocale

    const requestUrl = config.url || ''
    const isAuthRoute = AUTH_BYPASS_URLS.some((url) => requestUrl.includes(url))
    const isAuthMe = requestUrl === '/auth/me' || requestUrl.startsWith('/auth/me?')
    const isWorkspaceListGet =
      requestUrl === '/workspaces' && (config.method ?? 'get').toLowerCase() === 'get'
    if (!isAuthRoute && !isAuthMe && !isWorkspaceListGet) {
      const activeWorkspaceId = localStorage.getItem('kivo_current_workspace_id')
      if (activeWorkspaceId && !config.headers['X-Workspace-Id']) {
        config.headers['X-Workspace-Id'] = activeWorkspaceId
      }
    }
  }
  return config
})

// Quản lý hàng đợi khi có nhiều request đồng thời bị 401
let isRefreshing = false
let failedQueue: Array<{
  resolve: (value?: unknown) => void
  reject: (reason?: unknown) => void
}> = []

function processQueue(error: Error | null) {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error)
    } else {
      prom.resolve()
    }
  })
  failedQueue = []
}


httpClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as ExtendedAxiosRequestConfig | undefined

    if (!originalRequest) {
      return Promise.reject(ApiError.fromAxiosError(error))
    }

    const requestUrl = originalRequest.url || ''
    const isBypassUrl = AUTH_BYPASS_URLS.some((url) => requestUrl.includes(url))

    // Nếu mã lỗi là 401 và không nằm trong danh sách bypass
    if (error.response?.status === 401 && !isBypassUrl) {
      if (originalRequest._retry) {
        return Promise.reject(ApiError.fromAxiosError(error))
      }

      if (isRefreshing) {
        originalRequest._retry = true
        // Đã có request khác đang thực hiện refresh -> xếp hàng đợi
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject })
        })
          .then(() => httpClient(originalRequest))
          .catch((err) => Promise.reject(ApiError.fromAxiosError(err)))
      }

      originalRequest._retry = true
      isRefreshing = true

      try {
        // Gọi endpoint xoay vòng refresh cookie (server-side session refresh)
        await httpClient.post('/auth/refresh')
        processQueue(null)
        return httpClient(originalRequest)
      } catch (refreshError) {
        processQueue(refreshError instanceof Error ? refreshError : new Error('Refresh failed'))
        // Bắn event để Router/Auth Store bắt được và chuyển trang sang /login
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('auth:expired'))
        }
        return Promise.reject(ApiError.fromAxiosError(refreshError))
      } finally {
        isRefreshing = false
      }
    }

    const apiErr = ApiError.fromAxiosError(error)
    if (
      apiErr instanceof ApiError &&
      apiErr.statusCode === 404 &&
      apiErr.code === 'WORKSPACE_NOT_FOUND' &&
      typeof window !== 'undefined' &&
      originalRequest.headers?.['X-Workspace-Id']
    ) {
      localStorage.removeItem('kivo_current_workspace_id')
      window.dispatchEvent(new CustomEvent('workspace:missing'))
    }

    return Promise.reject(apiErr)
  },
)

export const http = httpClient
