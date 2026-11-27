export interface ApiErrorDetail {
  field?: string
  message: string
}

export interface ApiErrorResponse {
  statusCode: number
  code: string
  message: string
  details?: ApiErrorDetail[]
  requestId?: string
}

export class ApiError extends Error {
  readonly statusCode: number
  readonly code: string
  readonly details?: ApiErrorDetail[]
  readonly requestId?: string

  constructor(error: ApiErrorResponse) {
    super(error.message)
    this.name = 'ApiError'
    this.statusCode = error.statusCode
    this.code = error.code
    this.details = error.details
    this.requestId = error.requestId
  }

  static fromAxiosError(error: unknown): ApiError | Error {
    if (
      typeof error === 'object' &&
      error !== null &&
      'response' in error &&
      typeof (error as { response?: { data?: unknown } }).response?.data === 'object'
    ) {
      const data = (error as { response: { data: ApiErrorResponse } }).response.data
      if (data && typeof data.statusCode === 'number' && typeof data.code === 'string') {
        return new ApiError(data)
      }
    }
    if (error instanceof Error) {
      return error
    }
    return new Error(String(error))
  }
}

export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.message) {
    return error.message
  }
  if (error instanceof Error && error.message) {
    return error.message
  }
  return fallback
}
