import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { hashValidatedPassword } from '../auth/password-hash.util.js';
import { PasswordHasher } from '../auth/password-hasher.js';
import { passwordPolicyViolation } from '../auth/password-policy.exception.js';
import { normalizeLoginPassword, PasswordPolicyError } from '../auth/password-policy.js';
import type { ChangePasswordDto } from './dto/change-password.dto.js';

interface LockedUser {
  id: string;
  passwordHash: string;
}

/**
 * §12.5: the current credential is verified under the users row lock, then the
 * hash, reset-token invalidation, and other-session revocation commit together.
 */
@Injectable()
export class PasswordChangeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async changePassword(
    userId: string,
    currentSessionId: string,
    dto: ChangePasswordDto,
  ): Promise<void> {
    const newPasswordHash = await hashValidatedPassword(this.passwordHasher, dto.newPassword);

    await this.prisma.$transaction(async (tx) => {
      const lockedUsers = await tx.$queryRaw<LockedUser[]>`
        SELECT id, password_hash AS "passwordHash"
        FROM users
        WHERE id = ${userId}::uuid
        FOR UPDATE
      `;

      const user = lockedUsers[0];

      if (!user) {
        throw this.userNotFound();
      }

      if (!(await this.verifyCurrentPassword(user.passwordHash, dto.currentPassword))) {
        throw this.invalidCredentials();
      }

      const now = new Date();

      await tx.user.update({
        where: { id: userId },
        data: { passwordHash: newPasswordHash, passwordChangedAt: now },
      });

      await tx.authToken.updateMany({
        where: {
          userId,
          type: 'PASSWORD_RESET',
          consumedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });

      // sessions -> session_tokens: the caller's session is deliberately left
      // live, so only the other sessions are locked and revoked.
      const lockedSessions = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM sessions
        WHERE user_id = ${userId}::uuid
          AND id <> ${currentSessionId}::uuid
        ORDER BY id
        FOR UPDATE
      `;

      await tx.session.updateMany({
        where: { userId, id: { not: currentSessionId }, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'PASSWORD_CHANGED' },
      });

      const sessionIds = lockedSessions.map((session) => session.id);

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

  private userNotFound(): NotFoundException {
    return new NotFoundException({
      code: ERROR_CODES.USER_NOT_FOUND,
      message: 'The user was not found.',
    });
  }

  private invalidCredentials(): UnauthorizedException {
    return new UnauthorizedException({
      code: ERROR_CODES.INVALID_CREDENTIALS,
      message: 'Invalid email or password.',
    });
  }
}
