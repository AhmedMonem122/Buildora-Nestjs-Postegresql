import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { EmailService } from '../../infrastructure/email/email.service.js';
import type { AuthTokenService } from './auth-token.service.js';
import { ResendEmailVerificationService } from './resend-email-verification.service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const verifiedEmail = 'buyer@example.test';
const rawToken = 'a'.repeat(43);
const tokenHash = 'b'.repeat(64);

interface HarnessOptions {
  lockedUsers?: Array<{ id: string }>;
  user?: {
    email: string;
    status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
    emailVerifiedAt: Date | null;
  } | null;
  transactionError?: Error;
  issueError?: Error;
}

interface Harness {
  service: ResendEmailVerificationService;
  transaction: ReturnType<typeof vi.fn>;
  lockUser: ReturnType<typeof vi.fn>;
  findUser: ReturnType<typeof vi.fn>;
  issueEmailVerification: ReturnType<typeof vi.fn>;
  revokePrevious: ReturnType<typeof vi.fn>;
  persistHash: ReturnType<typeof vi.fn>;
  sendEmailVerification: ReturnType<typeof vi.fn>;
}

function createHarness(options: HarnessOptions = {}): Harness {
  const lockUser = vi
    .fn()
    .mockResolvedValue(options.lockedUsers === undefined ? [{ id: userId }] : options.lockedUsers);
  const findUser = vi
    .fn()
    .mockResolvedValue(
      options.user === undefined
        ? { email: verifiedEmail, status: 'ACTIVE', emailVerifiedAt: null }
        : options.user,
    );
  const revokePrevious = vi.fn().mockResolvedValue({ count: 0 });
  const persistHash = vi.fn().mockResolvedValue({ id: 'token-id' });
  const issueEmailVerification = vi.fn(async () => {
    if (options.issueError) {
      throw options.issueError;
    }

    await revokePrevious();
    await persistHash({
      data: { userId, type: 'EMAIL_VERIFICATION', tokenHash },
    });

    return {
      token: rawToken,
      tokenHash,
      expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
    };
  });
  const sendEmailVerification = vi.fn().mockResolvedValue(undefined);

  const transaction = vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
    if (options.transactionError) {
      throw options.transactionError;
    }

    return callback({
      $queryRaw: lockUser,
      user: { findUnique: findUser },
      authToken: { updateMany: revokePrevious, create: persistHash },
    });
  });

  const prisma = { $transaction: transaction } as unknown as PrismaService;
  const authTokenService = { issueEmailVerification } as unknown as AuthTokenService;
  const emailService = { sendEmailVerification } as unknown as EmailService;

  return {
    service: new ResendEmailVerificationService(prisma, authTokenService, emailService),
    transaction,
    lockUser,
    findUser,
    issueEmailVerification,
    revokePrevious,
    persistHash,
    sendEmailVerification,
  };
}

describe('ResendEmailVerificationService', () => {
  it('canonicalizes the mailbox, replaces the token, and sends only after commit', async () => {
    const harness = createHarness();

    await expect(harness.service.resend(userId, 'Buyer@Example.Test')).resolves.toBeUndefined();

    expect(harness.findUser).toHaveBeenCalledWith({
      where: { id: userId },
      select: { email: true, status: true, emailVerifiedAt: true },
    });
    expect(harness.issueEmailVerification).toHaveBeenCalledWith(userId, expect.any(Object));
    expect(harness.revokePrevious).toHaveBeenCalledTimes(1);
    expect(harness.persistHash).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId,
        type: 'EMAIL_VERIFICATION',
        tokenHash,
      }),
    });
    expect(JSON.stringify(harness.persistHash.mock.calls)).not.toContain(rawToken);
    expect(harness.sendEmailVerification).toHaveBeenCalledWith({
      userId,
      email: verifiedEmail,
      token: rawToken,
    });
    expect(harness.transaction.mock.invocationCallOrder[0]).toBeLessThan(
      harness.sendEmailVerification.mock.invocationCallOrder[0],
    );
  });

  it('takes the users row lock before any token mutation', async () => {
    const harness = createHarness();

    await harness.service.resend(userId, verifiedEmail);

    expect(harness.lockUser).toHaveBeenCalledTimes(1);
    expect(Array.from(harness.lockUser.mock.calls[0][0] as string[]).join('')).toContain(
      'FOR UPDATE',
    );
    expect(harness.lockUser.mock.invocationCallOrder[0]).toBeLessThan(
      harness.revokePrevious.mock.invocationCallOrder[0],
    );
    expect(harness.lockUser.mock.invocationCallOrder[0]).toBeLessThan(
      harness.persistHash.mock.invocationCallOrder[0],
    );
  });

  it('is a silent no-op for an unknown account', async () => {
    const harness = createHarness({ lockedUsers: [] });

    await expect(harness.service.resend(userId, verifiedEmail)).resolves.toBeUndefined();

    expect(harness.findUser).not.toHaveBeenCalled();
    expect(harness.issueEmailVerification).not.toHaveBeenCalled();
    expect(harness.sendEmailVerification).not.toHaveBeenCalled();
  });

  it('is a silent no-op for an already verified account', async () => {
    const harness = createHarness({
      user: { email: verifiedEmail, status: 'ACTIVE', emailVerifiedAt: new Date() },
    });

    await harness.service.resend(userId, verifiedEmail);

    expect(harness.issueEmailVerification).not.toHaveBeenCalled();
    expect(harness.sendEmailVerification).not.toHaveBeenCalled();
  });

  it.each(['INACTIVE', 'SUSPENDED'] as const)(
    'is a silent no-op for an %s account',
    async (status) => {
      const harness = createHarness({
        user: { email: verifiedEmail, status, emailVerifiedAt: null },
      });

      await harness.service.resend(userId, verifiedEmail);

      expect(harness.issueEmailVerification).not.toHaveBeenCalled();
      expect(harness.sendEmailVerification).not.toHaveBeenCalled();
    },
  );

  it('is a silent no-op when the mailbox belongs to a different account', async () => {
    const harness = createHarness();

    await harness.service.resend(userId, 'other@example.test');

    expect(harness.issueEmailVerification).not.toHaveBeenCalled();
    expect(harness.sendEmailVerification).not.toHaveBeenCalled();
  });

  it('never sends email when the transaction fails', async () => {
    const failure = new Error('database failure');
    const harness = createHarness({ transactionError: failure });

    await expect(harness.service.resend(userId, verifiedEmail)).rejects.toBe(failure);

    expect(harness.sendEmailVerification).not.toHaveBeenCalled();
  });

  it('never sends email when token issuance fails inside the transaction', async () => {
    const failure = new Error('issue failure');
    const harness = createHarness({ issueError: failure });

    await expect(harness.service.resend(userId, verifiedEmail)).rejects.toBe(failure);

    expect(harness.sendEmailVerification).not.toHaveBeenCalled();
  });
});
