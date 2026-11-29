import 'dotenv/config';
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { jwtVerify } from 'jose';
import request from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import { hashToken } from '../src/modules/auth/auth-token.service.js';
import type { PrismaService } from '../src/infrastructure/database/prisma.service.js';

process.env.NODE_ENV ??= 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED ??= 'false';
process.env.AUTH_JWT_SECRET ??= 'test-only-jwt-secret-at-least-32-characters';
process.env.AUTH_CSRF_SECRET ??= 'test-only-csrf-secret-at-least-32-characters';
process.env.AUTH_RATE_LIMIT_HASH_SECRET ??= 'test-only-rate-limit-secret-32-chars';
process.env.AUTH_RATE_LIMIT_STORE ??= 'memory';
process.env.AUTH_REFRESH_COOKIE_ENABLED ??= 'true';

const email = `buildora-login-${randomUUID()}@example.test`;
const password = 'integration-login-passphrase-2026';
const jwtSecret = process.env.AUTH_JWT_SECRET;

function refreshTokenFrom(response: request.Response): string {
  const cookies = response.headers['set-cookie'];

  if (!Array.isArray(cookies) || typeof cookies[0] !== 'string') {
    throw new Error('Expected a refresh cookie in cookie mode.');
  }

  const [pair] = cookies[0].split(';');
  const [, value] = pair.split('=');

  return decodeURIComponent(value);
}

describe('Login against Neon (integration)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let userId: string;

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module.js');
    const { PrismaService: PrismaServiceClass } =
      await import('../src/infrastructure/database/prisma.service.js');

    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({ bufferLogs: true });
    configureApplication(app);
    await app.init();

    prisma = app.get(PrismaServiceClass);
  });

  afterAll(async () => {
    if (prisma && userId) {
      await prisma.session.deleteMany({ where: { userId } });
      await prisma.authToken.deleteMany({ where: { userId } });
      await prisma.user.delete({ where: { id: userId } });
    }

    if (app) {
      await app.close();
    }
  });

  it('registers, logs in, and persists one hashed session token', async () => {
    const registration = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: email.toUpperCase(), firstName: 'Login', lastName: 'Tester', password })
      .expect(201);

    userId = registration.body.data.user.id;

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('User-Agent', 'integration-agent')
      .send({ email: email.toUpperCase(), password })
      .expect(200);

    expect(response.body.data).toMatchObject({
      user: { email, status: 'ACTIVE' },
      accessToken: expect.any(String),
      csrfToken: expect.any(String),
      expiresIn: 900,
    });
    expect(response.body.data).not.toHaveProperty('refreshToken');

    const refreshToken = refreshTokenFrom(response);
    const { payload } = await jwtVerify(
      response.body.data.accessToken,
      new TextEncoder().encode(jwtSecret),
    );
    const sessions = await prisma.session.findMany({
      where: { userId },
      include: { tokens: true },
      orderBy: { createdAt: 'asc' },
    });

    expect(sessions).toHaveLength(1);
    expect(payload.sub).toBe(userId);
    expect(payload.sid).toBe(sessions[0].id);
    expect(sessions[0].userAgent).toBe('integration-agent');
    expect(sessions[0].tokens).toHaveLength(1);
    expect(sessions[0].tokens[0].tokenHash).toBe(hashToken(refreshToken));
    expect(sessions[0].tokens[0].tokenHash).not.toContain(refreshToken);

    const persisted = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(persisted.lastLoginAt).not.toBeNull();
  });

  it('returns the same generic error for a wrong password', async () => {
    const unknownEmail = `buildora-login-unknown-${randomUUID()}@example.test`;

    const unknown = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: unknownEmail, password })
      .expect(401);

    const wrong = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: 'definitely-not-the-password' })
      .expect(401);

    expect(wrong.body.error).toEqual(unknown.body.error);
    expect(wrong.body.error).toMatchObject({ code: 'INVALID_CREDENTIALS' });
  });

  it('reactivates an INACTIVE account and revokes its live auth token', async () => {
    const before = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { authTokens: true },
    });
    const liveToken = before.authTokens.find((token) => token.revokedAt === null);
    expect(liveToken).toBeDefined();

    await prisma.user.update({
      where: { id: userId },
      data: { status: 'INACTIVE', deactivatedAt: new Date() },
    });

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    expect(response.body.data.user.status).toBe('ACTIVE');

    const after = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { authTokens: true },
    });
    const reactivatedToken = await prisma.authToken.findUniqueOrThrow({
      where: { id: (liveToken as { id: string }).id },
    });

    expect(after.status).toBe('ACTIVE');
    expect(after.deactivatedAt).toBeNull();
    expect(reactivatedToken.revokedAt).not.toBeNull();
    expect(after.lastLoginAt?.getTime()).toBeGreaterThanOrEqual(before.lastLoginAt?.getTime() ?? 0);
  });

  it('rejects a SUSPENDED account without creating another session', async () => {
    await prisma.user.update({
      where: { id: userId },
      data: { status: 'SUSPENDED', suspendedAt: new Date() },
    });

    const sessionCount = await prisma.session.count({ where: { userId } });

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(403);

    expect(response.body.error.code).toBe('ACCOUNT_SUSPENDED');
    expect(await prisma.session.count({ where: { userId } })).toBe(sessionCount);
  });
});
