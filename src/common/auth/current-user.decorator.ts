import { createParamDecorator, type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { ERROR_CODES } from '../constants/error-codes.js';
import type { AuthenticatedUser } from './authenticated-user.interface.js';

/**
 * Exposes the guard-populated identity. A missing value is a guard bug, not a
 * client-validation error, so it fails closed without echoing request data.
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const user = request.user;

    if (!user || typeof user.userId !== 'string' || typeof user.sessionId !== 'string') {
      throw new UnauthorizedException({
        code: ERROR_CODES.INVALID_ACCESS_TOKEN,
        message: 'The access token is invalid.',
      });
    }

    return user;
  },
);
