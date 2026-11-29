import { BadRequestException, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { hashToken, isOpaqueToken } from './auth-token.service.js';
import { hashValidatedPassword } from './password-hash.util.js';
import { PasswordHasher } from './password-hasher.js';

interface TokenLookup {
  id: string;
  userId: string;
  type: string;
}

interface LockedUser {
  id: string;
  passwordChangedAt: Date | null;
}

interface TokenState {
  userId: string;
  type: string;
  consumedAt: Date | null;
  revokedAt: Date | null;
  expiresAt: Date;
  createdAt: Date;
}

export interface ResetPasswordInput {
  token: string;
  newPassword: string;
}

/**
 * §12.6 reset consumption. The token hash locates the owning user without a
 * lock; inside the transaction the users row is locked before the token is
 * re-read and conditionally claimed. Every unusable token has the same response.
 */
@Injectable()
export class PasswordResetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async resetPassword(input: ResetPasswordInput): Promise<void> {
    // A rejected policy value never reaches Argon2 or the database. Hashing
    // before the lookup also keeps invalid tokens from creating a timing split.
    const passwordHash = await hashValidatedPassword(this.passwordHasher, input.newPassword);

    if (!isOpaqueToken(input.token)) {
      throw this.invalidToken();
    }

    const lookup = await this.prisma.authToken.findUnique({
      where: { tokenHash: hashToken(input.token) },
      select: { id: true, userId: true, type: true },
    });

    if (!lookup || !this.isResetToken(lookup)) {
      throw this.invalidToken();
    }

    await this.prisma.$transaction(async (tx) => {
      const lockedUsers = await tx.$queryRaw<LockedUser[]>`
        SELECT id, password_changed_at AS "passwordChangedAt"
        FROM users
        WHERE id = ${lookup.userId}::uuid
        FOR UPDATE
      `;

      if (lockedUsers.length !== 1) {
        throw this.invalidToken();
      }

      const current = await tx.authToken.findUnique({
        where: { id: lookup.id },
        select: {
          userId: true,
          type: true,
          consumedAt: true,
          revokedAt: true,
          expiresAt: true,
          createdAt: true,
        },
      });

      if (
        !current ||
        !this.isUsableToken(current, lookup.userId, lockedUsers[0].passwordChangedAt)
      ) {
        throw this.invalidToken();
      }

      const now = new Date();
      const claimed = await tx.authToken.updateMany({
        where: {
          id: lookup.id,
          consumedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });

      if (claimed.count !== 1) {
        throw this.invalidToken();
      }

      await tx.user.update({
        where: { id: lookup.userId },
        data: { passwordHash, passwordChangedAt: now },
      });

      await tx.authToken.updateMany({
        where: {
          userId: lookup.userId,
          type: 'PASSWORD_RESET',
          consumedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });

      // sessions -> session_tokens: lock parents first, then their children.
      const lockedSessions = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM sessions
        WHERE user_id = ${lookup.userId}::uuid
        ORDER BY id
        FOR UPDATE
      `;

      await tx.session.updateMany({
        where: { userId: lookup.userId, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'PASSWORD_RESET' },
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

  private isResetToken(token: TokenLookup | TokenState): boolean {
    return token.type === 'PASSWORD_RESET';
  }

  private isUsableToken(
    token: TokenState,
    expectedUserId: string,
    passwordChangedAt: Date | null,
  ): boolean {
    return (
      this.isResetToken(token) &&
      token.userId === expectedUserId &&
      token.consumedAt === null &&
      token.revokedAt === null &&
      token.expiresAt.getTime() > Date.now() &&
      (passwordChangedAt === null || token.createdAt.getTime() > passwordChangedAt.getTime())
    );
  }

  private invalidToken(): BadRequestException {
    return new BadRequestException({
      code: ERROR_CODES.INVALID_TOKEN,
      message: 'The token is invalid or has expired.',
    });
  }
}
