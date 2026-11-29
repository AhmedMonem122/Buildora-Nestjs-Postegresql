import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { SignJWT } from 'jose';
import request from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { AccessTokenService } from '../src/modules/auth/access-token.service.js';
import { LogoutService } from '../src/modules/auth/logout.service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const sessionId = '22222222-2222-4222-8222-222222222222';

interface SessionState {
  revokedAt: Date | null;
  expiresAt: Date;
  absoluteExpiresAt: Date;
}

function activeSession(): SessionState {
  return {
    revokedAt: null,
    expiresAt: new Date(Date.now() + 600_000),
    absoluteExpiresAt: new Date(Date.now() + 3_600_000),
  };
}

describe('Logout endpoints in cookie mode (e2e)', () => {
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
    process.env.AUTH_CSRF_SECRET = 'test-only-csrf-secret-at-least-32-characters';
    process.env.AUTH_RATE_LIMIT_HASH_SECRET = 'test-only-rate-limit-secret-32-chars';
    process.env.AUTH_RATE_LIMIT_STORE = 'memory';
    process.env.AUTH_REFRESH_COOKIE_ENABLED = 'true';

    findSession = vi.fn().mockResolvedValue({ userId, ...activeSession() });
    logout = vi.fn().mockResolvedValue(undefined);
    logoutAll = vi.fn().mockResolvedValue(2);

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
    findSession.mockClear().mockResolvedValue({ userId, ...activeSession() });
    logout.mockClear().mockResolvedValue(undefined);
    logoutAll.mockClear().mockResolvedValue(2);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  function logoutRequest(): request.Test {
    return request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', 'https://untrusted.example');
  }

  function logoutAllRequest(): request.Test {
    return request(app.getHttpServer())
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', 'https://untrusted.example');
  }

  async function expiredAccessToken(): Promise<string> {
    const now = Math.floor(Date.now() / 1000);

    return new SignJWT({ sub: userId, sid: sessionId, typ: 'access' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer('buildora')
      .setAudience('buildora-api')
      .setIssuedAt(now - 1_000)
      .setExpirationTime(now - 10)
      .sign(new TextEncoder().encode(process.env.AUTH_JWT_SECRET));
  }

  it('revokes the verified session, ignores client IDs, and clears the refresh cookie', async () => {
    const response = await logoutRequest()
      .send({ userId: 'spoofed-user', sessionId: 'spoofed-session' })
      .expect(200);

    expect(response.body.data).toEqual({ loggedOut: true });
    expect(Object.keys(response.body.data)).toEqual(['loggedOut']);
    expect(logout).toHaveBeenCalledWith(userId, sessionId);

    const cookies = response.headers['set-cookie'];

    expect(Array.isArray(cookies)).toBe(true);
    expect(String(cookies)).toContain('buildora_refresh=;');
    expect(String(cookies)).toContain('Max-Age=0');
    expect(String(cookies)).toContain('HttpOnly');
    expect(String(cookies)).toContain('Secure');
    expect(String(cookies)).toContain('SameSite=Strict');
    expect(String(cookies)).toContain('Path=/api/v1/auth');
    expect(String(cookies)).not.toContain('Domain=');
    expect(String(cookies)).not.toContain(accessToken);
  });

  it('does not require CSRF or a trusted Origin for Bearer logout', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', 'https://evil.example')
      .set('Referer', 'https://evil.example/page')
      .expect(200);

    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('stays idempotent with a revoked session and clears the cookie again', async () => {
    findSession.mockResolvedValueOnce({ userId, ...activeSession(), revokedAt: new Date() });

    const response = await logoutRequest().expect(200);

    expect(response.body.data).toEqual({ loggedOut: true });
    expect(logout).toHaveBeenCalledWith(userId, sessionId);
    expect(String(response.headers['set-cookie'])).toContain('Max-Age=0');
  });

  it('rejects missing, malformed, and expired access tokens without revoking', async () => {
    const missing = await request(app.getHttpServer()).post('/api/v1/auth/logout').expect(401);
    expect(missing.body.error.code).toBe('INVALID_ACCESS_TOKEN');
    expect(missing.headers['set-cookie']).toBeUndefined();

    const malformed = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', 'Bearer invalid')
      .expect(401);
    expect(malformed.body.error.code).toBe('INVALID_ACCESS_TOKEN');

    const expired = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${await expiredAccessToken()}`)
      .expect(401);
    expect(expired.body.error.code).toBe('ACCESS_TOKEN_EXPIRED');
    expect(logout).not.toHaveBeenCalled();
  });

  it('enforces the strict session check on logout-all', async () => {
    const success = await logoutAllRequest().send({ userId: 'spoofed-user' }).expect(200);

    expect(success.body.data).toEqual({ revokedSessions: 2 });
    expect(logoutAll).toHaveBeenCalledWith(userId, sessionId);
    expect(String(success.headers['set-cookie'])).toContain('Max-Age=0');

    findSession.mockResolvedValueOnce({ userId, ...activeSession(), revokedAt: new Date() });

    const repeat = await logoutAllRequest().expect(401);
    expect(repeat.body.error.code).toBe('SESSION_REVOKED');
    expect(logoutAll).toHaveBeenCalledTimes(1);
    expect(repeat.headers['set-cookie']).toBeUndefined();
  });

  it('does not expose credentials or internal state in responses', async () => {
    const response = await logoutRequest().expect(200);
    const body = JSON.stringify(response.body);

    expect(body).not.toContain(sessionId);
    expect(body).not.toContain(userId);
    expect(body).not.toContain('refreshToken');
    expect(body).not.toContain('csrfToken');
    expect(body).not.toContain(accessToken);
  });
});
