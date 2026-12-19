# Buildora Backend — Feature Implementation Checklist

Dependency-ordered. Statuses are evidence-based (code + unit tests; DB behavior unverified where no local PostgreSQL).

## Foundation
- [x] Config, Prisma, logging, errors, Swagger, health, Vercel entry (Stage 2)
- [x] Authentication: register, login, refresh rotation, verification, reset, sessions (Stage 3)
- [x] RBAC: platform + vendor authorization foundations (Stage 4)
- [x] Users module (account, profile, password change, deactivation)
- [x] Vendors module (vendor, members, roles, invitations, contractor profiles)

## Catalog (platform-global)
- [x] S1 Categories: schema, migration, public read, admin CRUD, tree/cycle/uniqueness, unit tests (S1)
- [x] Attributes: schema, migration, admin CRUD, options, category assignment, unit tests (S2)
- [x] Products: schema, primary/additional categories, attribute assignment, states (S3)
- [x] Product variants: variant-defining attributes, default variant, typed values, identity (S4)
- [x] Vendor listings: vendor offers against variants (S5)
- [x] Admin RBAC read endpoints: `GET /admin/platform-roles` lists platform roles
      with their permissions (requires `platform.users.manage`); `GET /admin/users`
      includes each user's assigned platform role keys.
- [x] Public marketplace read endpoints: `GET /marketplace/products` and
      `GET /marketplace/products/:id` expose only PUBLISHED products with ACTIVE
      variants and ACTIVE offers from ACTIVE vendors; draft/archived stay hidden
- [x] Inventory (S6): per-listing stock quantity/reserved

## Commerce
- [x] Inventory (S6): per-listing stock quantity/reserved, atomic row-locked updates
- [x] Cart (S7) (implemented; DB unverified)
- [x] Checkout / orders (S8) (implemented; DB unverified)
- [x] Payments / webhooks (S9) (mock + Stripe test adapter; DB unverified)
- [x] Payment initiation / cancellation coordination (durable attempt claim, no DB
      transaction across a provider call, ineligible intent never exposed, crash
      recovery through the stable per-payment idempotency key, provider-side lookup
      after the Stripe 24-hour key limit)
- [x] Late payment success on a cancelled order (full-refund recovery, one refund row)
- [x] Shipping (S10) (implemented; DB unverified)
- [x] Payouts / ledger (S11): schema and simulated financial snapshots only; no payout
      API or balance workflow is implemented (deferred, not part of MVP frontend scope)

## Platform features
- [x] Notifications (S12): in-app + Brevo/Pug email, REST endpoints, unit tests
- [x] Messaging (S13): conversations, participants, messages, pagination, read/unread, realtime + notifications, attachment path validation, unit tests
- [x] Reviews (S14) (implemented; DB unverified)
- [x] Admin / analytics (S15) (implemented; DB unverified)
- [x] RFQ (S16): requests, quotes, accept, close, vendor membership validation, unit tests
- [x] Coupons (S17) (implemented; DB unverified)
- [x] Background jobs (S18): DB-backed queue, retry/backoff, handlers, unit tests
- [x] Supabase Storage (S19): secure user-scoped upload/download, signed URLs, unit tests
- [x] Supabase Realtime (S20): best-effort broadcast on notification creation

## Cross-cutting
- [x] Type checking, ESLint, production build, Prisma validate/generate
- [x] Unit and service/controller suite: 76 files, 690 tests
- [ ] PostgreSQL integration / E2E tests for row locks, advisory locks, and concurrent
      cancellation (blocked: no disposable local PostgreSQL; Neon must not be used)
- [ ] Runtime verification against Stripe Test Mode, Brevo, and Supabase (needs
      credentials and a real test environment; never run in this build)

## Genuine remaining limitations (not blockers to frontend work)
- Row-lock, advisory-lock, and migration behavior is proven by mocked unit tests only.
- Simulated payouts have schema records but no API, scheduler, or state workflow.
- Background job worker endpoint exists; no production handlers are registered and
  stale `PROCESSING` jobs are not recovered automatically.
- MFA and routine platform role assignment are deliberately out of MVP scope.
- Provisioning `platform.admin.view` / `platform.admin.manage` still needs an owner
  decision; the seed grants only `platform.catalog.manage`.

## Deferred Operational Limitations

### Background Job Recovery (S18) — DEFERRED

- A protected background worker endpoint exists (`POST /api/v1/jobs/run`), but no production job handlers are currently registered. The queue is not actively used.
- Jobs left in `PROCESSING` after a worker crash are not recovered automatically.
- Stale-job recovery is deferred until production job handlers are introduced. The current schema and handler contracts cannot prove that a locked job's worker is dead.
- Future recovery must protect workers that are still running and must account for handler idempotency and partial side effects before it can safely re-run a job.