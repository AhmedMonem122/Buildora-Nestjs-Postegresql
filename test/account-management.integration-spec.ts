import 'dotenv/config';
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Test as SupertestTest } from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import { PASSWORD_RESET_TAG } from '../src/infrastructure/email/templates/password-reset.js';
import { EMAIL_PROVIDER, type EmailMessage } from '../src/infrastructure/email/email.provider.js';
import type { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { hashToken } from '../src/modules/auth/auth-token.service.js';
import type { AccessTokenService } from '../src/modules/auth/access-token.service.js';
import type { PasswordHasher } from '../src/modules/auth/password-hasher.js';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgresql://buildora:buildora@localhost:5432/buildora';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.AUTH_JWT_SECRET ??= 'test-only-jwt-secret-at-least-32-characters';
process.env.AUTH_CSRF_SECRET ??= 'test-only-csrf-secret-at-least-32-characters';
process.env.AUTH_RATE_LIMIT_HASH_SECRET ??= 'test-only-rate-limit-secret-32-chars';
process.env.AUTH_RATE_LIMIT_STORE = 'memory';
process.env.AUTH_REFRESH_COOKIE_ENABLED = 'false';
process.env.EMAIL_PROVIDER = 'console';
process.env.WEB_APP_URL = 'https://app.example.test';
process.env.AUTH_FORGOT_PASSWORD_FLOOR_MS = '0';
process.env.AUTH_FORGOT_PASSWORD_JITTER_MS = '0';

const emailPrefix = 'cam-';
const password = 'integration-passphrase-2026';
const newPassword = 'replacement-passphrase-2026';

interface RegisteredUser {
  email: string;
  userId: string;
}

interface CreatedSession {
  id: string;
}

describe('Account management against Neon (integration)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let accessTokens: AccessTokenService;
  let passwordHasher: PasswordHasher;
  let ipCounter = 0;
  const userIds: string[] = [];
  const emailSend = vi.fn();

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module.js');
    const { PrismaService: PrismaServiceClass } =
      await import('../src/infrastructure/database/prisma.service.js');
    const { AccessTokenService: AccessTokenServiceClass } =
      await import('../src/modules/auth/access-token.service.js');
    const { PasswordHasher: PasswordHasherClass } =
      await import('../src/modules/auth/password-hasher.js');

    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EMAIL_PROVIDER)
      .useValue({ send: emailSend })
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({ bufferLogs: true });
    configureApplication(app);
    app.set('trust proxy', true);
    await app.init();

    prisma = app.get(PrismaServiceClass);
    accessTokens = app.get(AccessTokenServiceClass);
    passwordHasher = app.get(PasswordHasherClass);
  });

  afterAll(async () => {
    if (prisma) {
      const ownedUsers = await prisma.user.findMany({
        where: {
          OR: [
            { id: { in: userIds } },
            { email: { startsWith: emailPrefix, endsWith: '@example.test' } },
          ],
        },
        select: { id: true },
      });
      const ownedUserIds = ownedUsers.map((user) => user.id);

      if (ownedUserIds.length > 0) {
        const sessionIds = (
          await prisma.session.findMany({
            where: { userId: { in: ownedUserIds } },
            select: { id: true },
          })
        ).map((session) => session.id);

        if (sessionIds.length > 0) {
          await prisma.securityEvent.deleteMany({ where: { sessionId: { in: sessionIds } } });
          await prisma.session.deleteMany({ where: { id: { in: sessionIds } } });
        }

        await prisma.authToken.deleteMany({ where: { userId: { in: ownedUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: ownedUserIds } } });
      }
    }

    if (app) {
      await app.close();
    }
  });

  function post(path: string): SupertestTest {
    ipCounter += 1;

    return request(app.getHttpServer()).post(path).set('X-Forwarded-For', `203.0.113.${ipCounter}`);
  }

  function methodAs(
    method: 'get' | 'patch' | 'delete',
    path: string,
    accessToken: string,
  ): SupertestTest {
    ipCounter += 1;

    return request(app.getHttpServer())
      [method](path)
      .set('X-Forwarded-For', `198.51.100.${ipCounter}`)
      .set('Authorization', `Bearer ${accessToken}`);
  }

  async function register(label: string): Promise<RegisteredUser> {
    const email = `${emailPrefix}${label}-${randomUUID()}@example.test`;

    const response = await post('/api/v1/auth/register')
      .send({ email, firstName: 'Account', lastName: 'Tester', password })
      .expect(201);
    const userId = response.body.data.user.id as string;

    userIds.push(userId);

    return { email, userId };
  }

  async function createSession(userId: string): Promise<CreatedSession> {
    const now = Date.now();
    const session = await prisma.session.create({
      data: {
        userId,
        lastActiveAt: new Date(now),
        expiresAt: new Date(now + 600_000),
        absoluteExpiresAt: new Date(now + 3_600_000),
      },
      select: { id: true },
    });

    return session;
  }

  function resetMessages(): EmailMessage[] {
    return emailSend.mock.calls
      .map((call) => call[0] as EmailMessage)
      .filter((message) => message.tags?.includes(PASSWORD_RESET_TAG));
  }

  function resetTokenFrom(message: EmailMessage): { token: string; url: URL } {
    const match = /\bhttps?:\/\/\S+/.exec(message.text);

    if (!match) {
      throw new Error('Expected a password-reset link in the email body.');
    }

    const url = new URL(match[0]);
    const token = url.searchParams.get('token');

    if (!token) {
      throw new Error('Expected a password-reset token in the email link.');
    }

    return { token, url };
  }

  it('stores only a reset-token hash and consumes the token once', async () => {
    const registered = await register('reset');
    await createSession(registered.userId);
    emailSend.mockClear();

    const requestReset = await post('/api/v1/auth/forgot-password')
      .send({ email: registered.email.toUpperCase() })
      .expect(202);

    expect(requestReset.body).toEqual({
      success: true,
      data: { message: 'If an account exists, a reset link was sent.' },
    });

    const messages = resetMessages();
    expect(messages).toHaveLength(1);
    const { token, url } = resetTokenFrom(messages[0]);
    expect(url.origin).toBe('https://app.example.test');
    expect(url.pathname).toBe('/auth/reset-password');

    const stored = await prisma.authToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    expect(stored).toMatchObject({
      userId: registered.userId,
      type: 'PASSWORD_RESET',
      consumedAt: null,
      revokedAt: null,
    });
    expect(JSON.stringify(stored)).not.toContain(token);

    const before = await prisma.user.findUnique({ where: { id: registered.userId } });
    const response = await post('/api/v1/auth/reset-password')
      .send({ email: registered.email, token, newPassword })
      .expect(200);

    expect(response.body).toEqual({
      success: true,
      data: { message: 'Password reset successfully.' },
    });

    const after = await prisma.user.findUnique({ where: { id: registered.userId } });
    expect(after?.passwordHash).not.toBe(before?.passwordHash);
    expect(after?.passwordChangedAt).not.toBeNull();
    expect(await passwordHasher.verifyLogin(after?.passwordHash ?? '', newPassword)).toBe(true);
    expect(await passwordHasher.verifyLogin(after?.passwordHash ?? '', password)).toBe(false);

    const consumed = await prisma.authToken.findUnique({ where: { id: stored?.id ?? '' } });
    expect(consumed?.consumedAt).not.toBeNull();

    const sessions = await prisma.session.findMany({ where: { userId: registered.userId } });
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.every((session) => session.revokedReason === 'PASSWORD_RESET')).toBe(true);

    const repeat = await post('/api/v1/auth/reset-password')
      .send({ email: registered.email, token, newPassword: 'another-passphrase-2026' })
      .expect(400);
    expect(repeat.body.error.code).toBe('INVALID_TOKEN');
  }, 30_000);

  it('updates only profile fields, preserves the caller session, deactivates, and reactivates on login', async () => {
    const registered = await register('lifecycle');
    const primary = await createSession(registered.userId);
    const other = await createSession(registered.userId);
    const accessToken = (await accessTokens.issue(registered.userId, primary.id)).token;

    const read = await methodAs('get', '/api/v1/users/me', accessToken).expect(200);
    expect(read.body.data.user).toMatchObject({
      id: registered.userId,
      email: registered.email,
      firstName: 'Account',
      status: 'ACTIVE',
    });
    expect(read.body.data.user).not.toHaveProperty('passwordHash');
    expect(read.body.data.user).not.toHaveProperty('deactivatedAt');

    const updated = await methodAs('patch', '/api/v1/users/me', accessToken)
      .send({ firstName: 'Updated', phone: '+15551234567' })
      .expect(200);
    expect(updated.body.data.user).toMatchObject({
      firstName: 'Updated',
      phone: '+15551234567',
    });

    for (const body of [{ email: 'attacker@example.test' }, { status: 'SUSPENDED' }]) {
      const forbidden = await methodAs('patch', '/api/v1/users/me', accessToken)
        .send(body)
        .expect(400);
      expect(forbidden.body.error.code).toBe('VALIDATION_ERROR');
    }

    const changed = await methodAs('patch', '/api/v1/users/me/password', accessToken)
      .send({ currentPassword: password, newPassword })
      .expect(200);
    expect(changed.body).toEqual({
      success: true,
      data: { message: 'Password changed successfully.' },
    });

    const sessionsAfterChange = await prisma.session.findMany({
      where: { id: { in: [primary.id, other.id] } },
    });
    expect(sessionsAfterChange.find((session) => session.id === primary.id)?.revokedAt).toBeNull();
    expect(sessionsAfterChange.find((session) => session.id === other.id)?.revokedReason).toBe(
      'PASSWORD_CHANGED',
    );

    const deactivated = await methodAs('delete', '/api/v1/users/me', accessToken)
      .send({ currentPassword: newPassword })
      .expect(200);
    expect(deactivated.body).toEqual({ success: true, data: { status: 'INACTIVE' } });

    const inactive = await prisma.user.findUnique({ where: { id: registered.userId } });
    expect(inactive?.status).toBe('INACTIVE');
    expect(inactive?.deactivatedAt).not.toBeNull();

    const sessionsAfterDeactivation = await prisma.session.findMany({
      where: { userId: registered.userId },
    });
    expect(sessionsAfterDeactivation.length).toBeGreaterThan(0);
    expect(sessionsAfterDeactivation.every((session) => session.revokedAt !== null)).toBe(true);
    expect(
      sessionsAfterDeactivation.some((session) => session.revokedReason === 'ACCOUNT_DEACTIVATED'),
    ).toBe(true);

    emailSend.mockClear();
    const silent = await post('/api/v1/auth/forgot-password')
      .send({ email: registered.email })
      .expect(202);
    expect(silent.body).toEqual({
      success: true,
      data: { message: 'If an account exists, a reset link was sent.' },
    });
    expect(resetMessages()).toHaveLength(0);

    const wrongLogin = await post('/api/v1/auth/login')
      .send({ email: registered.email, password })
      .expect(401);
    expect(wrongLogin.body.error.code).toBe('INVALID_CREDENTIALS');
    expect((await prisma.user.findUnique({ where: { id: registered.userId } }))?.status).toBe(
      'INACTIVE',
    );

    const reactivated = await post('/api/v1/auth/login')
      .send({ email: registered.email, password: newPassword })
      .expect(200);
    expect(reactivated.body.data.user).toMatchObject({ status: 'ACTIVE' });

    const final = await prisma.user.findUnique({ where: { id: registered.userId } });
    expect(final?.status).toBe('ACTIVE');
    expect(final?.deactivatedAt).toBeNull();
  }, 30_000);

  it('never reactivates a suspended account with valid credentials', async () => {
    const registered = await register('suspended');
    await prisma.user.update({
      where: { id: registered.userId },
      data: { status: 'SUSPENDED', suspendedAt: new Date() },
    });

    const response = await post('/api/v1/auth/login')
      .send({ email: registered.email, password })
      .expect(403);

    expect(response.body.error.code).toBe('ACCOUNT_SUSPENDED');
    expect((await prisma.user.findUnique({ where: { id: registered.userId } }))?.status).toBe(
      'SUSPENDED',
    );
  }, 30_000);
});
