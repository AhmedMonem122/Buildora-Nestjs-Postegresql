/**
 * Centralized, stable PostgreSQL transaction-level advisory lock key for the
 * Category tree. Every category mutation (create, rename, reparent, status
 * change) acquires this single lock before any category row lock. The value
 * fits in PostgreSQL's bigint range and is intentionally a normal JavaScript
 * safe integer so it can be bound without bigint serialization concerns.
 */
export const CATEGORY_TREE_ADVISORY_LOCK_KEY = 7385473829103847;

export const CATEGORY_NAME_MAX_LENGTH = 120;
