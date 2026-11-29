import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Test as SupertestTest } from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { EMAIL_PROVIDER, type EmailMessage } from '../src/infrastructure/email/email.provider.js';
import { AccessTokenService } from '../src/modules/auth/access-token.service.js';
import { hashToken } from '../src/modules/auth/auth-token.service.js';

interface Identity {
  userId: string;
  sessionId: string;
  email: string;
}

function nextIdentity(index: number): Identity {
  const suffix = String(index).padStart(12, '0');

  return {
    userId: `11111111-1111-4111-8111-${suffix}`,
    sessionId: `22222222-2222-4222-8222-${suffix}`,
    email: `buyer${index}@example.test`,
  };
}

function extractToken(message: EmailMessage): string {
  const match = /token=([A-Za-z0-9_-]{43})/.exec(message.text);

  if (!match) {
    throw new Error('Expected a verification link in the email body.');
  }

  return match[1];
}

describe('Resend email verification endpoint (e2e)', () => {
  let app: NestExpressApplication;
  let identityCounter = 0;
  let ipCounter = 0;

  const sessions = new Map<
    string,
    { userId: string; revokedAt: null; expiresAt: Date; absoluteExpiresAt: Date }
  >();
  const sessionFindUnique = vi.fn();
  const lockUser = vi.fn();
  const findUser = vi.fn();
  const authTokenUpdateMany = vi.fn();
  const authTokenCreate = vi.fn();
  const transaction = vi.fn();
  const emailSend = vi.fn();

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

    sessionFindUnique.mockImplementation(
      async ({ where }: { where: { id: string } }) => sessions.get(where.id) ?? null,
    );

    const prismaMock = {
      $connect: vi.fn(),
      $disconnect: vi.fn(),
      $transaction: transaction,
      session: { findUnique: sessionFindUnique },
    };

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
    sessions.clear();
    lockUser.mockReset().mockResolvedValue([{ id: 'current-user' }]);
    findUser.mockReset().mockResolvedValue({
      email: 'buyer@example.test',
      status: 'ACTIVE',
      emailVerifiedAt: null,
    });
    authTokenUpdateMany.mockReset().mockResolvedValue({ count: 1 });
    authTokenCreate.mockReset().mockResolvedValue({ id: 'new-token-id' });
    transaction
      .mockReset()
      .mockImplementation(async (callback: (tx: Record<string, unknown>) => Promise<unknown>) =>
        callback({
          $queryRaw: lockUser,
          user: { findUnique: findUser },
          authToken: { updateMany: authTokenUpdateMany, create: authTokenCreate },
        }),
      );
    emailSend.mockReset().mockResolvedValue(undefined);
  });

  async function authorize(identity: Identity): Promise<string> {
    sessions.set(identity.sessionId, {
      userId: identity.userId,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 600_000),
      absoluteExpiresAt: new Date(Date.now() + 3_600_000),
    });
    lockUser.mockResolvedValue([{ id: identity.userId }]);
    findUser.mockResolvedValue({
      email: identity.email,
      status: 'ACTIVE',
      emailVerifiedAt: null,
    });

    return (await app.get(AccessTokenService).issue(identity.userId, identity.sessionId)).token;
  }

  function post(path: string, accessToken?: string): SupertestTest {
    let builder = request(app.getHttpServer())
      .post(path)
      .set('X-Forwarded-For', `203.0.113.${ipCounter}`);

    if (accessToken) {
      builder = builder.set('Authorization', `Bearer ${accessToken}`);
    }

    return builder;
  }

  function nextAuthorizedIdentity(): Promise<{ identity: Identity; accessToken: string }> {
    identityCounter += 1;
    const identity = nextIdentity(identityCounter);

    return authorize(identity).then((accessToken) => ({ identity, accessToken }));
  }

  it('requires a verified access token', async () => {
    const response = await post('/api/v1/auth/resend-verification')
      .send({ email: 'buyer@example.test' })
      .expect(401);

    expect(response.body.error.code).toBe('INVALID_ACCESS_TOKEN');
    expect(emailSend).not.toHaveBeenCalled();
  });

  it('rejects missing, malformed, and unexpected properties', async () => {
    const { accessToken } = await nextAuthorizedIdentity();

    for (const body of [
      {},
      { email: 'not-an-email' },
      { email: 'buyer@example.test', userId: 'other' },
    ]) {
      const response = await post('/api/v1/auth/resend-verification', accessToken)
        .send(body)
        .expect(400);

      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }

    expect(emailSend).not.toHaveBeenCalled();
  });

  it('issues a replacement token after lock and never leaks it in the response', async () => {
    const { identity, accessToken } = await nextAuthorizedIdentity();
    const callOrder = transaction.mock.invocationCallOrder;

    const response = await post('/api/v1/auth/resend-verification', accessToken)
      .set('Host', 'attacker.example')
      .send({ email: identity.email.toUpperCase() })
      .expect(202);

    expect(response.body).toEqual({
      success: true,
      data: {
        message: 'The request was accepted.',
      },
    });

    expect(findUser).toHaveBeenCalledWith({
      where: { id: identity.userId },
      select: { email: true, status: true, emailVerifiedAt: true },
    });
    expect(lockUser).toHaveBeenCalledTimes(1);
    expect(authTokenUpdateMany).toHaveBeenCalledWith({
      where: {
        userId: identity.userId,
        type: 'EMAIL_VERIFICATION',
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: expect.any(Date) },
    });

    const token = extractToken(emailSend.mock.calls[0][0] as EmailMessage);

    expect(authTokenCreate.mock.calls[0][0].data).toMatchObject({
      userId: identity.userId,
      type: 'EMAIL_VERIFICATION',
      tokenHash: hashToken(token),
    });
    expect(authTokenCreate.mock.calls[0][0].data).not.toHaveProperty('token');
    expect(JSON.stringify(response.body)).not.toContain(token);
    expect(emailSend.mock.calls[0][0]).toMatchObject({ to: { email: identity.email } });
    expect((emailSend.mock.calls[0][0] as EmailMessage).text).toContain(
      'https://app.example.test/auth/verify-email?token=',
    );
    expect((emailSend.mock.calls[0][0] as EmailMessage).text).not.toContain('attacker.example');
    expect(callOrder[0]).toBeLessThan(emailSend.mock.invocationCallOrder[0]);
  });

  it('returns indistinguishable 202 responses for every lookup outcome', async () => {
    const cases: Array<{
      label: string;
      bodyEmail: (identity: Identity) => string;
      override?: (identity: Identity) => void;
      shouldSend: boolean;
    }> = [
      { label: 'eligible', bodyEmail: (identity) => identity.email, shouldSend: true },
      {
        label: 'unknown email',
        bodyEmail: () => 'nobody@example.test',
        shouldSend: false,
      },
      {
        label: 'already verified',
        bodyEmail: (identity) => identity.email,
        override: (identity) =>
          findUser.mockResolvedValueOnce({
            email: identity.email,
            status: 'ACTIVE',
            emailVerifiedAt: new Date(),
          }),
        shouldSend: false,
      },
      {
        label: 'suspended',
        bodyEmail: (identity) => identity.email,
        override: (identity) =>
          findUser.mockResolvedValueOnce({
            email: identity.email,
            status: 'SUSPENDED',
            emailVerifiedAt: null,
          }),
        shouldSend: false,
      },
      {
        label: 'inactive',
        bodyEmail: (identity) => identity.email,
        override: (identity) =>
          findUser.mockResolvedValueOnce({
            email: identity.email,
            status: 'INACTIVE',
            emailVerifiedAt: null,
          }),
        shouldSend: false,
      },
    ];

    const bodies: unknown[] = [];

    for (const testCase of cases) {
      const { identity, accessToken } = await nextAuthorizedIdentity();
      testCase.override?.(identity);

      const response = await post('/api/v1/auth/resend-verification', accessToken)
        .send({ email: testCase.bodyEmail(identity) })
        .expect(202);

      bodies.push(response.body);
      expect(emailSend).toHaveBeenCalledTimes(testCase.shouldSend ? 1 : 0);
      emailSend.mockClear();
    }

    expect(new Set(bodies.map((body) => JSON.stringify(body))).size).toBe(1);
  });

  it('keeps the 202 response when the provider times out', async () => {
    const { identity, accessToken } = await nextAuthorizedIdentity();
    emailSend.mockRejectedValueOnce(new Error('brevo timeout'));

    const response = await post('/api/v1/auth/resend-verification', accessToken)
      .send({ email: identity.email })
      .expect(202);

    expect(response.body.success).toBe(true);
    expect(response.body).not.toHaveProperty('error');
  });

  it('allows three resends per user in 15 minutes and rejects the fourth', async () => {
    const { identity, accessToken } = await nextAuthorizedIdentity();
    let lastResponse: request.Response | undefined;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      lastResponse = await post('/api/v1/auth/resend-verification', accessToken)
        .send({ email: identity.email })
        .expect(202);
    }

    expect(lastResponse?.headers['ratelimit-limit']).toBe('3');
    expect(emailSend).toHaveBeenCalledTimes(3);

    const rejected = await post('/api/v1/auth/resend-verification', accessToken)
      .send({ email: identity.email })
      .expect(429);

    expect(rejected.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(rejected.headers['retry-after']).toBeDefined();
    expect(emailSend).toHaveBeenCalledTimes(3);
  });
});
