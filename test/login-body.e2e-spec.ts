import 'reflect-metadata';
import { type Algorithm, hash } from '@node-rs/argon2';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import type { User } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';

const password = 'body-mode-passphrase-2026';
const createdAt = new Date('2026-11-29T12:00:00.000Z');

function makeUser(passwordHash: string): User {
  return {
    id: 'body-user-id',
    email: 'body@example.com',
    passwordHash,
    firstName: 'Body',
    lastName: 'Client',
    phone: null,
    avatarUrl: null,
    status: 'ACTIVE',
    emailVerifiedAt: new Date('2026-11-01T00:00:00.000Z'),
    deactivatedAt: null,
    suspendedAt: null,
    passwordChangedAt: null,
    lastLoginAt: null,
    createdAt,
    updatedAt: createdAt,
  };
}

describe('Login endpoint in body mode (e2e)', () => {
  let app: NestExpressApplication;
  let passwordHash: string;
  let findCandidate: ReturnType<typeof vi.fn>;
  let findLockedUser: ReturnType<typeof vi.fn>;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://buildora:buildora@localhost:5432/buildora';
    process.env.LOG_LEVEL = 'silent';
    process.env.SWAGGER_ENABLED = 'false';
    process.env.AUTH_REFRESH_COOKIE_ENABLED = 'false';

    passwordHash = await hash(password, {
      algorithm: 2 as Algorithm,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
    });

    findCandidate = vi.fn().mockResolvedValue({ id: 'body-user-id' });
    findLockedUser = vi.fn().mockResolvedValue(makeUser(passwordHash));
    const user = makeUser(passwordHash);

    const prismaMock = {
      $connect: vi.fn(),
      $disconnect: vi.fn(),
      user: { findUnique: findCandidate },
      $transaction: vi.fn(async (callback: (tx: Record<string, unknown>) => Promise<unknown>) =>
        callback({
          $queryRaw: vi.fn().mockResolvedValue([{ id: user.id }]),
          user: {
            findUnique: findLockedUser,
            update: vi.fn().mockResolvedValue({}),
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          },
          authToken: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
          session: {
            findMany: vi.fn().mockResolvedValue([]),
            create: vi
              .fn()
              .mockImplementation(({ data }) =>
                Promise.resolve({ id: 'body-session-id', ...data }),
              ),
            updateMany: vi.fn().mockResolvedValue({ count: 0 }),
          },
          sessionToken: {
            create: vi
              .fn()
              .mockImplementation(({ data }) => Promise.resolve({ id: 'body-token-id', ...data })),
            updateMany: vi.fn().mockResolvedValue({ count: 0 }),
          },
        }),
      ),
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

  it('returns the refresh token in the body and never sets a cookie or CSRF token', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'body@example.com', password })
      .expect(200);

    expect(response.body.data).toMatchObject({
      user: { email: 'body@example.com', status: 'ACTIVE' },
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      expiresIn: 900,
    });
    expect(response.body.data).not.toHaveProperty('csrfToken');
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(JSON.stringify(response.body)).not.toContain(password);
  });
});
