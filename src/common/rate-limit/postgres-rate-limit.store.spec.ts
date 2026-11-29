import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { PostgresRateLimitStore } from './postgres-rate-limit.store.js';

function createStore(rows: Array<{ counter: number; windowExpiresAt: Date }>): {
  store: PostgresRateLimitStore;
  queryRaw: ReturnType<typeof vi.fn>;
} {
  const queryRaw = vi.fn().mockResolvedValue(rows);
  const prisma = { $queryRaw: queryRaw } as unknown as PrismaService;

  return { store: new PostgresRateLimitStore(prisma), queryRaw };
}

describe('PostgresRateLimitStore', () => {
  it('passes the hashed bucket key and bound parameters to one atomic statement', async () => {
    const now = new Date('2026-11-29T12:00:00.000Z');
    const resetAt = new Date(now.getTime() + 900_000);
    const { store, queryRaw } = createStore([{ counter: 6, windowExpiresAt: resetAt }]);

    const decision = await store.consume('login-email:900000:abc123', 5, 900_000, now.getTime());

    expect(decision).toEqual({
      allowed: false,
      limit: 5,
      remaining: 0,
      resetAt: resetAt.getTime(),
    });
    expect(queryRaw).toHaveBeenCalledTimes(1);

    const sqlArguments = queryRaw.mock.calls[0].map((value: unknown) =>
      typeof value === 'string' ? value : JSON.stringify(value),
    );

    expect(sqlArguments.join(' ')).toContain('INSERT INTO rate_limit_counters');
    expect(sqlArguments.join(' ')).toContain('ON CONFLICT');
    expect(sqlArguments.join(' ')).toContain('login-email:900000:abc123');
    expect(sqlArguments.join(' ')).toContain(now.toISOString());
    expect(sqlArguments.join(' ')).toContain(resetAt.toISOString());
  });

  it('throws when the database returns no counter row', async () => {
    const { store } = createStore([]);

    await expect(store.consume('scope:key', 10, 60_000)).rejects.toThrow(/no row/);
  });
});
