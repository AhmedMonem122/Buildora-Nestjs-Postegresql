import 'dotenv/config';
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import type { PrismaService } from '../src/infrastructure/database/prisma.service.js';

const email = `buildora-registration-${randomUUID()}@example.test`;
const password = 'integration-passphrase-2026';

describe('Registration against Neon (integration)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL ??= 'postgresql://buildora:buildora@localhost:5432/buildora';
    process.env.LOG_LEVEL = 'silent';
    process.env.SWAGGER_ENABLED = 'false';
    process.env.AUTH_JWT_SECRET ??= 'test-only-jwt-secret-at-least-32-characters';
    process.env.AUTH_CSRF_SECRET ??= 'test-only-csrf-secret-at-least-32-characters';
    process.env.AUTH_RATE_LIMIT_HASH_SECRET ??= 'test-only-rate-limit-secret-32-chars';
    process.env.AUTH_RATE_LIMIT_STORE ??= 'memory';
    process.env.AUTH_REFRESH_COOKIE_ENABLED ??= 'true';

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
    if (prisma) {
      const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true },
      });

      if (user) {
        await prisma.authToken.deleteMany({ where: { userId: user.id } });
        await prisma.user.delete({ where: { id: user.id } });
      }
    }

    if (app) {
      await app.close();
    }
  });

  it('creates the user and verification token in the real database', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: email.toUpperCase(), firstName: 'Integration', lastName: 'Tester', password })
      .expect(201);

    expect(response.body.data.user).toMatchObject({
      email,
      firstName: 'Integration',
      lastName: 'Tester',
      status: 'ACTIVE',
      emailVerifiedAt: null,
    });

    const persisted = await prisma.user.findUnique({
      where: { email },
      include: { authTokens: true, platformRoles: true },
    });

    expect(persisted).not.toBeNull();
    expect(persisted?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(persisted?.passwordHash).not.toContain(password);
    expect(persisted?.platformRoles).toEqual([]);
    expect(persisted?.authTokens).toHaveLength(1);
    expect(persisted?.authTokens[0]).toMatchObject({ type: 'EMAIL_VERIFICATION' });
    expect(persisted?.authTokens[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejects a duplicate canonical email from the same Neon table', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, firstName: 'Duplicate', lastName: 'Tester', password })
      .expect(409);

    expect(response.body.error.code).toBe('EMAIL_ALREADY_REGISTERED');
  });
});
