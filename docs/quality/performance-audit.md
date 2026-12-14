# Performance Audit

Buildora NestJS backend — performance review findings and recommendations.
Generated `2026-12-14`. Scope: source code (`src/`), database access patterns (Prisma), rate limiting, concurrency controls.

## Methodology

- Static inspection of service methods for N+1 query risks, missing indexes, blocking operations, and transaction boundaries.
- Review of Prisma usage (`$transaction`, `include`, `select`, `findUnique`, `findMany`).
- Review of rate-limit and session locking patterns.
- Review of external-call handling (Stripe, Supabase, Brevo) for timeouts/circuit breakers.

## Findings

### Positive observations

| Area | Observation |
| --- | --- |
| Session locking | Credential verification and refresh-token rotation use row locking (`SELECT ... FOR UPDATE` via Prisma) to prevent race conditions. |
| Transactions | Multi-step writes (vendor creation, checkout) wrapped in `$transaction` for atomicity. |
| Projection | Many read paths use `select`/`include` to fetch only required fields. |
| Rate limiting | Fixed-window rate limiter with per-route budgets; auth routes use fail-closed budgets. |
| Cursor pagination | Messaging list supports cursor-based pagination. |
| Idempotency | Payment capture supports idempotency keys to avoid duplicate charges on retry. |

### Pre-existing (observed, not fixed)

| ID | Severity | Location | Issue | Recommendation |
| --- | --- | --- | --- | --- |
| PERF-01 | Informational | `src/modules/payments/payments.service.ts` | Stripe calls may lack explicit timeouts; slow Stripe responses can block request threads. | Configure Stripe client timeouts; consider circuit breaker for payment provider. |
| PERF-02 | Informational | `src/modules/notifications` | Email provider (Brevo) calls are synchronous within request flow; high latency can increase response times. | Move email sending to background job queue where user-facing latency matters. |
| PERF-03 | Informational | Rate-limit store | Default in-memory store is not shared across instances and is lost on restart. | Use `AUTH_RATE_LIMIT_STORE=postgres` in production multi-instance deploys. |
| PERF-04 | Informational | Prisma query inspection | No explicit missing-index analysis performed; review slow-query logs after load testing. | Add `EXPLAIN ANALYZE` review for hot paths (orders, listings, conversations). |

## Concurrency controls

- Session row locking on login/logout/refresh to prevent token replay races.
- `$transaction` for vendor+member creation and checkout flow.
- Inventory adjust uses delta-based updates (avoid read-modify-write races where possible).

## External integrations

| Provider | Usage | Risk | Mitigation status |
| --- | --- | --- | --- |
| Stripe | Payment capture/refund/webhooks | Latency, outage | Idempotency keys; signature verification; no observed timeout config |
| Supabase | File storage (signed URLs, upload/delete) | Latency, outage | User-scoped bucket; no observed circuit breaker |
| Brevo | Email (verification, password reset) | Latency | Synchronous in request flow; candidate for background jobs |
| Neon (PostgreSQL) | Primary database | Connection pool exhaustion | Prisma connection pooling; readiness probe verifies reachability |

## Recommendations

1. Configure explicit timeouts on Stripe/Supabase/Brevo clients; add circuit breakers for payment provider.
2. Offload Brevo email sends to a background job (jobs/run endpoint exists for worker-triggered processing).
3. Enable postgres-backed rate-limit store for production.
4. Run load tests on hot paths (checkout, login, webhook) and add missing DB indexes based on `EXPLAIN ANALYZE`.
5. Monitor `RateLimit-Remaining` exhaustion and 429 rates as early-warning signals.
