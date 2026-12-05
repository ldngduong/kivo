import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { AppException, ErrorCode } from '../errors/app-exception.js';
import type { RequestWithContext } from '../types/request-context.js';
import { describeError, redactSecretsUnlimited } from '../utils/redact.js';
import { resolveLocale, type SupportedLocale } from '../i18n/locale.helper.js';
import { translate } from '../i18n/messages.js';

const STATUS_CODES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: ErrorCode.BadRequest,
  [HttpStatus.UNAUTHORIZED]: ErrorCode.Unauthenticated,
  [HttpStatus.FORBIDDEN]: ErrorCode.Forbidden,
  [HttpStatus.NOT_FOUND]: ErrorCode.NotFound,
  [HttpStatus.METHOD_NOT_ALLOWED]: ErrorCode.MethodNotAllowed,
  [HttpStatus.CONFLICT]: ErrorCode.Conflict,
  [HttpStatus.PAYLOAD_TOO_LARGE]: ErrorCode.PayloadTooLarge,
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: ErrorCode.UnsupportedMediaType,
  [HttpStatus.TOO_MANY_REQUESTS]: ErrorCode.RateLimited,
};

export interface ErrorEnvelope {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  requestId: string;
}

/**
 * Every error leaves the API in one shape:
 * `{ statusCode, code, message, details?, requestId }`.
 * 5xx errors are logged with their stack and never leak internals to clients.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<RequestWithContext>();

    if (response.headersSent) {
      return;
    }

    const requestId = typeof request.id === 'string' ? request.id : 'unknown';
    const locale = resolveLocale(request.headers?.['accept-language']);
    const envelope = this.toEnvelope(exception, requestId, locale);

    if (envelope.statusCode >= 500) {
      this.logger.error(
        {
          requestId,
          method: request.method,
          path: request.originalUrl,
          statusCode: envelope.statusCode,
          code: envelope.code,
          err:
            exception instanceof Error ? describeError(exception) : undefined,
          stack:
            exception instanceof Error && exception.stack
              ? redactSecretsUnlimited(exception.stack)
              : undefined,
        },
        'Unhandled request error',
      );
    }

    response.status(envelope.statusCode).json(envelope);
  }

  private toEnvelope(
    exception: unknown,
    requestId: string,
    locale: SupportedLocale = 'vi',
  ): ErrorEnvelope {
    if (exception instanceof AppException) {
      const payload = exception.getResponse() as {
        message?: string;
        details?: unknown;
      };
      const rawMessage = payload.message ?? exception.message;
      const isGenericHttpCode =
        exception.code === ErrorCode.BadRequest ||
        exception.code === ErrorCode.NotFound ||
        exception.code === ErrorCode.Conflict ||
        exception.code === ErrorCode.Forbidden;
      const directTranslation = translate(rawMessage, locale, '');
      const localizedMessage =
        directTranslation ||
        (isGenericHttpCode && rawMessage
          ? rawMessage
          : translate(exception.code, locale, rawMessage));

      return {
        statusCode: exception.getStatus(),
        code: exception.code,
        message: localizedMessage,
        details: payload.details,
        requestId,
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const hasMessageObject =
        typeof body === 'object' && body !== null && 'message' in body;
      const rawMessage = hasMessageObject
        ? (body as { message: unknown }).message
        : body;
      const messages = Array.isArray(rawMessage)
        ? rawMessage.map(String)
        : [String(rawMessage)];

      let finalMessage = messages.join('; ') || exception.message;
      if (status === HttpStatus.TOO_MANY_REQUESTS) {
        finalMessage = translate(ErrorCode.RateLimited, locale);
      } else if (translate(finalMessage, locale, '')) {
        finalMessage = translate(finalMessage, locale);
      }

      return {
        statusCode: status,
        code: STATUS_CODES[status] ?? `HTTP_${status}`,
        message: finalMessage,
        requestId,
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: ErrorCode.Internal,
      message: translate(ErrorCode.Internal, locale),
      requestId,
    };
  }
}
