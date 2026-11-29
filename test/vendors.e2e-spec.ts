import 'reflect-metadata';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Test as SupertestTest } from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import { ERROR_CODES } from '../src/common/constants/error-codes.js';
import { Prisma } from '../src/generated/prisma/client.js';
import { RateLimitStore } from '../src/common/rate-limit/rate-limit.store.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { AccessTokenService } from '../src/modules/auth/access-token.service.js';
import { VendorsService } from '../src/modules/vendors/vendors.service.js';

interface Identity {
  userId: string;
  sessionId: string;
}

interface SessionRecord {
  userId: string;
  revokedAt: Date | null;
  expiresAt: Date;
  absoluteExpiresAt: Date;
}

const vendorResponse = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Example Market',
  slug: 'example-market',
  status: 'PENDING',
  contactEmail: 'contact@example.test',
  phone: '+12025550123',
  description: 'Description',
  createdAt: new Date('2026-11-29T20:00:00.000Z'),
};

const serializedVendor = {
  ...vendorResponse,
  createdAt: vendorResponse.createdAt.toISOString(),
};

function configureTestEnvironment(): void {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://buildora:buildora@localhost:5432/buildora';
  process.env.LOG_LEVEL = 'silent';
  process.env.SWAGGER_ENABLED = 'false';
  process.env.AUTH_JWT_SECRET = 'test-only-jwt-secret-at-least-32-characters';
  process.env.AUTH_CSRF_SECRET = 'test-only-csrf-secret-at-least-32-characters';
  process.env.AUTH_RATE_LIMIT_HASH_SECRET = 'test-only-rate-limit-secret-32-chars';
  process.env.AUTH_RATE_LIMIT_STORE = 'memory';
  process.env.AUTH_REFRESH_COOKIE_ENABLED = 'false';
  process.env.EMAIL_PROVIDER = 'console';
  process.env.WEB_APP_URL = 'https://app.example.test';
}

function uuidFor(prefix: string, index: number): string {
  return `${prefix}-4111-8111-${index.toString(16).padStart(12, '0')}`;
}

function nextIdentity(counter: () => number): Identity {
  const index = counter();
  return {
    userId: uuidFor('11111111-1111', index),
    sessionId: uuidFor('55555555-5555', index),
  };
}

async function issueToken(
  app: NestExpressApplication,
  sessions: Map<string, SessionRecord>,
  identity: Identity,
): Promise<string> {
  sessions.set(identity.sessionId, {
    userId: identity.userId,
    revokedAt: null,
    expiresAt: new Date(Date.now() + 600_000),
    absoluteExpiresAt: new Date(Date.now() + 3_600_000),
  });

  return (await app.get(AccessTokenService).issue(identity.userId, identity.sessionId)).token;
}

function prismaMock(sessions: Map<string, SessionRecord>): Record<string, unknown> {
  return {
    $connect: vi.fn(),
    $disconnect: vi.fn(),
    session: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return sessions.get(where.id) ?? null;
      }),
    },
  };
}

describe('Vendor onboarding endpoint (e2e)', () => {
  let app: NestExpressApplication;
  let create: ReturnType<typeof vi.fn>;
  let identityCounter = 0;
  let ipCounter = 0;
  const sessions = new Map<string, SessionRecord>();

  beforeAll(async () => {
    configureTestEnvironment();
    create = vi.fn().mockResolvedValue(vendorResponse);

    const { AppModule } = await import('../src/app.module.js');
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock(sessions))
      .overrideProvider(VendorsService)
      .useValue({ create })
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({ bufferLogs: true });
    configureApplication(app);
    app.set('trust proxy', true);
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    sessions.clear();
    create.mockReset().mockResolvedValue(vendorResponse);
  });

  function identity(): Identity {
    identityCounter += 1;
    return nextIdentity(() => identityCounter);
  }

  function postVendor(
    body: Record<string, unknown>,
    ip?: string,
    accessToken?: string,
  ): SupertestTest {
    ipCounter += 1;
    let builder = request(app.getHttpServer())
      .post('/api/v1/vendors')
      .set('X-Forwarded-For', ip ?? `198.51.100.${ipCounter % 200}`);

    if (accessToken) {
      builder = builder.set('Authorization', `Bearer ${accessToken}`);
    }

    return builder.send(body);
  }

  it('rejects a missing access token before reaching the service', async () => {
    const response = await postVendor({ name: 'Example Market' }).expect(401);

    expect(response.body.error.code).toBe(ERROR_CODES.INVALID_ACCESS_TOKEN);
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects an access token whose session was revoked', async () => {
    const user = identity();
    const token = await issueToken(app, sessions, user);
    sessions.delete(user.sessionId);

    const response = await postVendor({ name: 'Example Market' }, undefined, token).expect(401);

    expect(response.body.error.code).toBe(ERROR_CODES.SESSION_REVOKED);
    expect(create).not.toHaveBeenCalled();
  });

  it('creates a vendor for an authenticated creator with the exact public allowlist', async () => {
    const user = identity();
    const token = await issueToken(app, sessions, user);

    const response = await postVendor(
      {
        name: '  Example Market  ',
        description: 'Description',
        contactEmail: 'Mixed.Case+Tag@Example.COM',
        phone: '+12025550123',
      },
      undefined,
      token,
    ).expect(201);

    expect(response.body).toEqual({ success: true, data: serializedVendor });
    expect(Object.keys(response.body.data).sort()).toEqual([
      'contactEmail',
      'createdAt',
      'description',
      'id',
      'name',
      'phone',
      'slug',
      'status',
    ]);
    expect(create).toHaveBeenCalledWith(user.userId, {
      name: 'Example Market',
      description: 'Description',
      contactEmail: 'mixed.case+tag@example.com',
      phone: '+12025550123',
    });
  });

  it.each([
    [
      'unverified email',
      new ForbiddenException({ code: ERROR_CODES.EMAIL_NOT_VERIFIED, message: 'Unverified.' }),
      403,
      ERROR_CODES.EMAIL_NOT_VERIFIED,
    ],
    [
      'suspended account',
      new ForbiddenException({ code: ERROR_CODES.ACCOUNT_SUSPENDED, message: 'Suspended.' }),
      403,
      ERROR_CODES.ACCOUNT_SUSPENDED,
    ],
    [
      'inactive account',
      new ConflictException({ code: ERROR_CODES.USER_STATE_INVALID, message: 'Ineligible.' }),
      409,
      ERROR_CODES.USER_STATE_INVALID,
    ],
    [
      'unique conflict',
      new ConflictException({ code: ERROR_CODES.CONFLICT, message: 'Conflict.' }),
      409,
      ERROR_CODES.CONFLICT,
    ],
    [
      'non-retryable Prisma uniqueness conflict',
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '7.10.1',
        meta: { modelName: 'VendorRole', target: ['vendorId', 'key'] },
      }),
      409,
      ERROR_CODES.CONFLICT,
    ],
  ] as const)(
    'maps %s from the service to the stable error code',
    async (_label, error, status, code) => {
      const user = identity();
      const token = await issueToken(app, sessions, user);
      create.mockRejectedValueOnce(error);

      const response = await postVendor({ name: 'Example Market' }, undefined, token).expect(
        status,
      );

      expect(response.body.error.code).toBe(code);
    },
  );

  it.each([
    [{}, 'missing name'],
    [{ name: 'Example', ownerUserId: 'attacker' }, 'owner identity injection'],
    [{ name: 'Example', status: 'ACTIVE' }, 'status injection'],
    [{ name: 'Example', role: 'OWNER' }, 'role injection'],
    [{ name: 'Example', permissions: ['vendor.update'] }, 'permission injection'],
    [{ name: 'Example', description: null }, 'null description'],
    [{ name: 'Example', contactEmail: null }, 'null contactEmail'],
    [{ name: 'Example', phone: null }, 'null phone'],
    [{ name: 'Example', contactEmail: 'not-an-email' }, 'invalid email'],
    [{ name: 'Example', phone: '02025550123' }, 'invalid phone'],
    [{ name: 'x'.repeat(161) }, 'oversized name'],
  ])('rejects %s with VALIDATION_ERROR', async (body, _label) => {
    const user = identity();
    const token = await issueToken(app, sessions, user);

    const response = await postVendor(body, undefined, token).expect(400);

    expect(response.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(create).not.toHaveBeenCalled();
  });

  it('enforces five vendor creations per user in fifteen minutes', async () => {
    const user = identity();
    const token = await issueToken(app, sessions, user);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await postVendor({ name: 'Example Market' }, undefined, token).expect(201);
      expect(response.headers['ratelimit-limit']).toBe('5');
    }

    const rejected = await postVendor({ name: 'Example Market' }, undefined, token).expect(429);

    expect(rejected.body.error.code).toBe(ERROR_CODES.TOO_MANY_REQUESTS);
    expect(rejected.headers['retry-after']).toBeDefined();
    expect(create).toHaveBeenCalledTimes(5);
  });

  it('enforces twenty vendor creations per IP in fifteen minutes', async () => {
    const ip = '203.0.113.77';

    for (let attempt = 0; attempt < 20; attempt += 1) {
      const user = identity();
      const token = await issueToken(app, sessions, user);

      await postVendor({ name: 'Example Market' }, ip, token).expect(201);
    }

    const extraUser = identity();
    const extraToken = await issueToken(app, sessions, extraUser);
    const rejected = await postVendor({ name: 'Example Market' }, ip, extraToken).expect(429);

    expect(rejected.body.error.code).toBe(ERROR_CODES.TOO_MANY_REQUESTS);
    expect(create).toHaveBeenCalledTimes(20);
  });
});

describe('Vendor onboarding fail-closed rate limiting (e2e)', () => {
  let app: NestExpressApplication;
  const sessions = new Map<string, SessionRecord>();
  let counter = 0;

  beforeAll(async () => {
    configureTestEnvironment();

    const { AppModule } = await import('../src/app.module.js');
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock(sessions))
      .overrideProvider(VendorsService)
      .useValue({ create: vi.fn() })
      .overrideProvider(RateLimitStore)
      .useValue({ consume: vi.fn().mockRejectedValue(new Error('store down')) })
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

  it('returns SERVICE_UNAVAILABLE when the limiter store is unavailable', async () => {
    counter += 1;
    const user = nextIdentity(() => counter);
    const token = await issueToken(app, sessions, user);

    const response = await request(app.getHttpServer())
      .post('/api/v1/vendors')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Example Market' })
      .expect(503);

    expect(response.body.error.code).toBe(ERROR_CODES.SERVICE_UNAVAILABLE);
  });
});
