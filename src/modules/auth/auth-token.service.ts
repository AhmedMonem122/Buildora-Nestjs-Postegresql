import { randomBytes, createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthConfig } from '../../config/configuration.js';
import { Prisma } from '../../generated/prisma/client.js';

const OPAQUE_TOKEN_BYTES = 32;
const OPAQUE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function createOpaqueToken(): string {
  return randomBytes(OPAQUE_TOKEN_BYTES).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function isOpaqueToken(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    OPAQUE_TOKEN_PATTERN.test(value) &&
    Buffer.from(value, 'base64url').length === OPAQUE_TOKEN_BYTES
  );
}

export interface IssuedEmailVerificationToken {
  token: string;
  tokenHash: string;
  expiresAt: Date;
}

export type IssuedPasswordResetToken = IssuedEmailVerificationToken;

@Injectable()
export class AuthTokenService {
  private readonly verificationTtlMs: number;
  private readonly passwordResetTtlMs: number;

  constructor(configService: ConfigService) {
    const auth = configService.getOrThrow<AuthConfig>('auth');
    this.verificationTtlMs = auth.emailVerificationTtlHours * 60 * 60_000;
    this.passwordResetTtlMs = (auth.passwordResetTtlMinutes ?? 30) * 60_000;
  }

  /**
   * Issue the registration verification token in the caller's transaction.
   * The caller has just inserted the user row, so users precedes auth_tokens
   * in §4.1's lock order.
   */
  async issueEmailVerification(
    userId: string,
    tx: Prisma.TransactionClient,
  ): Promise<IssuedEmailVerificationToken> {
    const token = createOpaqueToken();
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + this.verificationTtlMs);

    // §6.4: issuance supersedes every unconsumed verification token for the
    // user, including expired-but-unconsumed rows. The caller's user-row lock
    // serializes concurrent issuance.
    await tx.authToken.updateMany({
      where: {
        userId,
        type: 'EMAIL_VERIFICATION',
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    await tx.authToken.create({
      data: {
        userId,
        type: 'EMAIL_VERIFICATION',
        tokenHash,
        expiresAt,
      },
    });

    return { token, tokenHash, expiresAt };
  }

  /**
   * §6.4/§12.6: issue a single-use password reset token inside the caller's
   * transaction. The caller holds the owning users row FOR UPDATE.
   */
  async issuePasswordReset(
    userId: string,
    tx: Prisma.TransactionClient,
  ): Promise<IssuedPasswordResetToken> {
    const token = createOpaqueToken();
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + this.passwordResetTtlMs);

    await tx.authToken.updateMany({
      where: {
        userId,
        type: 'PASSWORD_RESET',
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    await tx.authToken.create({
      data: {
        userId,
        type: 'PASSWORD_RESET',
        tokenHash,
        expiresAt,
      },
    });

    return { token, tokenHash, expiresAt };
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
