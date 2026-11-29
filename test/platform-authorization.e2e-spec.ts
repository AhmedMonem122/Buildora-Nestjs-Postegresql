import 'reflect-metadata';
import { Controller, Get, UseGuards } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Test as SupertestTest } from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import { PlatformAuthorizationGuard } from '../src/common/auth/platform-authorization.guard.js';
import { PlatformAuthorizationModule } from '../src/common/auth/platform-authorization.module.js';
import { ERROR_CODES } from '../src/common/constants/error-codes.js';
import { Public } from '../src/common/decorators/public.decorator.js';
import { RequirePlatformPermission } from '../src/common/decorators/require-platform-permission.decorator.js';
import { Prisma, UserStatus } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { AccessTokenService } from '../src/modules/auth/access-token.service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const permissionKey = 'platform.catalog.manage';

interface SessionRecord {
  userId: string;
  revokedAt: Date | null;
  expiresAt: Date;
  absoluteExpiresAt: Date;
}

interface AuthorizationState {
  userStatus: UserStatus | null;
  hasPlatformRole: boolean;
  grant: boolean;
  grantForOtherUser: boolean;
  userLookupError: Error | undefined;
  roleLookupError: Error | undefined;
  grantLookupError: Error | undefined;
}

interface UserLookupArgs {
  where: { id: string };
}

interface RoleLookupArgs {
  where: {
    userId: string;
    platformRole?: {
      permissions?: {
        some?: {
          platformPermission?: { key?: string };
        };
      };
    };
  };
  select: { userId: true };
}

/**
 * `AppModule` registers `JwtAuthGuard` before `RateLimitGuard` as global guards,
 * so requests here pass through authentication before this local guard. The
 * guard unit tests do not attempt to prove global execution order.
 */
@Controller('platform-authorization-test')
@UseGuards(PlatformAuthorizationGuard)
class PlatformAuthorizationTestController {
  @Get('permission')
  @RequirePlatformPermission('platform.catalog.manage')
  permission(): { ok: true } {
    return { ok: true };
  }

  @Get('unknown-permission')
  @RequirePlatformPermission('platform.catalog.manage.extra')
  unknownPermission(): { ok: true } {
    return { ok: true };
  }

  @Get('no-metadata')
  noMetadata(): { ok: true } {
    return { ok: true };
  }

  @Get('public-conflict')
  @Public()
  @RequirePlatformPermission('platform.catalog.manage')
  publicConflict(): { ok: true } {
    return { ok: true };
  }
}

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

function defaultState(): AuthorizationState {
  return {
    userStatus: UserStatus.ACTIVE,
    hasPlatformRole: true,
    grant: false,
    grantForOtherUser: false,
    userLookupError: undefined,
    roleLookupError: undefined,
    grantLookupError: undefined,
  };
}

describe('Platform authorization foundation (e2e)', () => {
  let app: NestExpressApplication;
  let state: AuthorizationState;
  let userFindUnique: ReturnType<typeof vi.fn>;
  let userPlatformRoleFindFirst: ReturnType<typeof vi.fn>;
  let platformPermissionCreate: ReturnType<typeof vi.fn>;
  let platformPermissionUpsert: ReturnType<typeof vi.fn>;
  let platformRoleCreate: ReturnType<typeof vi.fn>;
  let platformRolePermissionCreate: ReturnType<typeof vi.fn>;
  let platformRolePermissionUpsert: ReturnType<typeof vi.fn>;
  let userPlatformRoleCreate: ReturnType<typeof vi.fn>;
  let userPlatformRoleUpsert: ReturnType<typeof vi.fn>;
  let identityCounter = 0;
  let requestCounter = 0;
  const sessions = new Map<string, SessionRecord>();

  beforeAll(async () => {
    configureTestEnvironment();
    state = defaultState();

    userFindUnique = vi.fn(async (_args: UserLookupArgs) => {
      if (state.userLookupError !== undefined) {
        throw state.userLookupError;
      }

      return state.userStatus === null ? null : { status: state.userStatus };
    });

    userPlatformRoleFindFirst = vi.fn(async (args: RoleLookupArgs) => {
      const isGrantLookup = args.where.platformRole !== undefined;

      if (!isGrantLookup) {
        if (state.roleLookupError !== undefined) {
          throw state.roleLookupError;
        }

        return state.hasPlatformRole ? { userId: args.where.userId } : null;
      }

      if (state.grantLookupError !== undefined) {
        throw state.grantLookupError;
      }

      if (state.grantForOtherUser) {
        return args.where.userId === '99999999-9999-4999-8999-999999999999'
          ? { userId: args.where.userId }
          : null;
      }

      return state.grant && args.where.userId === userId ? { userId } : null;
    });

    platformPermissionCreate = vi.fn();
    platformPermissionUpsert = vi.fn();
    platformRoleCreate = vi.fn();
    platformRolePermissionCreate = vi.fn();
    platformRolePermissionUpsert = vi.fn();
    userPlatformRoleCreate = vi.fn();
    userPlatformRoleUpsert = vi.fn();

    const prismaMock = {
      $connect: vi.fn(),
      $disconnect: vi.fn(),
      session: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          return sessions.get(where.id) ?? null;
        }),
      },
      user: { findUnique: userFindUnique },
      userPlatformRole: {
        findFirst: userPlatformRoleFindFirst,
        create: userPlatformRoleCreate,
        upsert: userPlatformRoleUpsert,
      },
      platformPermission: { create: platformPermissionCreate, upsert: platformPermissionUpsert },
      platformRole: { create: platformRoleCreate },
      platformRolePermission: {
        create: platformRolePermissionCreate,
        upsert: platformRolePermissionUpsert,
      },
    };

    const { AppModule } = await import('../src/app.module.js');
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule, PlatformAuthorizationModule],
      controllers: [PlatformAuthorizationTestController],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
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
    state = defaultState();
    sessions.clear();
    userFindUnique.mockClear();
    userPlatformRoleFindFirst.mockClear();
    platformPermissionCreate.mockClear();
    platformPermissionUpsert.mockClear();
    platformRoleCreate.mockClear();
    platformRolePermissionCreate.mockClear();
    platformRolePermissionUpsert.mockClear();
    userPlatformRoleCreate.mockClear();
    userPlatformRoleUpsert.mockClear();
  });

  async function issueToken(): Promise<string> {
    identityCounter += 1;
    const sessionId = `55555555-5555-4555-8555-${identityCounter.toString(16).padStart(12, '0')}`;
    sessions.set(sessionId, {
      userId,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 600_000),
      absoluteExpiresAt: new Date(Date.now() + 3_600_000),
    });

    return (await app.get(AccessTokenService).issue(userId, sessionId)).token;
  }

  function get(path: string, token?: string): SupertestTest {
    requestCounter += 1;
    let builder = request(app.getHttpServer())
      .get(`/api/v1/platform-authorization-test${path}`)
      .set('X-Forwarded-For', `198.51.100.${(requestCounter % 200) + 1}`);

    if (token !== undefined) {
      builder = builder.set('Authorization', `Bearer ${token}`);
    }

    return builder;
  }

  function expectNoProvisioningWrites(): void {
    expect(platformPermissionCreate).not.toHaveBeenCalled();
    expect(platformPermissionUpsert).not.toHaveBeenCalled();
    expect(platformRoleCreate).not.toHaveBeenCalled();
    expect(platformRolePermissionCreate).not.toHaveBeenCalled();
    expect(platformRolePermissionUpsert).not.toHaveBeenCalled();
    expect(userPlatformRoleCreate).not.toHaveBeenCalled();
    expect(userPlatformRoleUpsert).not.toHaveBeenCalled();
  }

  it('rejects an unauthenticated request before any authorization lookup', async () => {
    const response = await get('/permission').expect(401);

    expect(response.body.error.code).toBe(ERROR_CODES.INVALID_ACCESS_TOKEN);
    expect(userFindUnique).not.toHaveBeenCalled();
    expect(userPlatformRoleFindFirst).not.toHaveBeenCalled();
  });

  it('fails closed on a guarded route with no metadata', async () => {
    const token = await issueToken();

    const response = await get('/no-metadata', token).expect(500);

    expect(response.body.error.code).toBe(ERROR_CODES.INTERNAL_ERROR);
    expect(userFindUnique).not.toHaveBeenCalled();
  });

  it('grants through the persisted global RBAC chain and ignores injected claims', async () => {
    const token = await issueToken();
    state.grant = true;

    const response = await get(
      `/permission?userId=attacker&roles=SUPER_ADMIN&permissions=${permissionKey}`,
      token,
    )
      .set('X-User-Id', 'attacker')
      .set('X-Platform-Role', 'SUPER_ADMIN')
      .send({
        userId: 'attacker',
        roles: ['SUPER_ADMIN'],
        permissions: [permissionKey],
      })
      .expect(200);

    expect(response.body).toEqual({ success: true, data: { ok: true } });
    expect(userFindUnique).toHaveBeenCalledWith({
      where: { id: userId },
      select: { status: true },
    });
    expect(userPlatformRoleFindFirst).toHaveBeenCalledTimes(2);
    expect(userPlatformRoleFindFirst.mock.calls[0][0]).toEqual({
      where: { userId },
      select: { userId: true },
    });
    expect(userPlatformRoleFindFirst.mock.calls[1][0]).toEqual({
      where: {
        userId,
        platformRole: {
          permissions: {
            some: {
              platformPermission: { key: permissionKey },
            },
          },
        },
      },
      select: { userId: true },
    });
    expectNoProvisioningWrites();
  });

  it('accepts any persisted role grant for the exact permission key', async () => {
    const token = await issueToken();
    state.hasPlatformRole = true;
    state.grant = true;

    await get('/permission', token).expect(200);

    expect(userPlatformRoleFindFirst).toHaveBeenCalledTimes(2);
    expect(userPlatformRoleFindFirst.mock.calls[1][0].where.platformRole.permissions.some).toEqual({
      platformPermission: { key: permissionKey },
    });
  });

  it('denies an authenticated user with no platform role', async () => {
    const token = await issueToken();
    state.hasPlatformRole = false;
    state.grant = true;

    const response = await get('/permission', token).expect(403);

    expect(response.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
    expect(userPlatformRoleFindFirst).toHaveBeenCalledTimes(1);
    expectNoProvisioningWrites();
  });

  it('denies a user whose roles do not grant the permission', async () => {
    const token = await issueToken();

    const response = await get('/permission', token).expect(403);

    expect(response.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
    expect(userPlatformRoleFindFirst).toHaveBeenCalledTimes(2);
    expectNoProvisioningWrites();
  });

  it('denies an unknown key generically before any database lookup', async () => {
    const token = await issueToken();

    const response = await get('/unknown-permission', token).expect(403);

    expect(response.body.error).toEqual({
      code: ERROR_CODES.FORBIDDEN,
      message: 'The requested operation is not allowed.',
    });
    expect(response.body.error).not.toHaveProperty('meta');
    expect(userFindUnique).not.toHaveBeenCalled();
    expect(userPlatformRoleFindFirst).not.toHaveBeenCalled();
    expectNoProvisioningWrites();
  });

  it('denies a grant recorded for another user', async () => {
    const token = await issueToken();
    state.grantForOtherUser = true;

    await get('/permission', token).expect(403);

    expect(userPlatformRoleFindFirst.mock.calls[1][0].where.userId).toBe(userId);
  });

  it.each([
    ['missing user', { userStatus: null }, 401, ERROR_CODES.INVALID_ACCESS_TOKEN],
    ['inactive user', { userStatus: UserStatus.INACTIVE }, 409, ERROR_CODES.USER_STATE_INVALID],
    ['suspended user', { userStatus: UserStatus.SUSPENDED }, 403, ERROR_CODES.ACCOUNT_SUSPENDED],
  ] as const)('maps %s to the stable HTTP response', async (_label, overrides, status, code) => {
    const token = await issueToken();
    Object.assign(state, overrides);

    const response = await get('/permission', token).expect(status);

    expect(response.body.error.code).toBe(code);
    expect(userPlatformRoleFindFirst).not.toHaveBeenCalled();
  });

  it('returns a generic missing-user response without authorization details', async () => {
    const token = await issueToken();
    state.userStatus = null;

    const response = await get('/permission', token).expect(401);

    expect(response.body.error).toEqual({
      code: ERROR_CODES.INVALID_ACCESS_TOKEN,
      message: 'The access token is invalid.',
    });
    expect(response.body.error).not.toHaveProperty('meta');
    expect(JSON.stringify(response.body)).not.toContain(permissionKey);
    expect(JSON.stringify(response.body)).not.toContain('SUPER_ADMIN');
  });

  it('maps an unavailable database to 503 SERVICE_UNAVAILABLE', async () => {
    const token = await issueToken();
    state.userLookupError = new Prisma.PrismaClientKnownRequestError('unavailable', {
      code: 'P1001',
      clientVersion: '7.10.1',
    });

    const response = await get('/permission', token).expect(503);

    expect(response.body.error.code).toBe(ERROR_CODES.SERVICE_UNAVAILABLE);
    expect(userPlatformRoleFindFirst).not.toHaveBeenCalled();
  });

  it('fails closed when platform authorization metadata conflicts with @Public()', async () => {
    const response = await get('/public-conflict').expect(500);

    expect(response.body.error.code).toBe(ERROR_CODES.INTERNAL_ERROR);
    expect(userFindUnique).not.toHaveBeenCalled();
  });
});
