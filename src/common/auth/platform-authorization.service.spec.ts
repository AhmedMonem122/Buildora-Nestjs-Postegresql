import { ERROR_CODES } from '../constants/error-codes.js';
import { UserStatus } from '../../generated/prisma/client.js';
import type { PrismaErrorMapper } from '../../infrastructure/database/prisma-error.mapper.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { PlatformAuthorizationService } from './platform-authorization.service.js';
import type { PlatformAuthorizationResult } from './platform-authorization.types.js';

const userId = '11111111-1111-4111-8111-111111111111';
const otherUserId = '22222222-2222-4222-8222-222222222222';
const permissionKey = 'platform.catalog.manage';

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

interface HarnessOptions {
  user?: { status: UserStatus } | null;
  noRole?: boolean;
  grant?: boolean;
  grantForOtherUser?: boolean;
  userFindError?: Error;
  roleFindError?: Error;
  grantFindError?: Error;
  mapAsDatabaseUnavailable?: boolean;
}

interface Harness {
  service: PlatformAuthorizationService;
  userFindUnique: ReturnType<typeof vi.fn>;
  userPlatformRoleFindFirst: ReturnType<typeof vi.fn>;
  platformPermissionCreate: ReturnType<typeof vi.fn>;
  platformPermissionUpsert: ReturnType<typeof vi.fn>;
  platformRoleCreate: ReturnType<typeof vi.fn>;
  platformRolePermissionCreate: ReturnType<typeof vi.fn>;
  platformRolePermissionUpsert: ReturnType<typeof vi.fn>;
  userPlatformRoleCreate: ReturnType<typeof vi.fn>;
  userPlatformRoleUpsert: ReturnType<typeof vi.fn>;
}

function createHarness(options: HarnessOptions = {}): Harness {
  const userFindUnique = vi.fn(async () => {
    if (options.userFindError !== undefined) {
      throw options.userFindError;
    }

    if (options.user === null) {
      return null;
    }

    return { status: options.user?.status ?? UserStatus.ACTIVE };
  });

  const userPlatformRoleFindFirst = vi.fn(async (args: RoleLookupArgs) => {
    if (args.where.platformRole === undefined) {
      if (options.roleFindError !== undefined) {
        throw options.roleFindError;
      }

      return options.noRole === true ? null : { userId: args.where.userId };
    }

    if (options.grantFindError !== undefined) {
      throw options.grantFindError;
    }

    if (options.grantForOtherUser === true) {
      return args.where.userId === otherUserId ? { userId: otherUserId } : null;
    }

    return options.grant === true && args.where.userId === userId ? { userId } : null;
  });

  const platformPermissionCreate = vi.fn();
  const platformPermissionUpsert = vi.fn();
  const platformRoleCreate = vi.fn();
  const platformRolePermissionCreate = vi.fn();
  const platformRolePermissionUpsert = vi.fn();
  const userPlatformRoleCreate = vi.fn();
  const userPlatformRoleUpsert = vi.fn();

  const prisma = {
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
  } as unknown as PrismaService;

  const mapper = {
    map: vi.fn(() =>
      options.mapAsDatabaseUnavailable === true
        ? {
            status: 503,
            code: ERROR_CODES.SERVICE_UNAVAILABLE,
            message: 'The database is temporarily unavailable. Please try again later.',
          }
        : null,
    ),
  } as unknown as PrismaErrorMapper;

  return {
    service: new PlatformAuthorizationService(prisma, mapper),
    userFindUnique,
    userPlatformRoleFindFirst,
    platformPermissionCreate,
    platformPermissionUpsert,
    platformRoleCreate,
    platformRolePermissionCreate,
    platformRolePermissionUpsert,
    userPlatformRoleCreate,
    userPlatformRoleUpsert,
  };
}

function invokeWithExtras(
  harness: Harness,
  ...extraArgs: unknown[]
): Promise<PlatformAuthorizationResult> {
  const authorize = harness.service.authorizePermission.bind(harness.service) as unknown as (
    ...args: unknown[]
  ) => Promise<PlatformAuthorizationResult>;

  return authorize(userId, permissionKey, ...extraArgs);
}

describe('PlatformAuthorizationService', () => {
  it('denies an unrecognized key before any database access or provisioning write', async () => {
    const harness = createHarness({ grant: true });

    await expect(
      harness.service.authorizePermission(userId, 'platform.catalog.manage.extra'),
    ).resolves.toEqual({ outcome: 'PERMISSION_NOT_RECOGNIZED' });

    expect(harness.userFindUnique).not.toHaveBeenCalled();
    expect(harness.userPlatformRoleFindFirst).not.toHaveBeenCalled();
    expect(harness.platformPermissionCreate).not.toHaveBeenCalled();
    expect(harness.platformPermissionUpsert).not.toHaveBeenCalled();
    expect(harness.platformRoleCreate).not.toHaveBeenCalled();
    expect(harness.platformRolePermissionCreate).not.toHaveBeenCalled();
    expect(harness.platformRolePermissionUpsert).not.toHaveBeenCalled();
    expect(harness.userPlatformRoleCreate).not.toHaveBeenCalled();
    expect(harness.userPlatformRoleUpsert).not.toHaveBeenCalled();
  });

  it('returns USER_MISSING without resolving platform roles', async () => {
    const harness = createHarness({ user: null });

    await expect(harness.service.authorizePermission(userId, permissionKey)).resolves.toEqual({
      outcome: 'USER_MISSING',
    });

    expect(harness.userFindUnique).toHaveBeenCalledWith({
      where: { id: userId },
      select: { status: true },
    });
    expect(harness.userPlatformRoleFindFirst).not.toHaveBeenCalled();
  });

  it.each([
    [UserStatus.INACTIVE, 'USER_INACTIVE'],
    [UserStatus.SUSPENDED, 'USER_SUSPENDED'],
  ] as const)('rejects %s users with a terminal outcome', async (status, outcome) => {
    const harness = createHarness({ user: { status } });

    await expect(harness.service.authorizePermission(userId, permissionKey)).resolves.toEqual({
      outcome,
    });

    expect(harness.userPlatformRoleFindFirst).not.toHaveBeenCalled();
  });

  it('returns NO_PLATFORM_ROLE when the user has no persisted role assignment', async () => {
    const harness = createHarness({ noRole: true });

    await expect(harness.service.authorizePermission(userId, permissionKey)).resolves.toEqual({
      outcome: 'NO_PLATFORM_ROLE',
    });

    expect(harness.userPlatformRoleFindFirst).toHaveBeenCalledTimes(1);
    expect(harness.userPlatformRoleFindFirst.mock.calls[0][0]).toEqual({
      where: { userId },
      select: { userId: true },
    });
  });

  it('grants only through the persisted platform RBAC relation chain', async () => {
    const harness = createHarness({ grant: true });

    await expect(harness.service.authorizePermission(userId, permissionKey)).resolves.toEqual({
      outcome: 'PERMISSION_GRANTED',
      context: { userId, permissionKey },
    });

    expect(harness.userPlatformRoleFindFirst).toHaveBeenCalledTimes(2);
    expect(harness.userPlatformRoleFindFirst.mock.calls[1][0]).toEqual({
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
    expect(harness.platformPermissionCreate).not.toHaveBeenCalled();
    expect(harness.platformRoleCreate).not.toHaveBeenCalled();
    expect(harness.platformRolePermissionCreate).not.toHaveBeenCalled();
    expect(harness.userPlatformRoleCreate).not.toHaveBeenCalled();
  });

  it('returns PERMISSION_NOT_GRANTED when no assigned role grants the key', async () => {
    const harness = createHarness({ grant: false });

    await expect(harness.service.authorizePermission(userId, permissionKey)).resolves.toEqual({
      outcome: 'PERMISSION_NOT_GRANTED',
    });
  });

  it('uses OR semantics so any persisted role grant is sufficient', async () => {
    const harness = createHarness({ grant: true, noRole: false });

    const result = await harness.service.authorizePermission(userId, permissionKey);

    expect(result).toEqual({
      outcome: 'PERMISSION_GRANTED',
      context: { userId, permissionKey },
    });
    expect(
      harness.userPlatformRoleFindFirst.mock.calls[1][0].where.platformRole.permissions.some,
    ).toBeDefined();
  });

  it('denies when multiple roles exist but none grants the key', async () => {
    const harness = createHarness({ grant: false, noRole: false });

    await expect(harness.service.authorizePermission(userId, permissionKey)).resolves.toEqual({
      outcome: 'PERMISSION_NOT_GRANTED',
    });
    expect(harness.userPlatformRoleFindFirst).toHaveBeenCalledTimes(2);
  });

  it('never authorizes from another user’s persisted grant', async () => {
    const harness = createHarness({ grantForOtherUser: true });

    await expect(harness.service.authorizePermission(userId, permissionKey)).resolves.toEqual({
      outcome: 'PERMISSION_NOT_GRANTED',
    });

    expect(harness.userPlatformRoleFindFirst.mock.calls[1][0].where.userId).toBe(userId);
  });

  it('ignores request-provided role and permission values', async () => {
    const harness = createHarness({ grant: false });

    await expect(
      invokeWithExtras(harness, {
        userId: otherUserId,
        roles: ['SUPER_ADMIN'],
        permissions: [permissionKey],
      }),
    ).resolves.toEqual({ outcome: 'PERMISSION_NOT_GRANTED' });

    expect(harness.userFindUnique).toHaveBeenCalledWith({
      where: { id: userId },
      select: { status: true },
    });
    expect(harness.userPlatformRoleFindFirst.mock.calls[1][0].where).toEqual({
      userId,
      platformRole: {
        permissions: {
          some: {
            platformPermission: { key: permissionKey },
          },
        },
      },
    });
  });

  it('ignores JWT authorization claims', async () => {
    const harness = createHarness({ grant: false });

    await expect(
      invokeWithExtras(harness, {
        typ: 'access',
        roles: ['SUPER_ADMIN'],
        platformRoles: ['SUPER_ADMIN'],
        permissions: [permissionKey],
      }),
    ).resolves.toEqual({ outcome: 'PERMISSION_NOT_GRANTED' });
  });

  it('maps database unavailability during user lookup to a typed service failure', async () => {
    const harness = createHarness({
      userFindError: new Error('connection failed'),
      mapAsDatabaseUnavailable: true,
    });

    await expect(harness.service.authorizePermission(userId, permissionKey)).resolves.toEqual({
      outcome: 'SERVICE_FAILURE',
      failure: 'DATABASE_UNAVAILABLE',
    });
    expect(harness.userPlatformRoleFindFirst).not.toHaveBeenCalled();
  });

  it('maps database unavailability during grant lookup to a typed service failure', async () => {
    const harness = createHarness({
      grantFindError: new Error('connection failed'),
      mapAsDatabaseUnavailable: true,
    });

    await expect(harness.service.authorizePermission(userId, permissionKey)).resolves.toEqual({
      outcome: 'SERVICE_FAILURE',
      failure: 'DATABASE_UNAVAILABLE',
    });
  });

  it('maps unexpected errors to a typed failure without authorizing', async () => {
    const harness = createHarness({ userFindError: new Error('unexpected') });

    await expect(harness.service.authorizePermission(userId, permissionKey)).resolves.toEqual({
      outcome: 'SERVICE_FAILURE',
      failure: 'UNEXPECTED',
    });
  });

  it('does not expose role names, ids, or assignment details in a grant result', async () => {
    const harness = createHarness({ grant: true });

    const result = await harness.service.authorizePermission(userId, permissionKey);

    expect(result).toEqual({
      outcome: 'PERMISSION_GRANTED',
      context: { userId, permissionKey },
    });
    expect(JSON.stringify(result)).not.toContain('SUPER_ADMIN');
    expect(JSON.stringify(result)).not.toContain('platformRoleId');
    expect(JSON.stringify(result)).not.toContain('permissionId');
  });
});
