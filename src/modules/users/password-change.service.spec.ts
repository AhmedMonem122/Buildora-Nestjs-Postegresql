import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { PasswordHasher } from '../auth/password-hasher.js';
import { PasswordChangeService } from './password-change.service.js';
import type { ChangePasswordDto } from './dto/change-password.dto.js';

type MockFn = ReturnType<typeof vi.fn>;

describe('PasswordChangeService', () => {
  const dto: ChangePasswordDto = {
    currentPassword: 'a-long-current-passphrase',
    newPassword: 'a-new-long-passphrase-2026',
  };
  const newHash = '$argon2id$new-hash';

  function buildService(verified = true): {
    service: PasswordChangeService;
    transaction: MockFn;
    lockUser: MockFn;
    lockSessions: MockFn;
    hash: MockFn;
    verifyLogin: MockFn;
    tx: Prisma.TransactionClient;
  } {
    const lockUser = vi
      .fn()
      .mockResolvedValue([{ id: 'user-id', passwordHash: '$argon2id$current-hash' }]);
    const lockSessions = vi.fn().mockResolvedValue([{ id: 'other-session' }]);
    const tx = {
      $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
        const sql = strings.join(' ');
        return sql.includes('FROM sessions') ? lockSessions() : lockUser();
      }),
      user: { update: vi.fn().mockResolvedValue({ id: 'user-id' }) },
      authToken: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      session: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      sessionToken: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    } as unknown as Prisma.TransactionClient;
    const transaction = vi.fn(async (callback: (client: Prisma.TransactionClient) => unknown) =>
      callback(tx),
    );
    const prisma = { $transaction: transaction } as unknown as PrismaService;
    const hash = vi.fn().mockResolvedValue(newHash);
    const verifyLogin = vi.fn().mockResolvedValue(verified);
    const passwordHasher = { hash, verifyLogin } as unknown as PasswordHasher;
    const service = new PasswordChangeService(prisma, passwordHasher);

    return { service, transaction, lockUser, lockSessions, hash, verifyLogin, tx };
  }

  function client(
    tx: Prisma.TransactionClient,
  ): Record<string, Record<string, ReturnType<typeof vi.fn>>> {
    return tx as unknown as Record<string, Record<string, ReturnType<typeof vi.fn>>>;
  }

  it('updates the hash, revokes reset tokens, and preserves the caller session', async () => {
    const harness = buildService();

    await expect(
      harness.service.changePassword('user-id', 'current-session', dto),
    ).resolves.toBeUndefined();

    expect(harness.verifyLogin).toHaveBeenCalledWith('$argon2id$current-hash', dto.currentPassword);
    expect(harness.lockUser.mock.invocationCallOrder[0]).toBeLessThan(
      harness.lockSessions.mock.invocationCallOrder[0],
    );
    expect(client(harness.tx).user.update).toHaveBeenCalledWith({
      where: { id: 'user-id' },
      data: { passwordHash: newHash, passwordChangedAt: expect.any(Date) },
    });
    expect(client(harness.tx).authToken.updateMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-id',
        type: 'PASSWORD_RESET',
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: expect.any(Date) },
    });
    expect(client(harness.tx).session.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-id', id: { not: 'current-session' }, revokedAt: null },
      data: { revokedAt: expect.any(Date), revokedReason: 'PASSWORD_CHANGED' },
    });
    expect(client(harness.tx).sessionToken.updateMany).toHaveBeenCalledWith({
      where: {
        sessionId: { in: ['other-session'] },
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('rejects a wrong current password without writing', async () => {
    const harness = buildService(false);

    await expect(
      harness.service.changePassword('user-id', 'current-session', dto),
    ).rejects.toMatchObject({
      status: 401,
      response: expect.objectContaining({ code: 'INVALID_CREDENTIALS' }),
    });
    expect(client(harness.tx).user.update).not.toHaveBeenCalled();
    expect(client(harness.tx).session.updateMany).not.toHaveBeenCalled();
  });

  it('rejects an over-size current password before verification', async () => {
    const harness = buildService();

    await expect(
      harness.service.changePassword('user-id', 'current-session', {
        ...dto,
        currentPassword: 'x'.repeat(129),
      }),
    ).rejects.toMatchObject({
      status: 400,
      response: expect.objectContaining({ code: 'PASSWORD_POLICY_VIOLATION' }),
    });
    expect(harness.verifyLogin).not.toHaveBeenCalled();
    expect(client(harness.tx).user.update).not.toHaveBeenCalled();
  });
});
