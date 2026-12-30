import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { Prisma, type User } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { AuthConfig } from '../../config/configuration.js';
import { EmailService } from '../../infrastructure/email/email.service.js';
import { AccessTokenService } from './access-token.service.js';
import { AuthTokenService } from './auth-token.service.js';
import { CsrfService } from './csrf.service.js';
import { LoginUserDto } from './dto/login-user.dto.js';
import { PlatformAuthorizationService } from '../../common/auth/platform-authorization.service.js';
import { RegisterUserDto } from './dto/register-user.dto.js';
import type { PublicUserDto } from './dto/public-user.dto.js';
import { normalizeEmail } from './email-normalizer.js';
import { PasswordHasher } from './password-hasher.js';
import {
  normalizeLoginPassword,
  normalizePassword,
  PasswordPolicyError,
} from './password-policy.js';
import { toPublicUser } from './public-user.mapper.js';
import type { LoginSessionContext } from './session.service.js';
import { SessionService } from './session.service.js';

const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password.';

export interface LoginResult {
  user: PublicUserDto;
  accessToken: string;
  refreshToken: string;
  csrfToken?: string;
  expiresIn: number;
  idleTtlSeconds: number;
}

function mentionsEmail(value: unknown, depth = 0): boolean {
  if (depth > 6) {
    return false;
  }

  if (typeof value === 'string') {
    return value.toLowerCase().includes('email');
  }

  if (Array.isArray(value)) {
    return value.some((entry) => mentionsEmail(entry, depth + 1));
  }

  if (typeof value === 'object' && value !== null) {
    return Object.values(value).some((entry) => mentionsEmail(entry, depth + 1));
  }

  return false;
}

function isEmailUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }

  // The Neon driver adapter nests the constraint name under
  // `meta.driverAdapterError.cause.constraint.index`; other connectors report
  // the column or constraint name directly. Never expose this metadata to the
  // HTTP response.
  return mentionsEmail(error.meta);
}

@Injectable()
export class AuthService {
  private readonly cookieMode: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
    private readonly authTokenService: AuthTokenService,
    private readonly sessionService: SessionService,
    private readonly accessTokenService: AccessTokenService,
    private readonly csrfService: CsrfService,
    private readonly emailService: EmailService,
    private readonly platformAuthorizationService: PlatformAuthorizationService,
    configService: ConfigService,
  ) {
    this.cookieMode = configService.getOrThrow<AuthConfig>('auth').refreshCookie.enabled;
  }

  async register(dto: RegisterUserDto): Promise<PublicUserDto> {
    const email = normalizeEmail(dto.email);
    const normalizedPassword = normalizePassword(dto.password);
    const passwordHash = await this.passwordHasher.hash(normalizedPassword);

    let createdUser: User;
    let verificationToken: string;

    try {
      const registration = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
          },
        });

        // users -> auth_tokens: the new user row is inserted first in this
        // transaction, so no later-level lock can precede a user lock.
        const verification = await this.authTokenService.issueEmailVerification(user.id, tx);

        return { user, verification };
      });

      createdUser = registration.user;
      verificationToken = registration.verification.token;
    } catch (error) {
      if (isEmailUniqueViolation(error)) {
        throw new ConflictException({
          code: ERROR_CODES.EMAIL_ALREADY_REGISTERED,
          message: 'An account with this email address already exists.',
        });
      }

      throw error;
    }

    // §4.1/§16: no network call holds the transaction. Delivery failures are
    // handled by EmailService and never change the committed registration or
    // its response.
    await this.emailService.sendEmailVerification({
      userId: createdUser.id,
      email: createdUser.email,
      token: verificationToken,
    });

    await this.emailService.sendWelcomeEmail({
      userId: createdUser.id,
      email: createdUser.email,
      firstName: createdUser.firstName,
    });

    return this.toPublicUserWithPermissions(createdUser);
  }

  /**
   * §12.2 login. The account lookup happens before the transaction; the
   * authoritative status and password checks happen under the users FOR UPDATE
   * lock, followed by users -> auth_tokens (only on reactivation) -> sessions
   * -> session_tokens writes.
   */
  async login(dto: LoginUserDto, context: LoginSessionContext = {}): Promise<LoginResult> {
    let password: string;

    try {
      password = normalizeLoginPassword(dto.password);
    } catch (error) {
      if (error instanceof PasswordPolicyError) {
        throw new BadRequestException({
          code: ERROR_CODES.PASSWORD_POLICY_VIOLATION,
          message: 'Password does not satisfy the password policy.',
        });
      }

      throw error;
    }

    const email = normalizeEmail(dto.email);
    const candidate = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (!candidate) {
      await this.passwordHasher.verifyAgainstDummyHash(password);
      throw this.invalidCredentials();
    }

    const refreshToken = this.sessionService.createRefreshToken();

    const transactionResult = await this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM users WHERE id = ${candidate.id}::uuid FOR UPDATE
      `;

      if (lockedRows.length === 0) {
        throw this.invalidCredentials();
      }

      const user = await tx.user.findUnique({ where: { id: candidate.id } });

      if (!user) {
        throw this.invalidCredentials();
      }

      const passwordMatches = await this.passwordHasher.verifyLogin(user.passwordHash, password);

      if (!passwordMatches) {
        throw this.invalidCredentials();
      }

      if (user.status === 'SUSPENDED') {
        throw new ForbiddenException({
          code: ERROR_CODES.ACCOUNT_SUSPENDED,
          message: 'This account is suspended.',
        });
      }

      const reactivating = user.status === 'INACTIVE';

      if (reactivating) {
        const updated = await tx.user.updateMany({
          where: { id: user.id, status: 'INACTIVE' },
          data: { status: 'ACTIVE', deactivatedAt: null },
        });

        if (updated.count !== 1) {
          throw this.invalidCredentials();
        }

        await this.authTokenService.revokeLiveTokens(user.id, tx);
      }

      // §12.2 order: sessions and their first token are created before the
      // final users write that records lastLoginAt.
      const created = await this.sessionService.createLoginSession(
        tx,
        user.id,
        refreshToken,
        context,
      );
      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: created.session.lastActiveAt },
      });

      const csrfToken = this.cookieMode
        ? this.csrfService.derive(created.session.id, created.token.id)
        : undefined;

      return {
        user: { ...user, status: reactivating ? 'ACTIVE' : user.status },
        sessionId: created.session.id,
        csrfToken,
        idleTtlSeconds: created.idleTtlSeconds,
      };
    });

    const publicUser = await this.toPublicUserWithPermissions(transactionResult.user);

    const accessToken = await this.accessTokenService.issue(
      transactionResult.user.id,
      transactionResult.sessionId,
    );

    return {
      user: publicUser,
      accessToken: accessToken.token,
      refreshToken,
      csrfToken: transactionResult.csrfToken,
      expiresIn: accessToken.expiresIn,
      idleTtlSeconds: transactionResult.idleTtlSeconds,
    };
  }

  private async toPublicUserWithPermissions(user: User): Promise<PublicUserDto> {
    const [permissions, platformRoles] = await Promise.all([
      this.platformAuthorizationService.listPermissions(user.id),
      this.platformAuthorizationService.listRoleKeys(user.id),
    ]);
    return toPublicUser({ ...user, permissions, platformRoles });
  }

  private invalidCredentials(): UnauthorizedException {
    return new UnauthorizedException({
      code: ERROR_CODES.INVALID_CREDENTIALS,
      message: INVALID_CREDENTIALS_MESSAGE,
    });
  }
}
