import { randomBytes, createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthConfig } from '../../config/configuration.js';
import { Prisma } from '../../generated/prisma/client.js';

const OPAQUE_TOKEN_BYTES = 32;

export function createOpaqueToken(): string {
  return randomBytes(OPAQUE_TOKEN_BYTES).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthTokenService {
  private readonly verificationTtlMs: number;

  constructor(configService: ConfigService) {
    const auth = configService.getOrThrow<AuthConfig>('auth');
    this.verificationTtlMs = auth.emailVerificationTtlHours * 60 * 60_000;
  }

  /**
   * Issue the registration verification token in the caller's transaction.
   * The caller has just inserted the user row, so users precedes auth_tokens
   * in §4.1's lock order.
   */
  async issueEmailVerification(
    userId: string,
    tx: Prisma.TransactionClient,
  ): Promise<{ tokenHash: string; expiresAt: Date }> {
    const token = createOpaqueToken();
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + this.verificationTtlMs);

    await tx.authToken.create({
      data: {
        userId,
        type: 'EMAIL_VERIFICATION',
        tokenHash,
        expiresAt,
      },
    });

    return { tokenHash, expiresAt };
  }

  /**
   * §12.2: successful login reactivation invalidates every live reset and
   * verification token in the same users -> auth_tokens -> sessions ->
   * session_tokens transaction. Consumed/revoked rows are left untouched.
   */
  async revokeLiveTokens(userId: string, tx: Prisma.TransactionClient): Promise<void> {
    await tx.authToken.updateMany({
      where: {
        userId,
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }
}
