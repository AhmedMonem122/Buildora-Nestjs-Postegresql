import 'dotenv/config';
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Test as SupertestTest } from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import type { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { EMAIL_PROVIDER, type EmailMessage } from '../src/infrastructure/email/email.provider.js';
import { hashToken } from '../src/modules/auth/auth-token.service.js';
import type { AuthTokenService } from '../src/modules/auth/auth-token.service.js';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgresql://buildora:buildora@localhost:5432/buildora';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.AUTH_JWT_SECRET ??= 'test-only-jwt-secret-at-least-32-characters';
process.env.AUTH_CSRF_SECRET ??= 'test-only-csrf-secret-at-least-32-characters';
process.env.AUTH_RATE_LIMIT_HASH_SECRET ??= 'test-only-rate-limit-secret-32-chars';
process.env.AUTH_RATE_LIMIT_STORE ??= 'memory';
process.env.AUTH_REFRESH_COOKIE_ENABLED ??= 'true';
process.env.AUTH_TRUSTED_ORIGINS = 'http://localhost:5173';
process.env.EMAIL_PROVIDER = 'console';
process.env.WEB_APP_URL = 'http://localhost:5173';

const emailPrefix = 'bev-';
const password = 'integration-passphrase-2026';

interface RegisteredUser {
  email: string;
  userId: string;
  token: string;
}

function extractToken(message: EmailMessage): string {
  const match = /token=([A-Za-z0-9_-]{43})/.exec(message.text);

  if (!match) {
    throw new Error('Expected a verification link in the email body.');
  }

  return match[1];
}

describe('Email verification against Neon (integration)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let authTokens: AuthTokenService;
  const userIds: string[] = [];
  const emailSend = vi.fn();
  let ipCounter = 0;

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module.js');
    const { PrismaService: PrismaServiceClass } =
      await import('../src/infrastructure/database/prisma.service.js');
    const { AuthTokenService: AuthTokenServiceClass } =
      await import('../src/modules/auth/auth-token.service.js');

    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EMAIL_PROVIDER)
      .useValue({ send: emailSend })
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({ bufferLogs: true });
    configureApplication(app);
    app.set('trust proxy', true);
    await app.init();

    prisma = app.get(PrismaServiceClass);
    authTokens = app.get(AuthTokenServiceClass);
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

  async function register(label: string): Promise<RegisteredUser> {
    const email = `${emailPrefix}${label}-${randomUUID()}@example.test`;
    emailSend.mockClear();

    const response = await post('/api/v1/auth/register')
      .send({ email, firstName: 'Email', lastName: 'Tester', password })
      .expect(201);
    const userId = response.body.data.user.id as string;

    userIds.push(userId);

    return { email, userId, token: extractToken(emailSend.mock.calls[0][0] as EmailMessage) };
  }

  it('stores only the hash and verifies the token against the real database', async () => {
    const registered = await register('lookup');
    const stored = await prisma.authToken.findUnique({
      where: { tokenHash: hashToken(registered.token) },
    });

    expect(stored).toMatchObject({
      userId: registered.userId,
      type: 'EMAIL_VERIFICATION',
      consumedAt: null,
    });

    const response = await post('/api/v1/auth/verify-email')
      .send({ token: registered.token })
      .expect(200);

    expect(response.body).toEqual({ success: true, data: { verified: true } });

    const consumed = await prisma.authToken.findUnique({ where: { id: stored?.id ?? '' } });
    const user = await prisma.user.findUnique({ where: { id: registered.userId } });

    expect(consumed?.consumedAt).not.toBeNull();
    expect(user?.emailVerifiedAt).not.toBeNull();
    expect(user?.status).toBe('ACTIVE');
  });

  it('rejects a repeated verification of the consumed token', async () => {
    const registered = await register('repeat');

    await post('/api/v1/auth/verify-email').send({ token: registered.token }).expect(200);
    const repeat = await post('/api/v1/auth/verify-email')
      .send({ token: registered.token })
      .expect(400);

    expect(repeat.body.error.code).toBe('INVALID_TOKEN');
  });

  it('rejects an expired token without changing the user', async () => {
    const registered = await register('expired');
    const stored = await prisma.authToken.findUnique({
      where: { tokenHash: hashToken(registered.token) },
    });

    await prisma.authToken.update({
      where: { id: stored?.id ?? '' },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const response = await post('/api/v1/auth/verify-email')
      .send({ token: registered.token })
      .expect(400);
    const user = await prisma.user.findUnique({ where: { id: registered.userId } });

    expect(response.body.error.code).toBe('INVALID_TOKEN');
    expect(user?.emailVerifiedAt).toBeNull();
    expect(stored?.consumedAt).toBeNull();
  });

  it('rejects a token whose purpose was changed', async () => {
    const registered = await register('purpose');
    const stored = await prisma.authToken.findUnique({
      where: { tokenHash: hashToken(registered.token) },
    });

    await prisma.authToken.update({
      where: { id: stored?.id ?? '' },
      data: { type: 'PASSWORD_RESET' },
    });

    const response = await post('/api/v1/auth/verify-email')
      .send({ token: registered.token })
      .expect(400);

    expect(response.body.error.code).toBe('INVALID_TOKEN');
  });

  it('rejects verification for an ineligible account state', async () => {
    const registered = await register('susp');

    await prisma.user.update({
      where: { id: registered.userId },
      data: { status: 'SUSPENDED', suspendedAt: new Date() },
    });

    const response = await post('/api/v1/auth/verify-email')
      .send({ token: registered.token })
      .expect(400);
    const stored = await prisma.authToken.findUnique({
      where: { tokenHash: hashToken(registered.token) },
    });
    const user = await prisma.user.findUnique({ where: { id: registered.userId } });

    expect(response.body.error.code).toBe('INVALID_TOKEN');
    expect(stored?.consumedAt).toBeNull();
    expect(user?.emailVerifiedAt).toBeNull();
    expect(user?.status).toBe('SUSPENDED');
  });

  it('revokes an outstanding token when a replacement is issued', async () => {
    const registered = await register('replace');
    const olderHash = hashToken(registered.token);

    const replacement = await prisma.$transaction((tx) =>
      authTokens.issueEmailVerification(registered.userId, tx),
    );

    const older = await prisma.authToken.findUnique({ where: { tokenHash: olderHash } });
    const newer = await prisma.authToken.findUnique({
      where: { tokenHash: replacement.tokenHash },
    });

    expect(older?.revokedAt).not.toBeNull();
    expect(newer?.revokedAt).toBeNull();

    await post('/api/v1/auth/verify-email').send({ token: registered.token }).expect(400);
    await post('/api/v1/auth/verify-email').send({ token: replacement.token }).expect(200);
  });

  it('allows only one concurrent verification to succeed', async () => {
    const registered = await register('race');

    const results = await Promise.all([
      post('/api/v1/auth/verify-email').send({ token: registered.token }),
      post('/api/v1/auth/verify-email').send({ token: registered.token }),
    ]);
    const statuses = results.map((result) => result.status).sort();
    const stored = await prisma.authToken.findUnique({
      where: { tokenHash: hashToken(registered.token) },
    });
    const user = await prisma.user.findUnique({ where: { id: registered.userId } });

    expect(statuses).toEqual([200, 400]);
    expect(stored?.consumedAt).not.toBeNull();
    expect(user?.emailVerifiedAt).not.toBeNull();
  });
});
