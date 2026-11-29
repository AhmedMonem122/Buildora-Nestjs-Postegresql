import { BadRequestException, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { hashToken, isOpaqueToken } from './auth-token.service.js';

interface TokenLookup {
  id: string;
  userId: string;
  type: string;
}

interface LockedUser {
  id: string;
  status: string;
}

interface TokenState {
  type: string;
  consumedAt: Date | null;
  revokedAt: Date | null;
  expiresAt: Date;
}

/**
 * §12.7 email-verification consumption. The token is located by hash without a
 * lock, then the owning `users` row is locked before re-reading and claiming
 * the token. The conditional claim is the single-use guarantee.
 */
@Injectable()
export class EmailVerificationService {
  constructor(private readonly prisma: PrismaService) {}

  async verifyEmail(token: string): Promise<void> {
    if (!isOpaqueToken(token)) {
      throw this.invalidToken();
    }

    const tokenHash = hashToken(token);
    const lookup = await this.prisma.authToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, type: true },
    });

    if (!lookup || !this.isVerificationToken(lookup)) {
      throw this.invalidToken();
    }

    await this.prisma.$transaction(async (tx) => {
      const lockedUsers = await tx.$queryRaw<LockedUser[]>`
        SELECT id, status FROM users WHERE id = ${lookup.userId}::uuid FOR UPDATE
      `;

      if (lockedUsers.length !== 1 || lockedUsers[0].status !== 'ACTIVE') {
        throw this.invalidToken();
      }

      const current = await tx.authToken.findUnique({
        where: { id: lookup.id },
        select: {
          type: true,
          consumedAt: true,
          revokedAt: true,
          expiresAt: true,
        },
      });

      if (!current || !this.isLiveVerificationToken(current)) {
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

      // Verification never changes account status and never issues credentials.
      await tx.user.updateMany({
        where: { id: lookup.userId, emailVerifiedAt: null },
        data: { emailVerifiedAt: now },
      });
    });
  }

  private isVerificationToken(token: TokenLookup | TokenState): boolean {
    return token.type === 'EMAIL_VERIFICATION';
  }

  private isLiveVerificationToken(token: TokenState): boolean {
    return (
      this.isVerificationToken(token) &&
      token.consumedAt === null &&
      token.revokedAt === null &&
      token.expiresAt.getTime() > Date.now()
    );
  }

  private invalidToken(): BadRequestException {
    return new BadRequestException({
      code: ERROR_CODES.INVALID_TOKEN,
      message: 'The token is invalid or has expired.',
    });
  }
}
