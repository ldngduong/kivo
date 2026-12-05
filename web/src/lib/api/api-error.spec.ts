import { describe, expect, it } from 'vitest'
import { ApiError, getApiErrorMessage } from './api-error'

describe('ApiError', () => {
  it('extracts structured API error payload from axios-like error', () => {
    const raw = {
      response: {
        data: {
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Title is required',
          requestId: 'req-123',
        },
      },
    }

    const parsed = ApiError.fromAxiosError(raw)
    expect(parsed).toBeInstanceOf(ApiError)
    expect((parsed as ApiError).statusCode).toBe(400)
    expect((parsed as ApiError).code).toBe('VALIDATION_ERROR')
    expect((parsed as ApiError).requestId).toBe('req-123')
    expect(getApiErrorMessage(parsed, 'fallback')).toBe('Title is required')
  })

  it('falls back gracefully for plain errors and unknown values', () => {
    expect(getApiErrorMessage(new Error('Network down'), 'fallback')).toBe('Network down')
    expect(getApiErrorMessage('unexpected', 'fallback')).toBe('fallback')
    expect(ApiError.fromAxiosError('plain string').message).toBe('plain string')
  })
})
