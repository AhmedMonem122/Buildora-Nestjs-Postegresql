import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthConfig } from '../../config/configuration.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { EmailService } from '../../infrastructure/email/email.service.js';
import { AuthTokenService } from './auth-token.service.js';
import { normalizeEmail } from './email-normalizer.js';

interface IssuedReset {
  email: string;
  token: string;
}

/**
 * §12.6: password recovery is indistinguishable for unknown, ineligible, and
 * eligible accounts. A reset token is issued and delivered only for ACTIVE
 * accounts, after its transaction commits and outside every row lock.
 */
@Injectable()
export class PasswordRecoveryService {
  private readonly floorMs: number;
  private readonly jitterMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly authTokenService: AuthTokenService,
    private readonly emailService: EmailService,
    configService: ConfigService,
  ) {
    const auth = configService.getOrThrow<AuthConfig>('auth');
    this.floorMs = auth.forgotPasswordFloorMs;
    this.jitterMs = auth.forgotPasswordJitterMs;
  }

  async forgotPassword(email: string): Promise<void> {
    const startedAt = performance.now();
    const targetTime = startedAt + this.floorMs + Math.floor(Math.random() * (this.jitterMs + 1));

    try {
      const normalizedEmail = normalizeEmail(email);
      const candidate = await this.prisma.user.findUnique({
        where: { email: normalizedEmail },
        select: { id: true },
      });

      if (!candidate) {
        return;
      }

      const issued = await this.prisma.$transaction(async (tx) => {
        const lockedUsers = await tx.$queryRaw<
          Array<{ id: string; status: string; email: string }>
        >`
          SELECT id, status, email FROM users WHERE id = ${candidate.id}::uuid FOR UPDATE
        `;

        const user = lockedUsers[0];

        if (!user || user.status !== 'ACTIVE') {
          return null;
        }

        const reset = await this.authTokenService.issuePasswordReset(user.id, tx);

        return { email: user.email, token: reset.token } satisfies IssuedReset;
      });

      if (!issued) {
        return;
      }

      // §4.1/§16: delivery starts only after COMMIT and never changes the 202.
      await this.emailService.sendPasswordReset({
        userId: candidate.id,
        email: issued.email,
        token: issued.token,
      });
    } finally {
      await this.waitUntil(targetTime);
    }
  }

  private async waitUntil(targetTime: number): Promise<void> {
    const remaining = targetTime - performance.now();

    if (remaining > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, remaining));
    }
  }
}
