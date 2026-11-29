import { isIP } from 'node:net';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

const MAX_USER_AGENT_LENGTH = 512;

export interface RefreshTokenReuseEvent {
  userId: string;
  sessionId: string;
  revokedSessionCount: number;
  consumedAgeMs: number;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * §6.17: security events are appended in their own transaction after the
 * security-critical state change commits. A failed event write is logged with
 * allow-listed fields only and never changes the HTTP response.
 */
@Injectable()
export class SecurityEventRecorder {
  private readonly logger = new Logger(SecurityEventRecorder.name);

  constructor(private readonly prisma: PrismaService) {}

  async recordRefreshTokenReuse(event: RefreshTokenReuseEvent): Promise<void> {
    // Allow-listed metadata only: no token, hash, email, or free text.
    const metadata = {
      revokedSessionCount: event.revokedSessionCount,
      consumedAgeMs: Math.max(0, Math.trunc(event.consumedAgeMs)),
    };

    try {
      await this.prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM users WHERE id = ${event.userId}::uuid FOR KEY SHARE
        `;

        if (locked.length === 0) {
          return;
        }

        await tx.securityEvent.create({
          data: {
            type: 'REFRESH_TOKEN_REUSE',
            actorUserId: event.userId,
            subjectUserId: event.userId,
            sessionId: event.sessionId,
            ipAddress: this.resolveIpAddress(event.ipAddress),
            userAgent: this.resolveUserAgent(event.userAgent),
            metadata,
          },
        });
      });
    } catch {
      this.logger.warn(
        JSON.stringify({
          event: 'security.event_persist_failed',
          type: 'REFRESH_TOKEN_REUSE',
          userId: event.userId,
          sessionId: event.sessionId,
          ...metadata,
        }),
      );
    }
  }

  private resolveIpAddress(value: string | null | undefined): string | null {
    return typeof value === 'string' && isIP(value) !== 0 ? value : null;
  }

  private resolveUserAgent(value: string | null | undefined): string | null {
    if (typeof value !== 'string' || value.length === 0) {
      return null;
    }

    return value.slice(0, MAX_USER_AGENT_LENGTH);
  }
}
