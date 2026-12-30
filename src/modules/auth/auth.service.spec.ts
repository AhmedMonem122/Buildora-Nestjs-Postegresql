import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Prisma, type User } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { EmailService } from '../../infrastructure/email/email.service.js';
import type { AccessTokenService } from './access-token.service.js';
import { AuthService } from './auth.service.js';
import type { AuthTokenService } from './auth-token.service.js';
import type { CsrfService } from './csrf.service.js';
import type { LoginUserDto } from './dto/login-user.dto.js';
import type { PlatformAuthorizationService } from '../../common/auth/platform-authorization.service.js';
import type { RegisterUserDto } from './dto/register-user.dto.js';
import type { PasswordHasher } from './password-hasher.js';
import type { SessionService } from './session.service.js';

const registerDto: RegisterUserDto = {
  email: 'Buyer@Example.com',
  firstName: 'Alice',
  lastName: 'Nakamura',
  password: 'a-long-passphrase-2026',
};

const loginDto: LoginUserDto = {
  email: 'Buyer@Example.com',
  password: 'a-long-passphrase-2026',
};

const createdAt = new Date('2026-11-26T20:00:00.000Z');
const sessionId = 'session-id';
const tokenId = 'session-token-id';

function createUser(overrides: Partial<User> = {}): User {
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
    ...overrides,
  };
}

interface Harness {
  service: AuthService;
  userCreate: ReturnType<typeof vi.fn>;
  authTokenCreate: ReturnType<typeof vi.fn>;
  transaction: ReturnType<typeof vi.fn>;
  hash: ReturnType<typeof vi.fn>;
  verifyLogin: ReturnType<typeof vi.fn>;
  verifyDummy: ReturnType<typeof vi.fn>;
  issueToken: ReturnType<typeof vi.fn>;
  revokeLiveTokens: ReturnType<typeof vi.fn>;
  findUser: ReturnType<typeof vi.fn>;
  lockUser: ReturnType<typeof vi.fn>;
  findLockedUser: ReturnType<typeof vi.fn>;
  updateUser: ReturnType<typeof vi.fn>;
  updateUserMany: ReturnType<typeof vi.fn>;
  createRefreshToken: ReturnType<typeof vi.fn>;
  createSession: ReturnType<typeof vi.fn>;
  issueAccess: ReturnType<typeof vi.fn>;
  deriveCsrf: ReturnType<typeof vi.fn>;
  sendVerificationEmail: ReturnType<typeof vi.fn>;
  sendWelcomeEmail: ReturnType<typeof vi.fn>;
}

function createHarness(options: { cookieMode?: boolean; lockedUser?: User | null } = {}): Harness {
  const userCreate = vi.fn().mockResolvedValue(createUser());
  const authTokenCreate = vi.fn().mockResolvedValue({ id: 'token-id' });
  const findUser = vi.fn().mockResolvedValue(createUser());
  const lockUser = vi.fn().mockResolvedValue([{ id: 'user-id' }]);
  const findLockedUser = vi.fn().mockResolvedValue(options.lockedUser ?? createUser());
  const updateUser = vi.fn().mockResolvedValue({});
  const updateUserMany = vi.fn().mockResolvedValue({ count: 1 });
  const sessionUpdateMany = vi.fn().mockResolvedValue({ count: 0 });
  const tokenUpdateMany = vi.fn().mockResolvedValue({ count: 0 });

  const tx = {
    $queryRaw: lockUser,
    user: {
      create: userCreate,
      findUnique: findLockedUser,
      update: updateUser,
      updateMany: updateUserMany,
    },
    authToken: { create: authTokenCreate, updateMany: tokenUpdateMany },
    session: { findMany: vi.fn().mockResolvedValue([]), updateMany: sessionUpdateMany },
    sessionToken: { create: vi.fn(), updateMany: tokenUpdateMany },
  };

  const transaction = vi.fn(async (callback: (client: unknown) => Promise<unknown>) =>
    callback(tx),
  );
  const hash = vi.fn().mockResolvedValue('$argon2id$hash');
  const verifyLogin = vi.fn().mockResolvedValue(true);
  const verifyDummy = vi.fn().mockResolvedValue(false);
  const issueToken = vi.fn().mockResolvedValue({
    token: 'verification-token',
    tokenHash: 'a'.repeat(64),
    expiresAt: createdAt,
  });
  const revokeLiveTokens = vi.fn().mockResolvedValue(undefined);
  const createRefreshToken = vi.fn().mockReturnValue('refresh-token');
  const createSession = vi.fn().mockResolvedValue({
    session: { id: sessionId, lastActiveAt: createdAt },
    token: { id: tokenId },
    idleTtlSeconds: 2_592_000,
  });
  const issueAccess = vi.fn().mockResolvedValue({ token: 'access-token', expiresIn: 900 });
  const deriveCsrf = vi.fn().mockReturnValue('csrf-token');
  const sendVerificationEmail = vi.fn().mockResolvedValue(undefined);
  const sendWelcomeEmail = vi.fn().mockResolvedValue(undefined);

  const prisma = {
    $transaction: transaction,
    user: { findUnique: findUser },
  } as unknown as PrismaService;
  const passwordHasher = {
    hash,
    verify: vi.fn(),
    verifyLogin,
    verifyAgainstDummyHash: verifyDummy,
  } as unknown as PasswordHasher;
  const authTokenService = {
    issueEmailVerification: issueToken,
    revokeLiveTokens,
  } as unknown as AuthTokenService;
  const sessionService = {
    createRefreshToken,
    createLoginSession: createSession,
  } as unknown as SessionService;
  const accessTokenService = { issue: issueAccess } as unknown as AccessTokenService;
  const csrfService = { derive: deriveCsrf } as unknown as CsrfService;
  const emailService = {
    sendEmailVerification: sendVerificationEmail,
    sendWelcomeEmail: sendWelcomeEmail,
  } as unknown as EmailService;
  const platformAuthorizationService = {
    listPermissions: vi.fn().mockResolvedValue([]),
    listRoleKeys: vi.fn().mockResolvedValue([]),
  } as unknown as PlatformAuthorizationService;
  const configService = {
    getOrThrow: vi.fn((key: string) =>
      key === 'auth' ? { refreshCookie: { enabled: options.cookieMode ?? true } } : undefined,
    ),
  } as unknown as ConfigService;

  return {
    service: new AuthService(
      prisma,
      passwordHasher,
      authTokenService,
      sessionService,
      accessTokenService,
      csrfService,
      emailService,
      platformAuthorizationService,
      configService,
    ),
    userCreate,
    authTokenCreate,
    transaction,
    hash,
    verifyLogin,
    verifyDummy,
    issueToken,
    revokeLiveTokens,
    findUser,
    lockUser,
    findLockedUser,
    updateUser,
    updateUserMany,
    createRefreshToken,
    createSession,
    issueAccess,
    deriveCsrf,
    sendVerificationEmail,
    sendWelcomeEmail,
  };
}

describe('AuthService.register', () => {
  it('creates the canonical user and verification token atomically', async () => {
    const harness = createHarness();

    const result = await harness.service.register(registerDto);

    expect(result).not.toHaveProperty('passwordHash');
    expect(result.email).toBe('buyer@example.com');
    expect(harness.userCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ email: 'buyer@example.com' }),
    });
    expect(harness.issueToken).toHaveBeenCalledWith('user-id', expect.anything());
    expect(harness.transaction).toHaveBeenCalledTimes(1);
    expect(harness.sendVerificationEmail).toHaveBeenCalledWith({
      userId: 'user-id',
      email: 'buyer@example.com',
      token: 'verification-token',
    });
    expect(harness.sendWelcomeEmail).toHaveBeenCalledWith({
      userId: 'user-id',
      email: 'buyer@example.com',
      firstName: 'Alice',
    });
    expect(harness.transaction.mock.invocationCallOrder[0]).toBeLessThan(
      harness.sendVerificationEmail.mock.invocationCallOrder[0],
    );
    expect(harness.sendVerificationEmail.mock.invocationCallOrder[0]).toBeLessThan(
      harness.sendWelcomeEmail.mock.invocationCallOrder[0],
    );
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

    const error = await harness.service.register(registerDto).catch((caught: unknown) => caught);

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

    await expect(harness.service.register(registerDto)).rejects.toBe(failure);
  });
});

describe('AuthService.login', () => {
  it('canonicalizes the email, locks the user, and creates one session and token', async () => {
    const harness = createHarness();

    const result = await harness.service.login(loginDto);

    expect(harness.findUser).toHaveBeenCalledWith({
      where: { email: 'buyer@example.com' },
      select: { id: true },
    });
    expect(harness.lockUser).toHaveBeenCalledTimes(1);
    expect(harness.lockUser.mock.invocationCallOrder[0]).toBeLessThan(
      harness.verifyLogin.mock.invocationCallOrder[0],
    );
    expect(harness.createSession).toHaveBeenCalledWith(
      expect.anything(),
      'user-id',
      'refresh-token',
      {},
    );
    expect(harness.deriveCsrf).toHaveBeenCalledWith(sessionId, tokenId);
    expect(harness.issueAccess).toHaveBeenCalledWith('user-id', sessionId);
    expect(result).toMatchObject({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      csrfToken: 'csrf-token',
      expiresIn: 900,
    });
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.user.status).toBe('ACTIVE');
  });

  it('does not issue a CSRF token in body mode', async () => {
    const harness = createHarness({ cookieMode: false });

    const result = await harness.service.login(loginDto);

    expect(result.csrfToken).toBeUndefined();
    expect(harness.deriveCsrf).not.toHaveBeenCalled();
  });

  it('allows an unverified account to log in', async () => {
    const harness = createHarness();
    harness.findLockedUser.mockResolvedValue(createUser({ emailVerifiedAt: null }));

    const result = await harness.service.login(loginDto);

    expect(result.user.emailVerifiedAt).toBeNull();
    expect(harness.createSession).toHaveBeenCalledTimes(1);
  });

  it('reactivates an INACTIVE account and revokes live auth tokens in the transaction', async () => {
    const harness = createHarness({
      lockedUser: createUser({ status: 'INACTIVE', deactivatedAt: createdAt }),
    });

    const result = await harness.service.login(loginDto);

    expect(harness.updateUserMany).toHaveBeenCalledWith({
      where: { id: 'user-id', status: 'INACTIVE' },
      data: { status: 'ACTIVE', deactivatedAt: null },
    });
    expect(harness.revokeLiveTokens).toHaveBeenCalledWith('user-id', expect.anything());
    expect(harness.createSession.mock.invocationCallOrder[0]).toBeLessThan(
      harness.updateUser.mock.invocationCallOrder[0],
    );
    expect(harness.updateUser).toHaveBeenCalledWith({
      where: { id: 'user-id' },
      data: { lastLoginAt: createdAt },
    });
    expect(result.user.status).toBe('ACTIVE');
  });

  it('does not revoke auth tokens for an already ACTIVE account', async () => {
    const harness = createHarness();

    await harness.service.login(loginDto);

    expect(harness.updateUser).toHaveBeenCalledWith({
      where: { id: 'user-id' },
      data: expect.objectContaining({ lastLoginAt: expect.any(Date) }),
    });
    expect(harness.revokeLiveTokens).not.toHaveBeenCalled();
  });

  it('rejects a SUSPENDED account after correct password verification', async () => {
    const harness = createHarness({
      lockedUser: createUser({ status: 'SUSPENDED', suspendedAt: createdAt }),
    });

    const error = await harness.service.login(loginDto).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ForbiddenException);
    expect(error).toMatchObject({ status: 403, response: { code: 'ACCOUNT_SUSPENDED' } });
    expect(harness.verifyLogin).toHaveBeenCalledTimes(1);
    expect(harness.createSession).not.toHaveBeenCalled();
    expect(harness.revokeLiveTokens).not.toHaveBeenCalled();
  });

  it('verifies a dummy hash for an unknown email and returns the generic failure', async () => {
    const harness = createHarness();
    harness.findUser.mockResolvedValue(null);

    const error = await harness.service.login(loginDto).catch((caught: unknown) => caught);

    expect(harness.verifyDummy).toHaveBeenCalledWith('a-long-passphrase-2026');
    expect(harness.transaction).not.toHaveBeenCalled();
    expect(harness.createSession).not.toHaveBeenCalled();
    expect(error).toBeInstanceOf(UnauthorizedException);
    expect(error).toMatchObject({
      status: 401,
      response: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' },
    });
  });

  it('returns an identical public failure for a wrong password', async () => {
    const unknown = createHarness();
    unknown.findUser.mockResolvedValue(null);
    const unknownError = await unknown.service.login(loginDto).catch((caught: unknown) => caught);

    const wrong = createHarness();
    wrong.verifyLogin.mockResolvedValue(false);
    const wrongError = await wrong.service.login(loginDto).catch((caught: unknown) => caught);

    expect(wrongError).toEqual(unknownError);
    expect(wrong.createSession).not.toHaveBeenCalled();
    expect(wrong.issueAccess).not.toHaveBeenCalled();
    expect(wrong.updateUser).not.toHaveBeenCalled();
  });

  it('rejects an over-size password before Argon2 or a database lookup', async () => {
    const harness = createHarness();

    const error = await harness.service
      .login({ ...loginDto, password: 'x'.repeat(129) })
      .catch((caught: unknown) => caught);

    expect(error).toMatchObject({ status: 400, response: { code: 'PASSWORD_POLICY_VIOLATION' } });
    expect(harness.verifyLogin).not.toHaveBeenCalled();
    expect(harness.verifyDummy).not.toHaveBeenCalled();
    expect(harness.findUser).not.toHaveBeenCalled();
  });

  it('treats a short password as invalid credentials rather than a policy failure', async () => {
    const harness = createHarness();
    harness.verifyLogin.mockResolvedValue(false);

    const error = await harness.service
      .login({ ...loginDto, password: 'short' })
      .catch((caught: unknown) => caught);

    expect(error).toMatchObject({ status: 401, response: { code: 'INVALID_CREDENTIALS' } });
    expect(harness.verifyLogin).toHaveBeenCalledWith('$argon2id$hash', 'short');
  });
});
