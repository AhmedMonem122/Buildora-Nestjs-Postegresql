import 'reflect-metadata';
import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Test as SupertestTest } from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import { ERROR_CODES } from '../src/common/constants/error-codes.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { AccessTokenService } from '../src/modules/auth/access-token.service.js';
import { PasswordRecoveryService } from '../src/modules/auth/password-recovery.service.js';
import { PasswordResetService } from '../src/modules/auth/password-reset.service.js';
import { AccountDeactivationService } from '../src/modules/users/account-deactivation.service.js';
import { PasswordChangeService } from '../src/modules/users/password-change.service.js';
import { UserService } from '../src/modules/users/user.service.js';

interface Identity {
  userId: string;
  sessionId: string;
  email: string;
}

interface SessionRecord {
  userId: string;
  revokedAt: null;
  expiresAt: Date;
  absoluteExpiresAt: Date;
}

const profile = {
  id: '11111111-1111-4111-8111-000000000001',
  email: 'buyer@example.test',
  firstName: 'Alice',
  lastName: 'Nakamura',
  phone: null,
  avatarUrl: null,
  status: 'ACTIVE',
  emailVerifiedAt: null,
  createdAt: new Date('2026-11-26T20:00:00.000Z'),
};
const serializedProfile = { ...profile, createdAt: profile.createdAt.toISOString() };

describe('Account management endpoints (e2e)', () => {
  let app: NestExpressApplication;
  let identityCounter = 0;
  let ipCounter = 0;

  const sessions = new Map<string, SessionRecord>();
  const recovery = { forgotPassword: vi.fn() };
  const reset = { resetPassword: vi.fn() };
  const users = { getProfile: vi.fn(), updateProfile: vi.fn() };
  const passwordChange = { changePassword: vi.fn() };
  const deactivation = { deactivate: vi.fn() };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://buildora:buildora@localhost:5432/buildora';
    process.env.LOG_LEVEL = 'silent';
    process.env.SWAGGER_ENABLED = 'false';
    process.env.AUTH_JWT_SECRET = 'test-only-jwt-secret-at-least-32-characters';
    process.env.AUTH_CSRF_SECRET = 'test-only-csrf-secret-at-least-32-characters';
    process.env.AUTH_RATE_LIMIT_HASH_SECRET = 'test-only-rate-limit-secret-32-chars';
    process.env.AUTH_RATE_LIMIT_STORE = 'memory';
    process.env.AUTH_REFRESH_COOKIE_ENABLED = 'false';
    process.env.EMAIL_PROVIDER = 'console';
    process.env.WEB_APP_URL = 'https://app.example.test';
    process.env.AUTH_FORGOT_PASSWORD_FLOOR_MS = '0';
    process.env.AUTH_FORGOT_PASSWORD_JITTER_MS = '0';

    const sessionFindUnique = vi.fn(
      async ({ where }: { where: { id: string } }) => sessions.get(where.id) ?? null,
    );
    const prismaMock = {
      $connect: vi.fn(),
      $disconnect: vi.fn(),
      session: { findUnique: sessionFindUnique },
    };

    const { AppModule } = await import('../src/app.module.js');
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(PasswordRecoveryService)
      .useValue(recovery)
      .overrideProvider(PasswordResetService)
      .useValue(reset)
      .overrideProvider(UserService)
      .useValue(users)
      .overrideProvider(PasswordChangeService)
      .useValue(passwordChange)
      .overrideProvider(AccountDeactivationService)
      .useValue(deactivation)
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({ bufferLogs: true });
    configureApplication(app);
    app.set('trust proxy', true);
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    sessions.clear();
    recovery.forgotPassword.mockReset().mockResolvedValue(undefined);
    reset.resetPassword.mockReset().mockResolvedValue(undefined);
    users.getProfile.mockReset().mockResolvedValue(profile);
    users.updateProfile.mockReset().mockImplementation(async () => profile);
    passwordChange.changePassword.mockReset().mockResolvedValue(undefined);
    deactivation.deactivate.mockReset().mockResolvedValue(undefined);
  });

  function requestAs(path: string, ip?: string, accessToken?: string): SupertestTest {
    ipCounter += 1;
    let builder = request(app.getHttpServer())
      .post(path === '' ? '/' : path)
      .set('X-Forwarded-For', ip ?? `203.0.113.${ipCounter % 200}`);

    if (accessToken) {
      builder = builder.set('Authorization', `Bearer ${accessToken}`);
    }

    return builder;
  }

  function methodAs(
    method: 'get' | 'patch' | 'delete',
    path: string,
    accessToken?: string,
    ip?: string,
  ): SupertestTest {
    ipCounter += 1;
    let builder = request(app.getHttpServer())
      [method](path)
      .set('X-Forwarded-For', ip ?? `198.51.100.${ipCounter % 200}`);

    if (accessToken) {
      builder = builder.set('Authorization', `Bearer ${accessToken}`);
    }

    return builder;
  }

  async function nextAuthorizedIdentity(): Promise<{ identity: Identity; accessToken: string }> {
    identityCounter += 1;
    const suffix = String(identityCounter).padStart(12, '0');
    const identity: Identity = {
      userId: `11111111-1111-4111-8111-${suffix}`,
      sessionId: `22222222-2222-4222-8222-${suffix}`,
      email: `buyer${identityCounter}@example.test`,
    };

    sessions.set(identity.sessionId, {
      userId: identity.userId,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 600_000),
      absoluteExpiresAt: new Date(Date.now() + 3_600_000),
    });

    const accessToken = (
      await app.get(AccessTokenService).issue(identity.userId, identity.sessionId)
    ).token;

    return { identity, accessToken };
  }

  it('returns an indistinguishable 202 for forgot-password and canonicalizes the email', async () => {
    const first = await requestAs('/api/v1/auth/forgot-password')
      .send({ email: 'BUYER@Example.test' })
      .expect(202);
    const second = await requestAs('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@example.test' })
      .expect(202);

    expect(first.body).toEqual({
      success: true,
      data: { message: 'If an account exists, a reset link was sent.' },
    });
    expect(second.body).toEqual(first.body);
    expect(recovery.forgotPassword).toHaveBeenNthCalledWith(1, 'buyer@example.test');
  });

  it('rejects unknown properties on forgot-password', async () => {
    const response = await requestAs('/api/v1/auth/forgot-password')
      .send({ email: 'buyer@example.test', role: 'ADMIN' })
      .expect(400);

    expect(response.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(recovery.forgotPassword).not.toHaveBeenCalled();
  });

  it('enforces three forgot-password attempts per IP and canonical email', async () => {
    const email = 'limited@example.test';

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await requestAs('/api/v1/auth/forgot-password', '203.0.113.77').send({ email }).expect(202);
    }

    const response = await requestAs('/api/v1/auth/forgot-password', '203.0.113.77')
      .send({ email })
      .expect(429);

    expect(response.body.error.code).toBe(ERROR_CODES.TOO_MANY_REQUESTS);
    expect(response.headers['retry-after']).toBeDefined();
  });

  it('resets a password with the canonical email, token, and new password', async () => {
    const token = 'a'.repeat(43);
    const response = await requestAs('/api/v1/auth/reset-password')
      .send({ email: 'BUYER@Example.test', token, newPassword: 'a-new-long-passphrase-2026' })
      .expect(200);

    expect(response.body).toEqual({
      success: true,
      data: { message: 'Password reset successfully.' },
    });
    expect(reset.resetPassword).toHaveBeenCalledWith({
      token,
      newPassword: 'a-new-long-passphrase-2026',
    });
  });

  it('maps a rejected reset token to the generic INVALID_TOKEN response', async () => {
    reset.resetPassword.mockRejectedValueOnce(
      new BadRequestException({
        code: ERROR_CODES.INVALID_TOKEN,
        message: 'The token is invalid or has expired.',
      }),
    );

    const response = await requestAs('/api/v1/auth/reset-password')
      .send({
        email: 'buyer@example.test',
        token: 'a'.repeat(43),
        newPassword: 'a-new-long-passphrase-2026',
      })
      .expect(400);

    expect(response.body.error).toEqual({
      code: 'INVALID_TOKEN',
      message: 'The token is invalid or has expired.',
    });
  });

  it('rejects reset-password input that violates validation or the password policy', async () => {
    const cases = [
      { email: 'buyer@example.test', token: 'a'.repeat(43), newPassword: 'short' },
      { email: 'buyer@example.test', token: 'bad', newPassword: 'a-new-long-passphrase-2026' },
      {
        email: 'buyer@example.test',
        token: 'a'.repeat(43),
        newPassword: 'a-new-long-passphrase-2026',
        userId: 'other',
      },
    ];

    for (const body of cases) {
      const response = await requestAs('/api/v1/auth/reset-password').send(body).expect(400);
      expect(response.body.error.code).toBe(
        body.newPassword === 'short'
          ? ERROR_CODES.PASSWORD_POLICY_VIOLATION
          : ERROR_CODES.VALIDATION_ERROR,
      );
    }
    expect(reset.resetPassword).not.toHaveBeenCalled();
  });

  it('requires a live access token for GET /users/me', async () => {
    const response = await methodAs('get', '/api/v1/users/me').expect(401);

    expect(response.body.error.code).toBe(ERROR_CODES.INVALID_ACCESS_TOKEN);
    expect(users.getProfile).not.toHaveBeenCalled();
  });

  it('returns and updates only the whitelisted profile fields', async () => {
    const { identity, accessToken } = await nextAuthorizedIdentity();

    const read = await methodAs('get', '/api/v1/users/me', accessToken).expect(200);
    expect(read.body).toEqual({ success: true, data: { user: serializedProfile } });

    const patch = await methodAs('patch', '/api/v1/users/me', accessToken)
      .send({ firstName: 'Alicia', phone: null })
      .expect(200);
    expect(patch.body).toEqual({ success: true, data: { user: serializedProfile } });
    expect(users.updateProfile).toHaveBeenCalledWith(identity.userId, {
      firstName: 'Alicia',
      phone: null,
    });
  });

  it('rejects protected profile fields and an empty patch', async () => {
    const { accessToken } = await nextAuthorizedIdentity();

    for (const body of [
      { email: 'attacker@example.test' },
      { status: 'SUSPENDED' },
      { passwordHash: 'raw-hash' },
    ]) {
      const response = await methodAs('patch', '/api/v1/users/me', accessToken)
        .send(body)
        .expect(400);
      expect(response.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    }

    users.updateProfile.mockRejectedValueOnce(
      new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Validation failed.',
      }),
    );
    const empty = await methodAs('patch', '/api/v1/users/me', accessToken).send({}).expect(400);
    expect(empty.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
  });

  it('changes the password and maps an invalid current password', async () => {
    const { identity, accessToken } = await nextAuthorizedIdentity();
    const dto = {
      currentPassword: 'a-long-current-passphrase',
      newPassword: 'a-new-long-passphrase-2026',
    };

    const response = await methodAs('patch', '/api/v1/users/me/password', accessToken)
      .send(dto)
      .expect(200);
    expect(response.body).toEqual({
      success: true,
      data: { message: 'Password changed successfully.' },
    });
    expect(passwordChange.changePassword).toHaveBeenCalledWith(
      identity.userId,
      identity.sessionId,
      dto,
    );

    passwordChange.changePassword.mockRejectedValueOnce(
      new UnauthorizedException({
        code: ERROR_CODES.INVALID_CREDENTIALS,
        message: 'Invalid email or password.',
      }),
    );
    const invalid = await methodAs('patch', '/api/v1/users/me/password', accessToken)
      .send(dto)
      .expect(401);
    expect(invalid.body.error.code).toBe(ERROR_CODES.INVALID_CREDENTIALS);
  });

  it('caps currentPassword but applies the full policy only to newPassword', async () => {
    const { accessToken } = await nextAuthorizedIdentity();

    for (const dto of [
      { currentPassword: 'x'.repeat(129), newPassword: 'a-new-long-passphrase-2026' },
      { currentPassword: 'a-long-current-passphrase', newPassword: 'short' },
    ]) {
      const response = await methodAs('patch', '/api/v1/users/me/password', accessToken)
        .send(dto)
        .expect(400);
      expect(response.body.error.code).toBe(ERROR_CODES.PASSWORD_POLICY_VIOLATION);
    }
    expect(passwordChange.changePassword).not.toHaveBeenCalled();

    passwordChange.changePassword.mockRejectedValueOnce(
      new UnauthorizedException({
        code: ERROR_CODES.INVALID_CREDENTIALS,
        message: 'Invalid email or password.',
      }),
    );
    const shortCurrent = await methodAs('patch', '/api/v1/users/me/password', accessToken)
      .send({ currentPassword: 'short', newPassword: 'a-new-long-passphrase-2026' })
      .expect(401);
    expect(shortCurrent.body.error.code).toBe(ERROR_CODES.INVALID_CREDENTIALS);
    expect(passwordChange.changePassword).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      { currentPassword: 'short', newPassword: 'a-new-long-passphrase-2026' },
    );
  });

  it('deactivates the account and returns INACTIVE', async () => {
    const { identity, accessToken } = await nextAuthorizedIdentity();

    const response = await methodAs('delete', '/api/v1/users/me', accessToken)
      .send({ currentPassword: 'a-long-current-passphrase' })
      .expect(200);

    expect(response.body).toEqual({ success: true, data: { status: 'INACTIVE' } });
    expect(deactivation.deactivate).toHaveBeenCalledWith(identity.userId, {
      currentPassword: 'a-long-current-passphrase',
    });
  });

  it('surfaces deactivation guard conflicts with the documented envelope', async () => {
    const { accessToken } = await nextAuthorizedIdentity();
    deactivation.deactivate.mockRejectedValueOnce(
      new ConflictException({
        code: ERROR_CODES.LAST_VENDOR_OWNER,
        message: 'The user is the last active owner of at least one vendor.',
        meta: { vendorIds: ['vendor-id'] },
      }),
    );
    deactivation.deactivate.mockRejectedValueOnce(
      new ConflictException({
        code: ERROR_CODES.LAST_PLATFORM_ADMIN,
        message: 'The user is the last active platform administrator.',
      }),
    );
    deactivation.deactivate.mockRejectedValueOnce(
      new ConflictException({
        code: ERROR_CODES.USER_STATE_INVALID,
        message: 'The account is no longer in a deactivatable state.',
      }),
    );

    const owner = await methodAs('delete', '/api/v1/users/me', accessToken)
      .send({ currentPassword: 'a-long-current-passphrase' })
      .expect(409);
    expect(owner.body.error.code).toBe('LAST_VENDOR_OWNER');
    expect(owner.body.meta.vendorIds).toEqual(['vendor-id']);

    const admin = await methodAs('delete', '/api/v1/users/me', accessToken)
      .send({ currentPassword: 'a-long-current-passphrase' })
      .expect(409);
    expect(admin.body.error.code).toBe('LAST_PLATFORM_ADMIN');

    const state = await methodAs('delete', '/api/v1/users/me', accessToken)
      .send({ currentPassword: 'a-long-current-passphrase' })
      .expect(409);
    expect(state.body.error.code).toBe('USER_STATE_INVALID');
  });
});
