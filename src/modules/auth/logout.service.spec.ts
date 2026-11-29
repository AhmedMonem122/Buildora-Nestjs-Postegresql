import { ERROR_CODES } from '../../common/constants/error-codes.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { LogoutService } from './logout.service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const sessionId = '22222222-2222-4222-8222-222222222222';
const otherSessionId = '33333333-3333-4333-8333-333333333333';

type MockFn = ReturnType<typeof vi.fn>;

interface HarnessOptions {
  rawResults?: unknown[][];
  currentSession?: {
    revokedAt: Date | null;
    expiresAt: Date;
    absoluteExpiresAt: Date;
  } | null;
  sessionUpdateCount?: number;
  transactionError?: Error;
}

interface Harness {
  service: LogoutService;
  prisma: { $transaction: MockFn };
  tx: {
    $queryRaw: MockFn;
    session: { findUnique: MockFn; updateMany: MockFn };
    sessionToken: { updateMany: MockFn; create: MockFn };
  };
}

function activeSession(
  overrides: Partial<NonNullable<HarnessOptions['currentSession']>> = {},
): NonNullable<HarnessOptions['currentSession']> {
  return {
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    absoluteExpiresAt: new Date(Date.now() + 3_600_000),
    ...overrides,
  };
}

function createHarness(options: HarnessOptions = {}): Harness {
  const rawResults = options.rawResults ?? [[{ id: sessionId }]];
  let rawCall = 0;
  const tx = {
    $queryRaw: vi.fn().mockImplementation(() => Promise.resolve(rawResults[rawCall++])),
    session: {
      findUnique: vi
        .fn()
        .mockResolvedValue(
          options.currentSession === undefined ? activeSession() : options.currentSession,
        ),
      updateMany: vi.fn().mockResolvedValue({ count: options.sessionUpdateCount ?? 1 }),
    },
    sessionToken: {
      updateMany: vi.fn().mockResolvedValue({ count: 2 }),
      create: vi.fn(),
    },
  };
  const prisma = {
    $transaction: vi.fn().mockImplementation(async (callback: (client: typeof tx) => unknown) => {
      if (options.transactionError) {
        throw options.transactionError;
      }

      return callback(tx);
    }),
  };

  return {
    service: new LogoutService(prisma as unknown as PrismaService),
    prisma,
    tx,
  };
}

describe('LogoutService', () => {
  it('revokes the current session and its unconsumed tokens under a session lock', async () => {
    const h = createHarness();

    await h.service.logout(userId, sessionId);

    expect(h.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(h.tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(String(h.tx.$queryRaw.mock.calls[0][0])).toContain('FOR UPDATE');
    expect(h.tx.session.updateMany).toHaveBeenCalledWith({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: expect.any(Date), revokedReason: 'LOGOUT' },
    });
    expect(h.tx.sessionToken.updateMany).toHaveBeenCalledWith({
      where: { sessionId, consumedAt: null, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(h.tx.sessionToken.create).not.toHaveBeenCalled();
  });

  it('treats a repeated or pruned logout as a successful zero-row outcome', async () => {
    const h = createHarness({
      rawResults: [[]],
      sessionUpdateCount: 0,
    });

    await expect(h.service.logout(userId, sessionId)).resolves.toBeUndefined();
    expect(h.tx.session.updateMany).not.toHaveBeenCalled();
    expect(h.tx.sessionToken.updateMany).not.toHaveBeenCalled();

    const repeated = createHarness({ sessionUpdateCount: 0 });
    await expect(repeated.service.logout(userId, sessionId)).resolves.toBeUndefined();
    expect(repeated.tx.session.updateMany).toHaveBeenCalled();
    expect(repeated.tx.sessionToken.create).not.toHaveBeenCalled();
  });

  it('does not modify an unrelated session when logging out one session', async () => {
    const h = createHarness();

    await h.service.logout(userId, sessionId);

    expect(h.tx.session.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: sessionId }) }),
    );
    expect(JSON.stringify(h.tx.session.updateMany.mock.calls)).not.toContain(otherSessionId);
  });

  it('does not issue credentials or write on a failed logout transaction', async () => {
    const failure = new Error('database unavailable');
    const h = createHarness({ transactionError: failure });

    await expect(h.service.logout(userId, sessionId)).rejects.toBe(failure);
    expect(h.tx.session.updateMany).not.toHaveBeenCalled();
    expect(h.tx.sessionToken.create).not.toHaveBeenCalled();
  });

  it('locks the user before sessions and revokes every live session on logout-all', async () => {
    const h = createHarness({
      rawResults: [
        [{ id: userId }],
        [{ id: sessionId }],
        [{ id: otherSessionId }, { id: sessionId }],
      ],
      sessionUpdateCount: 2,
    });

    await expect(h.service.logoutAll(userId, sessionId)).resolves.toBe(2);

    const queries = h.tx.$queryRaw.mock.calls.map((call) => String(call[0]));

    expect(h.tx.$queryRaw).toHaveBeenCalledTimes(3);
    expect(queries[0]).toContain('FROM users');
    expect(queries[0]).toContain('FOR UPDATE');
    expect(queries[1]).toContain('FROM sessions');
    expect(queries[1]).toContain('FOR UPDATE');
    expect(queries[2]).toContain('FROM sessions');
    expect(queries[2]).toContain('ORDER BY id');
    expect(queries[2]).toContain('FOR UPDATE');
    expect(h.tx.session.updateMany).toHaveBeenCalledWith({
      where: { id: { in: [otherSessionId, sessionId] }, userId, revokedAt: null },
      data: { revokedAt: expect.any(Date), revokedReason: 'LOGOUT_ALL' },
    });
    expect(h.tx.sessionToken.updateMany).toHaveBeenCalledWith({
      where: {
        sessionId: { in: [otherSessionId, sessionId] },
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: expect.any(Date) },
    });
    expect(h.tx.sessionToken.create).not.toHaveBeenCalled();
  });

  it('rejects logout-all when the current session was revoked concurrently', async () => {
    const h = createHarness({
      rawResults: [[{ id: userId }], [{ id: sessionId }]],
      currentSession: activeSession({ revokedAt: new Date() }),
    });

    await expect(h.service.logoutAll(userId, sessionId)).rejects.toMatchObject({
      response: { code: ERROR_CODES.SESSION_REVOKED },
    });
    expect(h.tx.session.updateMany).not.toHaveBeenCalled();
    expect(h.tx.sessionToken.updateMany).not.toHaveBeenCalled();
  });

  it('rejects logout-all when the current session expired between guard and lock', async () => {
    const h = createHarness({
      rawResults: [[{ id: userId }], [{ id: sessionId }]],
      currentSession: activeSession({ expiresAt: new Date(Date.now() - 1_000) }),
    });

    await expect(h.service.logoutAll(userId, sessionId)).rejects.toMatchObject({
      response: { code: ERROR_CODES.SESSION_EXPIRED },
    });
  });

  it('rejects logout-all when the authenticated user no longer exists', async () => {
    const h = createHarness({ rawResults: [[]] });

    await expect(h.service.logoutAll(userId, sessionId)).rejects.toMatchObject({
      response: { code: ERROR_CODES.SESSION_REVOKED },
    });
    expect(h.tx.session.findUnique).not.toHaveBeenCalled();
  });
});
