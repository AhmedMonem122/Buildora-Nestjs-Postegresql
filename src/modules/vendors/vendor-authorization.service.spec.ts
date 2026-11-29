import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { UserStatus, VendorMemberStatus, VendorStatus } from '../../generated/prisma/client.js';
import type { PrismaErrorMapper } from '../../infrastructure/database/prisma-error.mapper.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RECOGNIZED_VENDOR_PERMISSION_KEYS } from './vendor-authorization.constants.js';
import { VendorAuthorizationService } from './vendor-authorization.service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const vendorId = '22222222-2222-4222-8222-222222222222';
const memberId = '33333333-3333-4333-8333-333333333333';

interface MemberQueryArgs {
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
            some?: {
              vendorId?: string;
              permission?: { key?: string };
            };
          };
        };
      };
    };
  };
  select: { id: true };
}

interface HarnessOptions {
  vendor?: { status: VendorStatus } | null;
  user?: { status: UserStatus } | null;
  membership?: { id: string } | null;
  owner?: boolean;
  grant?: boolean;
  crossVendorOwner?: boolean;
  crossVendorGrant?: boolean;
  vendorFindError?: Error;
  grantFindError?: Error;
  mapAsDatabaseUnavailable?: boolean;
}

interface Harness {
  service: VendorAuthorizationService;
  vendorFindUnique: ReturnType<typeof vi.fn>;
  userFindUnique: ReturnType<typeof vi.fn>;
  vendorMemberFindFirst: ReturnType<typeof vi.fn>;
  vendorPermissionCreate: ReturnType<typeof vi.fn>;
  vendorPermissionUpsert: ReturnType<typeof vi.fn>;
  vendorRolePermissionCreate: ReturnType<typeof vi.fn>;
  vendorRolePermissionUpsert: ReturnType<typeof vi.fn>;
}

function createHarness(options: HarnessOptions = {}): Harness {
  const vendorFindUnique = vi.fn(async () => {
    if (options.vendorFindError !== undefined) {
      throw options.vendorFindError;
    }

    if (options.vendor === null) {
      return null;
    }

    return { status: options.vendor?.status ?? VendorStatus.ACTIVE };
  });

  const userFindUnique = vi.fn(async () => {
    if (options.user === null) {
      return null;
    }

    return { status: options.user?.status ?? UserStatus.ACTIVE };
  });

  const vendorMemberFindFirst = vi.fn(async (args: MemberQueryArgs) => {
    const roleFilter = args.where.roles?.some;

    if (roleFilter?.vendorRole?.permissions !== undefined) {
      if (options.grantFindError !== undefined) {
        throw options.grantFindError;
      }

      const sameVendor =
        !options.crossVendorGrant &&
        args.where.vendorId === vendorId &&
        roleFilter.vendorId === vendorId &&
        roleFilter.vendorRole.vendorId === vendorId &&
        roleFilter.vendorRole.permissions.some?.vendorId === vendorId;

      return sameVendor && options.grant === true ? { id: memberId } : null;
    }

    if (roleFilter?.vendorRole?.isOwner === true) {
      const sameVendor =
        !options.crossVendorOwner &&
        args.where.vendorId === vendorId &&
        roleFilter.vendorId === vendorId &&
        roleFilter.vendorRole.vendorId === vendorId;

      return sameVendor && options.owner === true ? { id: memberId } : null;
    }

    if (options.membership === null || args.where.status !== VendorMemberStatus.ACTIVE) {
      return null;
    }

    return { id: options.membership?.id ?? memberId };
  });

  const vendorPermissionCreate = vi.fn();
  const vendorPermissionUpsert = vi.fn();
  const vendorRolePermissionCreate = vi.fn();
  const vendorRolePermissionUpsert = vi.fn();

  const prisma = {
    vendor: { findUnique: vendorFindUnique },
    user: { findUnique: userFindUnique },
    vendorMember: { findFirst: vendorMemberFindFirst },
    vendorPermission: { create: vendorPermissionCreate, upsert: vendorPermissionUpsert },
    vendorRolePermission: {
      create: vendorRolePermissionCreate,
      upsert: vendorRolePermissionUpsert,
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
    service: new VendorAuthorizationService(prisma, mapper),
    vendorFindUnique,
    userFindUnique,
    vendorMemberFindFirst,
    vendorPermissionCreate,
    vendorPermissionUpsert,
    vendorRolePermissionCreate,
    vendorRolePermissionUpsert,
  };
}

describe('VendorAuthorizationService', () => {
  it('returns VENDOR_MISSING without resolving the user or membership', async () => {
    const harness = createHarness({ vendor: null });

    await expect(harness.service.authorizeMembership(userId, vendorId)).resolves.toMatchObject({
      outcome: 'VENDOR_MISSING',
      allowed: false,
    });
    expect(harness.userFindUnique).not.toHaveBeenCalled();
    expect(harness.vendorMemberFindFirst).not.toHaveBeenCalled();
  });

  it.each([VendorStatus.INACTIVE, VendorStatus.SUSPENDED])(
    'stops at vendor status %s',
    async (status) => {
      const harness = createHarness({ vendor: { status } });

      await expect(harness.service.authorizeMembership(userId, vendorId)).resolves.toMatchObject({
        outcome: status === VendorStatus.INACTIVE ? 'VENDOR_INACTIVE' : 'VENDOR_SUSPENDED',
        allowed: false,
      });
      expect(harness.userFindUnique).not.toHaveBeenCalled();
    },
  );

  it.each([VendorStatus.PENDING, VendorStatus.ACTIVE])(
    'continues through vendor status %s',
    async (status) => {
      const harness = createHarness({ vendor: { status }, owner: true });

      await expect(harness.service.authorizeMembership(userId, vendorId)).resolves.toMatchObject({
        outcome: 'ACTIVE_OWNER',
        allowed: true,
        context: { vendorStatus: status, vendorId },
      });
    },
  );

  it('returns USER_MISSING before membership lookup and never checks email verification', async () => {
    const harness = createHarness({ user: null });

    await expect(
      harness.service.authorizePermission(userId, vendorId, 'vendor.read'),
    ).resolves.toMatchObject({
      outcome: 'USER_MISSING',
      allowed: false,
    });
    expect(harness.userFindUnique.mock.calls[0][0].select).toEqual({ status: true });
    expect(harness.vendorMemberFindFirst).not.toHaveBeenCalled();
  });

  it.each([
    [UserStatus.INACTIVE, 'USER_INACTIVE'],
    [UserStatus.SUSPENDED, 'USER_SUSPENDED'],
  ] as const)('returns %s as a terminal user outcome', async (status, outcome) => {
    const harness = createHarness({ user: { status } });

    await expect(
      harness.service.authorizePermission(userId, vendorId, 'vendor.read'),
    ).resolves.toMatchObject({
      outcome,
      allowed: false,
    });
    expect(harness.vendorMemberFindFirst).not.toHaveBeenCalled();
  });

  it('returns MEMBERSHIP_MISSING_OR_INACTIVE when no active membership exists', async () => {
    const harness = createHarness({ membership: null });

    await expect(harness.service.authorizeMembership(userId, vendorId)).resolves.toMatchObject({
      outcome: 'MEMBERSHIP_MISSING_OR_INACTIVE',
      allowed: false,
    });
    expect(harness.vendorMemberFindFirst).toHaveBeenCalledTimes(1);
    expect(harness.vendorMemberFindFirst.mock.calls[0][0]).toMatchObject({
      where: {
        vendorId,
        userId,
        status: VendorMemberStatus.ACTIVE,
      },
      select: { id: true },
    });
  });

  it('returns ACTIVE_NON_OWNER for an active membership without an owner assignment', async () => {
    const harness = createHarness();

    await expect(harness.service.authorizeOwner(userId, vendorId)).resolves.toMatchObject({
      outcome: 'ACTIVE_NON_OWNER',
      allowed: false,
      context: { isOwner: false, membershipId: memberId },
    });
  });

  it('resolves ownership through the same-vendor membership/role chain', async () => {
    const harness = createHarness({ owner: true });

    await expect(harness.service.authorizeOwner(userId, vendorId)).resolves.toMatchObject({
      outcome: 'ACTIVE_OWNER',
      allowed: true,
      context: {
        userId,
        vendorId,
        membershipId: memberId,
        isOwner: true,
      },
    });

    expect(harness.vendorMemberFindFirst.mock.calls[1][0]).toMatchObject({
      where: {
        id: memberId,
        vendorId,
        userId,
        status: VendorMemberStatus.ACTIVE,
        roles: {
          some: {
            vendorId,
            vendorRole: { vendorId, isOwner: true },
          },
        },
      },
      select: { id: true },
    });
  });

  it('never grants ownership from a cross-vendor role record', async () => {
    const harness = createHarness({ owner: true, crossVendorOwner: true });

    await expect(harness.service.authorizeOwner(userId, vendorId)).resolves.toMatchObject({
      outcome: 'ACTIVE_NON_OWNER',
      allowed: false,
    });
  });

  it.each(RECOGNIZED_VENDOR_PERMISSION_KEYS)(
    'lets an owner bypass persisted grants for the exact recognized key %s',
    async (permissionKey) => {
      const harness = createHarness({ owner: true });

      await expect(
        harness.service.authorizePermission(userId, vendorId, permissionKey),
      ).resolves.toMatchObject({ outcome: 'PERMISSION_GRANTED', allowed: true });

      expect(harness.vendorMemberFindFirst).toHaveBeenCalledTimes(2);
      expect(harness.vendorPermissionCreate).not.toHaveBeenCalled();
      expect(harness.vendorPermissionUpsert).not.toHaveBeenCalled();
      expect(harness.vendorRolePermissionCreate).not.toHaveBeenCalled();
      expect(harness.vendorRolePermissionUpsert).not.toHaveBeenCalled();
    },
  );

  it.each([
    'vendor.read.write',
    'vendor.reads',
    'vendor.READ',
    'platform.user.manage',
    'platform.vendor.read',
  ])('denies unknown or platform key %s even for an owner', async (permissionKey) => {
    const harness = createHarness({ owner: true });

    await expect(
      harness.service.authorizePermission(userId, vendorId, permissionKey),
    ).resolves.toMatchObject({ outcome: 'PERMISSION_DENIED', allowed: false });

    expect(harness.vendorMemberFindFirst).toHaveBeenCalledTimes(2);
  });

  it('grants a non-owner only through a matching same-vendor persisted grant', async () => {
    const harness = createHarness({ grant: true });

    await expect(
      harness.service.authorizePermission(userId, vendorId, 'vendor.member.manage'),
    ).resolves.toMatchObject({ outcome: 'PERMISSION_GRANTED', allowed: true });

    expect(harness.vendorMemberFindFirst).toHaveBeenCalledTimes(3);
    expect(harness.vendorMemberFindFirst.mock.calls[2][0]).toMatchObject({
      where: {
        id: memberId,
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

  it('denies a non-owner without a matching grant', async () => {
    const harness = createHarness();

    await expect(
      harness.service.authorizePermission(userId, vendorId, 'vendor.read'),
    ).resolves.toMatchObject({ outcome: 'PERMISSION_DENIED', allowed: false });
  });

  it('uses OR semantics so any matching role grant is sufficient', async () => {
    const harness = createHarness({ grant: true });

    const result = await harness.service.authorizePermission(userId, vendorId, 'vendor.read');

    expect(result.outcome).toBe('PERMISSION_GRANTED');
    expect(harness.vendorMemberFindFirst.mock.calls[2][0].where.roles?.some).toBeDefined();
  });

  it('never grants from a cross-vendor persisted grant', async () => {
    const harness = createHarness({ grant: true, crossVendorGrant: true });

    await expect(
      harness.service.authorizePermission(userId, vendorId, 'vendor.read'),
    ).resolves.toMatchObject({ outcome: 'PERMISSION_DENIED', allowed: false });
  });

  it('does not fall through to grant lookup after a terminal vendor failure', async () => {
    const harness = createHarness({ vendor: { status: VendorStatus.SUSPENDED } });

    await expect(
      harness.service.authorizePermission(userId, vendorId, 'vendor.read'),
    ).resolves.toMatchObject({ outcome: 'VENDOR_SUSPENDED', allowed: false });
    expect(harness.vendorMemberFindFirst).not.toHaveBeenCalled();
  });

  it('maps database unavailability during subject lookup to a service failure', async () => {
    const error = new Error('connection failed');
    const harness = createHarness({
      vendorFindError: error,
      mapAsDatabaseUnavailable: true,
    });

    await expect(
      harness.service.authorizePermission(userId, vendorId, 'vendor.read'),
    ).resolves.toMatchObject({
      outcome: 'SERVICE_FAILURE',
      allowed: false,
      failure: 'DATABASE_UNAVAILABLE',
    });
    expect(harness.vendorMemberFindFirst).not.toHaveBeenCalled();
  });

  it('maps database unavailability during grant lookup to a service failure', async () => {
    const harness = createHarness({
      grantFindError: new Error('connection failed'),
      mapAsDatabaseUnavailable: true,
    });

    await expect(
      harness.service.authorizePermission(userId, vendorId, 'vendor.read'),
    ).resolves.toMatchObject({
      outcome: 'SERVICE_FAILURE',
      allowed: false,
      failure: 'DATABASE_UNAVAILABLE',
    });
  });

  it('maps unexpected service errors without treating them as authorization success', async () => {
    const harness = createHarness({ vendorFindError: new Error('unexpected') });

    await expect(harness.service.authorizeMembership(userId, vendorId)).resolves.toMatchObject({
      outcome: 'SERVICE_FAILURE',
      allowed: false,
      failure: 'UNEXPECTED',
    });
  });
});
