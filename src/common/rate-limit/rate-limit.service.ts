import { Injectable } from '@nestjs/common';
import { InMemoryRateLimitStore } from './in-memory-rate-limit.store.js';

export type { RateLimitDecision } from './rate-limit.store.js';

/**
 * Backwards-compatible name for the development-only store. The global guard
 * depends on `RateLimitStore`, which is selected from validated configuration
 * in `AppModule`.
 */
@Injectable()
export class RateLimitService extends InMemoryRateLimitStore {}
