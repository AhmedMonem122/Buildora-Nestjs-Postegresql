import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { RefreshTokenService } from '../src/modules/auth/refresh-token.service.js';

const refreshToken = 'b'.repeat(43);
const replacementToken = 'c'.repeat(43);

describe('Refresh endpoint in body mode (e2e)', () => {
  let app: NestExpressApplication;
  let rotate: ReturnType<typeof vi.fn>;
  let findToken: ReturnType<typeof vi.fn>;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://buildora:buildora@localhost:5432/buildora';
    process.env.LOG_LEVEL = 'silent';
    process.env.SWAGGER_ENABLED = 'false';
    process.env.AUTH_REFRESH_COOKIE_ENABLED = 'false';

    rotate = vi.fn().mockResolvedValue({
      accessToken: 'issued-jwt',
      refreshToken: replacementToken,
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
      expiresIn: 900,
      idleTtlSeconds: 2_592_000,
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('returns the replacement token in the body with no cookie or CSRF token', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(200);

    expect(response.body.data).toEqual({
      accessToken: 'issued-jwt',
      refreshToken: replacementToken,
      expiresIn: 900,
    });
    expect(response.body.data).not.toHaveProperty('csrfToken');
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(rotate).toHaveBeenCalledWith(
      refreshToken,
      expect.objectContaining({ ipAddress: expect.any(String) }),
    );
  });

  it('does not require Origin or CSRF headers in body mode', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Origin', 'https://untrusted.example')
      .send({ refreshToken })
      .expect(200);

    expect(rotate).toHaveBeenCalledTimes(1);
  });

  it('rejects a missing body token', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({})
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(rotate).not.toHaveBeenCalled();
  });

  it('rejects mixed transports', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `buildora_refresh=${refreshToken}`)
      .send({ refreshToken })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(rotate).not.toHaveBeenCalled();
  });

  it('rejects unexpected properties', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken, sessionId: 'session-id' })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(rotate).not.toHaveBeenCalled();
  });
});
