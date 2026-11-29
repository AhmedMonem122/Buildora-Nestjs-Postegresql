import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { EmailService } from '../../infrastructure/email/email.service.js';
import { AuthTokenService } from './auth-token.service.js';
import { normalizeEmail } from './email-normalizer.js';

interface LockedUser {
  id: string;
}

/**
 * §12.7 authenticated verification resend. The authenticated user id is the
 * only account selector; the request email must canonicalize to that user's
 * stored mailbox. Every ineligible outcome is an indistinguishable no-op.
 */
@Injectable()
export class ResendEmailVerificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authTokenService: AuthTokenService,
    private readonly emailService: EmailService,
  ) {}

  async resend(userId: string, email: string): Promise<void> {
    const canonicalEmail = normalizeEmail(email);

    const issued = await this.prisma.$transaction(async (tx) => {
      // §4.1/§6.4: users is locked first and remains the account-level mutex
      // for all verification-token issuance and consumption.
      const lockedUsers = await tx.$queryRaw<LockedUser[]>`
        SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE
      `;

      if (lockedUsers.length !== 1) {
        return null;
      }

      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { email: true, status: true, emailVerifiedAt: true },
      });

      if (
        !user ||
        user.status !== 'ACTIVE' ||
        user.emailVerifiedAt !== null ||
        user.email !== canonicalEmail
      ) {
        return null;
      }

      const verification = await this.authTokenService.issueEmailVerification(userId, tx);

      return { email: user.email, token: verification.token };
    });

    // §16: delivery never happens inside the transaction and never changes the
    // uniform HTTP outcome when the provider rejects or times out.
    if (!issued) {
      return;
    }

    await this.emailService.sendEmailVerification({
      userId,
      email: issued.email,
      token: issued.token,
    });
  }
}
