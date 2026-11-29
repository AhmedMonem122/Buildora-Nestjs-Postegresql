import 'reflect-metadata';
import { Controller, Get, UseGuards } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Test as SupertestTest } from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import { Public } from '../src/common/decorators/public.decorator.js';
import { ERROR_CODES } from '../src/common/constants/error-codes.js';
import {
  Prisma,
  UserStatus,
  VendorMemberStatus,
  VendorStatus,
} from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { AccessTokenService } from '../src/modules/auth/access-token.service.js';
import { RequireVendorMembership } from '../src/modules/vendors/decorators/require-vendor-membership.decorator.js';
import { RequireVendorOwner } from '../src/modules/vendors/decorators/require-vendor-owner.decorator.js';
import { RequireVendorPermission } from '../src/modules/vendors/decorators/require-vendor-permission.decorator.js';
import { VendorAuthorizationGuard } from '../src/modules/vendors/vendor-authorization.guard.js';
import { VendorsModule } from '../src/modules/vendors/vendors.module.js';

const userId = '11111111-1111-4111-8111-111111111111';
const vendorId = '22222222-2222-4222-8222-222222222222';
const otherVendorId = '33333333-3333-4333-8333-333333333333';
const membershipId = '44444444-4444-4444-8444-444444444444';

interface SessionRecord {
  userId: string;
  revokedAt: Date | null;
  expiresAt: Date;
  absoluteExpiresAt: Date;
}

interface AuthorizationState {
  vendorStatus: VendorStatus | null;
  userStatus: UserStatus | null;
  membershipId: string | null;
  owner: boolean;
  grant: boolean;
  crossVendorOwner: boolean;
  crossVendorGrant: boolean;
  vendorLookupError: Error | undefined;
  grantLookupError: Error | undefined;
}

interface VendorLookupArgs {
  where: { id: string };
}

interface UserLookupArgs {
  where: { id: string };
}

interface MemberLookupArgs {
  where: {
    id?: string;
    vendorId: string;
    userId?: string;
    status?: VendorMemberStatus;
    roles?: {
      some?: {
        vendorId?: string;
        vendorRole?: {
          vendorId?: string;
          isOwner?: boolean;
          permissions?: {
            some?: { vendorId?: string; permission?: { key?: string } };
          };
        };
      };
    };
  };
}

@Controller('vendor-authorization-test')
@UseGuards(VendorAuthorizationGuard)
class VendorAuthorizationTestController {
  @Get('membership/:vendorId')
  @RequireVendorMembership()
  membership(): { ok: true } {
    return { ok: true };
  }

  @Get('owner/:vendorId')
  @RequireVendorOwner()
  owner(): { ok: true } {
    return { ok: true };
  }

  @Get('permission/:vendorId')
  @RequireVendorPermission('vendor.member.manage')
  permission(): { ok: true } {
    return { ok: true };
  }

  @Get('unknown-permission/:vendorId')
  @RequireVendorPermission('platform.user.manage')
  unknownPermission(): { ok: true } {
    return { ok: true };
  }

  @Get('public-conflict/:vendorId')
  @Public()
  @RequireVendorMembership()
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
    vendorStatus: VendorStatus.ACTIVE,
    userStatus: UserStatus.ACTIVE,
    membershipId,
    owner: false,
    grant: false,
    crossVendorOwner: false,
    crossVendorGrant: false,
    vendorLookupError: undefined,
    grantLookupError: undefined,
  };
}

describe('Vendor authorization foundation (e2e)', () => {
  let app: NestExpressApplication;
  let state: AuthorizationState;
  let vendorFindUnique: ReturnType<typeof vi.fn>;
  let userFindUnique: ReturnType<typeof vi.fn>;
  let memberFindFirst: ReturnType<typeof vi.fn>;
  let identityCounter = 0;
  const sessions = new Map<string, SessionRecord>();

  beforeAll(async () => {
    configureTestEnvironment();
    state = defaultState();

    vendorFindUnique = vi.fn(async (_args: VendorLookupArgs) => {
      if (state.vendorLookupError !== undefined) {
        throw state.vendorLookupError;
      }

      return state.vendorStatus === null ? null : { status: state.vendorStatus };
    });

    userFindUnique = vi.fn(async (_args: UserLookupArgs) => {
      return state.userStatus === null ? null : { status: state.userStatus };
    });

    memberFindFirst = vi.fn(async (args: MemberLookupArgs) => {
      const roleFilter = args.where.roles?.some;

      if (roleFilter?.vendorRole?.permissions !== undefined) {
        if (state.grantLookupError !== undefined) {
          throw state.grantLookupError;
        }

        const sameVendor =
          !state.crossVendorGrant &&
          args.where.vendorId === vendorId &&
          roleFilter.vendorId === vendorId &&
          roleFilter.vendorRole.vendorId === vendorId &&
          roleFilter.vendorRole.permissions.some?.vendorId === vendorId;

        return sameVendor && state.grant ? { id: membershipId } : null;
      }

      if (roleFilter?.vendorRole?.isOwner === true) {
        const sameVendor =
          !state.crossVendorOwner &&
          args.where.id === state.membershipId &&
          args.where.vendorId === vendorId &&
          roleFilter.vendorId === vendorId &&
          roleFilter.vendorRole.vendorId === vendorId;

        return sameVendor && state.owner ? { id: membershipId } : null;
      }

      if (state.membershipId === null || args.where.status !== VendorMemberStatus.ACTIVE) {
        return null;
      }

      return { id: state.membershipId };
    });

    const prismaMock = {
      $connect: vi.fn(),
      $disconnect: vi.fn(),
      session: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          return sessions.get(where.id) ?? null;
        }),
      },
      vendor: { findUnique: vendorFindUnique },
      user: { findUnique: userFindUnique },
      vendorMember: { findFirst: memberFindFirst },
    };

    const { AppModule } = await import('../src/app.module.js');
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule, VendorsModule],
      controllers: [VendorAuthorizationTestController],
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
    vendorFindUnique.mockClear();
    userFindUnique.mockClear();
    memberFindFirst.mockClear();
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
    let builder = request(app.getHttpServer())
      .get(`/api/v1/vendor-authorization-test${path}`)
      .set('X-Forwarded-For', `198.51.100.${(identityCounter % 200) + 1}`);

    if (token !== undefined) {
      builder = builder.set('Authorization', `Bearer ${token}`);
    }

    return builder;
  }

  it('rejects an unauthenticated request before any vendor lookup', async () => {
    const response = await get(`/membership/${vendorId}`).expect(401);

    expect(response.body.error.code).toBe(ERROR_CODES.INVALID_ACCESS_TOKEN);
    expect(vendorFindUnique).not.toHaveBeenCalled();
  });

  it('rejects an invalid route vendor ID before any database access', async () => {
    const token = await issueToken();

    const response = await get('/membership/not-a-uuid', token).expect(400);

    expect(response.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(vendorFindUnique).not.toHaveBeenCalled();
  });

  it('allows an active non-owner and ignores injected identity in body, query, and headers', async () => {
    const token = await issueToken();

    const response = await get(
      `/membership/${vendorId}?vendorId=${otherVendorId}&userId=attacker&role=OWNER`,
      token,
    )
      .set('X-Vendor-Id', otherVendorId)
      .set('X-User-Id', 'attacker')
      .send({
        vendorId: otherVendorId,
        userId: 'attacker',
        role: 'OWNER',
        permissions: ['platform.user.manage'],
      })
      .expect(200);

    expect(response.body).toEqual({ success: true, data: { ok: true } });
    expect(vendorFindUnique).toHaveBeenCalledWith({
      where: { id: vendorId },
      select: { status: true },
    });
    expect(userFindUnique).toHaveBeenCalledWith({
      where: { id: userId },
      select: { status: true },
    });
    expect(memberFindFirst.mock.calls[0][0].where).toMatchObject({
      vendorId,
      userId,
      status: VendorMemberStatus.ACTIVE,
    });
  });

  it('denies an active non-owner for an owner requirement', async () => {
    const token = await issueToken();

    const response = await get(`/owner/${vendorId}`, token).expect(403);

    expect(response.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
  });

  it('allows owner permission bypass only for an exact recognized key', async () => {
    const token = await issueToken();
    state.owner = true;

    const granted = await get(`/permission/${vendorId}`, token).expect(200);
    expect(granted.body).toEqual({ success: true, data: { ok: true } });
    expect(memberFindFirst).toHaveBeenCalledTimes(2);

    const denied = await get(`/unknown-permission/${vendorId}`, token).expect(403);
    expect(denied.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
    expect(memberFindFirst).toHaveBeenCalledTimes(4);
  });

  it('resolves a persisted same-vendor grant for a non-owner', async () => {
    const token = await issueToken();
    state.grant = true;

    await get(`/permission/${vendorId}`, token).expect(200);

    expect(memberFindFirst).toHaveBeenCalledTimes(3);
    expect(memberFindFirst.mock.calls[2][0]).toMatchObject({
      where: {
        id: membershipId,
        vendorId,
        userId,
        status: VendorMemberStatus.ACTIVE,
        roles: {
          some: {
            vendorId,
            vendorRole: {
              vendorId,
              isOwner: false,
              permissions: {
                some: {
                  vendorId,
                  permission: { key: 'vendor.member.manage' },
                },
              },
            },
          },
        },
      },
      select: { id: true },
    });
  });

  it('denies a non-owner without a persisted grant', async () => {
    const token = await issueToken();

    const response = await get(`/permission/${vendorId}`, token).expect(403);

    expect(response.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
  });

  it.each([
    ['suspended vendor', { vendorStatus: VendorStatus.SUSPENDED }, 403, ERROR_CODES.FORBIDDEN],
    ['inactive vendor', { vendorStatus: VendorStatus.INACTIVE }, 404, ERROR_CODES.NOT_FOUND],
    ['missing vendor', { vendorStatus: null }, 404, ERROR_CODES.NOT_FOUND],
    ['suspended user', { userStatus: UserStatus.SUSPENDED }, 403, ERROR_CODES.ACCOUNT_SUSPENDED],
    ['inactive user', { userStatus: UserStatus.INACTIVE }, 409, ERROR_CODES.USER_STATE_INVALID],
    ['missing membership', { membershipId: null }, 404, ERROR_CODES.NOT_FOUND],
  ] as const)('maps %s to the stable HTTP response', async (_label, overrides, status, code) => {
    const token = await issueToken();
    Object.assign(state, overrides);

    const response = await get(`/membership/${vendorId}`, token).expect(status);

    expect(response.body.error.code).toBe(code);
  });

  it('maps a missing user to a generic 401 without exposing state', async () => {
    const token = await issueToken();
    state.userStatus = null;

    const response = await get(`/membership/${vendorId}`, token).expect(401);

    expect(response.body.error).toEqual({
      code: ERROR_CODES.INVALID_ACCESS_TOKEN,
      message: 'The access token is invalid.',
    });
    expect(response.body.error).not.toHaveProperty('meta');
    expect(memberFindFirst).not.toHaveBeenCalled();
  });

  it('maps an unavailable database to 503 SERVICE_UNAVAILABLE', async () => {
    const token = await issueToken();
    state.vendorLookupError = new Prisma.PrismaClientKnownRequestError('unavailable', {
      code: 'P1001',
      clientVersion: '7.10.1',
    });

    const response = await get(`/membership/${vendorId}`, token).expect(503);

    expect(response.body.error.code).toBe(ERROR_CODES.SERVICE_UNAVAILABLE);
  });

  it('fails closed when vendor authorization metadata conflicts with @Public()', async () => {
    const response = await get(`/public-conflict/${vendorId}`).expect(500);

    expect(response.body.error.code).toBe(ERROR_CODES.INTERNAL_ERROR);
    expect(vendorFindUnique).not.toHaveBeenCalled();
  });
});
