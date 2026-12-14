# Manual API Test Plan

Buildora NestJS backend — manual smoke/exploratory test plan for critical commerce endpoints.
Generated `2026-12-14`. Run against a clean test/staging environment (not production) with mocked external providers where noted.

## Test environment prerequisites

- Deployed application reachable at `BASE_URL` (e.g. `https://buildora-nestjs-postegresql.vercel.app`).
- `BASE_URL/docs-json` reachable (read-only OpenAPI inventory).
- Valid JWT access token `ACCESS_TOKEN` obtained via login.
- External integrations mocked/isolated: Stripe (test keys / mock webhook), Supabase (test bucket), Brevo (test API key), Neon (test DB).
- `POST /stripe/webhook` is excluded from the global `/api/v1` prefix — test it at its raw path.

## Test case conventions

| Header | Notes |
| --- | --- |
| `Authorization: Bearer <ACCESS_TOKEN>` | Required on all non-`@Public()` routes (global `JwtAuthGuard`). |
| `Content-Type: application/json` | Required on all body-bearing requests. |
| Envelope shape | Successful responses: `{ success: true, data: ... }`. Errors: `{ success: false, error: { code, message, ... } }`. |
| Rate limit | Throttled responses return `429` with `RateLimit-*` and `Retry-After` headers. |

---

## 1. Health

### H1 — Liveness
```
GET /api/v1/health
```
Expected: `200 OK`, no auth required, no DB dependency.

### H2 — Readiness
```
GET /api/v1/health/ready
```
Expected: `200 OK` when PostgreSQL reachable; `503` otherwise.

### H3 — Rate-limit headers present
Expected: `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` on health responses.

---

## 2. Authentication

### A1 — Register (happy path)
```
POST /api/v1/auth/register
{ "email": "...", "password": "...", "firstName": "...", "lastName": "..." }
```
Expected: `201`, user created ACTIVE, email-verification token issued, no tokens leaked in body.

### A2 — Register duplicate email
Same payload as A1 twice. Expected: second call `409` or `400`, generic message (no email enumeration).

### A3 — Login valid credentials
```
POST /api/v1/auth/login
{ "email": "...", "password": "..." }
```
Expected: `200`, access token + refresh token in body or secure cookie.

### A4 — Login invalid password
Wrong password for existing email. Expected: `401`, generic message, no user existence disclosure.

### A5 — Login unknown email
Expected: `401`, same generic message as A4 (no enumeration).

### A6 — Refresh token rotation
```
POST /api/v1/auth/refresh
{ "refreshToken": "<from A3>" }
```
Expected: `200`, new access + refresh token; old refresh token revoked.

### A7 — Logout (single session)
```
POST /api/v1/auth/logout
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `204`, access token revoked; subsequent `/api/v1/users/me` with same token `401`.

### A8 — Logout all
```
POST /api/v1/auth/logout-all
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `204`, all user sessions revoked.

### A9 — Forgot password
```
POST /api/v1/auth/forgot-password
{ "email": "..." }
```
Expected: `202` for both existing and non-existing emails (no enumeration). Token sent out-of-band via Brevo (mocked).

### A10 — Reset password
```
POST /api/v1/auth/reset-password
{ "token": "<from A9 email>", "password": "..." }
```
Expected: `200`, password rotated, all other sessions revoked.

### A11 — Verify email
```
POST /api/v1/auth/verify-email
{ "token": "<from A1 email>" }
```
Expected: `200`, email marked verified; second use of same token `400`/single-use enforced.

### A12 — Resend verification
```
POST /api/v1/auth/resend-verification
Authorization: Bearer <UNVERIFIED_TOKEN>
```
Expected: `202`, privacy-preserving no-op for unknown/ineligible accounts.

### A13 — CSRF recovery (cookie mode)
```
GET /api/v1/auth/csrf
```
Expected: `200`, CSRF token returned for cookie-based clients.

### A14 — Auth rate limiting
Repeated login attempts on same route. Expected: `429` after budget exhausted, with `Retry-After`.

---

## 3. Users

### U1 — Get own profile
```
GET /api/v1/users/me
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `200`, profile fields only (no password hash, no refresh tokens).

### U2 — Update profile (whitelisted fields)
```
PATCH /api/v1/users/me
{ "firstName": "...", "lastName": "...", "phone": "...", "avatarUrl": "..." }
```
Expected: `200`, updated fields reflected; attempts to set `role`/`isAdmin` ignored.

### U3 — Change password
```
PATCH /api/v1/users/me/password
{ "currentPassword": "...", "newPassword": "..." }
```
Expected: `200`, old password verified, all other sessions revoked.

### U4 — Deactivate own account
```
DELETE /api/v1/users/me
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `200`/`204`, account deactivated (reversible), subsequent requests `401`.

---

## 4. Cart

### C1 — Get empty cart
```
GET /api/v1/cart
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `200`, `{ success: true, data: { items: [], ... } }`.

### C2 — Add item (happy path)
```
POST /api/v1/cart/items
Authorization: Bearer <ACCESS_TOKEN>
{ "listingId": "<valid UUID v7>", "quantity": 1 }
```
Expected: `201`, item added with envelope `{ success: true, data: { ... } }`.

### C3 — Add item invalid quantity
`quantity: 0` or negative. Expected: `400` validation error.

### C4 — Add item invalid listingId
`listingId` not a UUID v7. Expected: `400` validation error.

### C5 — Update item quantity
```
PATCH /api/v1/cart/items/<itemId>
Authorization: Bearer <ACCESS_TOKEN>
{ "quantity": 3 }
```
Expected: `200`, quantity updated.

### C6 — Remove item
```
DELETE /api/v1/cart/items/<itemId>
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `204`.

### C7 — Clear cart
```
DELETE /api/v1/cart
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `204`, cart empty thereafter.

### C8 — Cart without auth
```
GET /api/v1/cart
```
Expected: `401` (global `JwtAuthGuard`).

---

## 5. Orders

### O1 — Checkout (happy path)
```
POST /api/v1/orders/checkout
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `201`, creates Parent Order + VendorOrder(s) + Payment; cart cleared; Stripe payment intent created/mocked.

### O2 — Checkout empty cart
Expected: `400`, cart must contain items.

### O3 — List own orders
```
GET /api/v1/orders
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `200`, only orders owned by the calling user.

### O4 — Get own order
```
GET /api/v1/orders/<orderId>
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `200` if owner, `403`/`404` if another user's order.

### O5 — Cancel order
```
POST /api/v1/orders/<orderId>/cancel
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `201`, order status `CANCELLED`, payment refunded/voided (mocked).

---

## 6. Payments

### P1 — Capture payment
```
POST /api/v1/payments/orders/<orderId>/capture
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `201`, idempotent capture (same `idempotency-key` returns same result).

### P2 — Refund
```
POST /api/v1/payments/orders/<orderId>/refund
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `201`, refund created; status reflects Stripe/mock state.

### P3 — Reconcile refund (admin)
```
POST /api/v1/payments/refunds/<refundId>/reconcile
Authorization: Bearer <ADMIN_TOKEN>
```
Expected: `200`, Stripe/mock state reconciled; non-admin `403`.

### P4 — Webhook (unauthenticated)
```
POST /api/v1/payments/webhooks/stripe
{ ... }  // Stripe event payload + valid signature header
```
Expected: `200`, signature verified, payment/refund state updated; no Bearer token required (`@Public()`).

### P5 — Stripe webhook raw path
```
POST /stripe/webhook
{ ... }
```
Expected: `200`, same handling as P4 outside the `/api/v1` prefix.

---

## 7. Coupons (admin)

### CP1 — List coupons
```
GET /api/v1/coupons
Authorization: Bearer <ADMIN_TOKEN>
```
Expected: `200`, requires `platform.admin.view`.

### CP2 — Create coupon
```
POST /api/v1/coupons
Authorization: Bearer <ADMIN_TOKEN>
{ "code": "...", "type": "percent|fixed", "value": ..., ... }
```
Expected: `201`, requires `platform.admin.manage`.

### CP3 — Deactivate coupon
```
PATCH /api/v1/coupons/<id>/deactivate
Authorization: Bearer <ADMIN_TOKEN>
```
Expected: `200`, requires `platform.admin.manage`.

### CP4 — Non-admin access denied
Any coupon endpoint with a regular user token → `403`.

---

## 8. Catalog (public + admin)

### K1 — Public category tree
```
GET /api/v1/catalog/categories
```
Expected: `200`, no auth required.

### K2 — Create category (admin)
```
POST /api/v1/catalog/categories
Authorization: Bearer <ADMIN_TOKEN>
```
Expected: `201`, requires `platform.catalog.manage`.

---

## 9. Vendors / Listings

### V1 — Create vendor
```
POST /api/v1/vendors
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `201`, vendor created, caller assigned `OWNER` role + membership.

### V2 — Create listing (vendor owner)
```
POST /api/v1/vendors/<vendorId>/listings
Authorization: Bearer <OWNER_TOKEN>
```
Expected: `201`, requires membership on the vendor.

### V3 — Listing by non-member
```
POST /api/v1/vendors/<otherVendorId>/listings
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `403` (VendorAuthorizationGuard + membership check).

---

## 10. Notifications

### N1 — List notifications
```
GET /api/v1/notifications
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `200`, only the calling user's notifications.

### N2 — Mark read
```
PATCH /api/v1/notifications/<id>/read
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `200`, only own notifications markable.

### N3 — Mark all read
```
POST /api/v1/notifications/read-all
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `204`.

---

## 11. Messaging

### M1 — Create conversation
```
POST /api/v1/conversations
Authorization: Bearer <ACCESS_TOKEN>
{ "participantIds": [...] }
```
Expected: `201`.

### M2 — Send message
```
POST /api/v1/conversations/<id>/messages
Authorization: Bearer <ACCESS_TOKEN>
{ "content": "..." }
```
Expected: `201`, sender must be a participant.

### M3 — List messages (cursor pagination)
```
GET /api/v1/conversations/<id>/messages?cursor=...
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `200`, paginated, participant-only.

---

## 12. RFQ

### R1 — Create RFQ request
```
POST /api/v1/rfq/requests
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `201`.

### R2 — Submit quote
```
POST /api/v1/rfq/requests/<id>/quotes
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `201`.

### R3 — Accept quote
```
PATCH /api/v1/rfq/requests/<id>/quotes/<quoteId>/accept
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `204`, requester accepts vendor quote.

---

## 13. Reviews

### RV1 — Create review
```
POST /api/v1/reviews/items/<orderItemId>
Authorization: Bearer <ACCESS_TOKEN>
{ "rating": 5, "comment": "..." }
```
Expected: `201`, only if the user has a completed order containing the item.

### RV2 — List my reviews
```
GET /api/v1/reviews
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `200`.

---

## 14. Storage

### S1 — Upload file
```
POST /api/v1/storage/upload
Authorization: Bearer <ACCESS_TOKEN>
multipart/form-data { file: <file> }
```
Expected: `201`, file stored in user-scoped Supabase bucket.

### S2 — Signed download URL
```
GET /api/v1/storage/signed-url?path=<...>
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `200`, signed URL valid for limited TTL.

### S3 — Delete file
```
DELETE /api/v1/storage?path=<...>
Authorization: Bearer <ACCESS_TOKEN>
```
Expected: `204`, user-scoped deletion only.

---

## 15. Admin dashboard

### AD1 — Dashboard (read-only)
```
GET /api/v1/admin/dashboard
Authorization: Bearer <ADMIN_TOKEN>
```
Expected: `200`, requires `platform.admin.view`.

### AD2 — Suspend/reactivate user
```
POST /api/v1/admin/users/<id>/suspend
POST /api/v1/admin/users/<id>/reactivate
Authorization: Bearer <ADMIN_TOKEN>
```
Expected: `200`, requires `platform.admin.manage`.

---

## 16. Background jobs

### J1 — Run pending jobs
```
POST /api/v1/jobs/run
x-job-worker-secret: <WORKER_SECRET>
```
Expected: `200`, processes pending jobs; missing/invalid secret → `401`.

---

## Pass/fail criteria

- All happy-path cases return the documented status code and envelope shape.
- All unauthorized cases return `401`/`403` with no sensitive data leakage.
- All validation failures return `400` with field-level messages.
- Rate-limited cases return `429` with retry headers.
- No endpoint returns `500` for valid input (bugs must be fixed before sign-off).
