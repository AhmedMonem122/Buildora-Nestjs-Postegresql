import { Prisma, type User } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuthService } from './auth.service.js';
import type { AuthTokenService } from './auth-token.service.js';
import type { PasswordHasher } from './password-hasher.js';
import type { RegisterUserDto } from './dto/register-user.dto.js';

const dto: RegisterUserDto = {
  email: 'Buyer@Example.com',
  firstName: 'Alice',
  lastName: 'Nakamura',
  password: 'a-long-passphrase-2026',
};

const createdAt = new Date('2026-11-26T20:00:00.000Z');

function createUser(): User {
  return {
    id: 'user-id',
    email: 'buyer@example.com',
    passwordHash: '$argon2id$hash',
    firstName: 'Alice',
    lastName: 'Nakamura',
    phone: null,
    avatarUrl: null,
    status: 'ACTIVE',
    emailVerifiedAt: null,
    deactivatedAt: null,
    suspendedAt: null,
    passwordChangedAt: null,
    lastLoginAt: null,
    createdAt,
    updatedAt: createdAt,
  };
}

interface Harness {
  service: AuthService;
  userCreate: ReturnType<typeof vi.fn>;
  transaction: ReturnType<typeof vi.fn>;
  hash: ReturnType<typeof vi.fn>;
  issueToken: ReturnType<typeof vi.fn>;
}

function createHarness(): Harness {
  const userCreate = vi.fn().mockResolvedValue(createUser());
  const authTokenCreate = vi.fn().mockResolvedValue({ id: 'token-id' });
  const transaction = vi.fn(async (callback: (tx: unknown) => Promise<User>) =>
    callback({ user: { create: userCreate }, authToken: { create: authTokenCreate } }),
  );
  const hash = vi.fn().mockResolvedValue('$argon2id$hash');
  const issueToken = vi.fn().mockResolvedValue({
    tokenHash: 'a'.repeat(64),
    expiresAt: createdAt,
  });

  const prisma = { $transaction: transaction } as unknown as PrismaService;
  const passwordHasher = { hash, verify: vi.fn() } as unknown as PasswordHasher;
  const authTokenService = { issueEmailVerification: issueToken } as unknown as AuthTokenService;

  return {
    service: new AuthService(prisma, passwordHasher, authTokenService),
    userCreate,
    transaction,
    hash,
    issueToken,
  };
}

describe('AuthService.register', () => {
  it('creates the canonical user and verification token atomically', async () => {
    const harness = createHarness();

    const result = await harness.service.register(dto);

    expect(result).toEqual({
      id: 'user-id',
      email: 'buyer@example.com',
      firstName: 'Alice',
      lastName: 'Nakamura',
      status: 'ACTIVE',
      emailVerifiedAt: null,
      createdAt,
    });
    expect(harness.hash).toHaveBeenCalledWith(dto.password);
    expect(harness.transaction).toHaveBeenCalledTimes(1);
    expect(harness.userCreate).toHaveBeenCalledWith({
      data: {
        email: 'buyer@example.com',
        passwordHash: '$argon2id$hash',
        firstName: 'Alice',
        lastName: 'Nakamura',
      },
    });
    expect(harness.issueToken).toHaveBeenCalledWith('user-id', expect.any(Object));
  });

  it.each([
    { name: 'column target', meta: { target: ['email'] } },
    { name: 'constraint target', meta: { target: 'users_email_key' } },
    {
      name: 'Neon driver adapter metadata',
      meta: {
        driverAdapterError: {
          cause: { constraint: { index: 'users_email_key' }, table: 'users' },
        },
        modelName: 'User',
      },
    },
  ])('maps P2002 with $name to the stable conflict code', async ({ meta }) => {
    const harness = createHarness();
    harness.userCreate.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
        meta,
      }),
    );

    const error = await harness.service.register(dto).catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      status: 409,
      response: { code: 'EMAIL_ALREADY_REGISTERED' },
    });
    expect((error as { response: { message: string } }).response.message).not.toContain(
      'constraint',
    );
  });

  it('does not mask unrelated database failures', async () => {
    const harness = createHarness();
    const failure = new Error('connection reset by peer');
    harness.userCreate.mockRejectedValueOnce(failure);

    await expect(harness.service.register(dto)).rejects.toBe(failure);
  });

  it('rejects an invalid password before hashing or writing', async () => {
    const harness = createHarness();

    await expect(harness.service.register({ ...dto, password: 'short' })).rejects.toThrow(
      /password policy/i,
    );
    expect(harness.hash).not.toHaveBeenCalled();
    expect(harness.transaction).not.toHaveBeenCalled();
  });
});
