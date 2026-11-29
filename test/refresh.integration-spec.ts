import 'dotenv/config';
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Test as SupertestTest } from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import { hashToken } from '../src/modules/auth/auth-token.service.js';
import type { PrismaService } from '../src/infrastructure/database/prisma.service.js';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.AUTH_JWT_SECRET ??= 'test-only-jwt-secret-at-least-32-characters';
process.env.AUTH_CSRF_SECRET ??= 'test-only-csrf-secret-at-least-32-characters';
process.env.AUTH_RATE_LIMIT_HASH_SECRET ??= 'test-only-rate-limit-secret-32-chars';
process.env.AUTH_RATE_LIMIT_STORE ??= 'memory';
process.env.AUTH_REFRESH_COOKIE_ENABLED = 'true';
process.env.AUTH_TRUSTED_ORIGINS = 'http://localhost:5173';

const password = 'integration-refresh-passphrase-2026';
const origin = 'http://localhost:5173';

interface BrowserSession {
  email: string;
  userId: string;
  refreshToken: string;
  csrfToken: string;
}

function cookieValue(response: request.Response, expectedPrefix = 'buildora_refresh='): string {
  const cookies = response.headers['set-cookie'];

  if (!Array.isArray(cookies)) {
    throw new Error('Expected a refresh cookie.');
  }

  const cookie = cookies.find((entry) => entry.startsWith(expectedPrefix));

  if (!cookie) {
    throw new Error('Expected a refresh cookie.');
  }

  return decodeURIComponent(cookie.split(';')[0].slice(expectedPrefix.length));
}

describe('Refresh against Neon (integration)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const userIds: string[] = [];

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
    if (prisma) {
      // Include users created by a test that timed out before recording its id.
      const ownedUsers = await prisma.user.findMany({
        where: {
          OR: [
            { id: { in: userIds } },
            { email: { startsWith: 'buildora-refresh-', endsWith: '@example.test' } },
          ],
        },
        select: { id: true },
      });
      const ownedUserIds = ownedUsers.map((user) => user.id);

      if (ownedUserIds.length > 0) {
        const sessions = await prisma.session.findMany({
          where: { userId: { in: ownedUserIds } },
          select: { id: true },
        });
        const sessionIds = sessions.map((session) => session.id);

        if (sessionIds.length > 0) {
          await prisma.securityEvent.deleteMany({ where: { sessionId: { in: sessionIds } } });
        }

        await prisma.session.deleteMany({ where: { userId: { in: ownedUserIds } } });
        await prisma.authToken.deleteMany({ where: { userId: { in: ownedUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: ownedUserIds } } });
      }
    }

    if (app) {
      await app.close();
    }
  });

  async function createBrowserSession(label: string): Promise<BrowserSession> {
    const email = `buildora-refresh-${label}-${randomUUID()}@example.test`;
    const registration = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, firstName: 'Refresh', lastName: 'Tester', password })
      .expect(201);
    const userId = registration.body.data.user.id as string;

    userIds.push(userId);

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    return {
      email,
      userId,
      refreshToken: cookieValue(login),
      csrfToken: login.body.data.csrfToken as string,
    };
  }

  function refresh(session: Pick<BrowserSession, 'refreshToken' | 'csrfToken'>): SupertestTest {
    return request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `buildora_refresh=${session.refreshToken}`)
      .set('Origin', origin)
      .set('X-CSRF-Token', session.csrfToken);
  }

  it('persists the replacement hash and invalidates the consumed token', async () => {
    const session = await createBrowserSession('rotation');
    const response = await refresh(session).expect(200);

    expect(response.body.data).toMatchObject({
      accessToken: expect.any(String),
      csrfToken: expect.any(String),
      expiresIn: 900,
    });
    expect(response.body.data).not.toHaveProperty('refreshToken');

    const replacementToken = cookieValue(response);
    const persisted = await prisma.session.findMany({
      where: { userId: session.userId },
      include: { tokens: { orderBy: { createdAt: 'asc' } } },
    });

    expect(persisted).toHaveLength(1);
    expect(persisted[0].tokens).toHaveLength(2);

    const [oldToken, replacement] = persisted[0].tokens;

    expect(oldToken.tokenHash).toBe(hashToken(session.refreshToken));
    expect(oldToken.consumedAt).not.toBeNull();
    expect(oldToken.replacedByTokenId).toBe(replacement.id);
    expect(replacement.tokenHash).toBe(hashToken(replacementToken));
    expect(replacement.consumedAt).toBeNull();
    expect(replacement.revokedAt).toBeNull();
    expect(replacement.tokenHash).not.toContain(replacementToken);
    expect(persisted[0].lastActiveAt.getTime()).toBeGreaterThan(persisted[0].createdAt.getTime());
    expect(persisted[0].absoluteExpiresAt.getTime()).toBeGreaterThan(
      persisted[0].expiresAt.getTime(),
    );
  }, 30_000);

  it('detects sequential reuse, revokes the session, and records one event', async () => {
    const session = await createBrowserSession('reuse');
    await refresh(session).expect(200);

    const reuse = await refresh(session).expect(401);

    expect(reuse.body.error).toMatchObject({ code: 'TOKEN_REUSE_DETECTED' });
    expect(String(reuse.headers['set-cookie'])).toContain('Max-Age=0');

    const persisted = await prisma.session.findFirstOrThrow({
      where: { userId: session.userId },
      include: { tokens: { orderBy: { createdAt: 'asc' } } },
    });

    expect(persisted.revokedAt).not.toBeNull();
    expect(persisted.revokedReason).toBe('TOKEN_REUSE');
    expect(persisted.tokens[0].consumedAt).not.toBeNull();
    expect(persisted.tokens[1].revokedAt).not.toBeNull();

    const events = await prisma.securityEvent.findMany({
      where: { sessionId: persisted.id, type: 'REFRESH_TOKEN_REUSE' },
    });

    expect(events).toHaveLength(1);
    expect(events[0].metadata).toMatchObject({
      revokedSessionCount: 1,
      consumedAgeMs: expect.any(Number),
    });
  }, 30_000);

  it('allows only one of two concurrent rotations and keeps the token chain consistent', async () => {
    const session = await createBrowserSession('concurrent');

    const [first, second] = await Promise.all([refresh(session), refresh(session)]);
    const statuses = [first.status, second.status].sort();

    expect(statuses).toEqual([200, 401]);

    const rejected = first.status === 401 ? first : second;

    expect(rejected.body.error.code).toBe('TOKEN_REUSE_DETECTED');

    const persisted = await prisma.session.findFirstOrThrow({
      where: { userId: session.userId },
      include: { tokens: { orderBy: { createdAt: 'asc' } } },
    });

    // The loser's replacement is rolled back; the winner's replacement is
    // revoked by the reuse path so no live token survives.
    expect(persisted.tokens).toHaveLength(2);
    expect(persisted.tokens[0].consumedAt).not.toBeNull();
    expect(persisted.tokens[1].revokedAt).not.toBeNull();
    expect(persisted.revokedAt).not.toBeNull();
    expect(persisted.revokedReason).toBe('TOKEN_REUSE');

    const events = await prisma.securityEvent.count({
      where: { sessionId: persisted.id, type: 'REFRESH_TOKEN_REUSE' },
    });

    expect(events).toBe(1);
  }, 30_000);
});
