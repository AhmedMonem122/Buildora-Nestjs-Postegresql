import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AdminService } from './admin.service.js';

type MockFn = ReturnType<typeof vi.fn>;

function buildPrisma(overrides: Record<string, unknown> = {}): {
  prisma: PrismaService;
  mocks: Record<string, MockFn>;
} {
  const safeUser = {
    id: 'user-id',
    email: 'user@example.test',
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
    createdAt: new Date('2026-11-26T20:00:00.000Z'),
    updatedAt: new Date('2026-11-26T20:00:00.000Z'),
  };

  const mocks: Record<string, MockFn> = {};
  const user = {
    findUnique: vi.fn().mockResolvedValue(safeUser),
    findMany: vi.fn().mockResolvedValue([safeUser]),
    update: vi.fn().mockResolvedValue({ ...safeUser, status: 'SUSPENDED', suspendedAt: new Date() }),
    count: vi.fn().mockResolvedValue(0),
  };
  const session = { updateMany: vi.fn().mockResolvedValue({ count: 0 }) };
  const securityEvent = { create: vi.fn().mockResolvedValue({}) };
  const platformRole = { findMany: vi.fn().mockResolvedValue([]) };
  const userPlatformRole = { findMany: vi.fn().mockResolvedValue([]) };

  const prisma = {
    user,
    session,
    securityEvent,
    platformRole,
    userPlatformRole,
    vendor: { count: vi.fn().mockResolvedValue(0), findMany: vi.fn().mockResolvedValue([]) },
    order: { count: vi.fn().mockResolvedValue(0), findMany: vi.fn().mockResolvedValue([]) },
    payment: { count: vi.fn().mockResolvedValue(0), findMany: vi.fn().mockResolvedValue([]) },
    refund: { count: vi.fn().mockResolvedValue(0), findMany: vi.fn().mockResolvedValue([]) },
    shipment: { count: vi.fn().mockResolvedValue(0), findMany: vi.fn().mockResolvedValue([]) },
    coupon: { count: vi.fn().mockResolvedValue(0) },
    inventoryItem: { count: vi.fn().mockResolvedValue(0) },
    category: { findMany: vi.fn().mockResolvedValue([]) },
    product: { findMany: vi.fn().mockResolvedValue([]) },
    productVariant: { findMany: vi.fn().mockResolvedValue([]) },
    ...overrides,
  } as unknown as PrismaService;

  mocks.userFindUnique = user.findUnique;
  mocks.userUpdate = user.update;
  return { prisma, mocks };
}

describe('AdminService sensitive data', () => {
  const sensitiveKeys = [
    'passwordHash',
    'password_hash',
    'tokenHash',
    'token_hash',
    'refreshTokenHash',
    'passwordResetToken',
    'emailVerificationToken',
  ];

  function assertNoSensitive(obj: unknown): void {
    const json = JSON.stringify(obj);
    for (const key of sensitiveKeys) {
      expect(json).not.toContain(`"${key}"`);
    }
  }

  it('getUser does not expose sensitive fields', async () => {
    const { prisma, mocks } = buildPrisma();
    const service = new AdminService(prisma);
    const result = await service.getUser('user-id');
    assertNoSensitive(result);
    expect(mocks.userFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({ select: expect.any(Object) }),
    );
  });

  it('getUser uses a select clause without passwordHash', async () => {
    const { prisma, mocks } = buildPrisma();
    const service = new AdminService(prisma);
    await service.getUser('user-id');
    const call = mocks.userFindUnique.mock.calls[0][0];
    expect(call.select).toBeDefined();
    expect(call.select).not.toHaveProperty('passwordHash');
  });

  it('suspendUser does not expose sensitive fields', async () => {
    const { prisma } = buildPrisma();
    const service = new AdminService(prisma);
    const result = await service.suspendUser('actor-id', 'user-id');
    assertNoSensitive(result);
  });

  it('reactivateUser does not expose sensitive fields', async () => {
    const { prisma } = buildPrisma();
    // make findUnique return suspended so reactivate passes status check
    (prisma as any).user.findUnique.mockResolvedValue({ status: 'SUSPENDED' });
    const service = new AdminService(prisma);
    const result = await service.reactivateUser('actor-id', 'user-id');
    assertNoSensitive(result);
  });

  it('listUsers does not expose sensitive fields', async () => {
    const { prisma } = buildPrisma();
    const service = new AdminService(prisma);
    const result = await service.listUsers();
    assertNoSensitive(result);
  });

  it('listUsers includes assigned platform role keys in the select', async () => {
    const { prisma } = buildPrisma();
    const service = new AdminService(prisma);
    await service.listUsers();
    const call = (prisma as any).user.findMany.mock.calls[0][0];
    expect(call.select.platformRoles).toEqual({
      select: { platformRole: { select: { key: true, name: true } } },
    });
  });
});

describe('AdminService platform roles', () => {
  it('listPlatformRoles returns roles with permission keys', async () => {
    const roles = [
      {
        id: 'role-1',
        key: 'SUPER_ADMIN',
        name: 'Super Administrator',
        description: 'Highest role',
        isSystem: true,
        permissions: [{ platformPermission: { key: 'platform.users.manage', description: 'Manage users' } }],
      },
    ];
    const { prisma } = buildPrisma();
    (prisma as any).platformRole.findMany.mockResolvedValue(roles);
    const service = new AdminService(prisma);

    const result = await service.listPlatformRoles();

    expect((prisma as any).platformRole.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { key: 'asc' },
        select: expect.objectContaining({
          permissions: {
            select: { platformPermission: { select: { key: true, description: true } } },
          },
        }),
      }),
    );
    expect(result).toEqual(roles);
  });
});