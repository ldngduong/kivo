import { HttpException, HttpStatus } from '@nestjs/common';

/** Stable, machine-readable error codes. Documented in OpenAPI. */
export const ErrorCode = {
  ValidationFailed: 'VALIDATION_FAILED',
  BadRequest: 'BAD_REQUEST',
  Unauthenticated: 'UNAUTHENTICATED',
  InvalidCredentials: 'INVALID_CREDENTIALS',
  Forbidden: 'FORBIDDEN',
  NotFound: 'NOT_FOUND',
  WorkspaceNotFound: 'WORKSPACE_NOT_FOUND',
  Conflict: 'CONFLICT',
  InstallCompleted: 'INSTALL_COMPLETED',
  PayloadTooLarge: 'PAYLOAD_TOO_LARGE',
  UnsupportedMediaType: 'UNSUPPORTED_MEDIA_TYPE',
  MethodNotAllowed: 'METHOD_NOT_ALLOWED',
  RateLimited: 'RATE_LIMITED',
  Internal: 'INTERNAL_ERROR',
  ChannelNotConfigured: 'CHANNEL_NOT_CONFIGURED',
  ChannelNotVerified: 'CHANNEL_NOT_VERIFIED',
  ChannelUnreachable: 'CHANNEL_UNREACHABLE',
  ChannelAlreadyVerified: 'CHANNEL_ALREADY_VERIFIED',
  TooManyAttempts: 'TOO_MANY_ATTEMPTS',
  PreviewFailed: 'PREVIEW_FAILED',
  InvalidTarget: 'INVALID_REMINDER_TARGET',
  TimezoneInvalid: 'TIMEZONE_INVALID',
  ScheduleInPast: 'SCHEDULE_IN_PAST',
  ColumnNotEmpty: 'COLUMN_NOT_EMPTY',
  DuplicateResource: 'DUPLICATE_RESOURCE',
  UnsupportedUrl: 'UNSUPPORTED_URL',
  BlockedUrl: 'BLOCKED_URL',
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

/**
 * Errors raised by services and policies. Carries a stable `code` and optional
 * structured `details`; the global filter turns it into the documented envelope.
 */
export class AppException extends HttpException {
  constructor(
    readonly code: string,
    message: string,
    status: HttpStatus,
    readonly details?: unknown,
  ) {
    super({ code, message, details }, status);
  }
}

export const badRequest = (
  message: string,
  details?: unknown,
  code: string = ErrorCode.BadRequest,
): AppException =>
  new AppException(code, message, HttpStatus.BAD_REQUEST, details);

export const unauthenticated = (
  message = 'Authentication required',
): AppException =>
  new AppException(ErrorCode.Unauthenticated, message, HttpStatus.UNAUTHORIZED);

export const forbidden = (
  message = 'You do not have access to this resource',
  code: string = ErrorCode.Forbidden,
): AppException => new AppException(code, message, HttpStatus.FORBIDDEN);

export const notFound = (
  message = 'Resource not found',
  code: string = ErrorCode.NotFound,
): AppException => new AppException(code, message, HttpStatus.NOT_FOUND);

export const conflict = (
  message: string,
  code: string = ErrorCode.Conflict,
  details?: unknown,
): AppException =>
  new AppException(code, message, HttpStatus.CONFLICT, details);

export const validationFailed = (
  message: string,
  details: unknown,
): AppException =>
  new AppException(
    ErrorCode.ValidationFailed,
    message,
    HttpStatus.BAD_REQUEST,
    details,
  );
