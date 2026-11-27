import {
  createParamDecorator,
  type ExecutionContext,
  InternalServerErrorException,
} from '@nestjs/common';
import type {
  RequestWithContext,
  SessionUser,
} from '../types/request-context.js';

/**
 * Injects the authenticated owner, or one of its properties.
 * Routes are already guarded, so a missing user is a programming error.
 */
export const CurrentUser = createParamDecorator(
  (property: keyof SessionUser | undefined, context: ExecutionContext) => {
    const request = context.switchToHttp().getRequest<RequestWithContext>();
    const user = request.user;
    if (!user) {
      throw new InternalServerErrorException(
        'CurrentUser used on an unauthenticated route',
      );
    }
    return property ? user[property] : user;
  },
);
