import {
  createParamDecorator,
  type ExecutionContext,
  InternalServerErrorException,
} from '@nestjs/common';
import type {
  RequestWithContext,
  SessionRecord,
} from '../types/request-context.js';

/** Injects the server-side session that authenticated the request. */
export const CurrentSession = createParamDecorator(
  (_data: unknown, context: ExecutionContext): SessionRecord => {
    const request = context.switchToHttp().getRequest<RequestWithContext>();
    if (!request.session) {
      throw new InternalServerErrorException(
        'CurrentSession used on an unauthenticated route',
      );
    }
    return request.session;
  },
);
