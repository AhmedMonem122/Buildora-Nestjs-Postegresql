import { Injectable } from '@nestjs/common';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { UserStatus, VendorMemberStatus, VendorStatus } from '../../generated/prisma/client.js';
import { PrismaErrorMapper } from '../../infrastructure/database/prisma-error.mapper.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { isRecognizedVendorPermissionKey } from './vendor-authorization.constants.js';
import type {
  VendorAuthorizationContext,
  VendorAuthorizationFailureReason,
  VendorAuthorizationResult,
} from './vendor-authorization.types.js';

function result(
  outcome: VendorAuthorizationResult['outcome'],
  allowed: boolean,
  context?: VendorAuthorizationContext,
  failure?: VendorAuthorizationFailureReason,
): VendorAuthorizationResult {
  return {
    outcome,
    allowed,
    ...(context === undefined ? {} : { context }),
    ...(failure === undefined ? {} : { failure }),
  };
}

@Injectable()
export class VendorAuthorizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly prismaErrorMapper: PrismaErrorMapper,
  ) {}

  /** Membership check: active tenant membership is sufficient. */
  async authorizeMembership(userId: string, vendorId: string): Promise<VendorAuthorizationResult> {
    return this.evaluateSubject(userId, vendorId);
  }

  /** Owner check: only ACTIVE_OWNER is an allowed outcome. */
  async authorizeOwner(userId: string, vendorId: string): Promise<VendorAuthorizationResult> {
    const subject = await this.evaluateSubject(userId, vendorId);

    return subject.outcome === 'ACTIVE_NON_OWNER' ? { ...subject, allowed: false } : subject;
  }

  /**
   * Permission check: terminal subject outcomes never fall through. Only
   * ACTIVE_NON_OWNER proceeds to persisted grant resolution; ACTIVE_OWNER may
   * bypass grants for exact recognized keys only.
   */
  async authorizePermission(
    userId: string,
    vendorId: string,
    permissionKey: string,
  ): Promise<VendorAuthorizationResult> {
    const subject = await this.evaluateSubject(userId, vendorId);

    if (subject.outcome !== 'ACTIVE_OWNER' && subject.outcome !== 'ACTIVE_NON_OWNER') {
      return subject;
    }

    const context = subject.context;

    if (!isRecognizedVendorPermissionKey(permissionKey)) {
      return result('PERMISSION_DENIED', false, context);
    }

    if (subject.outcome === 'ACTIVE_OWNER') {
      return result('PERMISSION_GRANTED', true, context);
    }

    if (context === undefined) {
      return result('SERVICE_FAILURE', false, undefined, 'UNEXPECTED');
    }

    try {
      const grant = await this.prisma.vendorMember.findFirst({
        where: {
          id: context.membershipId,
          vendorId,
          userId,
          status: VendorMemberStatus.ACTIVE,
          roles: {
            some: {
              vendorId,
              vendorRole: {
                vendorId,
                isOwner: false,
                permissions: {
                  some: {
                    vendorId,
                    permission: { key: permissionKey },
                  },
                },
              },
            },
          },
        },
        select: { id: true },
      });

      return result(grant ? 'PERMISSION_GRANTED' : 'PERMISSION_DENIED', grant !== null, context);
    } catch (error: unknown) {
      return this.serviceFailure(error);
    }
  }

  /** Resolves vendor, user, membership, and ownership in the approved order. */
  private async evaluateSubject(
    userId: string,
    vendorId: string,
  ): Promise<VendorAuthorizationResult> {
    try {
      const vendor = await this.prisma.vendor.findUnique({
        where: { id: vendorId },
        select: { status: true },
      });

      if (vendor === null) {
        return result('VENDOR_MISSING', false);
      }

      if (vendor.status === VendorStatus.INACTIVE) {
        return result('VENDOR_INACTIVE', false);
      }

      if (vendor.status === VendorStatus.SUSPENDED) {
        return result('VENDOR_SUSPENDED', false);
      }

      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { status: true },
      });

      if (user === null) {
        return result('USER_MISSING', false);
      }

      if (user.status === UserStatus.INACTIVE) {
        return result('USER_INACTIVE', false);
      }

      if (user.status === UserStatus.SUSPENDED) {
        return result('USER_SUSPENDED', false);
      }

      const membership = await this.prisma.vendorMember.findFirst({
        where: {
          vendorId,
          userId,
          status: VendorMemberStatus.ACTIVE,
        },
        select: { id: true },
      });

      if (membership === null) {
        return result('MEMBERSHIP_MISSING_OR_INACTIVE', false);
      }

      const baseContext: Omit<VendorAuthorizationContext, 'isOwner'> = {
        userId,
        vendorId,
        vendorStatus: vendor.status,
        membershipId: membership.id,
      };

      const ownerAssignment = await this.prisma.vendorMember.findFirst({
        where: {
          id: membership.id,
          vendorId,
          userId,
          status: VendorMemberStatus.ACTIVE,
          roles: {
            some: {
              vendorId,
              vendorRole: {
                vendorId,
                isOwner: true,
              },
            },
          },
        },
        select: { id: true },
      });

      const isOwner = ownerAssignment !== null;
      const context: VendorAuthorizationContext = { ...baseContext, isOwner };

      return result(isOwner ? 'ACTIVE_OWNER' : 'ACTIVE_NON_OWNER', true, context);
    } catch (error: unknown) {
      return this.serviceFailure(error);
    }
  }

  private serviceFailure(error: unknown): VendorAuthorizationResult {
    const mapped = this.prismaErrorMapper.map(error);

    return result(
      'SERVICE_FAILURE',
      false,
      undefined,
      mapped?.code === ERROR_CODES.SERVICE_UNAVAILABLE ? 'DATABASE_UNAVAILABLE' : 'UNEXPECTED',
    );
  }
}
