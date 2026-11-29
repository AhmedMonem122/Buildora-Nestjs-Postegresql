import type { ConfigService } from '@nestjs/config';
import type { Prisma } from '../../generated/prisma/client.js';
import { hashToken } from './auth-token.service.js';
import { SessionService } from './session.service.js';

const DAY_MS = 86_400_000;
const now = new Date('2026-11-29T12:00:00.000Z');

interface Harness {
  service: SessionService;
  tx: Prisma.TransactionClient;
  findMany: ReturnType<typeof vi.fn>;
  sessionCreate: ReturnType<typeof vi.fn>;
  tokenCreate: ReturnType<typeof vi.fn>;
  sessionUpdateMany: ReturnType<typeof vi.fn>;
  tokenUpdateMany: ReturnType<typeof vi.fn>;
}

function createHarness(liveSessionIds: string[] = []): Harness {
  const configService = {
    getOrThrow: vi.fn().mockReturnValue({
      refreshIdleTtlDays: 30,
      absoluteTtlDays: 90,
      touchIntervalSeconds: 300,
      maxSessionsPerUser: 3,
    }),
  } as unknown as ConfigService;

  const findMany = vi.fn().mockResolvedValue(liveSessionIds.map((id) => ({ id })));
  const sessionCreate = vi
    .fn()
    .mockImplementation(({ data }) => Promise.resolve({ id: 'new-session', ...data }));
  const tokenCreate = vi
    .fn()
    .mockImplementation(({ data }) => Promise.resolve({ id: 'new-token', ...data }));
  const sessionUpdateMany = vi.fn().mockResolvedValue({ count: 0 });
  const tokenUpdateMany = vi.fn().mockResolvedValue({ count: 0 });

  const tx = {
    session: { findMany, create: sessionCreate, updateMany: sessionUpdateMany },
    sessionToken: { create: tokenCreate, updateMany: tokenUpdateMany },
  } as unknown as Prisma.TransactionClient;

  return {
    service: new SessionService(configService),
    tx,
    findMany,
    sessionCreate,
    tokenCreate,
    sessionUpdateMany,
    tokenUpdateMany,
  };
}

describe('SessionService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('creates a 30/90-day session and stores only the refresh-token hash', async () => {
    const harness = createHarness();
    const refreshToken = 'opaque-refresh-token';

    const created = await harness.service.createLoginSession(harness.tx, 'user-id', refreshToken, {
      ipAddress: '203.0.113.7',
      userAgent: 'test-agent',
    });

    const sessionData = harness.sessionCreate.mock.calls[0][0].data;
    const tokenData = harness.tokenCreate.mock.calls[0][0].data;

    expect(sessionData).toMatchObject({ userId: 'user-id', ipAddress: '203.0.113.7' });
    expect(sessionData.expiresAt.getTime() - now.getTime()).toBeLessThanOrEqual(30 * DAY_MS);
    expect(sessionData.absoluteExpiresAt.getTime() - now.getTime()).toBeLessThanOrEqual(
      90 * DAY_MS,
    );
    expect(tokenData).toMatchObject({
      sessionId: 'new-session',
      tokenHash: hashToken(refreshToken),
    });
    expect(JSON.stringify(tokenData)).not.toContain(refreshToken);
    expect(created.idleTtlSeconds).toBe(30 * 86_400);
  });

  it('evicts least-recently-active sessions deterministically before creating a new one', async () => {
    const harness = createHarness(['oldest', 'second', 'third', 'newest']);

    await harness.service.createLoginSession(harness.tx, 'user-id', 'token', {});

    expect(harness.findMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-id',
        revokedAt: null,
        expiresAt: { gt: expect.any(Date) },
        absoluteExpiresAt: { gt: expect.any(Date) },
      },
      orderBy: [{ lastActiveAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    expect(harness.sessionUpdateMany).toHaveBeenCalledWith({
      where: { id: { in: ['oldest', 'second'] }, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(harness.tokenUpdateMany).toHaveBeenCalledWith({
      where: {
        sessionId: { in: ['oldest', 'second'] },
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: expect.any(Date) },
    });
    expect(harness.sessionUpdateMany.mock.invocationCallOrder[0]).toBeLessThan(
      harness.tokenUpdateMany.mock.invocationCallOrder[0],
    );
    expect(harness.sessionCreate.mock.invocationCallOrder[0]).toBeGreaterThan(
      harness.tokenUpdateMany.mock.invocationCallOrder[0],
    );
  });

  it('rejects invalid IP addresses instead of persisting them', async () => {
    const harness = createHarness();

    await harness.service.createLoginSession(harness.tx, 'user-id', 'token', {
      ipAddress: 'not-an-ip',
      userAgent: 'x'.repeat(600),
    });

    expect(harness.sessionCreate.mock.calls[0][0].data).toMatchObject({
      ipAddress: null,
      userAgent: 'x'.repeat(512),
    });
  });
});
