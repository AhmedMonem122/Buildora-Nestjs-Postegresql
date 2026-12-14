# Security Audit

Buildora NestJS backend — security review findings and recommendations.
Generated `2026-12-14`. Scope: source code (`src/`), OpenAPI docs, auth/authorization guards, rate limiting, input validation.

## Methodology

- Static inspection of controllers, DTOs (class-validator), guards, services.
- Comparison of `@Public()` routes vs. Swagger `@ApiBearerAuth()` decorators.
- Review of session/token handling, ownership checks, admin permissions, webhook signature verification.
- Review of error envelopes for information leakage.

## Findings

### Fixed during this pass

| ID | Severity | Location | Issue | Resolution |
| --- | --- | --- | --- | --- |
| SEC-01 | Medium | `src/modules/payments/payments.controller.ts` | Class-level `@ApiBearerAuth()` documented the `@Public()` webhook (`POST /payments/webhooks/{provider}`) as bearer-authenticated in Swagger, inviting unnecessary auth headers and confusing API consumers. | Moved `@ApiBearerAuth()` to only authenticated methods (`capture`, `refund`, `reconcileRefund`); webhook methods correctly unauthenticated in OpenAPI. |
| SEC-02 | Low | `src/modules/payments/payments.controller.ts` | `POST /payments/refunds/{refundId}/reconcile` is admin-guarded but lacked `@ApiBearerAuth()`, so Swagger omitted bearer requirement. | Added `@ApiBearerAuth()` to the method. |

### Pre-existing (observed, not fixed)

| ID | Severity | Location | Issue | Recommendation |
| --- | --- | --- | --- | --- |
| SEC-03 | Informational | Global `JwtAuthGuard` (`APP_GUARD`) | All routes require auth unless `@Public()`. Correct by design; verify every sensitive route is covered by a guard or explicit `@Public()`. | Audit new routes for missing guards before merge. |
| SEC-04 | Informational | DTOs with `@IsUUID(7)` | `listingId` requires UUID v7; some tests historically used v4 IDs, causing `400` validation failures. | Document UUID version requirement in API docs; test fixtures must use v7. |
| SEC-05 | Informational | Rate-limit store | Default store is in-memory; `postgres` available via `AUTH_RATE_LIMIT_STORE=postgres`. In-memory state does not survive restarts and is not shared across replicas. | Use postgres-backed store in multi-instance deployments. |
| SEC-06 | Informational | Error envelopes | Validation errors return field-level messages; confirm no stack traces or DB internals leak in production `NODE_ENV=production`. | Ensure `HttpExceptionFilter` sanitizes errors in production. |

## Authentication & authorization

- `JwtAuthGuard` registered globally (`APP_GUARD`) → every route is protected by default.
- `@Public()` explicitly marks exempt routes: health, auth flows (register/login/refresh/forgot/reset/verify/resend/csrf), public categories, jobs/run, payments webhooks.
- `PlatformAuthorizationGuard` enforces `RequirePlatformPermission(key)` (e.g. `platform.admin.view`, `platform.catalog.manage`).
- `VendorAuthorizationGuard` enforces `RequireVendorMembership()` / `RequireVendorPermission(key)`.
- Ownership checks enforced server-side in services (orders scoped to `userId`, listings scoped to `vendorId`, notifications scoped to user).
- Session handling: row-locked credential verification, refresh-token rotation under session lock, CSRF guard in cookie mode, `@AllowRevokedSession()` for idempotent logout, logout-all revokes all user sessions.

## Input validation

- All mutating endpoints use class-validator DTOs (`IsUUID(7)`, `IsInt`, `Min`, `IsEmail`, `MinLength`, etc.).
- Validation failures return `400` with field-level messages; no stack traces exposed.
- Whitelisted field updates only (e.g. `PATCH /users/me` allows `firstName`, `lastName`, `phone`, `avatarUrl`).

## Webhook security

- `POST /payments/webhooks/{provider}` and `POST /stripe/webhook` are `@Public()`.
- Signatures verified server-side before state mutation.
- No bearer token required (by design — webhooks are provider-initiated).

## Recommendations

1. Add automated API tests for authz cases on vendor listing, orders, payments capture/refund, coupons, admin endpoints (currently unit-tested at service level only).
2. Enable postgres-backed rate-limit store for production multi-instance deploys.
3. Periodically re-swagger diff after adding new routes to catch `@ApiBearerAuth()`/`@Public()` drift (caught SEC-01/SEC-02 this way).
4. Keep `FORCE_HTTPS` / secure cookie flags enabled in production for session/CSRF cookies.
