import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { createOpaqueToken, hashToken } from './auth-token.service.js';
import type { PasswordHasher } from './password-hasher.js';
import { PasswordResetService } from './password-reset.service.js';

type MockFn = ReturnType<typeof vi.fn>;

interface HarnessOptions {
  lookup?: unknown;
  lockedUser?: unknown;
  currentToken?: unknown;
  claimCount?: number;
  sessionIds?: string[];
}

describe('PasswordResetService', () => {
  const token = createOpaqueToken();
  const tokenHash = hashToken(token);
  const newPassword = 'a-new-long-passphrase-2026';
  const newHash = '$argon2id$new-hash';

  function buildService(options: HarnessOptions = {}): {
    service: PasswordResetService;
    authTokenFindUnique: MockFn;
    passwordHash: MockFn;
    transaction: MockFn;
    lockUser: MockFn;
    claim: MockFn;
    revokeTokens: MockFn;
    updateUser: MockFn;
    lockSessions: MockFn;
    revokeSessions: MockFn;
    revokeSessionTokens: MockFn;
  } {
    const authTokenFindUnique = vi
      .fn()
      .mockResolvedValue(
        options.lookup === undefined
          ? { id: 'token-id', userId: 'user-id', type: 'PASSWORD_RESET' }
          : options.lookup,
      );
    const passwordHash = vi.fn().mockResolvedValue(newHash);
    const transactionAuthTokenFindUnique = vi.fn().mockResolvedValue(
      options.currentToken === undefined
        ? {
            userId: 'user-id',
            type: 'PASSWORD_RESET',
            consumedAt: null,
            revokedAt: null,
            expiresAt: new Date(Date.now() + 60_000),
            createdAt: new Date(Date.now() - 1_000),
          }
        : options.currentToken,
    );
    const claim = vi.fn().mockResolvedValue({ count: options.claimCount ?? 1 });
    const revokeTokens = vi.fn().mockResolvedValue({ count: 0 });
    const updateUser = vi.fn().mockResolvedValue({ id: 'user-id' });
    const lockUser = vi
      .fn()
      .mockResolvedValue(
        options.lockedUser === undefined
          ? [{ id: 'user-id', passwordChangedAt: null }]
          : [options.lockedUser],
      );
    const lockSessions = vi
      .fn()
      .mockResolvedValue((options.sessionIds ?? ['session-1']).map((id) => ({ id })));
    const revokeSessions = vi.fn().mockResolvedValue({ count: 1 });
    const revokeSessionTokens = vi.fn().mockResolvedValue({ count: 1 });

    const tx = {
      $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
        const sql = strings.join(' ');
        if (sql.includes('FROM users')) {
          return lockUser();
        }
        if (sql.includes('FROM sessions')) {
          return lockSessions();
        }
        return [];
      }),
      authToken: { findUnique: transactionAuthTokenFindUnique, updateMany: claim },
      user: { update: updateUser },
      session: { updateMany: revokeSessions },
      sessionToken: { updateMany: revokeSessionTokens },
    } as unknown as Prisma.TransactionClient;

    // The revocation call is a second authToken.updateMany invocation, so it
    // needs a dedicated queue while keeping the claim result deterministic.
    let updateManyCall = 0;
    (tx.authToken as unknown as { updateMany: unknown }).updateMany = vi.fn(
      async (args: { where: { consumedAt?: Date | null }; data: { consumedAt?: Date } }) => {
        updateManyCall += 1;
        if (updateManyCall === 1) {
          return claim(args);
        }
        return revokeTokens(args);
      },
    );

    const transaction = vi.fn(async (callback: (client: Prisma.TransactionClient) => unknown) =>
      callback(tx),
    );
    const prisma = {
      authToken: { findUnique: authTokenFindUnique },
      $transaction: transaction,
    } as unknown as PrismaService;
    const passwordHasher = {
      hash: passwordHash,
      verifyLogin: vi.fn(),
    } as unknown as PasswordHasher;

    const service = new PasswordResetService(prisma, passwordHasher);

    return {
      service,
      authTokenFindUnique,
      passwordHash,
      transaction,
      lockUser,
      claim,
      revokeTokens,
      updateUser,
      lockSessions,
      revokeSessions,
      revokeSessionTokens,
    };
  }

  function expectInvalidToken(promise: Promise<unknown>): Promise<void> {
    return expect(promise).rejects.toMatchObject({
      status: 400,
      response: expect.objectContaining({ code: 'INVALID_TOKEN' }),
    });
  }

  it('stores only the new hash, claims the token, and revokes every session', async () => {
    const harness = buildService({ sessionIds: ['session-1', 'session-2'] });

    await expect(harness.service.resetPassword({ token, newPassword })).resolves.toBeUndefined();

    expect(harness.authTokenFindUnique).toHaveBeenCalledWith({
      where: { tokenHash },
      select: { id: true, userId: true, type: true },
    });
    expect(harness.passwordHash).toHaveBeenCalledWith(newPassword);
    expect(harness.updateUser).toHaveBeenCalledWith({
      where: { id: 'user-id' },
      data: { passwordHash: newHash, passwordChangedAt: expect.any(Date) },
    });
    expect(harness.revokeTokens).toHaveBeenCalledWith({
      where: {
        userId: 'user-id',
        type: 'PASSWORD_RESET',
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: expect.any(Date) },
    });
    expect(harness.revokeSessions).toHaveBeenCalledWith({
      where: { userId: 'user-id', revokedAt: null },
      data: { revokedAt: expect.any(Date), revokedReason: 'PASSWORD_RESET' },
    });
    expect(harness.revokeSessionTokens).toHaveBeenCalledWith({
      where: {
        sessionId: { in: ['session-1', 'session-2'] },
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: expect.any(Date) },
    });
    expect(JSON.stringify(harness.updateUser.mock.calls)).not.toContain(newPassword);
  });

  it.each([
    ['malformed token', { token: 'not-a-token', newPassword }],
    ['unknown token', { token: createOpaqueToken(), newPassword }],
  ])('rejects a %s with the generic error', async (_label, input) => {
    const harness = buildService({ lookup: null });

    await expectInvalidToken(harness.service.resetPassword(input));
    expect(harness.transaction).not.toHaveBeenCalled();
  });

  it('rejects a token with the wrong purpose', async () => {
    const harness = buildService({
      lookup: { id: 'token-id', userId: 'user-id', type: 'EMAIL_VERIFICATION' },
    });

    await expectInvalidToken(harness.service.resetPassword({ token, newPassword }));
  });

  it.each([
    ['consumed', { consumedAt: new Date() }, undefined],
    ['revoked', { revokedAt: new Date() }, undefined],
    ['expired', { expiresAt: new Date(Date.now() - 1_000) }, undefined],
    [
      'superseded by a password change',
      { createdAt: new Date(Date.now() - 60_000) },
      { passwordChangedAt: new Date(Date.now() - 30_000) },
    ],
  ])('rejects a %s token', async (label, tokenPatch, userPatch) => {
    const currentToken = {
      userId: 'user-id',
      type: 'PASSWORD_RESET',
      consumedAt: null,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      createdAt: new Date(Date.now() - 1_000),
      ...tokenPatch,
    };
    const harness = buildService({
      currentToken,
      lockedUser: {
        id: 'user-id',
        passwordChangedAt: userPatch?.passwordChangedAt ?? null,
      },
    });

    await expectInvalidToken(harness.service.resetPassword({ token, newPassword }));
    expect(harness.claim, label).not.toHaveBeenCalled();
  });

  it('rejects a token whose single-use claim loses a race', async () => {
    const harness = buildService({ claimCount: 0 });

    await expectInvalidToken(harness.service.resetPassword({ token, newPassword }));
    expect(harness.updateUser).not.toHaveBeenCalled();
  });
});
