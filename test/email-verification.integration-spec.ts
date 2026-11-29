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
import type { AccessTokenService } from '../src/modules/auth/access-token.service.js';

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
  let accessTokens: AccessTokenService;
  const userIds: string[] = [];
  const emailSend = vi.fn();
  let ipCounter = 0;

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module.js');
    const { PrismaService: PrismaServiceClass } =
      await import('../src/infrastructure/database/prisma.service.js');
    const { AuthTokenService: AuthTokenServiceClass } =
      await import('../src/modules/auth/auth-token.service.js');
    const { AccessTokenService: AccessTokenServiceClass } =
      await import('../src/modules/auth/access-token.service.js');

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
    accessTokens = app.get(AccessTokenServiceClass);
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

  async function createAccessToken(userId: string): Promise<string> {
    const now = Date.now();
    const session = await prisma.session.create({
      data: {
        userId,
        lastActiveAt: new Date(now),
        expiresAt: new Date(now + 600_000),
        absoluteExpiresAt: new Date(now + 3_600_000),
      },
    });

    return (await accessTokens.issue(userId, session.id)).token;
  }

  function authorizedPost(path: string, accessToken: string): SupertestTest {
    return post(path).set('Authorization', `Bearer ${accessToken}`);
  }

  function tokensFromEmailCalls(): string[] {
    return emailSend.mock.calls.map((call) => extractToken(call[0] as EmailMessage));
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

  it('resends a verification token under a user lock and revokes the previous one', async () => {
    const registered = await register('resend-replace');
    const oldHash = hashToken(registered.token);
    const accessToken = await createAccessToken(registered.userId);
    emailSend.mockClear();

    const response = await authorizedPost('/api/v1/auth/resend-verification', accessToken)
      .send({ email: registered.email.toUpperCase() })
      .expect(202);

    const replacementToken = tokensFromEmailCalls()[0];
    const older = await prisma.authToken.findUnique({ where: { tokenHash: oldHash } });
    const newer = await prisma.authToken.findUnique({
      where: { tokenHash: hashToken(replacementToken) },
    });

    expect(response.body).toEqual({
      success: true,
      data: { message: 'The request was accepted.' },
    });
    expect(older?.revokedAt).not.toBeNull();
    expect(newer?.revokedAt).toBeNull();
    expect(newer?.type).toBe('EMAIL_VERIFICATION');
    expect(newer?.expiresAt.getTime()).toBeGreaterThan(Date.now() + 23 * 60 * 60_000);
    expect(newer?.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 24 * 60 * 60_000 + 5_000);

    await post('/api/v1/auth/verify-email').send({ token: registered.token }).expect(400);
    await post('/api/v1/auth/verify-email').send({ token: replacementToken }).expect(200);
  }, 20_000);

  it('leaves exactly one valid token after concurrent resends for one account', async () => {
    const registered = await register('resend-concurrent');
    const accessToken = await createAccessToken(registered.userId);
    emailSend.mockClear();

    const responses = await Promise.all([
      authorizedPost('/api/v1/auth/resend-verification', accessToken).send({
        email: registered.email,
      }),
      authorizedPost('/api/v1/auth/resend-verification', accessToken).send({
        email: registered.email,
      }),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([202, 202]);

    const issuedHashes = tokensFromEmailCalls().map((token) => hashToken(token));
    const stored = await prisma.authToken.findMany({
      where: { userId: registered.userId, type: 'EMAIL_VERIFICATION' },
      orderBy: { createdAt: 'asc' },
    });
    const live = stored.filter((token) => token.revokedAt === null && token.consumedAt === null);
    const revoked = stored.filter((token) => token.revokedAt !== null);

    expect(live).toHaveLength(1);
    expect(revoked).toHaveLength(2);
    expect(issuedHashes).toContain(live[0].tokenHash);

    for (const tokenHash of issuedHashes.filter((candidate) => candidate !== live[0].tokenHash)) {
      const invalid = await post('/api/v1/auth/verify-email')
        .send({ token: tokensFromEmailCalls()[issuedHashes.indexOf(tokenHash)] })
        .expect(400);

      expect(invalid.body.error.code).toBe('INVALID_TOKEN');
    }

    const liveToken = tokensFromEmailCalls()[issuedHashes.indexOf(live[0].tokenHash)];
    await post('/api/v1/auth/verify-email').send({ token: liveToken }).expect(200);
  }, 20_000);

  it('returns the same 202 outcome without issuing mail for ineligible lookups', async () => {
    const verified = await register('resend-verified');
    await post('/api/v1/auth/verify-email').send({ token: verified.token }).expect(200);
    const verifiedToken = await createAccessToken(verified.userId);
    emailSend.mockClear();

    const verifiedResponse = await authorizedPost('/api/v1/auth/resend-verification', verifiedToken)
      .send({ email: verified.email })
      .expect(202);
    const verifiedTokens = await prisma.authToken.count({
      where: { userId: verified.userId, type: 'EMAIL_VERIFICATION' },
    });

    const suspended = await register('resend-suspended');
    await prisma.user.update({
      where: { id: suspended.userId },
      data: { status: 'SUSPENDED', suspendedAt: new Date() },
    });
    const suspendedToken = await createAccessToken(suspended.userId);
    emailSend.mockClear();

    const suspendedResponse = await authorizedPost(
      '/api/v1/auth/resend-verification',
      suspendedToken,
    )
      .send({ email: suspended.email })
      .expect(202);
    const suspendedTokens = await prisma.authToken.count({
      where: { userId: suspended.userId, type: 'EMAIL_VERIFICATION' },
    });

    const other = await register('resend-other');
    const otherToken = await createAccessToken(other.userId);
    emailSend.mockClear();

    const mismatchResponse = await authorizedPost('/api/v1/auth/resend-verification', otherToken)
      .send({ email: 'someone-else@example.test' })
      .expect(202);
    const otherTokens = await prisma.authToken.count({
      where: { userId: other.userId, type: 'EMAIL_VERIFICATION' },
    });

    expect(verifiedResponse.body).toEqual(suspendedResponse.body);
    expect(verifiedResponse.body).toEqual(mismatchResponse.body);
    expect(emailSend).not.toHaveBeenCalled();
    expect(verifiedTokens).toBe(1);
    expect(suspendedTokens).toBe(1);
    expect(otherTokens).toBe(1);
  }, 30_000);

  it('enforces three resends per authenticated user in 15 minutes', async () => {
    const registered = await register('resend-limit');
    const accessToken = await createAccessToken(registered.userId);
    emailSend.mockClear();

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await authorizedPost('/api/v1/auth/resend-verification', accessToken)
        .send({ email: registered.email })
        .expect(202);

      expect(response.headers['ratelimit-limit']).toBe('3');
    }

    const rejected = await authorizedPost('/api/v1/auth/resend-verification', accessToken)
      .send({ email: registered.email })
      .expect(429);

    expect(rejected.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(rejected.headers['retry-after']).toBeDefined();
    expect(emailSend).toHaveBeenCalledTimes(3);
  }, 20_000);

  it('persists fixed-window counters in PostgreSQL for a unique test bucket', async () => {
    const { PostgresRateLimitStore } =
      await import('../src/common/rate-limit/postgres-rate-limit.store.js');
    const store = new PostgresRateLimitStore(prisma);
    const key = `test-resend-${randomUUID()}`;

    try {
      const decisions = [];

      for (let attempt = 0; attempt < 4; attempt += 1) {
        decisions.push(await store.consume(key, 3, 900_000));
      }

      expect(decisions.slice(0, 3).map((decision) => decision.allowed)).toEqual([true, true, true]);
      expect(decisions[3].allowed).toBe(false);
    } finally {
      await prisma.$executeRaw`DELETE FROM rate_limit_counters WHERE bucket_key = ${key}`;
    }
  }, 20_000);
});
