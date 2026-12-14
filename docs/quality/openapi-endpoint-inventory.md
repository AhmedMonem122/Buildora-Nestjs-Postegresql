# OpenAPI Endpoint Inventory

Source of truth: deployed `/docs-json` (read-only GET), compared against the actual
NestJS controllers in `src/modules/`. Generated `2026-12-14`.

## Summary

| Metric | Value |
| --- | --- |
| Total documented paths | 87 |
| Total endpoint operations (methods) | 105 |
| Endpoints covered by automated API/e2e tests | Partially (auth + health + cart) |
| Endpoints with no automated coverage | Majority (catalog, inventory, orders, payments, coupons, etc.) |
| Swagger vs. controller discrepancies found | 1 (fixed) |

## Discrepancies fixed

| # | Route | Issue | Fix |
| --- | --- | --- | --- |
| 1 | `POST /api/v1/payments/webhooks/{provider}` | Controller is `@Public()`, but class-level `@ApiBearerAuth()` caused Swagger to document it as bearer-authenticated. | Moved `@ApiBearerAuth()` from the class level to only the authenticated methods (`capture`, `refund`, `reconcileRefund`), leaving the webhook methods correctly unauthenticated in OpenAPI. |
| 2 | `POST /api/v1/payments/refunds/{refundId}/reconcile` | Missing `@ApiBearerAuth()` on a guarded admin method. | Added `@ApiBearerAuth()`. |

## Endpoint inventory

### Health

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/health` | No | — | Liveness probe. No DB access. |
| GET | `/api/v1/health/ready` | No | — | Readiness probe. Verifies PostgreSQL reachability. |

### Authentication

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/auth/register` | No | — | Creates ACTIVE user + email-verification token. |
| POST | `/api/v1/auth/verify-email` | No | — | Consumes single-use verification token. |
| POST | `/api/v1/auth/resend-verification` | Yes | bearer | Privacy-preserving no-op for unknown/ineligible accounts. |
| POST | `/api/v1/auth/forgot-password` | No | — | Always 202; no account state disclosed. |
| POST | `/api/v1/auth/reset-password` | No | — | Consumes PASSWORD_RESET token; revokes sessions. |
| POST | `/api/v1/auth/login` | No | — | Row-locked credential verification; issues session + refresh token. |
| POST | `/api/v1/auth/refresh` | No | — | Refresh-token rotation under session lock. CSRF guard in cookie mode. |
| GET | `/api/v1/auth/csrf` | No | — | Recovers cookie-mode CSRF token. |
| POST | `/api/v1/auth/logout` | Yes | bearer | `@AllowRevokedSession()` for idempotent logout. |
| POST | `/api/v1/auth/logout-all` | Yes | bearer | Revokes all user sessions. |

### Users

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/users/me` | Yes | — | Authenticated user profile. |
| PATCH | `/api/v1/users/me` | Yes | — | Whitelisted fields only (firstName, lastName, phone, avatarUrl). |
| PATCH | `/api/v1/users/me/password` | Yes | — | Verifies current password; revokes other sessions. |
| DELETE | `/api/v1/users/me` | Yes | — | Reversible deactivation; last-owner/admin guards. |

### Vendors

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/vendors` | Yes | — | Create vendor + OWNER role + membership atomically. |
| POST | `/api/v1/vendors/{vendorId}/listings` | Yes | — | VendorAuthorizationGuard + membership check. |
| GET | `/api/v1/vendors/{vendorId}/listings` | Yes | — | List vendor listings. |
| GET | `/api/v1/vendors/{vendorId}/listings/{listingId}` | Yes | — | Retrieve one listing. |
| PATCH | `/api/v1/vendors/{vendorId}/listings/{listingId}/status` | Yes | — | Update listing status. |
| DELETE | `/api/v1/vendors/{vendorId}/listings/{listingId}` | Yes | — | Delete listing (204). |
| GET | `/api/v1/vendors/{vendorId}/shipping-rates` | Yes | `vendor.read` | List shipping rates. |
| PUT | `/api/v1/vendors/{vendorId}/shipping-rates/{currency}` | Yes | `vendor.update` | Upsert shipping rate. |
| DELETE | `/api/v1/vendors/{vendorId}/shipping-rates/{currency}` | Yes | `vendor.update` | Delete shipping rate (204). |
| GET | `/api/v1/vendors/{vendorId}/orders/{vendorOrderId}/shipment` | Yes | — | Get shipment. |
| POST | `/api/v1/vendors/{vendorId}/orders/{vendorOrderId}/shipment` | Yes | — | Create shipment. |
| PATCH | `/api/v1/vendors/{vendorId}/orders/{vendorOrderId}/shipment` | Yes | — | Update shipment status. |

### Catalog

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/catalog/categories` | No | — | Public category tree. |
| POST | `/api/v1/catalog/categories` | Yes | `platform.catalog.manage` | Create category. |
| GET | `/api/v1/catalog/categories/admin` | Yes | `platform.catalog.manage` | Admin list (tree/flat). |
| GET | `/api/v1/catalog/categories/{id}` | Yes | `platform.catalog.manage` | Retrieve category. |
| PATCH | `/api/v1/catalog/categories/{id}` | Yes | `platform.catalog.manage` | Rename category. |
| PATCH | `/api/v1/catalog/categories/{id}/status` | Yes | `platform.catalog.manage` | Change status. |
| PATCH | `/api/v1/catalog/categories/{id}/parent` | Yes | `platform.catalog.manage` | Reparent category. |
| POST | `/api/v1/catalog/attributes` | Yes | `platform.catalog.manage` | Create attribute. |
| GET | `/api/v1/catalog/attributes` | Yes | `platform.catalog.manage` | List attributes. |
| GET | `/api/v1/catalog/attributes/{id}` | Yes | `platform.catalog.manage` | Retrieve attribute. |
| PATCH | `/api/v1/catalog/attributes/{id}` | Yes | `platform.catalog.manage` | Update attribute. |
| POST | `/api/v1/catalog/attributes/{id}/options` | Yes | `platform.catalog.manage` | Add option. |
| POST | `/api/v1/catalog/attributes/{attributeId}/categories/{categoryId}` | Yes | `platform.catalog.manage` | Assign attribute to category. |
| DELETE | `/api/v1/catalog/attributes/{attributeId}/categories/{categoryId}` | Yes | `platform.catalog.manage` | Unassign (204). |
| POST | `/api/v1/catalog/products` | Yes | `platform.catalog.manage` | Create product. |
| GET | `/api/v1/catalog/products` | Yes | `platform.catalog.manage` | List products. |
| GET | `/api/v1/catalog/products/{id}` | Yes | `platform.catalog.manage` | Retrieve product. |
| PATCH | `/api/v1/catalog/products/{id}` | Yes | `platform.catalog.manage` | Update product (DRAFT only). |
| POST | `/api/v1/catalog/products/{id}/additional-categories/{categoryId}` | Yes | `platform.catalog.manage` | Add category (201). |
| DELETE | `/api/v1/catalog/products/{id}/additional-categories/{categoryId}` | Yes | `platform.catalog.manage` | Remove category (204). |
| POST | `/api/v1/catalog/products/{id}/publish` | Yes | `platform.catalog.manage` | Publish product. |
| POST | `/api/v1/catalog/products/{id}/archive` | Yes | `platform.catalog.manage` | Archive product. |
| POST | `/api/v1/catalog/products/{id}/restore` | Yes | `platform.catalog.manage` | Restore to DRAFT. |
| PUT | `/api/v1/catalog/products/{productId}/variants/defining-attributes` | Yes | `platform.catalog.manage` | Set defining attributes. |
| GET | `/api/v1/catalog/products/{productId}/variants/defining-attributes` | Yes | `platform.catalog.manage` | Get defining attributes. |
| GET | `/api/v1/catalog/products/{productId}/variants` | Yes | `platform.catalog.manage` | List variants. |
| POST | `/api/v1/catalog/products/{productId}/variants` | Yes | `platform.catalog.manage` | Create variant (201). |
| GET | `/api/v1/catalog/products/{productId}/variants/{variantId}` | Yes | `platform.catalog.manage` | Retrieve variant. |
| PATCH | `/api/v1/catalog/products/{productId}/variants/{variantId}` | Yes | `platform.catalog.manage` | Update variant (DRAFT product only). |
| PATCH | `/api/v1/catalog/products/{productId}/variants/{variantId}/status` | Yes | `platform.catalog.manage` | Change variant status. |

### Inventory

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/vendors/{vendorId}/listings/{listingId}/inventory` | Yes | membership | Get inventory. |
| POST | `/api/v1/vendors/{vendorId}/listings/{listingId}/inventory` | Yes | membership | Set inventory (201). |
| PATCH | `/api/v1/vendors/{vendorId}/listings/{listingId}/inventory/adjust` | Yes | membership | Adjust by delta. |

### Cart

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/cart` | Yes | — | Get current user cart. |
| POST | `/api/v1/cart/items` | Yes | — | Add item (201 default). |
| PATCH | `/api/v1/cart/items/{itemId}` | Yes | — | Update quantity. |
| DELETE | `/api/v1/cart/items/{itemId}` | Yes | — | Remove item. |
| DELETE | `/api/v1/cart` | Yes | — | Clear cart. |

### Orders

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/orders/checkout` | Yes | — | Checkout cart; creates Parent Order + VendorOrders + Payment. |
| GET | `/api/v1/orders` | Yes | — | List user orders. |
| POST | `/api/v1/orders/{id}/cancel` | Yes | — | Cancel order (201 default). |
| GET | `/api/v1/orders/{id}` | Yes | — | Get order (ownership-scoped). |

### Payments

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/payments/orders/{orderId}/capture` | Yes | — | Create/capture payment (idempotent). |
| POST | `/api/v1/payments/orders/{orderId}/refund` | Yes | — | Full refund. |
| POST | `/api/v1/payments/refunds/{refundId}/reconcile` | Yes | `platform.admin.manage` | Reconcile uncertain Stripe refund. |
| POST | `/api/v1/payments/webhooks/{provider}` | No | — | Generic/mock webhook; signature verified. |
| POST | `/stripe/webhook` | No | — | Stripe webhook (excluded from global API prefix); signature verified. |

### Coupons

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/coupons` | Yes | `platform.admin.view` | List coupons. |
| POST | `/api/v1/coupons` | Yes | `platform.admin.manage` | Create coupon. |
| PATCH | `/api/v1/coupons/{id}/deactivate` | Yes | `platform.admin.manage` | Deactivate coupon. |

### Notifications

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/notifications` | Yes | — | List user notifications. |
| PATCH | `/api/v1/notifications/{id}/read` | Yes | — | Mark read. |
| POST | `/api/v1/notifications/read-all` | Yes | — | Mark all read (204). |

### Messaging

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/conversations` | Yes | — | Create conversation (201). |
| GET | `/api/v1/conversations` | Yes | — | List conversations. |
| GET | `/api/v1/conversations/{id}` | Yes | — | Get conversation + participants. |
| GET | `/api/v1/conversations/{id}/messages` | Yes | — | Paginated messages (cursor). |
| POST | `/api/v1/conversations/{id}/messages` | Yes | — | Send message (201). |
| POST | `/api/v1/conversations/{id}/read` | Yes | — | Mark read (204). |
| GET | `/api/v1/conversations/{id}/participants` | Yes | — | List participants. |

### RFQ

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/rfq/requests` | Yes | — | Create RFQ request (201). |
| GET | `/api/v1/rfq/requests` | Yes | — | List my RFQ requests. |
| GET | `/api/v1/rfq/requests/{id}` | Yes | — | Get RFQ request. |
| POST | `/api/v1/rfq/requests/{id}/quotes` | Yes | — | Submit quote (201). |
| PATCH | `/api/v1/rfq/requests/{id}/quotes/{quoteId}/accept` | Yes | — | Accept quote (204). |
| PATCH | `/api/v1/rfq/requests/{id}/close` | Yes | — | Close RFQ (204). |

### Reviews

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/reviews/items/{orderItemId}` | Yes | — | Create review (requires completed order). |
| GET | `/api/v1/reviews` | Yes | — | List user reviews. |

### Storage

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/storage/upload` | Yes | — | Upload file (user-scoped, 201). |
| GET | `/api/v1/storage/signed-url` | Yes | — | Create signed download URL. |
| DELETE | `/api/v1/storage` | Yes | — | Delete file (204). |

### Jobs

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/jobs/run` | No | `x-job-worker-secret` header | Process pending background jobs (worker trigger). |

### Admin

| Method | Route | Auth | Roles | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/admin/dashboard` | Yes | `platform.admin.view` | Read-only dashboard. |
| GET | `/api/v1/admin/users` | Yes | `platform.admin.view` | List users. |
| GET | `/api/v1/admin/users/{id}` | Yes | `platform.admin.view` | Get user. |
| POST | `/api/v1/admin/users/{id}/suspend` | Yes | `platform.admin.manage` | Suspend user. |
| POST | `/api/v1/admin/users/{id}/reactivate` | Yes | `platform.admin.manage` | Reactivate user. |
| GET | `/api/v1/admin/vendors` | Yes | `platform.admin.view` | List vendors. |
| GET | `/api/v1/admin/orders` | Yes | `platform.admin.view` | List orders. |
| GET | `/api/v1/admin/payments` | Yes | `platform.admin.view` | List payments. |
| GET | `/api/v1/admin/refunds` | Yes | `platform.admin.view` | List refunds. |
| GET | `/api/v1/admin/shipments` | Yes | `platform.admin.view` | List shipments. |
| GET | `/api/v1/admin/catalog` | Yes | `platform.admin.view` | Catalog visibility. |
| GET | `/api/v1/admin/security-events` | Yes | `platform.admin.view` | Security events. |

## Authentication and authorization notes

- The `JwtAuthGuard` is global (`APP_GUARD`), so every route requires a valid Bearer access token unless marked `@Public()`.
- `@Public()` routes: health, auth register/verify/resend/forgot/reset/login/refresh/csrf, public categories, jobs/run, payments webhooks.
- Platform authorization uses `PlatformAuthorizationGuard` + `RequirePlatformPermission(key)`.
- Vendor authorization uses `VendorAuthorizationGuard` + `RequireVendorMembership()` / `RequireVendorPermission(key)`.
- Ownership checks are enforced server-side in services (e.g. orders scoped to `userId`, listings scoped to `vendorId`).

## Testing coverage per endpoint

Automated API/e2e coverage exists for:
- Health (liveness, readiness, rate-limit headers, standard error envelope).
- Auth (register, login, refresh, logout, password reset, email verification, CSRF, rate limiting).
- Users (me, profile update, password change, deactivation).
- Cart (get, add, update, remove, clear — with auth + validation cases).

Endpoints WITHOUT automated API coverage (static inspection / unit-tested service logic only):
- All catalog admin endpoints.
- All vendor listing and shipping-rate endpoints.
- Inventory endpoints.
- Orders (checkout, cancel, get).
- Payments (capture, refund, reconcile, webhooks).
- Coupons, notifications, messaging, RFQ, reviews, storage, admin, jobs.

## Rate-limit behavior

- Global fixed-window rate limit (default 100 requests per window per route).
- Auth routes use `FailClosedRateLimit()` with dedicated budgets (`AUTH_LOGIN_RATE_LIMITS`, etc.).
- Throttled responses: `429 TOO_MANY_REQUESTS` with `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` and `Retry-After`.
- Rate-limit store is memory by default; `postgres` available via `AUTH_RATE_LIMIT_STORE=postgres`.
