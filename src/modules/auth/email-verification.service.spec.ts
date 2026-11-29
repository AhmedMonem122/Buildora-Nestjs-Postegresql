import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { hashToken } from './auth-token.service.js';
import { EmailVerificationService } from './email-verification.service.js';

const token = 'a'.repeat(43);
const tokenHash = hashToken(token);
const userId = '11111111-1111-4111-8111-111111111111';
const tokenId = '22222222-2222-4222-8222-222222222222';

interface HarnessOptions {
  lookup?: { id: string; userId: string; type: string } | null;
  lockedUsers?: Array<{ id: string; status: string }>;
  current?: {
    type: string;
    consumedAt: Date | null;
    revokedAt: Date | null;
    expiresAt: Date;
  };
  claimCounts?: number[];
  userUpdateCount?: number;
}

interface Harness {
  service: EmailVerificationService;
  lookupToken: ReturnType<typeof vi.fn>;
  lockUser: ReturnType<typeof vi.fn>;
  reReadToken: ReturnType<typeof vi.fn>;
  claimToken: ReturnType<typeof vi.fn>;
  updateUser: ReturnType<typeof vi.fn>;
  transaction: ReturnType<typeof vi.fn>;
}

function createHarness(options: HarnessOptions = {}): Harness {
  const lookupToken = vi
    .fn()
    .mockResolvedValue(
      options.lookup === undefined
        ? { id: tokenId, userId, type: 'EMAIL_VERIFICATION' }
        : options.lookup,
    );
  const lockUser = vi
    .fn()
    .mockResolvedValue(
      options.lockedUsers === undefined ? [{ id: userId, status: 'ACTIVE' }] : options.lockedUsers,
    );
  const reReadToken = vi.fn().mockResolvedValue(
    options.current ?? {
      type: 'EMAIL_VERIFICATION',
      consumedAt: null,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    },
  );
  const claimCounts = options.claimCounts ?? [1];
  const claimToken = vi.fn();
  claimCounts.forEach((count) => claimToken.mockResolvedValueOnce({ count }));
  claimToken.mockResolvedValue({ count: 0 });
  const updateUser = vi.fn().mockResolvedValue({ count: options.userUpdateCount ?? 1 });
  const transaction = vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
    callback({
      $queryRaw: lockUser,
      authToken: { findUnique: reReadToken, updateMany: claimToken },
      user: { updateMany: updateUser },
    }),
  );
  const prisma = {
    authToken: { findUnique: lookupToken },
    $transaction: transaction,
  } as unknown as PrismaService;

  return {
    service: new EmailVerificationService(prisma),
    lookupToken,
    lockUser,
    reReadToken,
    claimToken,
    updateUser,
    transaction,
  };
}

async function expectInvalidToken(promise: Promise<unknown>): Promise<void> {
  const error = await promise.catch((caught: unknown) => caught);

  expect(error).toMatchObject({
    status: 400,
    response: { code: 'INVALID_TOKEN' },
  });
}

describe('EmailVerificationService', () => {
  it('consumes a valid token and marks the user email verified without changing status', async () => {
    const harness = createHarness();

    await harness.service.verifyEmail(token);

    expect(harness.lookupToken).toHaveBeenCalledWith({
      where: { tokenHash },
      select: { id: true, userId: true, type: true },
    });
    expect(harness.lockUser).toHaveBeenCalledTimes(1);
    expect(harness.claimToken).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: tokenId, consumedAt: null, revokedAt: null }),
        data: { consumedAt: expect.any(Date) },
      }),
    );
    expect(harness.updateUser).toHaveBeenCalledWith({
      where: { id: userId, emailVerifiedAt: null },
      data: { emailVerifiedAt: expect.any(Date) },
    });
    expect(harness.transaction).toHaveBeenCalledTimes(1);
  });

  it('rejects a malformed token before any database lookup', async () => {
    const harness = createHarness();

    await expectInvalidToken(harness.service.verifyEmail('short'));
    expect(harness.lookupToken).not.toHaveBeenCalled();
    expect(harness.transaction).not.toHaveBeenCalled();
  });

  it('rejects an unknown token hash', async () => {
    const harness = createHarness({ lookup: null });

    await expectInvalidToken(harness.service.verifyEmail(token));
    expect(harness.transaction).not.toHaveBeenCalled();
  });

  it('rejects a token with the wrong purpose', async () => {
    const harness = createHarness({
      lookup: { id: tokenId, userId, type: 'PASSWORD_RESET' },
    });

    await expectInvalidToken(harness.service.verifyEmail(token));
    expect(harness.transaction).not.toHaveBeenCalled();
  });

  it('rejects a re-read token with the wrong purpose under the lock', async () => {
    const harness = createHarness({
      current: {
        type: 'PASSWORD_RESET',
        consumedAt: null,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    await expectInvalidToken(harness.service.verifyEmail(token));
    expect(harness.claimToken).not.toHaveBeenCalled();
  });

  it('rejects an expired token', async () => {
    const harness = createHarness({
      current: {
        type: 'EMAIL_VERIFICATION',
        consumedAt: null,
        revokedAt: null,
        expiresAt: new Date(Date.now() - 1),
      },
    });

    await expectInvalidToken(harness.service.verifyEmail(token));
    expect(harness.claimToken).not.toHaveBeenCalled();
  });

  it('rejects a consumed token', async () => {
    const harness = createHarness({
      current: {
        type: 'EMAIL_VERIFICATION',
        consumedAt: new Date(),
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    await expectInvalidToken(harness.service.verifyEmail(token));
    expect(harness.claimToken).not.toHaveBeenCalled();
  });

  it('rejects a revoked token', async () => {
    const harness = createHarness({
      current: {
        type: 'EMAIL_VERIFICATION',
        consumedAt: null,
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    await expectInvalidToken(harness.service.verifyEmail(token));
    expect(harness.claimToken).not.toHaveBeenCalled();
  });

  it('rejects an ineligible account state', async () => {
    const harness = createHarness({
      lockedUsers: [{ id: userId, status: 'SUSPENDED' }],
    });

    await expectInvalidToken(harness.service.verifyEmail(token));
    expect(harness.reReadToken).not.toHaveBeenCalled();
    expect(harness.updateUser).not.toHaveBeenCalled();
  });

  it('rejects a missing account', async () => {
    const harness = createHarness({ lockedUsers: [] });

    await expectInvalidToken(harness.service.verifyEmail(token));
    expect(harness.updateUser).not.toHaveBeenCalled();
  });

  it('fails when the conditional claim loses the race', async () => {
    const harness = createHarness({ claimCounts: [0] });

    await expectInvalidToken(harness.service.verifyEmail(token));
    expect(harness.updateUser).not.toHaveBeenCalled();
  });

  it('allows only one winner among concurrent claims', async () => {
    const harness = createHarness({ claimCounts: [1, 0] });

    const results = await Promise.allSettled([
      harness.service.verifyEmail(token),
      harness.service.verifyEmail(token),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(harness.claimToken).toHaveBeenCalledTimes(2);
    expect(harness.updateUser).toHaveBeenCalledTimes(1);
  });

  it('never passes the raw token into database calls', async () => {
    const harness = createHarness();

    await harness.service.verifyEmail(token);

    const calls = [
      harness.lookupToken.mock.calls,
      harness.lockUser.mock.calls,
      harness.reReadToken.mock.calls,
      harness.claimToken.mock.calls,
      harness.updateUser.mock.calls,
    ];

    expect(JSON.stringify(calls)).not.toContain(token);
    expect(JSON.stringify(calls)).toContain(tokenHash);
  });
});
