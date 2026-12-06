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
- [x] Inventory (S6): per-listing stock quantity/reserved

## Commerce
- [x] Inventory (S6): per-listing stock quantity/reserved, atomic row-locked updates
- [ ] Cart (S7)
- [ ] Checkout / orders (S8)
- [ ] Payments / webhooks (S9)
- [ ] Shipping (S10)
- [ ] Payouts / ledger (S11)

## Platform features
- [x] Notifications (S12): in-app + Brevo/Pug email, REST endpoints, unit tests
- [x] Messaging (S13): conversations, participants, messages, pagination, read/unread, realtime + notifications, attachment path validation, unit tests
- [ ] Reviews (S14): blocked on Orders/purchase-verification rules
- [ ] Admin / analytics (S15): blocked on approved platform permission keys (no new keys may be invented)
- [x] RFQ (S16): requests, quotes, accept, close, vendor membership validation, unit tests
- [ ] Coupons (S17): blocked on Checkout/Orders and pricing rules
- [x] Background jobs (S18): DB-backed queue, retry/backoff, handlers, unit tests
- [x] Supabase Storage (S19): secure user-scoped upload/download, signed URLs, unit tests
- [x] Supabase Realtime (S20): best-effort broadcast on notification creation

## Cross-cutting
- [ ] Catalog E2E + integration tests (blocked: no disposable local PostgreSQL)
- [ ] Attribute/product/variant integration tests (blocked: no disposable local PostgreSQL)

## Blockers
- No disposable local PostgreSQL / DATABASE_URL_TEST; Neon not to be used for tests.
- Approved ERD for products/attributes/variants partially specified beyond catalog architecture decisions.
- Reviews (S14) blocked on Orders and approved purchase-verification rules.
- Admin / analytics (S15) blocked on approved platform permission keys.
- Coupons (S17) blocked on Checkout/Orders and pricing/commission rules.
- Cart (S7), Checkout/Orders (S8), Payments (S9), Shipping (S10), Payouts (S11) blocked on pricing/commission rules.