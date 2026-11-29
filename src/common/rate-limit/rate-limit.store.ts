export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Epoch milliseconds at which the current window ends. */
  resetAt: number;
}

/**
 * Shared counter contract for the global rate-limit guard. `consume` is atomic
 * in every implementation; the memory variant is single-process and the
 * Postgres variant uses one `INSERT ... ON CONFLICT ... RETURNING` statement.
 */
export abstract class RateLimitStore {
  abstract consume(
    key: string,
    limit: number,
    windowMs: number,
    now?: number,
  ): RateLimitDecision | Promise<RateLimitDecision>;
}
