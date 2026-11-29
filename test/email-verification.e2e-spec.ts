import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Test as SupertestTest } from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import type { User } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { EMAIL_PROVIDER, type EmailMessage } from '../src/infrastructure/email/email.provider.js';
import { hashToken } from '../src/modules/auth/auth-token.service.js';

const createdAt = new Date('2026-11-26T20:00:00.000Z');
const userId = '11111111-1111-4111-8111-111111111111';
const tokenId = '22222222-2222-4222-8222-222222222222';
const password = 'a-long-passphrase-2026';

function createUser(): User {
  return {
    id: userId,
    email: 'buyer@example.test',
    passwordHash: '$argon2id$hash',
    firstName: 'Alice',
    lastName: 'Nakamura',
    phone: null,
    avatarUrl: null,
    status: 'ACTIVE' as const,
    emailVerifiedAt: null,
    deactivatedAt: null,
    suspendedAt: null,
    passwordChangedAt: null,
    lastLoginAt: null,
    createdAt,
    updatedAt: createdAt,
  };
}

function extractToken(message: EmailMessage): string {
  const match = /token=([A-Za-z0-9_-]{43})/.exec(message.text);

  if (!match) {
    throw new Error('Expected a verification link in the email body.');
  }

  return match[1];
}

describe('Email verification endpoints (e2e)', () => {
  let app: NestExpressApplication;
  let ipCounter = 0;

  const userCreate = vi.fn();
  const authTokenCreate = vi.fn();
  const authTokenFindUnique = vi.fn();
  const txAuthTokenFindUnique = vi.fn();
  const lockUser = vi.fn();
  const updateUser = vi.fn();
  const emailSend = vi.fn();
  let claimCounts: number[] = [1];

  const authTokenUpdateMany = vi.fn(async (args: { where: { id?: string } }) => {
    if (args.where.id !== undefined) {
      return { count: claimCounts.shift() ?? 0 };
    }

    return { count: 0 };
  });

  const transaction = vi.fn(async (callback: (tx: Record<string, unknown>) => Promise<unknown>) =>
    callback({
      $queryRaw: lockUser,
      user: { create: userCreate, updateMany: updateUser },
      authToken: {
        create: authTokenCreate,
        findUnique: txAuthTokenFindUnique,
        updateMany: authTokenUpdateMany,
      },
    }),
  );

  const prismaMock = {
    $connect: vi.fn(),
    $disconnect: vi.fn(),
    $transaction: transaction,
    authToken: { findUnique: authTokenFindUnique },
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://buildora:buildora@localhost:5432/buildora';
    process.env.LOG_LEVEL = 'silent';
    process.env.SWAGGER_ENABLED = 'false';
    process.env.EMAIL_PROVIDER = 'console';
    process.env.WEB_APP_URL = 'https://app.example.test';

    const { AppModule } = await import('../src/app.module.js');

    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(EMAIL_PROVIDER)
      .useValue({ send: emailSend })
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
    ipCounter += 1;
    claimCounts = [1];
    userCreate.mockReset().mockResolvedValue(createUser());
    authTokenCreate.mockReset().mockResolvedValue({ id: tokenId });
    authTokenFindUnique.mockReset().mockResolvedValue({
      id: tokenId,
      userId,
      type: 'EMAIL_VERIFICATION',
    });
    txAuthTokenFindUnique.mockReset().mockResolvedValue({
      type: 'EMAIL_VERIFICATION',
      consumedAt: null,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });
    lockUser.mockReset().mockResolvedValue([{ id: userId, status: 'ACTIVE' }]);
    updateUser.mockReset().mockResolvedValue({ count: 1 });
    emailSend.mockReset().mockResolvedValue(undefined);
    authTokenUpdateMany.mockClear();
    transaction.mockClear();
  });

  function post(path: string): SupertestTest {
    return request(app.getHttpServer()).post(path).set('X-Forwarded-For', `203.0.113.${ipCounter}`);
  }

  async function register(): Promise<{ token: string; body: unknown }> {
    const response = await post('/api/v1/auth/register')
      .send({
        email: 'Buyer@Example.test',
        firstName: 'Alice',
        lastName: 'Nakamura',
        password,
      })
      .expect(201);

    return { token: extractToken(emailSend.mock.calls[0][0] as EmailMessage), body: response.body };
  }

  it('delivers the registration token through the provider without exposing it', async () => {
    const { token, body } = await register();

    expect(emailSend).toHaveBeenCalledTimes(1);
    expect(emailSend.mock.calls[0][0]).toMatchObject({
      tags: ['email-verification'],
      to: { email: 'buyer@example.test' },
    });
    expect(JSON.stringify(body)).not.toContain(token);
    expect(body).not.toHaveProperty('data.token');
    expect(body).not.toHaveProperty('data.accessToken');
    expect(body).not.toHaveProperty('data.refreshToken');
    expect(authTokenCreate.mock.calls[0][0].data.tokenHash).toBe(hashToken(token));
    expect(authTokenCreate.mock.calls[0][0].data).not.toHaveProperty('token');
  });

  it('keeps a 201 response when the provider rejects the request', async () => {
    emailSend.mockRejectedValueOnce(new Error('brevo rejected'));

    const response = await post('/api/v1/auth/register')
      .send({
        email: 'Buyer@Example.test',
        firstName: 'Alice',
        lastName: 'Nakamura',
        password,
      })
      .expect(201);

    expect(response.body.data.user.email).toBe('buyer@example.test');
    expect(response.body).not.toHaveProperty('email.delivery_failed');
  });

  it('rejects a missing, malformed, or unexpected verification field', async () => {
    for (const body of [{}, { token: 'short' }, { token: 'a'.repeat(43), extra: true }]) {
      const response = await post('/api/v1/auth/verify-email').send(body).expect(400);

      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }

    expect(authTokenFindUnique).not.toHaveBeenCalled();
  });

  it('verifies a token and persists emailVerifiedAt only', async () => {
    const { token } = await register();
    authTokenFindUnique.mockResolvedValueOnce({ id: tokenId, userId, type: 'EMAIL_VERIFICATION' });

    const response = await post('/api/v1/auth/verify-email').send({ token }).expect(200);

    expect(response.body).toEqual({ success: true, data: { verified: true } });
    expect(authTokenFindUnique).toHaveBeenCalledWith({
      where: { tokenHash: hashToken(token) },
      select: { id: true, userId: true, type: true },
    });
    expect(updateUser).toHaveBeenCalledWith({
      where: { id: userId, emailVerifiedAt: null },
      data: { emailVerifiedAt: expect.any(Date) },
    });
  });

  it('returns INVALID_TOKEN for an unknown token', async () => {
    authTokenFindUnique.mockResolvedValueOnce(null);

    const response = await post('/api/v1/auth/verify-email')
      .send({ token: 'a'.repeat(43) })
      .expect(400);

    expect(response.body.error.code).toBe('INVALID_TOKEN');
  });

  it('returns INVALID_TOKEN for an expired token', async () => {
    const { token } = await register();
    txAuthTokenFindUnique.mockResolvedValueOnce({
      type: 'EMAIL_VERIFICATION',
      consumedAt: null,
      revokedAt: null,
      expiresAt: new Date(Date.now() - 1),
    });

    const response = await post('/api/v1/auth/verify-email').send({ token }).expect(400);

    expect(response.body.error.code).toBe('INVALID_TOKEN');
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('rejects a repeated verification of the same token', async () => {
    const { token } = await register();
    claimCounts = [1, 0];

    await post('/api/v1/auth/verify-email').send({ token }).expect(200);
    const repeat = await post('/api/v1/auth/verify-email').send({ token }).expect(400);

    expect(repeat.body.error.code).toBe('INVALID_TOKEN');
    expect(updateUser).toHaveBeenCalledTimes(1);
  });

  it('allows only one concurrent verification to succeed', async () => {
    const { token } = await register();
    claimCounts = [1, 0];
    ipCounter += 1;

    const results = await Promise.all([
      post('/api/v1/auth/verify-email').send({ token }),
      post('/api/v1/auth/verify-email').send({ token }),
    ]);

    const statuses = results.map((result) => result.status).sort();

    expect(statuses).toEqual([200, 400]);
    expect(results.find((result) => result.status === 400)?.body.error.code).toBe('INVALID_TOKEN');
    expect(updateUser).toHaveBeenCalledTimes(1);
  });
});
