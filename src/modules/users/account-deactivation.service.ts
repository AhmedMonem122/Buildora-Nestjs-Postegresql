import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import type { UserStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { PasswordHasher } from '../auth/password-hasher.js';
import { passwordPolicyViolation } from '../auth/password-policy.exception.js';
import { normalizeLoginPassword, PasswordPolicyError } from '../auth/password-policy.js';
import type { DeactivateUserDto } from './dto/deactivate-user.dto.js';

interface LockedUser {
  id: string;
  status: UserStatus;
  passwordHash: string;
}

interface VendorCandidate {
  vendorId: string;
}

interface OwnerCount {
  remainingOwners: number;
  departingIsOwner: number;
}

interface AdminGuardState {
  departingIsAdmin: boolean;
  remainingAdmins: number;
}

/**
 * §12.8 reversible self-deactivation. The same User row is kept; only its
 * status/timestamp and authentication artifacts change. The canonical lock
 * order is users -> vendors -> platform_roles -> auth_tokens -> sessions ->
 * session_tokens, and the last-owner/administrator guards evaluate the
 * resulting state before any write.
 */
@Injectable()
export class AccountDeactivationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async deactivate(userId: string, dto: DeactivateUserDto): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const lockedUsers = await tx.$queryRaw<LockedUser[]>`
        SELECT id, status, password_hash AS "passwordHash"
        FROM users
        WHERE id = ${userId}::uuid
        FOR UPDATE
      `;

      const user = lockedUsers[0];

      if (!user) {
        throw this.userNotFound();
      }

      // §12.8 locked-read classification: these states already lack a live
      // session, while SUSPENDED is an administrative block on the account.
      if (user.status === 'SUSPENDED') {
        throw this.accountSuspended();
      }

      if (user.status === 'INACTIVE') {
        throw this.sessionRevoked();
      }

      if (!(await this.verifyCurrentPassword(user.passwordHash, dto.currentPassword))) {
        throw this.invalidCredentials();
      }

      // Discovery is unlocked and never authorizes; the vendor rows themselves
      // are locked in ascending id order in the next statement.
      const vendors = await tx.$queryRaw<VendorCandidate[]>`
        SELECT DISTINCT vendor_id AS "vendorId"
        FROM vendor_members
        WHERE user_id = ${userId}::uuid
          AND status = 'ACTIVE'::vendor_member_status
        ORDER BY vendor_id
      `;
      const vendorIds = vendors.map((vendor) => vendor.vendorId);

      if (vendorIds.length > 0) {
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM vendors
          WHERE id = ANY(${vendorIds}::uuid[])
          ORDER BY id
          FOR UPDATE
        `;
      }

      const offendingVendorIds: string[] = [];

      for (const vendorId of vendorIds) {
        const counts = await tx.$queryRaw<OwnerCount[]>`
          WITH owners AS (
            SELECT m.user_id
            FROM vendor_members m
            JOIN vendor_member_roles mr
              ON mr.vendor_member_id = m.id
             AND mr.vendor_id = m.vendor_id
            JOIN vendor_roles r
              ON r.id = mr.vendor_role_id
             AND r.vendor_id = m.vendor_id
            JOIN users u
              ON u.id = m.user_id
            WHERE m.vendor_id = ${vendorId}::uuid
              AND m.status = 'ACTIVE'::vendor_member_status
              AND r.is_owner
              AND u.status = 'ACTIVE'::user_status
          )
          SELECT
            count(*) FILTER (WHERE user_id <> ${userId}::uuid)::int AS "remainingOwners",
            count(*) FILTER (WHERE user_id = ${userId}::uuid)::int AS "departingIsOwner"
          FROM owners
        `;

        const owners = counts[0];

        if (owners && owners.departingIsOwner > 0 && owners.remainingOwners === 0) {
          offendingVendorIds.push(vendorId);
        }
      }

      if (offendingVendorIds.length > 0) {
        throw new ConflictException({
          code: ERROR_CODES.LAST_VENDOR_OWNER,
          message: 'The user is the last active owner of at least one vendor.',
          meta: { vendorIds: offendingVendorIds },
        });
      }

      // F2: the mutex is unconditional; the guard applies when the departing
      // user is one of the active holders of platform.admin.manage.
      const adminRoles = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM platform_roles
        WHERE id IN (
          SELECT prp.platform_role_id
          FROM platform_role_permissions prp
          JOIN platform_permissions pp ON pp.id = prp.platform_permission_id
          WHERE pp.key = 'platform.admin.manage'
        )
        ORDER BY id
        FOR UPDATE
      `;
      const adminRoleIds = adminRoles.map((role) => role.id);

      const adminGuard = await tx.$queryRaw<AdminGuardState[]>`
        SELECT
          EXISTS (
            SELECT 1 FROM user_platform_roles
            WHERE user_id = ${userId}::uuid
              AND platform_role_id = ANY(${adminRoleIds}::uuid[])
          ) AS "departingIsAdmin",
          (
            SELECT count(DISTINCT upr.user_id)::int
            FROM user_platform_roles upr
            JOIN users u ON u.id = upr.user_id
            WHERE upr.platform_role_id = ANY(${adminRoleIds}::uuid[])
              AND u.status = 'ACTIVE'::user_status
              AND upr.user_id <> ${userId}::uuid
          ) AS "remainingAdmins"
      `;

      const holderState = adminGuard[0];

      if (holderState?.departingIsAdmin && holderState.remainingAdmins === 0) {
        throw new ConflictException({
          code: ERROR_CODES.LAST_PLATFORM_ADMIN,
          message: 'The user is the last active platform administrator.',
        });
      }

      const now = new Date();
      const claimed = await tx.user.updateMany({
        where: { id: userId, status: 'ACTIVE' },
        data: { status: 'INACTIVE', deactivatedAt: now },
      });

      if (claimed.count !== 1) {
        const current = await tx.user.findUnique({
          where: { id: userId },
          select: { status: true },
        });
        throw this.stateError(current?.status);
      }

      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM auth_tokens
        WHERE user_id = ${userId}::uuid
          AND consumed_at IS NULL
          AND revoked_at IS NULL
        ORDER BY id
        FOR UPDATE
      `;

      await tx.authToken.updateMany({
        where: { userId, consumedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });

      // sessions -> session_tokens: revocation locks the parents first.
      const lockedSessions = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM sessions
        WHERE user_id = ${userId}::uuid
        ORDER BY id
        FOR UPDATE
      `;
      const sessionIds = lockedSessions.map((session) => session.id);

      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'ACCOUNT_DEACTIVATED' },
      });

      if (sessionIds.length > 0) {
        await tx.sessionToken.updateMany({
          where: {
            sessionId: { in: sessionIds },
            consumedAt: null,
            revokedAt: null,
          },
          data: { revokedAt: now },
        });
      }
    });
  }

  private async verifyCurrentPassword(hash: string, password: string): Promise<boolean> {
    try {
      return await this.passwordHasher.verifyLogin(hash, normalizeLoginPassword(password));
    } catch (error) {
      if (error instanceof PasswordPolicyError) {
        throw passwordPolicyViolation();
      }

      throw error;
    }
  }

  private stateError(status: UserStatus | undefined): HttpException {
    if (status === undefined) {
      return this.userNotFound();
    }

    return this.stateInvalid();
  }

  private stateInvalid(): HttpException {
    return new ConflictException({
      code: ERROR_CODES.USER_STATE_INVALID,
      message: 'The account is no longer in a deactivatable state.',
    });
  }

  private userNotFound(): NotFoundException {
    return new NotFoundException({
      code: ERROR_CODES.USER_NOT_FOUND,
      message: 'The user was not found.',
    });
  }

  private accountSuspended(): ForbiddenException {
    return new ForbiddenException({
      code: ERROR_CODES.ACCOUNT_SUSPENDED,
      message: 'This account is suspended.',
    });
  }

  private sessionRevoked(): UnauthorizedException {
    return new UnauthorizedException({
      code: ERROR_CODES.SESSION_REVOKED,
      message: 'The session is no longer active.',
    });
  }

  private invalidCredentials(): UnauthorizedException {
    return new UnauthorizedException({
      code: ERROR_CODES.INVALID_CREDENTIALS,
      message: 'Invalid email or password.',
    });
  }
}
