import { ConflictException, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { Prisma, type User } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuthTokenService } from './auth-token.service.js';
import { normalizeEmail } from './email-normalizer.js';
import { PasswordHasher } from './password-hasher.js';
import { normalizePassword } from './password-policy.js';
import { RegisterUserDto } from './dto/register-user.dto.js';
import { toPublicUser } from './public-user.mapper.js';
import type { PublicUserDto } from './dto/public-user.dto.js';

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
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
    private readonly authTokenService: AuthTokenService,
  ) {}

  async register(dto: RegisterUserDto): Promise<PublicUserDto> {
    const email = normalizeEmail(dto.email);
    const normalizedPassword = normalizePassword(dto.password);
    const passwordHash = await this.passwordHasher.hash(normalizedPassword);

    let createdUser: User;

    try {
      createdUser = await this.prisma.$transaction(async (tx) => {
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
        await this.authTokenService.issueEmailVerification(user.id, tx);

        return user;
      });
    } catch (error) {
      if (isEmailUniqueViolation(error)) {
        throw new ConflictException({
          code: ERROR_CODES.EMAIL_ALREADY_REGISTERED,
          message: 'An account with this email address already exists.',
        });
      }

      throw error;
    }

    return toPublicUser(createdUser);
  }
}
