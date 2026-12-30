import { Injectable } from '@nestjs/common';
import { ERROR_CODES } from '../constants/error-codes.js';
import { UserStatus } from '../../generated/prisma/client.js';
import { PrismaErrorMapper } from '../../infrastructure/database/prisma-error.mapper.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { isRecognizedPlatformPermissionKey } from './platform-authorization.constants.js';
import type { PlatformAuthorizationResult } from './platform-authorization.types.js';

type DenialOutcome = Exclude<
  PlatformAuthorizationResult['outcome'],
  'PERMISSION_GRANTED' | 'SERVICE_FAILURE'
>;

function denied(outcome: DenialOutcome): PlatformAuthorizationResult {
  return { outcome };
}

@Injectable()
export class PlatformAuthorizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly prismaErrorMapper: PrismaErrorMapper,
  ) {}

  /**
   * Resolves platform authority only from the authenticated user id and the
   * persisted global platform RBAC chain. Request-provided roles, permissions,
   * ownership, and JWT authorization claims are never inputs.
   */
  async authorizePermission(
    userId: string,
    permissionKey: string,
  ): Promise<PlatformAuthorizationResult> {
    if (!isRecognizedPlatformPermissionKey(permissionKey)) {
      return denied('PERMISSION_NOT_RECOGNIZED');
    }

    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { status: true },
      });

      if (user === null) {
        return denied('USER_MISSING');
      }

      if (user.status === UserStatus.INACTIVE) {
        return denied('USER_INACTIVE');
      }

      if (user.status === UserStatus.SUSPENDED) {
        return denied('USER_SUSPENDED');
      }

      const roleAssignment = await this.prisma.userPlatformRole.findFirst({
        where: { userId },
        select: { userId: true },
      });

      if (roleAssignment === null) {
        return denied('NO_PLATFORM_ROLE');
      }

      // OR semantics: unknown assigned role with the exact persisted grant is enough.
      const grant = await this.prisma.userPlatformRole.findFirst({
        where: {
          userId,
          platformRole: {
            permissions: {
              some: {
                platformPermission: { key: permissionKey },
              },
            },
          },
        },
        select: { userId: true },
      });

      if (grant === null) {
        return denied('PERMISSION_NOT_GRANTED');
      }

      return {
        outcome: 'PERMISSION_GRANTED',
        context: { userId, permissionKey },
      };
    } catch (error: unknown) {
      return this.serviceFailure(error);
    }
  }

  /**
   * Returns every recognized platform permission key granted to the user via the
   * persisted global platform RBAC chain. Empty array when the user has none.
   */
  async listPermissions(userId: string): Promise<string[]> {
    try {
      const roleAssignments = await this.prisma.userPlatformRole.findMany({
        where: { userId },
        select: {
          platformRole: {
            select: {
              permissions: {
                select: {
                  platformPermission: {
                    select: { key: true },
                  },
                },
              },
            },
          },
        },
      });

      const keys = new Set<string>();
      for (const assignment of roleAssignments) {
        for (const grant of assignment.platformRole.permissions) {
          const key = grant.platformPermission.key;
          if (isRecognizedPlatformPermissionKey(key)) {
            keys.add(key);
          }
        }
      }

      return [...keys].sort();
    } catch (error: unknown) {
      return this.serviceFailureAsEmpty(error);
    }
  }

  /**
   * Returns every platform role key assigned to the user via the persisted
   * global platform RBAC chain. Empty array when the user has none.
   */
  async listRoleKeys(userId: string): Promise<string[]> {
    try {
      const assignments = await this.prisma.userPlatformRole.findMany({
        where: { userId },
        select: { platformRole: { select: { key: true } } },
      });

      const keys = new Set<string>();
      for (const assignment of assignments) {
        keys.add(assignment.platformRole.key);
      }

      return [...keys].sort();
    } catch (error: unknown) {
      return this.serviceFailureAsEmpty(error);
    }
  }

  private serviceFailureAsEmpty(error: unknown): string[] {
    this.serviceFailure(error);
    return [];
  }

  private serviceFailure(error: unknown): PlatformAuthorizationResult {
    const mapped = this.prismaErrorMapper.map(error);

    return {
      outcome: 'SERVICE_FAILURE',
      failure:
        mapped?.code === ERROR_CODES.SERVICE_UNAVAILABLE ? 'DATABASE_UNAVAILABLE' : 'UNEXPECTED',
    };
  }
}
