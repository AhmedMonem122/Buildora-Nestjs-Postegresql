import { SetMetadata } from '@nestjs/common';

export const RATE_LIMIT_METADATA_KEY = 'rate-limit';
export const SKIP_RATE_LIMIT_METADATA_KEY = 'rate-limit:skip';
export const RATE_LIMIT_TARGETS_METADATA_KEY = 'rate-limit:targets';
export const FAIL_CLOSED_RATE_LIMIT_METADATA_KEY = 'rate-limit:fail-closed';

export interface RateLimitOptions {
  /** Maximum number of requests allowed per client in the window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

export type RateLimitSubject = 'ip' | 'body.email' | 'body.token' | 'session-token' | 'auth.user';

export interface RateLimitTarget extends RateLimitOptions {
  /** Counter scope; paired with a hashed, subject-specific value by the guard. */
  scope: string;
  /** Where the guard reads the counter subject from the HTTP request. */
  subject: RateLimitSubject;
}

/**
 * Overrides the global rate limit for a route or controller.
 *
 * @example
 * ```ts
 * @RateLimit({ limit: 5, windowMs: 60_000 })
 * @Post('login')
 * login() {}
 * ```
 */
export const RateLimit = (options: RateLimitOptions): MethodDecorator =>
  SetMetadata(RATE_LIMIT_METADATA_KEY, options);

/**
 * Applies several cumulative rate limits to one route, for example per-IP and
 * per-canonical-email login limits. All counters use the shared
 * `RateLimitService`; this is metadata, not a second limiter implementation.
 */
export const RateLimitTargets = (targets: readonly RateLimitTarget[]): MethodDecorator =>
  SetMetadata(RATE_LIMIT_TARGETS_METADATA_KEY, targets);

/**
 * Marks credential/invitation routes where a limiter failure must return 503
 * rather than allow unbounded attempts (§12.10). Non-credential reads keep the
 * availability-first fail-open behaviour.
 */
export const FailClosedRateLimit = (): MethodDecorator =>
  SetMetadata(FAIL_CLOSED_RATE_LIMIT_METADATA_KEY, true);

/**
 * Disables rate limiting for a route or controller. Use only where a request
 * cannot be abused, for example an idempotent health probe.
 */
export const SkipRateLimit = (): MethodDecorator => SetMetadata(SKIP_RATE_LIMIT_METADATA_KEY, true);
