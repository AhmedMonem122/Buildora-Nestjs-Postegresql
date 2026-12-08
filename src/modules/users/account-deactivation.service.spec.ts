import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { PasswordHasher } from '../auth/password-hasher.js';
import { AccountDeactivationService } from './account-deactivation.service.js';

type MockFn = ReturnType<typeof vi.fn>;

interface HarnessOptions {
  status?: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  passwordVerified?: boolean;
  vendorIds?: string[];
  ownerCounts?: Array<{ remainingOwners: number; departingIsOwner: number }>;
  adminRoleIds?: string[];
  adminGuard?: Array<{ departingIsAdmin: boolean; remainingAdmins: number }>;
  claimCount?: number;
  sessionIds?: string[];
}

describe('AccountDeactivationService', () => {
  const currentPassword = 'a-long-current-passphrase';

  function buildService(options: HarnessOptions = {}): {
    service: AccountDeactivationService;
    tx: Prisma.TransactionClient;
    transaction: MockFn;
    verifyLogin: MockFn;
    lockUser: MockFn;
    lockVendors: MockFn;
    ownerCounts: MockFn;
    lockAdminRoles: MockFn;
    adminGuard: MockFn;
    lockAuthTokens: MockFn;
    lockSessions: MockFn;
  } {
    const lockUser = vi.fn().mockResolvedValue([
      {
        id: 'user-id',
        status: options.status ?? 'ACTIVE',
        passwordHash: '$argon2id$current-hash',
      },
    ]);
    const lockVendors = vi.fn().mockResolvedValue([]);
    let ownerCall = 0;
    const ownerCounts = vi.fn().mockImplementation(async () => {
      const result = options.ownerCounts?.[ownerCall] ?? {
        remainingOwners: 1,
        departingIsOwner: 1,
      };
      ownerCall += 1;
      return [result];
    });
    const lockAdminRoles = vi
      .fn()
      .mockResolvedValue((options.adminRoleIds ?? []).map((id) => ({ id })));
    const adminGuard = vi
      .fn()
      .mockResolvedValue(options.adminGuard ?? [{ departingIsAdmin: false, remainingAdmins: 1 }]);

    const lockAuthTokens = vi.fn().mockResolvedValue([]);
    const lockSessions = vi
      .fn()
      .mockResolvedValue((options.sessionIds ?? ['session-1']).map((id) => ({ id })));

    const tx = {
      $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
        const sql = strings.join(' ');
        if (sql.includes('"remainingOwners"')) {
          return ownerCounts();
        }
        if (sql.includes('"remainingAdmins"')) {
          return adminGuard();
        }
        if (sql.includes('FROM users')) {
          return lockUser();
        }
        if (sql.includes('FROM vendor_members') && sql.includes('SELECT DISTINCT')) {
          const vendorIds = options.vendorIds ?? [];
          return vendorIds.map((vendorId) => ({ vendorId }));
        }
        if (sql.includes('FROM vendors')) {
          return lockVendors();
        }
        if (sql.includes('FROM platform_roles')) {
          return lockAdminRoles();
        }
        if (sql.includes('FROM auth_tokens')) {
          return lockAuthTokens();
        }
        if (sql.includes('FROM sessions')) {
          return lockSessions();
        }
        return [];
      }),
      user: {
        updateMany: vi.fn().mockResolvedValue({ count: options.claimCount ?? 1 }),
        findUnique: vi.fn().mockResolvedValue({ status: options.status ?? 'ACTIVE' }),
      },
      authToken: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      session: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      sessionToken: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    } as unknown as Prisma.TransactionClient;
    const transaction = vi.fn(async (callback: (client: Prisma.TransactionClient) => unknown) =>
      callback(tx),
    );
    const prisma = { $transaction: transaction } as unknown as PrismaService;
    const verifyLogin = vi.fn().mockResolvedValue(options.passwordVerified ?? true);
    const passwordHasher = { verifyLogin } as unknown as PasswordHasher;
    const service = new AccountDeactivationService(prisma, passwordHasher);

    return {
      service,
      tx,
      transaction,
      verifyLogin,
      lockUser,
      lockVendors,
      ownerCounts,
      lockAdminRoles,
      adminGuard,
      lockAuthTokens,
      lockSessions,
    };
  }

  function client(
    tx: Prisma.TransactionClient,
  ): Record<string, Record<string, ReturnType<typeof vi.fn>>> {
    return tx as unknown as Record<string, Record<string, ReturnType<typeof vi.fn>>>;
  }

  it('sets INACTIVE, revokes auth tokens, and revokes all sessions in order', async () => {
    const harness = buildService({ sessionIds: ['session-1', 'session-2'] });

    await expect(
      harness.service.deactivate('user-id', { currentPassword }),
    ).resolves.toBeUndefined();

    expect(harness.lockUser.mock.invocationCallOrder[0]).toBeLessThan(
      harness.lockAdminRoles.mock.invocationCallOrder[0],
    );
    expect(harness.lockAdminRoles.mock.invocationCallOrder[0]).toBeLessThan(
      client(harness.tx).user.updateMany.mock.invocationCallOrder[0],
    );
    expect(harness.lockAuthTokens.mock.invocationCallOrder[0]).toBeLessThan(
      harness.lockSessions.mock.invocationCallOrder[0],
    );
    expect(client(harness.tx).user.updateMany).toHaveBeenCalledWith({
      where: { id: 'user-id', status: 'ACTIVE' },
      data: { status: 'INACTIVE', deactivatedAt: expect.any(Date) },
    });
    expect(client(harness.tx).authToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-id', consumedAt: null, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(client(harness.tx).session.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-id', revokedAt: null },
      data: { revokedAt: expect.any(Date), revokedReason: 'ACCOUNT_DEACTIVATED' },
    });
    expect(client(harness.tx).sessionToken.updateMany).toHaveBeenCalledWith({
      where: {
        sessionId: { in: ['session-1', 'session-2'] },
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('rejects the last active vendor owner with all offending ids and no writes', async () => {
    const harness = buildService({
      vendorIds: ['vendor-1', 'vendor-2'],
      ownerCounts: [
        { remainingOwners: 0, departingIsOwner: 1 },
        { remainingOwners: 1, departingIsOwner: 1 },
      ],
    });

    await expect(harness.service.deactivate('user-id', { currentPassword })).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({
        code: 'LAST_VENDOR_OWNER',
        meta: { vendorIds: ['vendor-1'] },
      }),
    });
    expect(client(harness.tx).user.updateMany).not.toHaveBeenCalled();
    expect(client(harness.tx).session.updateMany).not.toHaveBeenCalled();
  });

  it('rejects the last active platform administrator without writes', async () => {
    const harness = buildService({
      adminRoleIds: ['admin-role-id'],
      adminGuard: [{ departingIsAdmin: true, remainingAdmins: 0 }],
    });

    await expect(harness.service.deactivate('user-id', { currentPassword })).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({ code: 'LAST_PLATFORM_ADMIN' }),
    });
    expect(client(harness.tx).user.updateMany).not.toHaveBeenCalled();
  });

  it('allows deactivation when another eligible active admin remains', async () => {
    const harness = buildService({
      adminRoleIds: ['admin-role-id'],
      adminGuard: [{ departingIsAdmin: true, remainingAdmins: 1 }],
    });

    await expect(harness.service.deactivate('user-id', { currentPassword })).resolves.toBeUndefined();
    expect(client(harness.tx).user.updateMany).toHaveBeenCalled();
  });

  it('does not treat an unrelated permission as satisfying the invariant', async () => {
    const harness = buildService({
      adminRoleIds: [],
      adminGuard: [{ departingIsAdmin: false, remainingAdmins: 0 }],
    });

    await expect(harness.service.deactivate('user-id', { currentPassword })).resolves.toBeUndefined();
    expect(client(harness.tx).user.updateMany).toHaveBeenCalled();
  });

  it('does not count inactive or suspended holders as eligible admins', async () => {
    const harness = buildService({
      adminRoleIds: ['admin-role-id'],
      adminGuard: [{ departingIsAdmin: true, remainingAdmins: 0 }],
    });

    await expect(harness.service.deactivate('user-id', { currentPassword })).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({ code: 'LAST_PLATFORM_ADMIN' }),
    });
  });

  it.each([
    ['SUSPENDED', 403, 'ACCOUNT_SUSPENDED'],
    ['INACTIVE', 401, 'SESSION_REVOKED'],
  ] as const)('rejects a %s account at the locked read', async (status, httpStatus, code) => {
    const harness = buildService({ status });

    await expect(harness.service.deactivate('user-id', { currentPassword })).rejects.toMatchObject({
      status: httpStatus,
      response: expect.objectContaining({ code }),
    });
    expect(harness.verifyLogin).not.toHaveBeenCalled();
    expect(harness.lockVendors).not.toHaveBeenCalled();
    expect(client(harness.tx).user.updateMany).not.toHaveBeenCalled();
  });

  it('returns USER_STATE_INVALID when the conditional claim loses a race', async () => {
    const harness = buildService({ claimCount: 0 });

    await expect(harness.service.deactivate('user-id', { currentPassword })).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({ code: 'USER_STATE_INVALID' }),
    });
    expect(client(harness.tx).authToken.updateMany).not.toHaveBeenCalled();
  });

  it('rejects a wrong password without running the guards', async () => {
    const harness = buildService({ passwordVerified: false });

    await expect(harness.service.deactivate('user-id', { currentPassword })).rejects.toMatchObject({
      status: 401,
      response: expect.objectContaining({ code: 'INVALID_CREDENTIALS' }),
    });
    expect(harness.lockVendors).not.toHaveBeenCalled();
  });
});
