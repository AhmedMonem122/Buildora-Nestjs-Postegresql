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
const limit = 30;

describe('Logout rate limits (e2e)', () => {
  let app: NestExpressApplication;
  let accessToken: string;
  let logout: ReturnType<typeof vi.fn>;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://buildora:buildora@localhost:5432/buildora';
    process.env.LOG_LEVEL = 'silent';
    process.env.SWAGGER_ENABLED = 'false';
    process.env.AUTH_JWT_SECRET = 'test-only-jwt-secret-at-least-32-characters';
    process.env.AUTH_RATE_LIMIT_HASH_SECRET = 'test-only-rate-limit-secret-32-chars';
    process.env.AUTH_RATE_LIMIT_STORE = 'memory';
    process.env.AUTH_REFRESH_COOKIE_ENABLED = 'false';

    logout = vi.fn().mockResolvedValue(undefined);

    const { AppModule } = await import('../src/app.module.js');
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({
        $connect: vi.fn(),
        $disconnect: vi.fn(),
        session: {
          findUnique: vi.fn().mockResolvedValue({
            userId,
            revokedAt: null,
            expiresAt: new Date(Date.now() + 600_000),
            absoluteExpiresAt: new Date(Date.now() + 3_600_000),
          }),
        },
      })
      .overrideProvider(LogoutService)
      .useValue({ logout, logoutAll: vi.fn() })
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({ bufferLogs: true });
    configureApplication(app);
    await app.init();

    accessToken = (await app.get(AccessTokenService).issue(userId, sessionId)).token;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('allows 30 requests per minute and rejects the 31st on logout', async () => {
    let lastResponse: request.Response | undefined;

    for (let attempt = 0; attempt < limit; attempt += 1) {
      lastResponse = await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
    }

    expect(lastResponse?.headers['ratelimit-limit']).toBe(String(limit));

    const rejected = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(429);

    expect(rejected.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(rejected.headers['retry-after']).toBeDefined();
    expect(logout).toHaveBeenCalledTimes(limit);
  });
});
