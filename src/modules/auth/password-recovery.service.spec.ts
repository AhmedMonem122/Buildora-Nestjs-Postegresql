import type { ConfigService } from '@nestjs/config';
import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { EmailService } from '../../infrastructure/email/email.service.js';
import type { AuthTokenService } from './auth-token.service.js';
import { PasswordRecoveryService } from './password-recovery.service.js';

type MockFn = ReturnType<typeof vi.fn>;

describe('PasswordRecoveryService', () => {
  const email = 'Buyer@Example.test';
  const canonicalEmail = 'buyer@example.test';

  function buildService(overrides: {
    findUser?: unknown;
    lockedUser?: unknown;
    issuedToken?: string;
  }): {
    service: PasswordRecoveryService;
    findUnique: MockFn;
    transaction: MockFn;
    lockUser: MockFn;
    issuePasswordReset: MockFn;
    sendPasswordReset: MockFn;
  } {
    const findUnique = vi.fn().mockResolvedValue(overrides.findUser);
    const lockUser = vi
      .fn()
      .mockResolvedValue(overrides.lockedUser === undefined ? [] : [overrides.lockedUser]);
    const tx = { $queryRaw: lockUser } as unknown as Prisma.TransactionClient;
    const transaction = vi.fn(async (callback: (client: Prisma.TransactionClient) => unknown) =>
      callback(tx),
    );
    const issuePasswordReset = vi.fn().mockResolvedValue({
      token: overrides.issuedToken ?? 'issued-reset-token',
    });
    const sendPasswordReset = vi.fn().mockResolvedValue(undefined);
    const configService = {
      getOrThrow: vi.fn().mockReturnValue({
        forgotPasswordFloorMs: 0,
        forgotPasswordJitterMs: 0,
      }),
    } as unknown as ConfigService;

    const prisma = {
      user: { findUnique },
      $transaction: transaction,
    } as unknown as PrismaService;
    const authTokenService = { issuePasswordReset } as unknown as AuthTokenService;
    const emailService = { sendPasswordReset } as unknown as EmailService;
    const service = new PasswordRecoveryService(
      prisma,
      authTokenService,
      emailService,
      configService,
    );

    return { service, findUnique, transaction, lockUser, issuePasswordReset, sendPasswordReset };
  }

  it('issues and delivers a reset token only for an ACTIVE account after commit', async () => {
    const { service, findUnique, transaction, issuePasswordReset, sendPasswordReset } =
      buildService({
        findUser: { id: 'user-id' },
        lockedUser: { id: 'user-id', status: 'ACTIVE', email: canonicalEmail },
        issuedToken: 'raw-reset-token',
      });

    await expect(service.forgotPassword(email)).resolves.toBeUndefined();

    expect(findUnique).toHaveBeenCalledWith({
      where: { email: canonicalEmail },
      select: { id: true },
    });
    expect(issuePasswordReset).toHaveBeenCalledWith('user-id', expect.anything());
    expect(sendPasswordReset).toHaveBeenCalledWith({
      userId: 'user-id',
      email: canonicalEmail,
      token: 'raw-reset-token',
    });
    expect(transaction.mock.invocationCallOrder[0]).toBeLessThan(
      sendPasswordReset.mock.invocationCallOrder[0],
    );
  });

  it.each([
    ['unknown email', undefined, undefined],
    ['inactive account', { id: 'user-id' }, { id: 'user-id', status: 'INACTIVE' }],
    ['suspended account', { id: 'user-id' }, { id: 'user-id', status: 'SUSPENDED' }],
  ])('takes the silent branch for %s', async (_label, findUser, lockedUser) => {
    const { service, transaction, issuePasswordReset, sendPasswordReset } = buildService({
      findUser,
      lockedUser,
    });

    await expect(service.forgotPassword(email)).resolves.toBeUndefined();

    expect(issuePasswordReset).not.toHaveBeenCalled();
    expect(sendPasswordReset).not.toHaveBeenCalled();
    if (findUser === undefined) {
      expect(transaction).not.toHaveBeenCalled();
    }
  });

  it('does not put the raw token into persisted token data', async () => {
    const { service, issuePasswordReset } = buildService({
      findUser: { id: 'user-id' },
      lockedUser: { id: 'user-id', status: 'ACTIVE', email: canonicalEmail },
      issuedToken: 'raw-reset-token',
    });

    await service.forgotPassword(email);

    expect(JSON.stringify(issuePasswordReset.mock.calls)).not.toContain('raw-reset-token');
  });
});
