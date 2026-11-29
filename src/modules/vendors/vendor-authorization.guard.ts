import {
  type CanActivate,
  ConflictException,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator.js';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.interface.js';
import {
  INVALID_VENDOR_AUTHORIZATION_METADATA,
  isSameVendorAuthorizationRequirement,
  isValidVendorAuthorizationRequirement,
  VENDOR_AUTHORIZATION_METADATA_KEY,
} from './vendor-authorization.constants.js';
import { assertVendorId } from './vendor-id.validator.js';
import { VendorAuthorizationService } from './vendor-authorization.service.js';
import type {
  VendorAuthorizationContext,
  VendorAuthorizationRequirement,
  VendorAuthorizationResult,
} from './vendor-authorization.types.js';

interface VendorRequest extends Request {
  user?: AuthenticatedUser;
  vendorAuthorization?: VendorAuthorizationContext;
}

@Injectable()
export class VendorAuthorizationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authorization: VendorAuthorizationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType<'http' | 'ws' | 'rpc'>() !== 'http') {
      return true;
    }

    const handler = context.getHandler();
    const controller = context.getClass();
    const requirement = this.readRequirement(handler, controller);

    if (requirement === undefined) {
      return true;
    }

    const isPublic =
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, controller]) === true;

    if (isPublic) {
      throw this.internalFailure();
    }

    const request = context.switchToHttp().getRequest<VendorRequest>();
    const user = request.user;

    if (
      user === undefined ||
      typeof user.userId !== 'string' ||
      typeof user.sessionId !== 'string'
    ) {
      throw this.invalidAccessToken();
    }

    const vendorId = assertVendorId(request.params?.vendorId);

    let result: VendorAuthorizationResult;

    switch (requirement.kind) {
      case 'membership':
        result = await this.authorization.authorizeMembership(user.userId, vendorId);
        break;
      case 'permission':
        result = await this.authorization.authorizePermission(
          user.userId,
          vendorId,
          requirement.permissionKey,
        );
        break;
      case 'owner':
        result = await this.authorization.authorizeOwner(user.userId, vendorId);
        break;
    }

    if (!result.allowed) {
      throw this.mapOutcome(result);
    }

    if (result.context === undefined) {
      throw this.internalFailure();
    }

    request.vendorAuthorization = result.context;

    return true;
  }

  private readRequirement(
    handler: unknown,
    controller: unknown,
  ): VendorAuthorizationRequirement | undefined {
    const targets = [handler, controller] as Parameters<Reflector['getAll']>[1];
    const values = this.reflector
      .getAll<unknown[], string>(VENDOR_AUTHORIZATION_METADATA_KEY, targets)
      .filter((value): value is unknown => value !== undefined);

    if (values.length === 0) {
      return undefined;
    }

    const requirements: VendorAuthorizationRequirement[] = [];

    for (const value of values) {
      if (
        value === INVALID_VENDOR_AUTHORIZATION_METADATA ||
        !isValidVendorAuthorizationRequirement(value)
      ) {
        throw this.internalFailure();
      }

      requirements.push(value);
    }

    const [first] = requirements;

    if (requirements.some((value) => !isSameVendorAuthorizationRequirement(first, value))) {
      throw this.internalFailure();
    }

    return first;
  }

  private mapOutcome(result: VendorAuthorizationResult): Error {
    switch (result.outcome) {
      case 'VENDOR_MISSING':
      case 'VENDOR_INACTIVE':
      case 'MEMBERSHIP_MISSING_OR_INACTIVE':
        return new NotFoundException({
          code: ERROR_CODES.NOT_FOUND,
          message: 'The requested vendor resource was not found.',
        });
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
      case 'VENDOR_SUSPENDED':
        return new ForbiddenException({
          code: ERROR_CODES.FORBIDDEN,
          message: 'The vendor is not active.',
        });
      case 'ACTIVE_NON_OWNER':
      case 'PERMISSION_DENIED':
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
      case 'ACTIVE_OWNER':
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
