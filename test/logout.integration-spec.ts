import 'dotenv/config';
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Test as SupertestTest } from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import type { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { hashToken } from '../src/modules/auth/auth-token.service.js';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.AUTH_JWT_SECRET ??= 'test-only-jwt-secret-at-least-32-characters';
process.env.AUTH_CSRF_SECRET ??= 'test-only-csrf-secret-at-least-32-characters';
process.env.AUTH_RATE_LIMIT_HASH_SECRET ??= 'test-only-rate-limit-secret-32-chars';
process.env.AUTH_RATE_LIMIT_STORE ??= 'memory';
process.env.AUTH_REFRESH_COOKIE_ENABLED = 'true';
process.env.AUTH_TRUSTED_ORIGINS = 'http://localhost:5173';

const password = 'integration-logout-passphrase-2026';
const origin = 'http://localhost:5173';
const emailPrefix = 'buildora-logout-';

interface BrowserSession {
  email: string;
  userId: string;
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
}

function cookieValue(response: request.Response): string {
  const cookies = response.headers['set-cookie'];

  if (!Array.isArray(cookies)) {
    throw new Error('Expected a refresh cookie.');
  }

  const cookie = cookies.find((entry) => entry.startsWith('buildora_refresh='));

  if (!cookie) {
    throw new Error('Expected a refresh cookie.');
  }

  return decodeURIComponent(cookie.split(';')[0].slice('buildora_refresh='.length));
}

describe('Logout against Neon (integration)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const userIds: string[] = [];
  let ipCounter = 0;

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module.js');
    const { PrismaService: PrismaServiceClass } =
      await import('../src/infrastructure/database/prisma.service.js');

    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({ bufferLogs: true });
    configureApplication(app);
    // Each test group uses a distinct forwarded address so cumulative IP limits
    // never couple independent integration cases.
    app.set('trust proxy', true);
    await app.init();

    prisma = app.get(PrismaServiceClass);
  });

  afterAll(async () => {
    if (prisma) {
      const ownedUsers = await prisma.user.findMany({
        where: {
          OR: [
            { id: { in: userIds } },
            { email: { startsWith: emailPrefix, endsWith: '@example.test' } },
          ],
        },
        select: { id: true },
      });
      const ownedUserIds = ownedUsers.map((user) => user.id);

      if (ownedUserIds.length > 0) {
        const sessionIds = (
          await prisma.session.findMany({
            where: { userId: { in: ownedUserIds } },
            select: { id: true },
          })
        ).map((session) => session.id);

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

  function nextIp(): string {
    ipCounter += 1;

    return `203.0.113.${ipCounter}`;
  }

  function post(ip: string, path: string): SupertestTest {
    return request(app.getHttpServer()).post(path).set('X-Forwarded-For', ip);
  }

  async function createUser(label: string): Promise<{ email: string; userId: string }> {
    const email = `${emailPrefix}${label}-${randomUUID()}@example.test`;
    const response = await post(nextIp(), '/api/v1/auth/register')
      .send({ email, firstName: 'Logout', lastName: 'Tester', password })
      .expect(201);
    const userId = response.body.data.user.id as string;

    userIds.push(userId);

    return { email, userId };
  }

  async function login(email: string, ip: string): Promise<BrowserSession> {
    const response = await post(ip, '/api/v1/auth/login').send({ email, password }).expect(200);

    return {
      email,
      userId: response.body.data.user.id as string,
      accessToken: response.body.data.accessToken as string,
      refreshToken: cookieValue(response),
      csrfToken: response.body.data.csrfToken as string,
    };
  }

  async function createSession(label: string): Promise<BrowserSession> {
    const user = await createUser(label);

    return login(user.email, nextIp());
  }

  function refresh(session: BrowserSession, ip: string): SupertestTest {
    return post(ip, '/api/v1/auth/refresh')
      .set('Cookie', `buildora_refresh=${session.refreshToken}`)
      .set('Origin', origin)
      .set('X-CSRF-Token', session.csrfToken);
  }

  function logout(session: BrowserSession, ip: string): SupertestTest {
    return post(ip, '/api/v1/auth/logout').set('Authorization', `Bearer ${session.accessToken}`);
  }

  function logoutAll(session: BrowserSession, ip: string): SupertestTest {
    return post(ip, '/api/v1/auth/logout-all').set(
      'Authorization',
      `Bearer ${session.accessToken}`,
    );
  }

  it('revokes the session and its live tokens while preserving reuse detection', async () => {
    const session = await createSession('current');
    const rotated = await refresh(session, nextIp()).expect(200);
    const rotatedSession: BrowserSession = {
      ...session,
      accessToken: rotated.body.data.accessToken as string,
      refreshToken: cookieValue(rotated),
      csrfToken: rotated.body.data.csrfToken as string,
    };
    const loggedOut = await logout(rotatedSession, nextIp()).expect(200);

    expect(loggedOut.body.data).toEqual({ loggedOut: true });
    expect(String(loggedOut.headers['set-cookie'])).toContain('Max-Age=0');
    expect(String(loggedOut.headers['set-cookie'])).toContain('Path=/api/v1/auth');

    const persisted = await prisma.session.findFirstOrThrow({
      where: { userId: session.userId },
      include: { tokens: { orderBy: { createdAt: 'asc' } } },
    });
    const [original, replacement] = persisted.tokens;

    expect(persisted.revokedAt).not.toBeNull();
    expect(persisted.revokedReason).toBe('LOGOUT');
    expect(original.tokenHash).toBe(hashToken(session.refreshToken));
    expect(original.consumedAt).not.toBeNull();
    expect(original.revokedAt).toBeNull();
    expect(replacement.tokenHash).toBe(hashToken(rotatedSession.refreshToken));
    expect(replacement.revokedAt).not.toBeNull();

    const reused = await refresh(session, nextIp()).expect(401);
    expect(reused.body.error).toMatchObject({ code: 'TOKEN_REUSE_DETECTED' });

    const revokedToken = await refresh(rotatedSession, nextIp()).expect(401);
    expect(revokedToken.body.error).toMatchObject({ code: 'SESSION_REVOKED' });
  }, 60_000);

  it('makes repeated logout idempotent without issuing a security event', async () => {
    const session = await createSession('repeat');
    const ip = nextIp();

    await logout(session, ip).expect(200);
    const second = await logout(session, ip).expect(200);

    expect(second.body.data).toEqual({ loggedOut: true });
    expect(String(second.headers['set-cookie'])).toContain('Max-Age=0');

    const persisted = await prisma.session.findFirstOrThrow({
      where: { userId: session.userId },
      include: { tokens: true, securityEvents: true },
    });

    expect(persisted.revokedAt).not.toBeNull();
    expect(persisted.revokedReason).toBe('LOGOUT');
    expect(persisted.tokens.every((token) => token.revokedAt !== null)).toBe(true);
    expect(persisted.securityEvents).toHaveLength(0);
  }, 60_000);

  it('revokes every account session on logout-all and leaves other users alone', async () => {
    const owner = await createUser('all-owner');
    const other = await createUser('all-other');
    const first = await login(owner.email, nextIp());
    await login(owner.email, nextIp());
    const unrelated = await login(other.email, nextIp());

    const response = await logoutAll(first, nextIp()).expect(200);

    expect(response.body.data).toEqual({ revokedSessions: 2 });

    const owned = await prisma.session.findMany({
      where: { userId: owner.userId },
      include: { tokens: true },
    });

    expect(owned).toHaveLength(2);
    expect(owned.every((session) => session.revokedAt !== null)).toBe(true);
    expect(owned.every((session) => session.revokedReason === 'LOGOUT_ALL')).toBe(true);
    expect(
      owned.every((session) => session.tokens.every((token) => token.revokedAt !== null)),
    ).toBe(true);

    const unrelatedSession = await prisma.session.findFirstOrThrow({
      where: { userId: other.userId },
      include: { tokens: true },
    });

    expect(unrelatedSession.revokedAt).toBeNull();
    expect(unrelatedSession.tokens.every((token) => token.revokedAt === null)).toBe(true);
    await refresh(unrelated, nextIp()).expect(200);

    const repeated = await logoutAll(first, nextIp()).expect(401);
    expect(repeated.body.error).toMatchObject({ code: 'SESSION_REVOKED' });
  }, 60_000);

  it('leaves no live token when refresh races a logout on the same session', async () => {
    const session = await createSession('race');
    const [refreshResult, logoutResult] = await Promise.all([
      refresh(session, nextIp()),
      logout(session, nextIp()),
    ]);

    expect([200, 401]).toContain(refreshResult.status);
    expect(logoutResult.status).toBe(200);

    const persisted = await prisma.session.findFirstOrThrow({
      where: { userId: session.userId },
      include: { tokens: true },
    });

    expect(persisted.revokedAt).not.toBeNull();
    expect(
      persisted.tokens.every((token) => token.consumedAt !== null || token.revokedAt !== null),
    ).toBe(true);
  }, 60_000);

  it('leaves no live session when refresh races logout-all', async () => {
    const owner = await createUser('all-race');
    const first = await login(owner.email, nextIp());
    const second = await login(owner.email, nextIp());
    const [refreshResult, logoutResult] = await Promise.all([
      refresh(first, nextIp()),
      logoutAll(second, nextIp()),
    ]);

    expect([200, 401]).toContain(refreshResult.status);
    expect(logoutResult.status).toBe(200);

    const persisted = await prisma.session.findMany({
      where: { userId: owner.userId },
      include: { tokens: true },
    });

    expect(persisted).toHaveLength(2);
    expect(persisted.every((session) => session.revokedAt !== null)).toBe(true);
    expect(
      persisted.every((session) =>
        session.tokens.every((token) => token.consumedAt !== null || token.revokedAt !== null),
      ),
    ).toBe(true);
  }, 60_000);

  it('serializes simultaneous logout requests to one revocation', async () => {
    const session = await createSession('parallel');
    const results = await Promise.all([
      logout(session, nextIp()),
      logout(session, nextIp()),
      logout(session, nextIp()),
    ]);

    expect(results.map((result) => result.status)).toEqual([200, 200, 200]);

    const persisted = await prisma.session.findFirstOrThrow({
      where: { userId: session.userId },
      include: { tokens: true, securityEvents: true },
    });

    expect(persisted.revokedAt).not.toBeNull();
    expect(persisted.revokedReason).toBe('LOGOUT');
    expect(persisted.tokens.every((token) => token.revokedAt !== null)).toBe(true);
    expect(persisted.securityEvents).toHaveLength(0);
  }, 60_000);

  it('allows only one successful simultaneous logout-all', async () => {
    const session = await createSession('one-winner');
    const results = await Promise.all([
      logoutAll(session, nextIp()),
      logoutAll(session, nextIp()),
      logoutAll(session, nextIp()),
    ]);
    const statuses = results.map((result) => result.status).sort();

    expect(statuses).toEqual([200, 401, 401]);

    const successes = results.filter((result) => result.status === 200);

    expect(successes[0].body.data).toEqual({ revokedSessions: 1 });

    const persisted = await prisma.session.findFirstOrThrow({
      where: { userId: session.userId },
      include: { securityEvents: true },
    });

    expect(persisted.revokedAt).not.toBeNull();
    expect(persisted.revokedReason).toBe('LOGOUT_ALL');
    expect(persisted.securityEvents).toHaveLength(0);
  }, 60_000);
});
