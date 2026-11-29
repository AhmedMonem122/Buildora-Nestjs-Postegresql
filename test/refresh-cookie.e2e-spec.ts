import { createHmac } from 'node:crypto';
import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Test as SupertestTest } from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import {
  RefreshTokenService,
  TokenReuseDetectedException,
} from '../src/modules/auth/refresh-token.service.js';

const csrfSecret = 'test-only-csrf-secret-at-least-32-characters';
const refreshToken = 'r'.repeat(43);
const replacementToken = 's'.repeat(43);

function validCsrf(): string {
  return createHmac('sha256', csrfSecret).update('session-id.token-id').digest('base64url');
}

describe('Refresh endpoint in cookie mode (e2e)', () => {
  let app: NestExpressApplication;
  let rotate: ReturnType<typeof vi.fn>;
  let findToken: ReturnType<typeof vi.fn>;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://buildora:buildora@localhost:5432/buildora';
    process.env.LOG_LEVEL = 'silent';
    process.env.SWAGGER_ENABLED = 'false';
    process.env.AUTH_REFRESH_COOKIE_ENABLED = 'true';
    process.env.AUTH_TRUSTED_ORIGINS = 'http://localhost:5173';

    rotate = vi.fn().mockResolvedValue({
      accessToken: 'issued-jwt',
      refreshToken: replacementToken,
      csrfToken: 'next-csrf',
      expiresIn: 900,
      idleTtlSeconds: 2_592_000,
    });
    findToken = vi.fn().mockResolvedValue({ id: 'token-id', sessionId: 'session-id' });

    const { AppModule } = await import('../src/app.module.js');
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({
        $connect: vi.fn(),
        $disconnect: vi.fn(),
        sessionToken: { findUnique: findToken },
      })
      .overrideProvider(RefreshTokenService)
      .useValue({ rotate })
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({ bufferLogs: true });
    configureApplication(app);
    await app.init();
  });

  beforeEach(() => {
    rotate.mockClear();
    rotate.mockResolvedValue({
      accessToken: 'issued-jwt',
      refreshToken: replacementToken,
      csrfToken: 'next-csrf',
      expiresIn: 900,
      idleTtlSeconds: 2_592_000,
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  function refreshRequest(): SupertestTest {
    return request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `buildora_refresh=${refreshToken}`)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', validCsrf());
  }

  it('rotates the cookie credential and returns a new body CSRF token', async () => {
    const response = await refreshRequest().expect(200);

    expect(response.body.data).toEqual({
      accessToken: 'issued-jwt',
      csrfToken: 'next-csrf',
      expiresIn: 900,
    });
    expect(response.body.data).not.toHaveProperty('refreshToken');
    expect(rotate).toHaveBeenCalledWith(
      refreshToken,
      expect.objectContaining({ ipAddress: expect.any(String) }),
    );

    const cookie = response.headers['set-cookie'][0];

    expect(cookie).toContain(`buildora_refresh=${replacementToken}`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/api/v1/auth');
    expect(cookie).not.toContain('Domain=');
  });

  it('accepts an allowed Referer when Origin is absent', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `buildora_refresh=${refreshToken}`)
      .set('Referer', 'http://localhost:5173/dashboard')
      .set('X-CSRF-Token', validCsrf())
      .expect(200);

    expect(rotate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['missing Origin', undefined, validCsrf()],
    ['untrusted Origin', 'https://evil.example', validCsrf()],
    ['missing CSRF token', 'http://localhost:5173', undefined],
    ['stale CSRF token', 'http://localhost:5173', 'stale-csrf-token'],
  ])('rejects %s without rotating', async (_label, origin, csrfToken) => {
    const req = request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `buildora_refresh=${refreshToken}`);

    if (origin !== undefined) {
      req.set('Origin', origin);
    }

    if (csrfToken !== undefined) {
      req.set('X-CSRF-Token', csrfToken);
    }

    const response = await req.expect(403);

    expect(response.body.error.code).toBe('CSRF_VALIDATION_FAILED');
    expect(rotate).not.toHaveBeenCalled();
  });

  it('rejects mixed transports and unexpected properties', async () => {
    const mixed = await refreshRequest().send({ refreshToken }).expect(400);
    expect(mixed.body.error.code).toBe('VALIDATION_ERROR');

    const unexpected = await refreshRequest().send({ userId: 'user-id' }).expect(400);
    expect(unexpected.body.error.code).toBe('VALIDATION_ERROR');

    // The transport contract is decided before CSRF validation.
    const mixedWithoutCsrf = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `buildora_refresh=${refreshToken}`)
      .send({ refreshToken })
      .expect(400);
    expect(mixedWithoutCsrf.body.error.code).toBe('VALIDATION_ERROR');
    expect(rotate).not.toHaveBeenCalled();
  });

  it('returns INVALID_REFRESH_TOKEN when the cookie is absent', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', validCsrf())
      .expect(401);

    expect(response.body.error.code).toBe('INVALID_REFRESH_TOKEN');
    expect(rotate).not.toHaveBeenCalled();
  });

  it('clears the refresh cookie after detected reuse', async () => {
    rotate.mockRejectedValueOnce(new TokenReuseDetectedException());

    const response = await refreshRequest().expect(401);

    expect(response.body.error.code).toBe('TOKEN_REUSE_DETECTED');
    const cookies = response.headers['set-cookie'];

    expect(Array.isArray(cookies)).toBe(true);
    expect(String(cookies)).toContain('Max-Age=0');
    expect(String(cookies)).toContain('Path=/api/v1/auth');
  });
});
