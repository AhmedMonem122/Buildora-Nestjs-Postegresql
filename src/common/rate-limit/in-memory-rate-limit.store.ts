import { Injectable } from '@nestjs/common';
import { RateLimitStore, type RateLimitDecision } from './rate-limit.store.js';

/**
 * Maximum number of client keys kept in memory before expired entries are
 * swept. The cap keeps a burst of unique clients from growing the map without
 * bound on a long-lived instance.
 */
const MAX_TRACKED_KEYS = 10_000;

interface Counter {
  count: number;
  resetAt: number;
}

/** Single-process fixed-window counter used only for development and tests. */
@Injectable()
export class InMemoryRateLimitStore extends RateLimitStore {
  private readonly counters = new Map<string, Counter>();

  consume(key: string, limit: number, windowMs: number, now = Date.now()): RateLimitDecision {
    const existing = this.counters.get(key);
    const isExpired = existing === undefined || existing.resetAt <= now;
    const counter: Counter = isExpired ? { count: 0, resetAt: now + windowMs } : existing;

    counter.count += 1;
    this.counters.set(key, counter);
    this.evictIfNeeded(now);

    return {
      allowed: counter.count <= limit,
      limit,
      remaining: Math.max(0, limit - counter.count),
      resetAt: counter.resetAt,
    };
  }

  private evictIfNeeded(now: number): void {
    if (this.counters.size <= MAX_TRACKED_KEYS) {
      return;
    }

    for (const [key, counter] of this.counters) {
      if (counter.resetAt <= now) {
        this.counters.delete(key);
      }
    }

    // Still over the cap: drop the oldest tracked keys. JavaScript maps keep
    // insertion order, so the first keys are the least recently created.
    while (this.counters.size > MAX_TRACKED_KEYS) {
      const oldestKey = this.counters.keys().next().value;

      if (oldestKey === undefined) {
        return;
      }

      this.counters.delete(oldestKey);
    }
  }
}
