import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import { Prisma, type User } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';

const createdAt = new Date('2026-11-26T20:00:00.000Z');

function createdUser(): User {
  return {
    id: 'user-id',
    email: 'buyer@example.com',
    passwordHash: '$argon2id$hash',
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
  };
}

const userCreate = vi.fn();
const authTokenCreate = vi.fn();
const authTokenRevoke = vi.fn().mockResolvedValue({ count: 0 });
const transaction = vi.fn(
  async (callback: (tx: { user: unknown; authToken: unknown }) => Promise<unknown>) =>
    callback({
      user: { create: userCreate },
      authToken: { create: authTokenCreate, updateMany: authTokenRevoke },
    }),
);

const prismaMock = {
  $connect: vi.fn(),
  $disconnect: vi.fn(),
  $transaction: transaction,
};

const validBody = {
  email: 'Buyer@Example.com',
  firstName: 'Alice',
  lastName: 'Nakamura',
  password: 'a-long-passphrase-2026',
};

describe('Registration endpoint (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://buildora:buildora@localhost:5432/buildora';
    process.env.LOG_LEVEL = 'silent';
    process.env.SWAGGER_ENABLED = 'false';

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
    userCreate.mockReset();
    authTokenCreate.mockReset();
    transaction.mockClear();
    userCreate.mockResolvedValue(createdUser());
    authTokenCreate.mockResolvedValue({ id: 'token-id' });
  });

  it('registers a user with the canonical email and public-only response', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send(validBody)
      .expect(201);

    expect(response.body).toEqual({
      success: true,
      data: {
        user: {
          id: 'user-id',
          email: 'buyer@example.com',
          firstName: 'Alice',
          lastName: 'Nakamura',
          status: 'ACTIVE',
          emailVerifiedAt: null,
          createdAt: createdAt.toISOString(),
        },
      },
    });
    expect(userCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: 'buyer@example.com',
        firstName: 'Alice',
        lastName: 'Nakamura',
      }),
    });
    expect(userCreate.mock.calls[0][0].data.passwordHash).toMatch(/^\$argon2id\$/);
    expect(authTokenCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ type: 'EMAIL_VERIFICATION' }),
    });
  });

  it('returns 409 EMAIL_ALREADY_REGISTERED for a duplicate email', async () => {
    userCreate.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed on users.email', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['email'] },
      }),
    );

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send(validBody)
      .expect(409);

    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: 'EMAIL_ALREADY_REGISTERED',
        message: expect.any(String),
      },
    });
    expect(response.body.error.message).not.toContain('constraint');
    expect(response.body.error.message).not.toContain('users.email');
  });

  it('returns 400 PASSWORD_POLICY_VIOLATION for a too-short password', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ ...validBody, password: 'too-short' })
      .expect(400);

    expect(response.body).toMatchObject({
      success: false,
      error: { code: 'PASSWORD_POLICY_VIOLATION' },
    });
    expect(userCreate).not.toHaveBeenCalled();
  });

  it('rejects unexpected fields through global DTO validation', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ ...validBody, status: 'ACTIVE', platformRoles: ['SUPER_ADMIN'] })
      .expect(400);

    expect(response.body).toMatchObject({
      success: false,
      error: { code: 'VALIDATION_ERROR' },
    });
    expect(userCreate).not.toHaveBeenCalled();
  });
});
