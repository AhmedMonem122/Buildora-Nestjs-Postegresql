import 'reflect-metadata';
import { type Algorithm, hash } from '@node-rs/argon2';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { jwtVerify } from 'jose';
import request from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import type { User } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';

const password = 'login-passphrase-2026';
const secret = 'test-only-jwt-secret-at-least-32-characters';
const createdAt = new Date('2026-11-29T12:00:00.000Z');

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-id',
    email: 'buyer@example.com',
    passwordHash: '',
    firstName: 'Alice',
    lastName: 'Nakamura',
    phone: null,
    avatarUrl: null,
    status: 'ACTIVE',
    emailVerifiedAt: null,
    deactivatedAt: null,
    suspendedAt: null,
    passwordChangedAt: null,
    lastLoginAt: null,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

describe('Login endpoint in cookie mode (e2e)', () => {
  let app: NestExpressApplication;
  let passwordHash: string;
  let currentUser: User;
  let findCandidate: ReturnType<typeof vi.fn>;
  let findLockedUser: ReturnType<typeof vi.fn>;
  let lockUser: ReturnType<typeof vi.fn>;
  let updateUser: ReturnType<typeof vi.fn>;
  let updateUserMany: ReturnType<typeof vi.fn>;
  let revokeAuthTokens: ReturnType<typeof vi.fn>;
  let findLiveSessions: ReturnType<typeof vi.fn>;
  let sessionCreate: ReturnType<typeof vi.fn>;
  let sessionTokenCreate: ReturnType<typeof vi.fn>;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://buildora:buildora@localhost:5432/buildora';
    process.env.LOG_LEVEL = 'silent';
    process.env.SWAGGER_ENABLED = 'false';
    process.env.AUTH_REFRESH_COOKIE_ENABLED = 'true';

    passwordHash = await hash(password, {
      algorithm: 2 as Algorithm,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
    });

    const transaction = vi.fn(async (callback: (tx: Record<string, unknown>) => Promise<unknown>) =>
      callback({
        $queryRaw: lockUser,
        user: {
          findUnique: findLockedUser,
          update: updateUser,
          updateMany: updateUserMany,
        },
        authToken: { updateMany: revokeAuthTokens },
        session: {
          findMany: findLiveSessions,
          create: sessionCreate,
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        sessionToken: {
          create: sessionTokenCreate,
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
      }),
    );

    const prismaMock = {
      $connect: vi.fn(),
      $disconnect: vi.fn(),
      $transaction: transaction,
      user: { findUnique: findCandidate },
    };

    const { AppModule } = await import('../src/app.module.js');
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({ bufferLogs: true });
    configureApplication(app);
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    currentUser = makeUser({ passwordHash });
    findCandidate = vi.fn().mockResolvedValue({ id: currentUser.id });
    findLockedUser = vi.fn().mockResolvedValue(currentUser);
    lockUser = vi.fn().mockResolvedValue([{ id: currentUser.id }]);
    updateUser = vi.fn().mockResolvedValue({});
    updateUserMany = vi.fn().mockResolvedValue({ count: 1 });
    revokeAuthTokens = vi.fn().mockResolvedValue({ count: 0 });
    findLiveSessions = vi.fn().mockResolvedValue([]);
    sessionCreate = vi
      .fn()
      .mockImplementation(({ data }) => Promise.resolve({ id: 'session-id', ...data }));
    sessionTokenCreate = vi
      .fn()
      .mockImplementation(({ data }) => Promise.resolve({ id: 'token-id', ...data }));

    // Recreate the app so each test sees the current mock functions.
  });

  async function rebootApp(): Promise<void> {
    if (app) {
      await app.close();
    }

    const transaction = vi.fn(async (callback: (tx: Record<string, unknown>) => Promise<unknown>) =>
      callback({
        $queryRaw: lockUser,
        user: {
          findUnique: findLockedUser,
          update: updateUser,
          updateMany: updateUserMany,
        },
        authToken: { updateMany: revokeAuthTokens },
        session: {
          findMany: findLiveSessions,
          create: sessionCreate,
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        sessionToken: {
          create: sessionTokenCreate,
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
      }),
    );

    const prismaMock = {
      $connect: vi.fn(),
      $disconnect: vi.fn(),
      $transaction: transaction,
      user: { findUnique: findCandidate },
    };

    const moduleFixture = await Test.createTestingModule({
      imports: [(await import('../src/app.module.js')).AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({ bufferLogs: true });
    configureApplication(app);
    await app.init();
  }

  it('returns cookie-mode credentials with an HttpOnly, host-only refresh cookie', async () => {
    await rebootApp();

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('User-Agent', 'cookie-test-agent')
      .send({ email: 'Buyer@Example.com', password })
      .expect(200);

    expect(response.body.data).toMatchObject({
      user: { email: 'buyer@example.com', status: 'ACTIVE' },
      accessToken: expect.any(String),
      csrfToken: expect.any(String),
      expiresIn: 900,
    });
    expect(response.body.data).not.toHaveProperty('refreshToken');
    expect(JSON.stringify(response.body)).not.toContain(password);

    const cookie = response.headers['set-cookie'][0];
    expect(cookie).toContain('buildora_refresh=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/api/v1/auth');
    expect(cookie).not.toContain('Domain=');

    const { payload } = await jwtVerify(
      response.body.data.accessToken,
      new TextEncoder().encode(secret),
    );
    expect(payload).toMatchObject({ sub: 'user-id', sid: 'session-id', typ: 'access' });
  });

  it('returns identical 401 bodies for unknown email and wrong password', async () => {
    await rebootApp();
    findCandidate.mockResolvedValueOnce(null);

    const unknown = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'missing@example.com', password })
      .expect(401);

    await rebootApp();

    const wrong = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'wrong@example.com', password: 'definitely-not-the-password' })
      .expect(401);

    expect(unknown.body.error).toEqual(wrong.body.error);
    expect(unknown.body.error).toMatchObject({
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password.',
    });
    expect(sessionCreate).not.toHaveBeenCalled();
  });

  it('rejects an over-size password before a database lookup', async () => {
    await rebootApp();

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'oversize@example.com', password: 'x'.repeat(129) })
      .expect(400);

    expect(response.body.error.code).toBe('PASSWORD_POLICY_VIOLATION');
    expect(findCandidate).not.toHaveBeenCalled();
  });

  it('rejects unexpected fields and does not authenticate', async () => {
    await rebootApp();

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'internal@example.com', password, status: 'ACTIVE' })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(findCandidate).not.toHaveBeenCalled();
  });

  it('reactivates an INACTIVE account and revokes live auth tokens', async () => {
    await rebootApp();
    currentUser = makeUser({
      passwordHash,
      status: 'INACTIVE',
      deactivatedAt: createdAt,
    });
    findLockedUser.mockResolvedValue(currentUser);

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'reactivate@example.com', password })
      .expect(200);

    expect(response.body.data.user.status).toBe('ACTIVE');
    expect(updateUserMany).toHaveBeenCalledWith({
      where: { id: 'user-id', status: 'INACTIVE' },
      data: { status: 'ACTIVE', deactivatedAt: null },
    });
    expect(revokeAuthTokens).toHaveBeenCalledWith({
      where: { userId: 'user-id', consumedAt: null, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(sessionCreate).toHaveBeenCalledTimes(1);
  });

  it('rejects a SUSPENDED account without creating a session', async () => {
    await rebootApp();
    currentUser = makeUser({ passwordHash, status: 'SUSPENDED', suspendedAt: createdAt });
    findLockedUser.mockResolvedValue(currentUser);

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'suspended@example.com', password })
      .expect(403);

    expect(response.body.error.code).toBe('ACCOUNT_SUSPENDED');
    expect(sessionCreate).not.toHaveBeenCalled();
  });

  it('allows an unverified account to log in', async () => {
    await rebootApp();
    currentUser = makeUser({ passwordHash, emailVerifiedAt: null });
    findLockedUser.mockResolvedValue(currentUser);

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'unverified@example.com', password })
      .expect(200);

    expect(response.body.data.user.emailVerifiedAt).toBeNull();
    expect(sessionCreate).toHaveBeenCalledTimes(1);
  });
});
