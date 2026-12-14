# Test Coverage Report

Buildora NestJS backend — test coverage summary.
Generated `2026-12-14`.

## Test suites

| Suite | Config | Files | Tests | Status |
| --- | --- | --- | --- | --- |
| Unit | `vitest.config.ts` | 79 | 730 | All pass |
| API/E2E | `vitest.config.e2e.ts` | 17 | 140 | All pass |
| Integration | `vitest.config.integration.ts` | (separate) | — | Not run locally (requires live PostgreSQL + credentials) |

## Coverage (unit suite, v8)

| Metric | Value |
| --- | --- |
| Statements | 78.29% (2955 / 3774) |
| Branches | 65.38% (1598 / 2444) |
| Functions | 80.11% (536 / 669) |
| Lines | 79.87% (2882 / 3608) |

## Coverage by module (statements / branches / functions / lines)

| Module | Stmts | Branch | Funcs | Lines |
| --- | --- | --- | --- | --- |
| common/auth | 95.74 | 91.75 | 96.15 | 95.71 |
| common/constants | 100 | 50 | 100 | 100 |
| common/filters | 82.45 | 61.11 | 88.88 | 83.92 |
| common/money | 88.59 | 73.52 | 100 | 90.19 |
| common/rate-limit | 88.05 | 75.43 | 80 | 88.46 |
| config | 82.48 | 81.69 | 67.44 | 82.38 |
| modules/auth | ~95 | ~92 | ~96 | ~95 |
| modules/cart | 100 | 100 | 100 | 100 |
| modules/coupons | 100 | 100 | 100 | 100 |
| modules/inventory | 84.78 | 65 | 100 | 84.78 |
| modules/jobs | 95.23 | 81.39 | 100 | 95.23 |
| modules/messaging | 56.38 | 60 | 60 | 58.62 |
| modules/notifications | 80 | 41.66 | 85.71 | 84.21 |
| modules/orders | 84.68 | 73.33 | 86.36 | 88.94 |
| modules/payments | 66.39 | 57.31 | 75 | 68.62 |
| modules/realtime | 16.66 | 0 | 0 | 16.66 |
| modules/reviews | 100 | 92.85 | 100 | 100 |
| modules/rfq | 48.21 | 35.71 | 75 | 48.21 |
| modules/shipping | 68.33 | 64.4 | 80 | 80 |
| modules/storage | 92.68 | 82.5 | 100 | 92.68 |
| modules/users | 86.06 | 66.1 | 88.88 | 85.47 |
| modules/vendors | 93.72 | 86.78 | 92.98 | 93.62 |

## Low-coverage hot spots (priority for additional tests)

| Module | File | Statements | Lines uncovered |
| --- | --- | --- | --- |
| modules/realtime | `realtime.service.ts` | 16.66% | 18-38 |
| modules/rfq | `rfq.service.ts` | 48.21% | 33, 140, 145-149 |
| modules/messaging | `messaging.service.ts` | 56.38% | ...32, 238, 306-309 |
| modules/notifications | `email.service.ts` | 54.16% | 74-104 |
| modules/payments | `payments.service.ts` | 66.39% | ...1086, 1132-1171 |
| modules/users | `user.service.ts` | 75% | ...95, 101, 108-116 |

## New tests added this pass

- `src/modules/cart/cart.service.spec.ts` — 100% cart service coverage.
- `src/modules/coupons/coupons.service.spec.ts` — 100% coupons service coverage.
- `src/modules/reviews/reviews.service.spec.ts` — 100% reviews service coverage.
- `src/modules/storage/storage.service.spec.ts` — 92.68% storage service coverage.
- `test/cart.e2e-spec.ts` — 8 cart API tests (auth + validation).
- Deleted `src/modules/inventory/debug.spec.ts` (non-asserting).

## Limitations

- No local PostgreSQL or Docker → integration tests cannot run locally; they require live Neon credentials and are gated in CI.
- E2E tests mock Prisma/services rather than hitting a real DB; they validate request/response contracts, guards, and validation, not end-to-end persistence.
- Coverage figures reflect the unit suite only; e2e coverage is not merged into the v8 report.

## How to regenerate

```
npm run test:cov       # unit tests + coverage
npm run test:e2e       # API/e2e tests
npm run test           # unit tests only
```
