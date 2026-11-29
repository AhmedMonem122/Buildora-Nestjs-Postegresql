import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RateLimitStore, type RateLimitDecision } from './rate-limit.store.js';

interface CounterRow {
  counter: number;
  windowExpiresAt: Date;
}

/**
 * Distributed fixed-window counter backed by the externally managed
 * `rate_limit_counters` table (§6.18/§12.10). The increment and window reset are
 * one atomic statement, so concurrent application instances cannot race.
 */
@Injectable()
export class PostgresRateLimitStore extends RateLimitStore {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async consume(
    key: string,
    limit: number,
    windowMs: number,
    now = Date.now(),
  ): Promise<RateLimitDecision> {
    const currentTime = new Date(now);
    const windowExpiresAt = new Date(now + windowMs);

    const rows = await this.prisma.$queryRaw<CounterRow[]>`
      INSERT INTO rate_limit_counters AS c
             (bucket_key, window_started_at, window_expires_at, counter)
      VALUES (${key}, ${currentTime}, ${windowExpiresAt}, 1)
      ON CONFLICT (bucket_key) DO UPDATE
         SET counter = CASE WHEN c.window_expires_at <= ${currentTime}
                            THEN 1 ELSE c.counter + 1 END,
             window_started_at = CASE WHEN c.window_expires_at <= ${currentTime}
                            THEN ${currentTime} ELSE c.window_started_at END,
             window_expires_at = CASE WHEN c.window_expires_at <= ${currentTime}
                            THEN ${windowExpiresAt} ELSE c.window_expires_at END
      RETURNING counter, window_expires_at AS "windowExpiresAt"
    `;

    const row = rows[0];

    if (!row) {
      // A successful INSERT ... RETURNING always yields one row; absence means
      // the driver returned an unusable result, so callers must fail closed.
      throw new Error('Rate-limit counter update returned no row.');
    }

    const count = Number(row.counter);

    return {
      allowed: count <= limit,
      limit,
      remaining: Math.max(0, limit - count),
      resetAt: new Date(row.windowExpiresAt).getTime(),
    };
  }
}
