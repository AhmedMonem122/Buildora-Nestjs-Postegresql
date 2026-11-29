import {
  type CanActivate,
  ConflictException,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ERROR_CODES } from '../constants/error-codes.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { AuthenticatedUser } from './authenticated-user.interface.js';
import {
  INVALID_PLATFORM_AUTHORIZATION_METADATA,
  isSamePlatformAuthorizationRequirement,
  isValidPlatformAuthorizationRequirement,
  PLATFORM_AUTHORIZATION_METADATA_KEY,
} from './platform-authorization.constants.js';
import { PlatformAuthorizationService } from './platform-authorization.service.js';
import type {
  PlatformAuthorizationContext,
  PlatformAuthorizationRequirement,
  PlatformAuthorizationResult,
} from './platform-authorization.types.js';

interface PlatformRequest extends Request {
  user?: AuthenticatedUser | null;
  platformAuthorization?: PlatformAuthorizationContext;
}

@Injectable()
export class PlatformAuthorizationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authorization: PlatformAuthorizationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType<'http' | 'ws' | 'rpc'>() !== 'http') {
      return true;
    }

    const handler = context.getHandler();
    const controller = context.getClass();
    const requirement = this.readRequirement(handler, controller);

    const isPublic =
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, controller]) === true;

    if (isPublic) {
      throw this.internalFailure();
    }

    const request = context.switchToHttp().getRequest<PlatformRequest>();
    const user = request.user;

    if (user == null || typeof user.userId !== 'string' || typeof user.sessionId !== 'string') {
      throw this.invalidAccessToken();
    }

    const result = await this.authorization.authorizePermission(
      user.userId,
      requirement.permissionKey,
    );

    if (result.outcome !== 'PERMISSION_GRANTED') {
      throw this.mapOutcome(result);
    }

    if (result.context === undefined) {
      throw this.internalFailure();
    }

    request.platformAuthorization = result.context;

    return true;
  }

  private readRequirement(handler: unknown, controller: unknown): PlatformAuthorizationRequirement {
    const targets = [handler, controller] as Parameters<Reflector['getAll']>[1];
    const values = this.reflector
      .getAll<unknown[], string>(PLATFORM_AUTHORIZATION_METADATA_KEY, targets)
      .filter((value): value is unknown => value !== undefined);

    if (values.length === 0) {
      throw this.internalFailure();
    }

    const requirements: PlatformAuthorizationRequirement[] = [];

    for (const value of values) {
      if (
        value === INVALID_PLATFORM_AUTHORIZATION_METADATA ||
        !isValidPlatformAuthorizationRequirement(value)
      ) {
        throw this.internalFailure();
      }

      requirements.push(value);
    }

    const [first] = requirements;

    if (requirements.some((value) => !isSamePlatformAuthorizationRequirement(first, value))) {
      throw this.internalFailure();
    }

    return first;
  }

  private mapOutcome(result: PlatformAuthorizationResult): Error {
    switch (result.outcome) {
      case 'USER_MISSING':
        return this.invalidAccessToken();
      case 'USER_INACTIVE':
        return new ConflictException({
          code: ERROR_CODES.USER_STATE_INVALID,
          message: 'The account is no longer in an eligible state.',
        });
      case 'USER_SUSPENDED':
        return new ForbiddenException({
          code: ERROR_CODES.ACCOUNT_SUSPENDED,
          message: 'This account is suspended.',
        });
      case 'NO_PLATFORM_ROLE':
      case 'PERMISSION_NOT_RECOGNIZED':
      case 'PERMISSION_NOT_GRANTED':
        return new ForbiddenException({
          code: ERROR_CODES.FORBIDDEN,
          message: 'The requested operation is not allowed.',
        });
      case 'SERVICE_FAILURE':
        if (result.failure === 'DATABASE_UNAVAILABLE') {
          return new ServiceUnavailableException({
            code: ERROR_CODES.SERVICE_UNAVAILABLE,
            message: 'The database is temporarily unavailable. Please try again later.',
          });
        }
        return this.internalFailure();
      case 'PERMISSION_GRANTED':
      default:
        return this.internalFailure();
    }
  }

  private invalidAccessToken(): UnauthorizedException {
    return new UnauthorizedException({
      code: ERROR_CODES.INVALID_ACCESS_TOKEN,
      message: 'The access token is invalid.',
    });
  }

  private internalFailure(): InternalServerErrorException {
    return new InternalServerErrorException({
      code: ERROR_CODES.INTERNAL_ERROR,
      message: 'An unexpected error occurred.',
    });
  }
}
