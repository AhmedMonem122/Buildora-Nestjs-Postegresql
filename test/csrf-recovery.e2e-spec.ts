import { createHmac } from 'node:crypto';
import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Test as SupertestTest } from 'supertest';
import type { Mock, MockInstance } from 'vitest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import type { Session, SessionToken } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { createOpaqueToken, hashToken } from '../src/modules/auth/auth-token.service.js';
import {
  type RefreshResult,
  RefreshTokenService,
} from '../src/modules/auth/refresh-token.service.js';

const csrfSecret = 'test-only-csrf-secret-at-least-32-characters';
const refreshToken = 'r'.repeat(43);
const origin = 'http://localhost:5173';

type PersistedToken = SessionToken & { session: Session };
type FindToken = (args: { where: { tokenHash: string } }) => PersistedToken | null;

interface TokenOverrides {
  id?: string;
  sessionId?: string;
  tokenHash?: string;
  consumedAt?: Date | null;
  revokedAt?: Date | null;
  expiresAt?: Date;
  sessionRevokedAt?: Date | null;
  sessionExpiresAt?: Date;
  absoluteExpiresAt?: Date;
}

function makePersistedToken(overrides: TokenOverrides = {}): PersistedToken {
  const now = Date.now();

  return {
    id: overrides.id ?? 'token-id',
    sessionId: overrides.sessionId ?? 'session-id',
    tokenHash: overrides.tokenHash ?? hashToken(refreshToken),
    expiresAt: overrides.expiresAt ?? new Date(now + 60_000),
    consumedAt: overrides.consumedAt ?? null,
    revokedAt: overrides.revokedAt ?? null,
    replacedByTokenId: null,
    createdAt: new Date(now - 1_000),
    session: {
      id: overrides.sessionId ?? 'session-id',
      userId: 'user-id',
      expiresAt: overrides.sessionExpiresAt ?? new Date(now + 60_000),
      absoluteExpiresAt: overrides.absoluteExpiresAt ?? new Date(now + 120_000),
      lastActiveAt: new Date(now - 1_000),
      revokedAt: overrides.sessionRevokedAt ?? null,
      revokedReason: null,
      ipAddress: null,
      userAgent: null,
      createdAt: new Date(now - 1_000),
      updatedAt: new Date(now - 1_000),
    },
  };
}

function expectedCsrf(sessionId = 'session-id', tokenId = 'token-id'): string {
  return createHmac('sha256', csrfSecret).update(`${sessionId}.${tokenId}`).digest('base64url');
}

describe('CSRF recovery endpoint (e2e)', () => {
  let app: NestExpressApplication;
  let findToken: Mock<FindToken>;
  let currentToken: PersistedToken | null;
  let rotateSpy: MockInstance<RefreshTokenService['rotate']>;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://buildora:buildora@localhost:5432/buildora';
    process.env.LOG_LEVEL = 'silent';
    process.env.SWAGGER_ENABLED = 'false';
    process.env.AUTH_CSRF_SECRET = csrfSecret;
    process.env.AUTH_REFRESH_COOKIE_ENABLED = 'true';
    process.env.AUTH_RATE_LIMIT_STORE = 'memory';
    process.env.AUTH_TRUSTED_ORIGINS = origin;

    const { AppModule } = await import('../src/app.module.js');
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({
        $connect: vi.fn(),
        $disconnect: vi.fn(),
        sessionToken: {
          findUnique: (args: { where: { tokenHash: string } }) => findToken(args),
        },
      })
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({ bufferLogs: true });
    configureApplication(app);
    await app.init();

    const rotated: RefreshResult = {
      accessToken: 'issued-jwt',
      refreshToken: createOpaqueToken(),
      csrfToken: 'next-csrf',
      expiresIn: 900,
      idleTtlSeconds: 900,
    };
    rotateSpy = vi.spyOn(app.get(RefreshTokenService), 'rotate').mockResolvedValue(rotated);
  });

  beforeEach(() => {
    currentToken = makePersistedToken();
    findToken = vi.fn().mockImplementation(() => currentToken);
    rotateSpy.mockClear();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  function csrfRequest(presentedToken = refreshToken): SupertestTest {
    return request(app.getHttpServer())
      .get('/api/v1/auth/csrf')
      .set('Cookie', `buildora_refresh=${presentedToken}`);
  }

  it('recovers the current session-bound token from the cookie alone', async () => {
    const response = await csrfRequest().expect(200);

    expect(response.body).toEqual({
      success: true,
      data: { csrfToken: expectedCsrf() },
    });
    expect(response.body.data).not.toHaveProperty('refreshToken');
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(response.headers['ratelimit-limit']).toBe('30');
    expect(JSON.stringify(response.body)).not.toContain(refreshToken);
    expect(JSON.stringify(response.body)).not.toContain(hashToken(refreshToken));
    expect(JSON.stringify(response.body)).not.toContain(csrfSecret);
    expect(rotateSpy).not.toHaveBeenCalled();
  });

  it('does not require an access token, Origin, or CSRF header', async () => {
    const response = await csrfRequest()
      .set('Authorization', 'Bearer expired.access.token')
      .set('Origin', 'https://untrusted.example')
      .expect(200);

    expect(response.body.data.csrfToken).toBe(expectedCsrf());
    expect(rotateSpy).not.toHaveBeenCalled();
  });

  it('returns INVALID_REFRESH_TOKEN without a cookie or token body', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/auth/csrf').expect(401);

    expect(response.body.error).toMatchObject({
      code: 'INVALID_REFRESH_TOKEN',
      message: 'The refresh token is invalid.',
    });
    expect(response.body.data).toBeUndefined();
    expect(response.body.error).not.toHaveProperty('csrfToken');
    expect(rotateSpy).not.toHaveBeenCalled();
  });

  it('rejects a Bearer token presented without the refresh cookie', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/auth/csrf')
      .set('Authorization', 'Bearer expired.access.token')
      .expect(401);

    expect(rotateSpy).not.toHaveBeenCalled();
  });

  it.each([
    [
      'malformed cookie',
      'not-a-token',
      () => {
        currentToken = null;
      },
    ],
    [
      'unknown cookie',
      'x'.repeat(43),
      () => {
        currentToken = null;
      },
    ],
    [
      'consumed token',
      refreshToken,
      () => {
        currentToken = makePersistedToken({ consumedAt: new Date(Date.now() - 1_000) });
      },
    ],
    [
      'revoked session',
      refreshToken,
      () => {
        currentToken = makePersistedToken({ sessionRevokedAt: new Date(Date.now() - 1_000) });
      },
    ],
    [
      'expired token',
      refreshToken,
      () => {
        currentToken = makePersistedToken({ expiresAt: new Date(Date.now() - 1_000) });
      },
    ],
  ])('returns INVALID_REFRESH_TOKEN for %s', async (_label, presented, arrange) => {
    arrange();

    const response = await csrfRequest(presented).expect(401);

    expect(response.body.error.code).toBe('INVALID_REFRESH_TOKEN');
    expect(response.body.data).toBeUndefined();
    expect(JSON.stringify(response.body)).not.toContain(presented);
    expect(JSON.stringify(response.body)).not.toContain(csrfSecret);
    expect(rotateSpy).not.toHaveBeenCalled();
  });

  it('derives from the current cookie rather than accepting a caller-supplied binding', async () => {
    currentToken = makePersistedToken({ id: 'other-token-id', sessionId: 'other-session-id' });

    const response = await csrfRequest().expect(200);

    expect(response.body.data.csrfToken).toBe(expectedCsrf('other-session-id', 'other-token-id'));
  });

  it('keeps refresh CSRF validation bound to the same session and token', async () => {
    const staleToken = expectedCsrf('session-id', 'token-id');
    currentToken = makePersistedToken({ id: 'second-token-id', sessionId: 'second-session-id' });

    const rejected = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `buildora_refresh=${refreshToken}`)
      .set('Origin', origin)
      .set('X-CSRF-Token', staleToken)
      .expect(403);

    expect(rejected.body.error.code).toBe('CSRF_VALIDATION_FAILED');
    expect(rotateSpy).not.toHaveBeenCalled();

    const recovered = await csrfRequest().expect(200);
    const accepted = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `buildora_refresh=${refreshToken}`)
      .set('Origin', origin)
      .set('X-CSRF-Token', recovered.body.data.csrfToken)
      .expect(200);

    expect(accepted.body.data).toMatchObject({
      accessToken: 'issued-jwt',
      csrfToken: 'next-csrf',
      expiresIn: 900,
    });
    expect(rotateSpy).toHaveBeenCalledTimes(1);
  });

  it('enforces the per-session read limit', async () => {
    findToken.mockImplementation(({ where }) =>
      makePersistedToken({
        id: where.tokenHash,
        sessionId: where.tokenHash,
        tokenHash: where.tokenHash,
      }),
    );

    const limitedToken = createOpaqueToken();

    for (let index = 0; index < 30; index += 1) {
      await csrfRequest(limitedToken).expect(200);
    }

    await csrfRequest(limitedToken).expect(429);
    expect(rotateSpy).not.toHaveBeenCalled();
  });
});
