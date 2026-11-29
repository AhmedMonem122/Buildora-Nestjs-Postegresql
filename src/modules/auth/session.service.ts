import { isIP } from 'node:net';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SessionConfig } from '../../config/configuration.js';
import { Prisma, type Session, type SessionToken } from '../../generated/prisma/client.js';
import { createOpaqueToken, hashToken } from './auth-token.service.js';

const DAY_MS = 86_400_000;
const MAX_USER_AGENT_LENGTH = 512;

export interface LoginSessionContext {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface CreatedLoginSession {
  session: Session;
  token: SessionToken;
  idleTtlSeconds: number;
}

@Injectable()
export class SessionService {
  private readonly config: SessionConfig;

  constructor(configService: ConfigService) {
    this.config = configService.getOrThrow<SessionConfig>('auth.session');
  }

  /**
   * §12.2: revoke LRU sessions first, then create the new session and its
   * first token. The caller already holds the owning users row FOR UPDATE, so
   * no session-level lock can precede the account lock (§4.1).
   */
  async createLoginSession(
    tx: Prisma.TransactionClient,
    userId: string,
    refreshToken: string,
    context: LoginSessionContext,
  ): Promise<CreatedLoginSession> {
    const now = new Date();
    const idleExpiresAt = new Date(now.getTime() + this.config.refreshIdleTtlDays * DAY_MS);
    const absoluteExpiresAt = new Date(now.getTime() + this.config.absoluteTtlDays * DAY_MS);

    await this.evictLeastRecentlyActiveSessions(tx, userId, now);

    const session = await tx.session.create({
      data: {
        userId,
        expiresAt: idleExpiresAt,
        absoluteExpiresAt,
        lastActiveAt: now,
        ipAddress: this.resolveIpAddress(context.ipAddress),
        userAgent: this.resolveUserAgent(context.userAgent),
      },
    });

    const token = await tx.sessionToken.create({
      data: {
        sessionId: session.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Math.min(idleExpiresAt.getTime(), absoluteExpiresAt.getTime())),
      },
    });

    return {
      session,
      token,
      idleTtlSeconds: this.config.refreshIdleTtlDays * 86_400,
    };
  }

  createRefreshToken(): string {
    return createOpaqueToken();
  }

  private async evictLeastRecentlyActiveSessions(
    tx: Prisma.TransactionClient,
    userId: string,
    now: Date,
  ): Promise<void> {
    const liveSessions = await tx.session.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: now },
        absoluteExpiresAt: { gt: now },
      },
      orderBy: [{ lastActiveAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });

    const allowedLiveCount = Math.max(0, this.config.maxSessionsPerUser - 1);
    const excessCount = Math.max(0, liveSessions.length - allowedLiveCount);

    if (excessCount === 0) {
      return;
    }

    const victimIds = liveSessions.slice(0, excessCount).map((session) => session.id);

    // sessions -> session_tokens: revoke the parents before their tokens.
    await tx.session.updateMany({
      where: { id: { in: victimIds }, revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.sessionToken.updateMany({
      where: {
        sessionId: { in: victimIds },
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: now },
    });
  }

  private resolveIpAddress(value: string | null | undefined): string | null {
    if (typeof value !== 'string' || isIP(value) === 0) {
      return null;
    }

    return value;
  }

  private resolveUserAgent(value: string | null | undefined): string | null {
    if (typeof value !== 'string' || value.length === 0) {
      return null;
    }

    return value.slice(0, MAX_USER_AGENT_LENGTH);
  }
}
