import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

/**
 * §12.5 session termination. Both methods use the global lock order
 * (`users → sessions → session_tokens`) and conditional writes, so revocation
 * serializes with refresh rotation and with other revocation requests.
 */
@Injectable()
export class LogoutService {
  constructor(private readonly prisma: PrismaService) {}

  /** `POST /auth/logout`: idempotent while the access token remains valid. */
  async logout(userId: string, sessionId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM sessions
        WHERE id = ${sessionId}::uuid AND user_id = ${userId}::uuid
        FOR UPDATE
      `;

      // A pruned session is already terminated; the documented zero-row path is
      // still a successful, write-free logout.
      if (locked.length === 0) {
        return;
      }

      const now = new Date();

      await tx.session.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'LOGOUT' },
      });

      await tx.sessionToken.updateMany({
        where: { sessionId, consumedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
    });
  }

  /**
   * `POST /auth/logout-all`: account-wide revocation under the user row lock.
   * The current session is rechecked after locking so a concurrent revocation
   * cannot produce a second successful response.
   */
  async logoutAll(userId: string, sessionId: string): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const lockedUser = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE
      `;

      if (lockedUser.length === 0) {
        throw this.sessionRevoked();
      }

      const lockedCurrent = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM sessions
        WHERE id = ${sessionId}::uuid AND user_id = ${userId}::uuid
        FOR UPDATE
      `;

      if (lockedCurrent.length === 0) {
        throw this.sessionRevoked();
      }

      const current = await tx.session.findUnique({
        where: { id: sessionId },
        select: { revokedAt: true, expiresAt: true, absoluteExpiresAt: true },
      });

      if (!current || current.revokedAt !== null) {
        throw this.sessionRevoked();
      }

      const now = Date.now();

      if (current.expiresAt.getTime() <= now || current.absoluteExpiresAt.getTime() <= now) {
        throw this.sessionExpired();
      }

      const lockedSessions = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM sessions
        WHERE user_id = ${userId}::uuid AND revoked_at IS NULL
        ORDER BY id
        FOR UPDATE
      `;
      const sessionIds = lockedSessions.map((session) => session.id);

      if (sessionIds.length === 0) {
        return 0;
      }

      const revokedAt = new Date(now);
      const updated = await tx.session.updateMany({
        where: { id: { in: sessionIds }, userId, revokedAt: null },
        data: { revokedAt, revokedReason: 'LOGOUT_ALL' },
      });

      await tx.sessionToken.updateMany({
        where: {
          sessionId: { in: sessionIds },
          consumedAt: null,
          revokedAt: null,
        },
        data: { revokedAt },
      });

      return updated.count;
    });
  }

  private sessionRevoked(): UnauthorizedException {
    return new UnauthorizedException({
      code: ERROR_CODES.SESSION_REVOKED,
      message: 'The session is no longer active.',
    });
  }

  private sessionExpired(): UnauthorizedException {
    return new UnauthorizedException({
      code: ERROR_CODES.SESSION_EXPIRED,
      message: 'The session has expired.',
    });
  }
}
