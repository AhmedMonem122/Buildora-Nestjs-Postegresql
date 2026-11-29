import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { AccessTokenService } from '../src/modules/auth/access-token.service.js';
import { LogoutService } from '../src/modules/auth/logout.service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const sessionId = '22222222-2222-4222-8222-222222222222';

describe('Logout endpoints in body mode (e2e)', () => {
  let app: NestExpressApplication;
  let findSession: ReturnType<typeof vi.fn>;
  let logout: ReturnType<typeof vi.fn>;
  let logoutAll: ReturnType<typeof vi.fn>;
  let accessToken: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://buildora:buildora@localhost:5432/buildora';
    process.env.LOG_LEVEL = 'silent';
    process.env.SWAGGER_ENABLED = 'false';
    process.env.AUTH_JWT_SECRET = 'test-only-jwt-secret-at-least-32-characters';
    process.env.AUTH_RATE_LIMIT_HASH_SECRET = 'test-only-rate-limit-secret-32-chars';
    process.env.AUTH_RATE_LIMIT_STORE = 'memory';
    process.env.AUTH_REFRESH_COOKIE_ENABLED = 'false';

    findSession = vi.fn().mockResolvedValue({
      userId,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 600_000),
      absoluteExpiresAt: new Date(Date.now() + 3_600_000),
    });
    logout = vi.fn().mockResolvedValue(undefined);
    logoutAll = vi.fn().mockResolvedValue(1);

    const { AppModule } = await import('../src/app.module.js');
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({
        $connect: vi.fn(),
        $disconnect: vi.fn(),
        session: { findUnique: findSession },
      })
      .overrideProvider(LogoutService)
      .useValue({ logout, logoutAll })
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({ bufferLogs: true });
    configureApplication(app);
    await app.init();

    accessToken = (await app.get(AccessTokenService).issue(userId, sessionId)).token;
  });

  beforeEach(() => {
    findSession.mockClear().mockResolvedValue({
      userId,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 600_000),
      absoluteExpiresAt: new Date(Date.now() + 3_600_000),
    });
    logout.mockClear().mockResolvedValue(undefined);
    logoutAll.mockClear().mockResolvedValue(1);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('returns the documented logout body without setting a cookie or CSRF token', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ userId: 'spoofed-user', sessionId: 'spoofed-session' })
      .expect(200);

    expect(response.body.data).toEqual({ loggedOut: true });
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(logout).toHaveBeenCalledWith(userId, sessionId);
  });

  it('returns the documented logout-all body without setting a cookie', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', 'https://evil.example')
      .expect(200);

    expect(response.body.data).toEqual({ revokedSessions: 1 });
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(logoutAll).toHaveBeenCalledWith(userId, sessionId);
  });

  it('does not accept a body-supplied identity as authority', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ userId: 'someone-else', sessionId: 'other-session' })
      .expect(200);

    expect(logout).toHaveBeenCalledWith(userId, sessionId);
    expect(logout).not.toHaveBeenCalledWith('someone-else', 'other-session');
  });
});
