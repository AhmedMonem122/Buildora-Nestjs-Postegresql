import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import type { AuthConfig, SessionConfig } from '../../config/configuration.js';
import { Prisma, type Session, type SessionToken } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AccessTokenService } from './access-token.service.js';
import { createOpaqueToken, hashToken } from './auth-token.service.js';
import { CsrfService } from './csrf.service.js';
import { SecurityEventRecorder } from './security-event.recorder.js';

const DAY_MS = 86_400_000;
const OPAQUE_REFRESH_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

type PersistedToken = SessionToken & { session: Session };
type Eligibility = 'VALID' | 'INVALID' | 'REUSE' | 'REVOKED' | 'EXPIRED';

export interface RefreshContext {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface RefreshResult {
  accessToken: string;
  /**
   * Internal transport payload: the controller writes this value to the
   * HttpOnly cookie in cookie mode or to the response body in body mode. It is
   * never included in a cookie-mode response body.
   */
  refreshToken: string;
  csrfToken?: string;
  expiresIn: number;
  idleTtlSeconds: number;
}

/** Thrown only after the revocation transaction commits (§12.4). */
export class TokenReuseDetectedException extends UnauthorizedException {
  constructor() {
    super({
      code: ERROR_CODES.TOKEN_REUSE_DETECTED,
      message: 'Refresh token reuse detected.',
    });
  }
}

class ConcurrentRotationDetected extends Error {
  constructor() {
    super('Concurrent refresh rotation detected.');
  }
}

class ReuseInsideTransaction extends Error {
  constructor(readonly candidate: PersistedToken) {
    super('Refresh token was consumed by a concurrent rotation.');
  }
}

/**
 * §12.4 refresh validation and atomic rotation. A refresh token is a single-use
 * claim: the old row is consumed and its replacement is inserted in one
 * transaction under the owning session row lock. A consumed token presented
 * again always enters the reuse path before any revocation or expiry check.
 */
@Injectable()
export class RefreshTokenService {
  private readonly cookieMode: boolean;
  private readonly sessionConfig: SessionConfig;

  constructor(
    private readonly prisma: PrismaService,
    private readonly accessTokenService: AccessTokenService,
    private readonly csrfService: CsrfService,
    private readonly securityEventRecorder: SecurityEventRecorder,
    configService: ConfigService,
  ) {
    const auth = configService.getOrThrow<AuthConfig>('auth');

    this.cookieMode = auth.refreshCookie.enabled;
    this.sessionConfig = configService.getOrThrow<SessionConfig>('auth.session');
  }

  async rotate(rawToken: string, context: RefreshContext = {}): Promise<RefreshResult> {
    this.assertWellFormed(rawToken);

    const tokenHash = hashToken(rawToken);

    // A token can only be won by one request. If a claim loses a race, re-read
    // it once outside the rolled-back transaction and apply §12.4 to the winner.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const initial = await this.findToken(tokenHash);

      if (!initial) {
        throw this.invalidRefreshToken();
      }

      const initialStatus = this.classify(initial, new Date());

      if (initialStatus === 'REUSE') {
        return this.handleReuse(initial, context);
      }

      if (initialStatus !== 'VALID') {
        throw this.failureFor(initialStatus);
      }

      let rotation: RotationResult;

      try {
        rotation = await this.prisma.$transaction(async (tx) => {
          if (this.sessionConfig.revokeAllSessionsOnReuse) {
            await this.lockUser(tx, initial.session.userId);
          }

          const lockedSession = await this.lockSession(tx, initial.sessionId);

          if (lockedSession.length === 0) {
            throw new ConcurrentRotationDetected();
          }

          const candidate = await tx.sessionToken.findUnique({
            where: { tokenHash },
            include: { session: true },
          });

          if (!candidate || candidate.sessionId !== initial.sessionId) {
            throw new ConcurrentRotationDetected();
          }

          const status = this.classify(candidate, new Date());

          if (status === 'REUSE') {
            throw new ReuseInsideTransaction(candidate);
          }

          if (status !== 'VALID') {
            throw this.failureFor(status);
          }

          const now = new Date();
          const { effectiveExpiresAt, idleTtlSeconds } = this.resolveExpiry(
            now,
            candidate.session.absoluteExpiresAt,
          );
          const replacementToken = createOpaqueToken();
          const replacement = await tx.sessionToken.create({
            data: {
              sessionId: candidate.sessionId,
              tokenHash: hashToken(replacementToken),
              expiresAt: effectiveExpiresAt,
            },
          });
          const claim = await tx.sessionToken.updateMany({
            where: {
              id: candidate.id,
              consumedAt: null,
              revokedAt: null,
              expiresAt: { gt: now },
            },
            data: { consumedAt: now, replacedByTokenId: replacement.id },
          });

          // The conditional update is the atomic single-use guarantee. The
          // inserted replacement is rolled back with this transaction.
          if (claim.count !== 1) {
            throw new ConcurrentRotationDetected();
          }

          await tx.session.update({
            where: { id: candidate.sessionId },
            data: { expiresAt: effectiveExpiresAt, lastActiveAt: now },
          });

          return {
            userId: candidate.session.userId,
            sessionId: candidate.sessionId,
            replacementTokenId: replacement.id,
            refreshToken: replacementToken,
            idleTtlSeconds,
          };
        });
      } catch (error) {
        if (error instanceof ReuseInsideTransaction) {
          return this.handleReuse(error.candidate, context);
        }

        if (!(error instanceof ConcurrentRotationDetected)) {
          throw error;
        }

        const fresh = await this.findToken(tokenHash);

        if (!fresh) {
          throw this.invalidRefreshToken();
        }

        const freshStatus = this.classify(fresh, new Date());

        if (freshStatus === 'REUSE') {
          return this.handleReuse(fresh, context);
        }

        if (freshStatus !== 'VALID') {
          throw this.failureFor(freshStatus);
        }

        continue;
      }

      const accessToken = await this.accessTokenService.issue(rotation.userId, rotation.sessionId);
      const csrfToken = this.cookieMode
        ? this.csrfService.derive(rotation.sessionId, rotation.replacementTokenId)
        : undefined;

      return {
        accessToken: accessToken.token,
        refreshToken: rotation.refreshToken,
        ...(csrfToken === undefined ? {} : { csrfToken }),
        expiresIn: accessToken.expiresIn,
        idleTtlSeconds: rotation.idleTtlSeconds,
      };
    }

    throw this.invalidRefreshToken();
  }

  /**
   * §12.1/§14: recover the CSRF token bound to the refresh cookie's current,
   * unconsumed token. This is a read-only lookup: it never rotates, consumes,
   * touches, or revokes state, and every unusable token state is reported with
   * the endpoint's uniform INVALID_REFRESH_TOKEN response.
   */
  async recoverCsrfToken(rawToken: string): Promise<string> {
    if (!this.cookieMode) {
      throw this.invalidRefreshToken();
    }

    this.assertWellFormed(rawToken);

    const candidate = await this.findToken(hashToken(rawToken));

    if (!candidate || this.classify(candidate, new Date()) !== 'VALID') {
      throw this.invalidRefreshToken();
    }

    return this.csrfService.derive(candidate.sessionId, candidate.id);
  }

  private assertWellFormed(rawToken: string): void {
    if (typeof rawToken !== 'string' || !OPAQUE_REFRESH_TOKEN_PATTERN.test(rawToken)) {
      throw this.invalidRefreshToken();
    }
  }

  private async findToken(tokenHash: string): Promise<PersistedToken | null> {
    return this.prisma.sessionToken.findUnique({
      where: { tokenHash },
      include: { session: true },
    });
  }

  private classify(candidate: PersistedToken, now: Date): Eligibility {
    // §12.4: this order is authoritative. A consumed token is always reuse,
    // even if its session was revoked afterwards.
    if (candidate.consumedAt !== null) {
      return 'REUSE';
    }

    if (candidate.session.revokedAt !== null || candidate.revokedAt !== null) {
      return 'REVOKED';
    }

    if (
      candidate.expiresAt <= now ||
      candidate.session.expiresAt <= now ||
      candidate.session.absoluteExpiresAt <= now
    ) {
      return 'EXPIRED';
    }

    return 'VALID';
  }

  private failureFor(status: Exclude<Eligibility, 'VALID'>): UnauthorizedException {
    if (status === 'REUSE') {
      return new TokenReuseDetectedException();
    }

    if (status === 'REVOKED') {
      return new UnauthorizedException({
        code: ERROR_CODES.SESSION_REVOKED,
        message: 'The session is no longer active.',
      });
    }

    if (status === 'EXPIRED') {
      return new UnauthorizedException({
        code: ERROR_CODES.SESSION_EXPIRED,
        message: 'The session has expired.',
      });
    }

    return this.invalidRefreshToken();
  }

  private invalidRefreshToken(): UnauthorizedException {
    return new UnauthorizedException({
      code: ERROR_CODES.INVALID_REFRESH_TOKEN,
      message: 'The refresh token is invalid.',
    });
  }

  private resolveExpiry(
    now: Date,
    absoluteExpiresAt: Date,
  ): { effectiveExpiresAt: Date; idleTtlSeconds: number } {
    const idleExpiresAt = new Date(now.getTime() + this.sessionConfig.refreshIdleTtlDays * DAY_MS);
    const idleTtlSeconds = this.sessionConfig.refreshIdleTtlDays * 86_400;

    return {
      effectiveExpiresAt: new Date(Math.min(idleExpiresAt.getTime(), absoluteExpiresAt.getTime())),
      idleTtlSeconds,
    };
  }

  private async lockUser(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE
    `;

    if (locked.length === 0) {
      throw this.invalidRefreshToken();
    }
  }

  private async lockSession(
    tx: Prisma.TransactionClient,
    sessionId: string,
  ): Promise<Array<{ id: string }>> {
    return tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM sessions WHERE id = ${sessionId}::uuid FOR UPDATE
    `;
  }

  private async handleReuse(candidate: PersistedToken, context: RefreshContext): Promise<never> {
    const now = new Date();
    const consumedAt = candidate.consumedAt?.getTime() ?? now.getTime();
    let revokedSessionCount = 0;

    await this.prisma.$transaction(async (tx) => {
      if (this.sessionConfig.revokeAllSessionsOnReuse) {
        await this.lockUser(tx, candidate.session.userId);
      }

      await this.lockSession(tx, candidate.sessionId);

      if (this.sessionConfig.revokeAllSessionsOnReuse) {
        const liveSessions = await tx.session.findMany({
          where: { userId: candidate.session.userId, revokedAt: null },
          select: { id: true },
        });
        revokedSessionCount = await this.revokeSessions(
          tx,
          liveSessions.map((session) => session.id),
          now,
        );
      } else {
        revokedSessionCount = await this.revokeSessions(tx, [candidate.sessionId], now);
      }
    });

    await this.securityEventRecorder.recordRefreshTokenReuse({
      userId: candidate.session.userId,
      sessionId: candidate.sessionId,
      revokedSessionCount,
      consumedAgeMs: now.getTime() - consumedAt,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
    });

    throw new TokenReuseDetectedException();
  }

  private async revokeSessions(
    tx: Prisma.TransactionClient,
    sessionIds: string[],
    now: Date,
  ): Promise<number> {
    if (sessionIds.length === 0) {
      return 0;
    }

    const updated = await tx.session.updateMany({
      where: { id: { in: sessionIds }, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'TOKEN_REUSE' },
    });

    await tx.sessionToken.updateMany({
      where: {
        sessionId: { in: sessionIds },
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: now },
    });

    return updated.count;
  }
}

interface RotationResult {
  userId: string;
  sessionId: string;
  replacementTokenId: string;
  refreshToken: string;
  idleTtlSeconds: number;
}
