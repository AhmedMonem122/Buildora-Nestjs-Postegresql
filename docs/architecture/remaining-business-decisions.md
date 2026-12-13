# Remaining Business Decisions

Status: documentation only. No application code, Prisma schema, migration, seed, permission, test, environment, or production resource was changed.

Decision status legend:
- **APPROVED**: approved for MVP implementation.
- **DEFERRED**: intentionally excluded from MVP.
- **UNRESOLVED**: requires explicit approval before implementation.

## 0. Portfolio Demonstration Scope — APPROVED

Buildora is strictly a software engineering portfolio/CV project. It is not intended to operate as a real commercial marketplace or business.

Approved scope and constraints:

1. Portfolio-only purpose: the project exists to demonstrate backend engineering, system architecture, security, API design, database modeling, testing, and integration skills to recruiters.
2. No real commercial operations: no actual product sales, real customers, real vendor transactions, or operational marketplace activity.
3. No real-money payments: payment functionality must operate exclusively through free sandbox/test environments or a local mock provider. Never process, collect, transfer, or settle real money.
4. No live payment credentials: do not configure, request, store, or use production payment-provider credentials. Test credentials only, when freely available.
5. No paid services: prefer free tiers, free developer tools, and local simulation. Do not introduce subscriptions, paid integrations, or recurring infrastructure costs as project requirements.
6. Simulated commerce: orders, checkout, payments, refunds, commissions, vendor balances, payouts, coupons, shipping, and inventory workflows are demonstrations of software logic only. They must not trigger real financial or commercial operations.
7. Mock provider support: a local mock payment provider is acceptable and should be available for deterministic automated tests. A real provider sandbox integration is optional and must be free to access and use.
8. No real vendor settlements: commission and payout calculations are simulated accounting records only. No money is owed or transferred to vendors.
9. Demonstration data: use fictional users, vendors, products, addresses, and transactions. Do not require real customer or vendor onboarding.
10. No implied industry expertise: construction-related products are simply the marketplace's demonstration domain. The project must not imply that its developer has professional construction, contracting, procurement, or real marketplace operating experience.
11. Future production scope: any transition to a real commercial marketplace, live payments, real vendor onboarding, legal/tax compliance, or production financial operations is explicitly outside the current project scope and would require a separate future decision.

Scope application:
- All payment, order, refund, commission, payout, coupon, shipping, inventory, vendor-balance, and country/currency decisions in this document describe simulated backend behavior for demonstration and testing only.
- Useful technical business rules are retained to demonstrate realistic backend engineering, validation, security, concurrency, auditability, and financial consistency.
- These rules do not create real commercial obligations, real-money movement, paid service dependencies, or production marketplace operations.

## 1. Pricing and Vendor Offers — APPROVED

- Store listing prices on `VendorListing`, not on `Product`.
- Each listing has a price and currency.
- Optional sale price uses `saleStartsAt` and `saleEndsAt`.
- Validate price and sale-window rules server-side.
- The Cart does not preserve a final authoritative price.
- Revalidate listing price and availability during checkout.
- Snapshot the effective price when the Order is created.
- Historical order financial records must never change when a listing price changes.
- Use decimal-safe monetary representation; never use floating-point arithmetic for financial calculations.

## 2. Platform Commission — APPROVED

- Default platform commission rate: **10%**.
- One fixed default rate applies to all vendors in MVP.
- Per-vendor commission overrides are deferred.
- Commission is calculated on the product amount after applicable discounts.
- Shipping charges are excluded from commission calculation.
- Store immutable financial snapshots, including applied commission rate, commission amount, and vendor payout amount, at the appropriate order/vendor-order level.
- Commission configuration is platform-controlled, never vendor-controlled.

### Commission Rounding — APPROVED: FLOOR

Status: **APPROVED**. This fixes the rounding rule for the 10% platform commission. It does not change the rate, the base, or the shipping exclusion.

- Commission rate remains exactly 10%.
- Commission base is the discounted eligible product amount. Shipping is excluded.
- The calculation uses integer minor units for the order currency.
- `commission = floor(discountedProductAmountMinorUnits * 10 / 100)`.
- `vendorPayout = discountedProductAmountMinorUnits - commission`.
- Commission plus vendor payout equals the discounted product amount exactly.
- The same rule applies to every supported ISO 4217 exponent (0, 2, 3, and 4 decimals).
- Because of the floor, the recorded commission never exceeds 10%. It can be up to one minor unit less than the exact 10%.

### Financial Relationship — APPROVED

- VendorOrder product subtotal is the sum of eligible order item amounts.
- Coupon discounts are applied to product amounts according to the approved allocation rule.
- Platform commission is calculated on the product amount after applicable discounts.
- Shipping fees are excluded from commission.
- Each VendorOrder total is its discounted product amount plus its shipping fee.
- The parent Order total is the sum of its VendorOrder totals.
- Store immutable snapshots of product subtotal, discount, commission rate, commission amount, shipping fee, and total.
- Do not invent tax amounts.

### Payout Processing — APPROVED: Simulated Payout Accounting Only

Portfolio scope: payouts are simulated accounting records only. No real money is transferred to vendors, and no real financial liability, debt, vendor settlement obligation, or payment promise is created.

Approved rules:
1. Vendor payout balances are simulated accounting records stored in the application's database.
2. The system may calculate and record vendor gross product amounts, discounts allocated to vendor orders, platform commission at the approved 10% rate, vendor net payable amounts, shipping amounts as separate financial values, refund adjustments when applicable, and simulated payout amounts and remaining balances.
3. All financial calculations follow the approved immutable Order and VendorOrder financial snapshots.
4. A simulated payout may transition through documented states such as `PENDING`, `PROCESSING`, `SUCCEEDED`, or `FAILED`, if consistent with the existing lifecycle design.
5. Payout records must be auditable and idempotent.
6. A successful simulated payout means only that the demonstration workflow completed. It does not mean money was transferred or that a vendor is owed real money.
7. No Stripe Transfers, Stripe Connect live payouts, bank transfers, wallet withdrawals, or external payout services are permitted.
8. Stripe Connect Test Mode may be used to demonstrate connected-account concepts only if useful and freely available, but it is not required for payout processing.
9. Payout calculations and records use fictional demonstration data.
10. No real financial liability, debt, vendor settlement obligation, or payment promise is created by any payout record.

Remaining technical questions:
- Whether payout scheduling and status tracking are part of MVP or deferred.
- Exact simulated payout state transitions and retry behavior.
- How refund adjustments affect simulated payout balances.
- Idempotency key scope and audit-record implementation details.
These are technical lifecycle questions only and do not reopen the approved simulation-only scope.

ERD/database impact: payout amount snapshots now; simulated payout status records only if approved.

API impact: payout status endpoints only if approved.

Security/financial risks: records are demonstration data only; no real financial loss or obligation can result.

### Tax Treatment — APPROVED FOR MVP

- Automated tax calculation and collection are out of MVP scope.
- Do not automatically add taxes to listing prices, carts, checkout totals, or orders.
- Do not represent the absence of automated tax calculation as a legal tax exemption.
- Do not invent tax rates or country-specific tax rules.
- Preserve the ability to introduce tax calculation and immutable tax snapshots in a future phase.
- Applicable legal and tax obligations remain outside the platform's automated MVP calculation.

## 3. Cart and Checkout — APPROVED

- Authenticated users only.
- Persistent database-backed carts.
- Each user can access and modify only their own cart.
- Revalidate price, listing status, and stock at checkout.
- Guest carts and guest-cart merging are deferred beyond MVP.

## 4. Orders and Payments — APPROVED

Order and Payment lifecycles remain separate.

MVP states:
- Order: `PENDING`, `CONFIRMED`, `COMPLETED`, `CANCELLED`.
- VendorOrder: `PENDING`, `CONFIRMED`, `FULFILLED`, `CANCELLED`.
- Payment: `PENDING`, `PAID`, `FAILED`, `REFUNDED`.
- Refund: `PENDING`, `SUCCEEDED`, `FAILED`.

Requirements:
- Parent Order contains VendorOrders.
- Order items preserve immutable product, variant, quantity, unit-price, discount, commission, and total snapshots as applicable.
- Payment webhook processing must verify signatures, support idempotency, prevent replay, and reconcile amounts.
- Record auditable lifecycle events.
- MVP supports full refunds only. Partial refunds are deferred.
- Define valid state transitions explicitly before implementation.

### Payment Provider — APPROVED: Stripe Test Mode with Local Mock Provider

Portfolio scope: Stripe is used only in Test Mode/Sandbox for portfolio demonstration. No live payment processing, real-money collection, real refunds, or real vendor payouts are permitted. No live secret keys or live webhook signing secrets may be used. No paid Stripe products, subscriptions, or services are required.

Approved decisions:
1. Stripe is the selected external payment integration for the MVP demonstration.
2. Use Stripe's free Test Mode/Sandbox environment only, using test API keys from the developer's existing Stripe account where available.
3. Stripe Connect test capabilities may be used to demonstrate marketplace payment flows and connected vendor accounts, strictly with test data.
4. No live payment processing, real-money collection, real refunds, or real vendor payouts are permitted.
5. Never request, configure, store, or use Stripe live secret keys or live webhook signing secrets in this project.
6. No paid Stripe products, subscriptions, or services are required. If a feature requires payment or paid account activation, exclude it from the MVP.
7. Keep a local Mock Payment Provider available for deterministic automated tests and development without external dependencies.
8. Both providers must follow the same application-level payment abstraction and business rules.
9. Stripe test webhooks must be verified using the appropriate test webhook signing secret. Clearly distinguish verified Stripe test events from locally simulated mock events.
10. Test data and live data must remain strictly separated.
11. Payment, refund, commission, connected-account, and payout records are demonstration data only.
12. Stripe integration demonstrates engineering skills; it does not mean Buildora is an operating marketplace or that the developer is accepting real payments.

Implementation notes:
- Payment provider abstraction supports Stripe Test Mode and the local mock provider.
- Webhook verification uses the Stripe test webhook signing secret only.
- Live Stripe credentials are prohibited.
- Stripe account availability for live payments in Egypt is not required for this portfolio integration.

ERD/database impact: payment provider, transaction, and webhook event records.

API impact: payment initiation and webhook endpoints.

Security/financial risks: Stripe test webhook signatures and idempotency requirements must be implemented exactly; test and live data must remain separated.

### Order and Payment Lifecycle Decisions — APPROVED

Approved decision: Option A — strict linear transitions with explicit cancellation/refund eligibility, using the approved Stripe Test Mode and local mock provider abstraction. Options B and C are not approved for MVP.

Provider note: the payment provider is approved as Stripe Test Mode with a local mock provider; provider selection is no longer unresolved.

ERD/database impact: status enums and transition/audit records.

API impact: checkout, payment callback, cancellation, and refund endpoints.

Security/financial risks: invalid transitions can corrupt financial state; webhook replay can duplicate payment effects.

Blocked modules: Cart, Checkout, Orders, Payments, Shipping, Reviews, Coupons, Analytics.

## 5. Shipping — APPROVED

- Vendor-managed shipments, associated with individual VendorOrders.
- Vendors manage shipment details and status.
- Platform and the owning customer can view shipment information.
- A vendor must never modify another vendor's shipment.
- External carrier integrations are deferred.

### Shipment Lifecycle — APPROVED

Approved decision: Option A — `PENDING`, `SHIPPED`, `DELIVERED`. Options B and C, including any `FAILED` state, are not approved for MVP.

ERD/database impact: `Shipment` linked to `VendorOrder`, with carrier, tracking number, status, and timestamps.

API impact: vendor shipment create/update endpoints and customer tracking read endpoint.

Security/financial risks: cross-vendor shipment modification and status spoofing.

Blocked modules: Orders, Reviews, Analytics.

### Shipping Fees — APPROVED FOR MVP

- Vendors are responsible for defining shipping fees.
- Customers pay shipping fees in addition to product amounts.
- Each VendorOrder has its own shipping fee and currency.
- A parent Order may contain multiple VendorOrders, each with its own vendor-defined shipping fee.
- The parent Order total is the sum of its VendorOrder totals.
- Shipping fees must be visible to the customer before order confirmation.
- Shipping fees must be validated server-side.
- Snapshot the agreed shipping fee and currency at order creation.
- Subsequent vendor shipping-fee changes must never alter historical orders.
- The platform does not own carrier integrations or shipping execution in MVP.
- Do not invent shipping zones, carrier rates, delivery promises, or international shipping rules.

### Vendor Shipping Fee Records — APPROVED (Phase C1)

Status: **APPROVED**. This records the implementation decision for vendor-defined shipping fees. It does not change any other shipping rule.

- A vendor owns exactly one shipping-rate record per currency (`VendorShippingRate`). The unique key is `(vendorId, currency)`.
- The rate is the authoritative fee. Checkout resolves it server-side; buyers cannot choose, reduce, or override it.
- Checkout rejects the order when the vendor has no rate for the order currency. There is no default of zero.
- The fee is charged once per VendorOrder, not once per cart item, because one VendorOrder exists per vendor for a checkout.
- `VendorOrder.shippingFee` and `VendorOrder.currency` snapshot the exact fee and currency at order creation. Later rate changes never alter historical orders.
- `Order.shippingTotal` equals the exact sum of its VendorOrder shipping fees.
- Only an authorized vendor owner or a member with the recognized `vendor.update` permission may list, create/update, or delete that vendor's rates. Every query is scoped by the route vendor id, so cross-vendor access returns not found.
- `CheckoutDto` no longer accepts a client shipping amount.
- The shipping-rate API returns `fee` as a JSON number, matching the existing listing `price` response format. The database keeps the exact `DECIMAL(19,4)` value; the JSON number can lose precision only for amounts far above normal shipping fees. A decimal-string response was not adopted because it would break the established API response convention.

### Shipping Refund Treatment — APPROVED

Approved decision: shipping fees are fully refundable when the entire Parent Order is cancelled before any shipment starts. After shipment starts, shipping-fee refunds are not automatic; exceptional cases remain outside the normal MVP workflow. Options A, B, and C are superseded by this approved rule.

ERD/database impact: refund eligibility and refund amount snapshots on VendorOrder.

API impact: refund and cancellation endpoints.

Security/financial risks: inconsistent refund treatment can distort vendor payouts.

Blocked modules: Orders, Payments, Shipping, Analytics.

## 6. Reviews — APPROVED

- Reviews are allowed only after a completed and delivered eligible purchase.
- Each review must reference its specific `OrderItem`.
- One review per eligible OrderItem.
- A merely paid or undelivered order does not qualify.
- Document ownership and authorization requirements for review creation and moderation.

## 7. Admin and Analytics — APPROVED

Approved initial platform permission keys (unchanged):
- `platform.admin.view`
- `platform.admin.manage`

`platform.catalog.manage` remains the only permission for catalog mutations and is not reused as a general admin permission.

### APPROVED MVP Admin Management Scope

Status: **APPROVED**. The following defines the approved read-heavy MVP Admin scope. This is a business/authorization design approval only; it does not authorize implementation, seed, schema, migration, endpoint, or UI changes in this task.

#### Permission model (approved, using only approved keys)

- `platform.admin.view`: read-only Admin dashboard, analytics, users, vendors, orders, payments, refunds, shipments, coupons, catalog visibility, and relevant security events.
- `platform.admin.manage`: approved user suspension/reactivation and platform-owned coupon management.
- `platform.catalog.manage`: remains the only permission for catalog mutations.

No new permission keys are introduced unless a concrete security or architectural requirement proves the existing model insufficient.

#### Approved read-only capabilities under `platform.admin.view`

- Admin dashboard and analytics (simulated metrics only; see metrics rules below).
- Read-only visibility of users, vendors, orders (Parent Orders and VendorOrders), payments, refunds, shipments, coupons, catalog, and relevant security events.
- Vendor organization, membership, role, and invitation visibility (read-only).

#### Approved management capabilities under `platform.admin.manage`

- User suspension and reactivation (subject to user-management boundaries below).
- Platform-owned coupon create/update/deactivate (subject to coupon boundaries below).

#### Permission matrix (approved)

| Capability | `platform.admin.view` | `platform.admin.manage` | `platform.catalog.manage` |
|---|---|---|---|
| Admin dashboard / analytics (read) | Yes | No (view suffices) | No |
| Users (read) | Yes | No | No |
| User suspend/reactivate | No | Yes (approved) | No |
| Vendors/org/members/roles/invitations (read) | Yes | No | No |
| Vendor suspend/reactivate | Deferred/excluded | Deferred/excluded | No |
| Orders/Payments/Refunds/Shipments (read) | Yes | No | No |
| Manual order cancellation | No | No | No |
| Manual refund intervention/retry | No | No | No |
| Catalog visibility (read) | Yes | No | No |
| Catalog mutation | No | No | Yes |
| Platform coupons (read) | Yes | No | No |
| Platform coupon create/update/deactivate | No | Yes (approved) | No |
| Relevant security events (read) | Yes | No | No |
| Platform role assignment | No | No (bootstrap/break-glass only) | No |

#### Allowed and prohibited Admin actions (approved)

Allowed (read-only, under `platform.admin.view`): dashboard/analytics reads; user/vendor/order/payment/refund/shipment/coupon/catalog/security-event reads.

Allowed (approved management, under `platform.admin.manage`): user suspend/reactivate; platform-owned coupon create/update/deactivate.

Prohibited in MVP Admin scope:
- Manual Admin cancellation of orders.
- Manual Admin refund intervention or refund retry.
- Vendor suspension/reactivation (deferred; identity-access F4 deferral preserved; no vendor suspension endpoints proposed).
- Platform role assignment via routine Admin API (bootstrap/break-glass only).
- Catalog mutation outside `platform.catalog.manage`.
- Real payouts or financial settlement.
- Bulk/export operations (deferred).
- Commission-rate changes (deferred).

#### SUPER_ADMIN and seed/provisioning boundaries (approved)

- `SUPER_ADMIN` remains a protected system role.
- Platform role assignment remains bootstrap/break-glass only in the MVP; no routine Admin role-assignment API.
- No existing user may automatically receive Admin permissions.
- The current seed grants only `platform.catalog.manage`.
- Adding `platform.admin.view` and `platform.admin.manage` to `SUPER_ADMIN` is a separate owner decision requiring a reviewed provisioning/seed authorization design.
- No seed behavior is changed or approved in this task.

Recommended future approach (not approved): review a narrowly scoped provisioning design for granting the two Admin permissions to the intended privileged account(s).

#### User management boundaries (approved)

- Distinguish `ACTIVE`, `SUSPENDED`, and `INACTIVE`.
- Admin suspension/reactivation must not silently reactivate a soft-deleted `INACTIVE` account.
- Reactivation through this Admin capability is only for an account suspended administratively.
- Preserve and require a correct last-administrator invariant: do not allow an operation to leave zero eligible active holders of the designated administrative permission.
- Do not modify the existing account lifecycle implementation.

#### Vendor management boundaries (approved)

- Vendor organization, membership, role, and invitation visibility remains read-only under `platform.admin.view`.
- Vendor suspension/reactivation remains excluded/deferred in the MVP, preserving the existing identity-document F4 deferral. F4 is not reopened and no vendor suspension endpoints are proposed.

#### Order, payment, refund, and shipment boundaries (approved)

- Admin access is read-only for Parent Orders and VendorOrders, payment and refund status, shipment status, and related operational history.
- Manual Admin cancellation, manual refund intervention, and manual refund retry are explicitly excluded from the MVP.
- Approved lifecycle, full-refund-only, and Parent Order-wide cancellation rules are preserved.

#### Catalog and coupons (approved)

- Catalog read-only visibility belongs under `platform.admin.view`.
- Catalog mutation remains exclusively under `platform.catalog.manage`.
- Platform-owned coupon listing and redemption visibility belong under `platform.admin.view`.
- Platform-owned coupon create/update/deactivate capabilities are approved under `platform.admin.manage`.
- No coupon capabilities are added that conflict with the already-approved coupon business rules.

#### Dashboard metrics and audit visibility (approved)

- Simulated financial metrics must be explicitly labeled `SIMULATED` or `DEMO`.
- Do not imply real revenue, real vendor debt, actual payout balances, or real financial settlement.
- Replace the undefined `low-stock listing count` with a clearly defined `zero-stock listing count`. Do not introduce a stock threshold.
- Reuse existing `SecurityEvent` for relevant security and administrative events.
- Do not propose a general-purpose audit-log subsystem or a broad event-capture requirement.
- Keep detailed event types and implementation mechanics as technical concerns.

#### Documentation/code authorization consistency findings (required correction)

The identity-access document (`docs/architecture/identity-access-schema.md`) currently contains unapproved references to:
- `platform.user.manage`
- `platform.role.manage`

The current account-deactivation code (`src/modules/users/account-deactivation.service.ts`) references `platform.role.manage` for the last-administrator guard, although that permission is not currently recognized or seeded (`src/common/auth/platform-authorization.constants.ts` recognizes only `platform.catalog.manage`; `prisma/seed.ts` seeds only `platform.catalog.manage`).

Required authorization consistency correction (documentation recommendation only; no code, constants, seed, or DB changes in this task):
- Recommend `platform.admin.manage` as the permission used by the last-administrator guard.
- Recommend retiring/replacing the unapproved permission references in the identity-access documentation.
- Do not modify application code, constants, seed data, or database state.
- This approval records `platform.admin.manage` as the approved target permission for the last-administrator invariant. It is a business/authorization design decision only; it does not authorize implementation changes and does not claim that the existing code has been fixed.
- Do not claim that the existing guard is currently effective; the current permission mismatch makes it ineffective as reported by the code review.

#### Owner approval checklist (updated after approval)

Recommended for approval now — now APPROVED:
1. The proposed MVP Admin scope and permission matrix — APPROVED.
2. `platform.admin.manage` as the umbrella permission for user suspension/reactivation and coupon management — APPROVED.
3. `platform.admin.manage` as the last-administrator guard permission — APPROVED.
4. Vendor management remains read-only; no vendor suspension endpoints in MVP — APPROVED.
5. No manual Admin order or refund intervention — APPROVED.
6. No routine platform role assignment API — APPROVED.

Remains UNRESOLVED (separate future decisions):
7. The exact provisioning/seed design for granting `platform.admin.view` and `platform.admin.manage` to intended privileged account(s) — UNRESOLVED.
8. Whether supported-country/currency allowlists should eventually be configurable through Admin — UNRESOLVED.
9. Any future post-shipment exception workflow, if ever introduced — UNRESOLVED.

The six Admin recommendations above are APPROVED. The three future decisions remain UNRESOLVED. This approval is a business/authorization design decision only; it does not authorize implementation, seed, schema, migration, endpoint, or UI changes, and it does not grant permissions to any account.

ERD/database impact: no new tables initially; permission rows seeded only after approval.

API impact: admin/analytics endpoints gated by approved permissions.

Security/financial risks: overbroad admin permissions can expose sensitive operations; simulated metrics must not imply real financial settlement.

Blocked modules: Admin/Analytics (permission provisioning/seed design remains unresolved).

## 8. Coupons — APPROVED

- Platform-owned coupons only in MVP.
- Supported types: percentage and fixed amount.
- No coupon stacking.
- Support start/end dates and global/per-user usage limits.
- `Coupon.perUserLimit` is optional: `NULL` means unlimited redemptions per user, and a positive integer is the maximum number of active redemptions by one user. Zero and negative values are rejected. The value is never silently defaulted to one.
- Persist redemption records, including released history. A cancelled or fully refunded order releases the redemption; the record is kept as history and no longer counts toward usage limits.
- Validate coupon eligibility and usage server-side.
- Prevent duplicate redemption and concurrent usage-limit violations.
- Vendor-owned coupons are deferred.

### Coupon Discount Allocation — APPROVED: Proportional Discount Allocation Across VendorOrders

Approved rules:
1. A platform-owned coupon applied to a Parent Order must have its discount allocated proportionally across eligible VendorOrders.
2. Allocation is based on each VendorOrder's eligible product subtotal before coupon discount.
3. Shipping fees are excluded from coupon discount allocation.
4. Each VendorOrder must store its allocated discount as part of its immutable financial snapshot.
5. The sum of all VendorOrder allocated discounts must equal the Parent Order coupon discount exactly.
6. Use deterministic currency-safe arithmetic. Do not use floating-point arithmetic for financial calculations.
7. Rounding/remainder strategy: convert monetary values to the smallest currency unit (integer minor units). Calculate each VendorOrder's raw allocation as `parent discount minor units * VendorOrder eligible product subtotal minor units / total eligible product subtotal minor units`. Floor each raw allocation to whole minor units. Calculate `remainder = parent discount minor units - sum of floored allocations`. Distribute one additional minor unit at a time to eligible VendorOrders in deterministic order, first by largest fractional remainder and then by stable VendorOrder identifier, until the remainder is zero. If an allocation would reduce an eligible VendorOrder's product amount below zero, cap that allocation at the VendorOrder's eligible product amount and redistribute the excess among the remaining eligible VendorOrders using the same deterministic method. Coupon validation must reject any coupon whose discount exceeds the total eligible product amount.
8. A coupon discount must never reduce an eligible VendorOrder's product amount below zero.
9. The approved 10% platform commission is calculated on the discounted product amount, excluding shipping.
10. Coupon discount allocation and all related financial records are demonstration-only. No real financial liability is created.

Preserved coupon decisions:
- Coupons remain platform-owned only.
- Supported discount types remain percentage and fixed amount.
- Coupon stacking remains disabled.
- Existing start/end dates and global/per-user usage limits remain unchanged.
- Vendor-owned coupons remain deferred.
- No new coupon features or paid services are introduced.

ERD/database impact: discount fields on order items and VendorOrders; redemption records.

API impact: coupon validation and application during checkout.

Security/financial risks: deterministic allocation prevents commission, payout, and refund distortion; allocation must be snapshotted and validated server-side.

Blocked modules: none solely due to coupon allocation; implementation remains subject to approved lifecycle, security, storage, and portfolio-scope rules.

### Coupon Redemption Concurrency — APPROVED implementation rule

- Global limit: one conditional update increments `redemption_count` only while `max_redemptions` is null or still above `redemption_count`. Under PostgreSQL READ COMMITTED the row lock makes concurrent claims re-check the condition, so the limit cannot be exceeded. The transaction rolls the claim back if checkout fails.
- Per-user limit: inside the checkout transaction, acquire `pg_advisory_xact_lock(hashtextextended('<couponId>:<userId>', 0))`, count that user's `ACTIVE` redemptions, reject when the configured limit is reached, then insert the redemption in the same transaction. The lock serializes the same coupon/user pair only. A hash collision can serialize unrelated pairs; it cannot merge their limits because each transaction counts its own user's rows.
- Idempotency: a unique index on `(coupon_id, order_id)` prevents a second redemption record for the same coupon and order. There is no `(coupon_id, user_id)` unique index.
- Release: a redemption moves from `ACTIVE` to `RELEASED` exactly once. The counter is decremented only by the caller whose conditional update changed the row, is clamped at zero, and has a non-negative CHECK constraint.
- Release timing: a fully cancelled order before payment releases immediately; a paid order releases only after the full refund is confirmed successful. Failed, pending, or uncertain refunds do not release. Partial refunds are out of scope.
- Coupon eligibility, allocation, and financial snapshots are unchanged.

ERD/database impact: nullable `coupons.per_user_limit`; `coupon_redemptions.status` and `released_at`; unique index `coupon_redemptions_coupon_id_order_id_key`.

## Payment Initiation and Cancellation Coordination — APPROVED implementation rule

Payment initiation and order cancellation must never finalize contradictory states. The
implementation uses durable database state only; no in-memory lock is required.

1. Payment initiation runs in three steps. A short transaction locks the order row
   (`SELECT ... FOR UPDATE`) and claims the single in-flight `PaymentAttempt`. The Stripe
   call runs with no transaction open. A second short transaction locks the order row
   again, re-reads the order and payment, and only then stores the provider id and
   returns the client secret.
2. A retry or crash replay reuses the same attempt and the stable Stripe idempotency key
   `buildora_payment_intent_<paymentId>`. Stripe returns the same PaymentIntent, so no
   second logical payment or extra charge is created. Stripe keeps an idempotency key
   for 24 hours only, so the key is replayed only below a 23-hour safety limit.
2a. After that limit the key is never replayed. The store looks the intent up on the
   provider side by the persisted payment id (`metadata['paymentId']`) and uses the
   found intent. If no intent exists, a new stable recovery key
   `buildora_payment_intent_recover_<paymentId>` is used. In both cases the client
   secret is returned only after the provider id is persisted, so an intent that was
   never persisted was never exposed and cannot be paid.
3. If the order is cancelled, completed, or no longer `PENDING` when the intent is
   recorded, the provider id is still stored (to allow cancellation or refund) but the
   client secret is never returned. The intent is cancelled instead, and the caller gets
   a `409` with `ORDER_STATE_CHANGED`.
4. Cancellation resolves an unresolved initiation before it cancels anything. If a
   Stripe payment has a `PENDING` attempt but no stored provider id, cancellation
   replays the same idempotent creation to obtain the intent, then cancels it and
   requires a provider-confirmed `canceled` outcome.
5. Cancellation releases coupon usage only when the transaction proves that no attempt
   is `PENDING` and every Stripe intent was confirmed cancelled (`canceled`). Otherwise
   it returns `503` with `PAYMENT_CANCELLATION_UNCONFIRMED` and nothing is released.
6. A payment success that arrives after cancellation never reconfirms the order. It is
   recorded as `PAID` and resolved through the single full-refund row of the parent
   order, which reuses `buildora_refund_<orderId>`. A failed or uncertain refund stays
   recoverable through reconciliation and is never reported as successful.
7. A refund with an unknown provider outcome (timeout, network error, database error
   after provider success) stays `PENDING`, never `FAILED`. Only a provider-confirmed
   rejection is stored as `FAILED`. A `PENDING` refund blocks a new attempt until
   admin reconciliation resolves it, so one logical refund per order is preserved.
   A `FAILED` refund may be retried on the same row with the same idempotency key.
8. These rules add no database table, column, or migration. They reuse `payments`,
   `payment_attempts`, `refunds`, and `webhook_events`.

## Stripe Provider Currency Policy — APPROVED implementation rule

Platform accounting keeps ISO 4217 minor units. The Stripe adapter owns a separate amount policy because Stripe does not always use the ISO exponent:

- Zero-decimal at Stripe: BIF, CLP, DJF, GNF, JPY, KMF, KRW, MGA, PYG, RWF, VND, VUV, XAF, XOF, XPF. MGA is sent as whole units even though ISO 4217 gives it two decimals.
- ISK and UGX use a two-decimal amount whose decimal part is always `00`, although ISO 4217 gives them exponent 0.
- BHD, JOD, KWD, OMR, and TND are chargeable three-decimal currencies.
- CLF, UYW, UYI, and XDR are units of account or funds with no documented PaymentIntent representation. They are rejected before any provider call.
- PaymentIntent amounts support up to eight digits (maximum `99999999` minor units). Documented per-currency minimums are enforced on payment creation.
- Payment creation, refunds, webhook validation, and refund reconciliation use this one policy.
- Account-country currency availability remains a Stripe-side rule. buildora does not maintain a global market or currency allowlist.

## Country and Currency Policy — APPROVED

### Multi-Country Support — APPROVED

- Buildora is a multi-country marketplace.
- Support vendors and customers from multiple countries.
- Do not restrict the platform to Egypt.
- Maintain an explicit supported-country policy.
- Exclude the country explicitly excluded by the project owner from supported markets entirely.
- Do not add that excluded market to supported-country lists, country selectors, onboarding examples, shipping coverage, or market-support documentation.
- Do not introduce country-specific workflows or integrations for the excluded market.
- Do not infer or invent additional country restrictions.
- Country availability is controlled by platform policy, not vendor preference.
- Do not invent a definitive supported-country list; the list remains configurable and requires separately approved policy.

### Multi-Currency Support — APPROVED

- Support multiple currencies across the platform.
- Each `VendorListing` has exactly one currency.
- Preserve the listing currency with its price and optional sale-price configuration.
- Do not assume automatic currency conversion.
- Use decimal-safe monetary representation; never use floating-point arithmetic.
- Preserve the currency and financial snapshots of historical orders permanently.

### Single-Currency Checkout — APPROVED MVP RULE

- A cart may contain listings from different vendors only when all selected listings use the same currency.
- Reject checkout if selected listings contain more than one currency.
- Do not silently convert prices.
- The resulting parent Order and all its VendorOrders use the same currency.
- Store the currency explicitly on the order and relevant financial records.
- Revalidate currency consistency during checkout, not only when items are added to the cart.
- Return clear API validation errors for mixed-currency checkout attempts.
- This restriction applies to each checkout/order, not to the platform as a whole. Customers may place separate orders using different currencies.

### ISO 4217 Minor Units — APPROVED (Phase C1)

Status: **APPROVED**. Financial arithmetic uses the ISO 4217 minor-unit exponent of the order currency.

- Exponents are resolved from a compiled-in ISO 4217 table with no runtime network call: USD/EUR 2, JPY 0, KWD 3, CLF/UYW 4.
- A currency code that is not a known ISO 4217 code is rejected for financial arithmetic. Unknown codes are never treated as two-decimal currencies.
- XDR is not mapped to exponent zero. It has no ordinary minor unit, so the money module rejects it as unsupported.
- Checkout normalizes the order currency to uppercase before the exponent lookup, the shipping-rate lookup, financial calculation, and all snapshots. A lowercase ISO code therefore matches the uppercase shipping-rate records.
- This table is currency metadata only. It is not a supported-market or supported-currency allowlist, and it does not change which currencies listings or checkouts accept. Country and currency allowlists remain separately unresolved.
- Amounts are converted to integer minor units with exact decimal arithmetic. A value that needs more precision than the currency allows (for example 10.005 USD), or that exceeds the money-column range, is rejected instead of rounded.
- The 10% platform commission is floored at the currency's minor-unit precision on the discounted product amount. Shipping is excluded from commission.
- Coupon discounts are allocated proportionally to eligible VendorOrder product subtotals with floor plus largest-remainder distribution. Ties are broken by the stable VendorOrder id.
- `Order.discountTotal` is the exact sum of VendorOrder discount allocations, and `Order.total` equals the exact sum of VendorOrder totals.

### Country and Currency Validation Rules

- Validate customer and vendor onboarding against the platform supported-country policy.
- Validate vendor country eligibility server-side.
- Validate listing currency against the platform supported-currency policy.
- Validate checkout currency consistency before order creation.
- Treat historical order currency as immutable.

## Order, Payment, Refund, and Shipment Lifecycles — APPROVED

These lifecycles are **APPROVED** for the MVP. They preserve all approved financial rules, especially one atomic Parent Order payment, full Parent Order refund only, no partial post-payment cancellation, and simulation-only financial behavior. They are intended as the simplest coherent MVP design.

### Parent Order — APPROVED

States: `PENDING`, `CONFIRMED`, `COMPLETED`, `CANCELLED`.

- `PENDING`: checkout created, payment not confirmed, inventory reserved.
- `CONFIRMED`: payment is `PAID` and all VendorOrders are `CONFIRMED`.
- `COMPLETED`: all VendorOrders are `FULFILLED`.
- `CANCELLED`: order cancelled, expired, or fully refunded.

Allowed transitions:
- `PENDING -> CONFIRMED`: verified payment success or authorized internal payment workflow. Preconditions: Payment is `PAID`; VendorOrders exist; totals reconcile; order is not cancelled or expired. Side effects: VendorOrders move `PENDING -> CONFIRMED`; inventory reservation is retained or committed according to the approved inventory design. Reversible: no.
- `PENDING -> CANCELLED`: customer cancellation before payment, vendor cancellation before payment, payment failure/timeout where cancellation is approved, or order expiration. Side effects: VendorOrders and Payment move to cancelled/failed as applicable; inventory reservations are released. Reversible: no.
- `CONFIRMED -> COMPLETED`: every VendorOrder is `FULFILLED`. Side effects: final audit event recorded. Reversible: no.
- `CONFIRMED -> CANCELLED`: customer cancellation after payment but before shipment starts, vendor inability to fulfill before shipment starts, successful full refund, or another approved full-cancellation workflow. Side effects: VendorOrders move to `CANCELLED`; Payment becomes `REFUNDED` only after the full Refund succeeds, otherwise remains `PAID` with an outstanding refund; inventory is released. Reversible: no.

Customer cancellation is unavailable in the normal MVP workflow once any shipment under the Parent Order has started. Exceptional post-shipment disputes or cancellation handling are outside the normal MVP workflow.

No other transitions are proposed. A `CANCELLED` or `COMPLETED` Parent Order does not return to an active state.

### VendorOrder — APPROVED

States: `PENDING`, `CONFIRMED`, `FULFILLED`, `CANCELLED`.

- `PENDING`: created at checkout, awaiting payment.
- `CONFIRMED`: parent payment succeeded.
- `FULFILLED`: vendor has completed fulfillment for this VendorOrder.
- `CANCELLED`: cancelled as part of full Parent Order cancellation/refund. Replacement or reassignment is not proposed for the MVP.

Allowed transitions:
- `PENDING -> CONFIRMED`: parent payment succeeds. Reversible: no.
- `PENDING -> CANCELLED`: parent cancellation, payment failure/expiration, or vendor cancellation before payment. Side effects: inventory released. Reversible: no.
- `CONFIRMED -> FULFILLED`: vendor marks fulfillment complete. Preconditions: shipment is `DELIVERED` or approved fulfillment evidence exists. Reversible: no.
- `CONFIRMED -> CANCELLED`: only as part of an approved full Parent Order cancellation/refund workflow. Replacement or reassignment is not proposed for the MVP. Preconditions: no partial refund or independent financial settlement occurs. Reversible: no.

VendorOrders fulfill independently for completion tracking, but they are not independently paid or refunded.

### Payment — APPROVED

States: `PENDING`, `PAID`, `FAILED`, `REFUNDED`.

- One logical Payment record exists per Parent Order. Failed-payment retries reuse the same Payment record; retries must not create a new logical Payment record.
- Auditable payment attempt history: each attempt, including the initial attempt and each retry, records attempt number, provider, provider reference, idempotency key, outcome, request/initiation timestamp, provider response timestamp, and reconciliation result. The logical Payment state is separate from attempt history.
- `PENDING -> PAID`: verified provider event or authorized internal workflow. Preconditions: no prior successful charge exists; the triggering event or attempt is idempotent. Side effects: Parent Order and VendorOrders move to `CONFIRMED`. Reversible: no.
- `PENDING -> FAILED`: provider failure or timeout. Side effects: Parent Order may remain `PENDING` for retry while it remains eligible and unexpired, or move to `CANCELLED` if retry is not allowed or the order expires. Reversible: no.
- `FAILED -> PENDING`: retry initiated for an eligible, unexpired Parent Order through a verified provider event or authorized internal workflow. Preconditions: Parent Order remains unexpired and payable; no successful charge exists; retry limits are respected; the retry is idempotent. Side effects: none until payment succeeds; a new auditable payment attempt is recorded. Reversible: no.
- `PAID -> REFUNDED`: only after Refund reaches `SUCCEEDED`. Side effects: Parent Order and VendorOrders are already or become `CANCELLED`. Reversible: no.

Failed-payment retry and duplicate-charge prevention:
- Retries are allowed only while the Parent Order remains unexpired and payable.
- Retry limits and the exact expiration policy remain UNRESOLVED and require owner approval.
- Duplicate successful charges are prevented by provider idempotency keys, unique provider event identifiers, unique successful-charge constraints, transactions, and compare-and-set Payment status updates. Only the first accepted successful attempt moves the Payment record to `PAID`; later duplicate successful events are ignored or reconciled as duplicates.
- A successful retry moves the same Payment record to `PAID`.
- Payment has no `REFUND_PENDING` state in this proposal. `Refund` remains the separate source of truth for refund progress. Duplicate payment events are ignored using event identifiers and idempotency keys. Delayed events are reconciled against current order state. Payment success after cancellation or expiration does not confirm the order; it is recorded as an exception and resolved through refund or manual handling.

### Refund — APPROVED

States: `PENDING`, `SUCCEEDED`, `FAILED`.

- One logical full Refund record exists per Parent Order. Retry attempts reuse the same logical Refund record and must not create a duplicate logical refund.
- Auditable refund attempt history: each attempt records attempt number, provider, provider reference, idempotency key, outcome (`SUCCEEDED`, `FAILED`, or `UNCERTAIN`), initiation timestamp, provider response timestamp, and reconciliation result. The logical Refund state is separate from attempt history.
- Distinguish an uncertain provider outcome from a confirmed refund failure: an attempt with an unknown or ambiguous provider result leaves the Refund in `PENDING` and is recorded as `UNCERTAIN`; a provider-confirmed rejection, or an approved timeout policy that converts an unresolved attempt to failure, moves the Refund to `FAILED`.
- `PENDING -> SUCCEEDED`: provider confirms the full refund. Side effects: Payment becomes `REFUNDED`; Parent Order and VendorOrders are `CANCELLED`; inventory is released. Reversible: no.
- `PENDING -> FAILED`: provider rejects the full refund or an approved timeout policy converts an unresolved attempt to a confirmed failure. Side effects: Parent Order becomes or remains `CANCELLED`; Payment remains `PAID` with an outstanding refund; retry is allowed only after the attempt is no longer uncertain. Reversible: no.
- `FAILED -> PENDING`: retry initiated for the same full refund. Preconditions: Parent Order remains `CANCELLED`; Payment remains unreconciled; the previous attempt outcome is confirmed failed, not uncertain. Side effects: none until refund succeeds; a new auditable refund attempt is recorded using the same idempotency key. Reversible: no.

Refund retry and idempotency:
- Reuse the same idempotency key when retrying the same unresolved logical refund operation.
- Never issue another refund while the previous attempt's outcome is uncertain. If an attempt is `UNCERTAIN`, retry is blocked until reconciliation or manual resolution resolves it.
- A confirmed failure may be retried safely by transitioning `FAILED -> PENDING` with the same idempotency key and a new auditable attempt. Provider idempotency prevents a duplicate refund even if an earlier attempt later succeeds.
- Payment becomes `REFUNDED` only after the full refund is confirmed successful.
- MVP supports full refunds only. `CANCELLED` never implies that a refund succeeded. Refund is a separate auditable entity. A failed refund leaves the Parent Order `CANCELLED` and the Payment unreconciled until a successful retry or manual resolution.

### Shipment — APPROVED

States: `PENDING`, `SHIPPED`, `DELIVERED`.

- `PENDING`: shipment record exists but shipment has not started.
- `SHIPPED`: shipment has started and tracking/details have been recorded.
- `DELIVERED`: delivery has been recorded.

Allowed transitions:
- `PENDING -> SHIPPED`: owning vendor records shipment and tracking details. This transition is the proposed definition of shipment start. Reversible: no.
- `SHIPPED -> DELIVERED`: owning vendor records delivery. Reversible: no.

Shipment and delivery rules:
- Only `PENDING -> SHIPPED -> DELIVERED` is proposed for MVP. Do not introduce a shipment `FAILED` state.
- Shipment start is the first transition to `SHIPPED` for any shipment under the Parent Order.
- The owning vendor records delivery.
- Customer confirmation of receipt is optional and is not required for Parent Order completion.
- Parent Order becomes `COMPLETED` when all VendorOrders are `FULFILLED`.
- A vendor may act only on shipments for its own VendorOrders. Customers may read shipment details for their own orders only. Delivery exceptions are handled through approved cancellation/refund reasons or manual resolution unless an additional shipment state is explicitly approved.

### Cancellation and Refund Eligibility — APPROVED

- Before payment: customer cancellation cancels the entire pending Parent Order and releases inventory.
- After payment, before shipment starts: customer cancellation is allowed for the entire Parent Order and requires one full refund. Vendor inability to fulfill a VendorOrder uses the same full Parent Order cancellation and full refund.
- After shipment starts: normal customer cancellation is unavailable in the MVP. Exceptional post-shipment disputes or cancellation handling are outside the normal MVP workflow.
- Vendor cancellation after payment is not supported for an individual VendorOrder. Replacement or reassignment is not proposed for the MVP.
- Shipping fees are fully refundable when the entire Parent Order is cancelled before any shipment starts.
- After shipment starts, shipping-fee refunds are not automatic and remain outside the normal MVP workflow.
- Payment success after cancellation or expiration: do not confirm the order. Record the event and initiate refund or manual resolution.
- Duplicate or concurrent cancellation/refund requests: use idempotency keys, unique constraints, transactions, and compare-and-set status updates. Only the first accepted request changes state; later requests return current state.

### Completion and Delivery Confirmation — APPROVED

- Parent Order becomes `COMPLETED` only when every VendorOrder is `FULFILLED`.
- A VendorOrder becomes `FULFILLED` only after its shipment is marked `DELIVERED` or approved fulfillment evidence exists.
- The owning vendor records delivery. The customer may separately confirm receipt, but customer confirmation is not required for MVP completion unless a clear technical reason justifies it.
- If one VendorOrder cannot be fulfilled, the Parent Order does not partially complete. Under the single-payment model, use full Parent Order cancellation and full refund.

### Financial Effects — APPROVED

- Cancellation and refund do not mutate immutable order snapshots. Refund amounts are recorded separately on Payment and Refund records.
- Full refund releases inventory and reverses simulated payout balances.
- Shipping fees are fully refundable when the entire Parent Order is cancelled before any shipment starts.
- After shipment starts, shipping-fee refunds remain outside the normal MVP workflow.
- Vendor payout amount remains the commission base minus commission, plus any shipping-fee component only under an approved payout rule.
- No partial refund, partial post-payment cancellation, replacement, or reassignment is proposed for the MVP.

### Recommendation

Use strict, separate state machines. Payment drives Order confirmation. VendorOrders fulfill independently for completion tracking but are not independently paid or refunded. Parent Order completion requires all VendorOrders to be fulfilled. Full refunds cancel the affected order and release inventory. Webhooks and refund requests are signature-verified and idempotent. Shipment start is defined as the transition from `PENDING` to `SHIPPED`.

### Single Parent Order Payment and Full Parent Order Cancellation/Refund Only — APPROVED

- One payment transaction covers the entire Parent Order.
- All VendorOrders under the Parent Order share the same payment outcome.
- Independent VendorOrder payment settlement is out of MVP scope.
- After successful payment, independent VendorOrder cancellation is not supported in MVP.
- After payment, customer cancellation applies to the entire Parent Order only.
- A successful full cancellation triggers a full refund of the Parent Order payment.
- Partial refunds are out of MVP scope.
- Partial cancellation and vendor-specific post-payment refunds are deferred.
- Do not mark an Order as refunded until the payment provider confirms successful refund completion.

Cancellation rules:
- Customer cancellation before payment cancels the pending Parent Order and releases inventory.
- Customer cancellation after successful payment but before any VendorOrder reaches `SHIPPED` applies to the entire Parent Order and requires one full refund.
- Once any shipment under the Parent Order has started, normal customer cancellation is unavailable in the MVP. Exceptional post-shipment disputes or cancellation handling are outside the normal MVP workflow.
- Vendor inability to fulfill an individual VendorOrder after payment and before shipment starts uses full Parent Order cancellation and full refund. Replacement or reassignment is not proposed for the MVP.
- If one VendorOrder cannot be fulfilled before shipment while other VendorOrders are ready, do not partially cancel. Use full Parent Order cancellation and full refund.
- Payment success arriving after cancellation or order expiration must not confirm the order. Record an exception and initiate refund or manual resolution.
- Duplicate or concurrent cancellation requests are idempotent: only the first accepted request changes state; later requests return the current state.

Shipping-fee refund treatment:
- Shipping fees are fully refundable when the entire Parent Order is cancelled before any shipment starts.
- After shipment starts, shipping-fee refunds are not automatic and remain outside the normal MVP workflow.
- Original financial snapshots remain immutable. Refund amounts are recorded separately on Refund and Payment records.

Financial and state-machine consistency:
- `CANCELLED` means the order or payment outcome was cancelled. It does not imply that a refund succeeded.
- `PENDING`, `SUCCEEDED`, and `FAILED` refund states remain on the separate Refund entity.
- Recommended approach: do not add `REFUND_PENDING` to Payment. Keep Payment as `PAID` while Refund is `PENDING` or `FAILED`; move Payment to `REFUNDED` only when Refund is `SUCCEEDED`.
- A failed refund leaves the Parent Order `CANCELLED` and the Payment unreconciled/refund outstanding until a successful retry or manual resolution.
- Cancellation requested, cancellation accepted, refund pending, refund succeeded, and refund failed must be distinguishable in audit records.
- Parent Order total equals the sum of VendorOrder totals.
- VendorOrder total equals discounted product amount plus shipping fee.
- Coupon discount allocation is snapshotted and must not change after order creation.
- Commission is 10% of the discounted product amount.
- Shipping fees are excluded from commission.
- Vendor payout amount is the commission base minus commission, plus any shipping-fee component only under an approved payout rule.
- Full refund amount is the original Parent Order paid total, including shipping fees when cancellation occurs before shipment starts. After shipment starts, shipping-fee refunds remain outside the normal MVP workflow.
- A cancellation or refund affecting the Parent Order must not corrupt the immutable financial snapshots of individual VendorOrders.

### Consistency Validation — APPROVED

The refined model is intentionally consistent with:
- one atomic payment per Parent Order: one logical Payment record and one payment outcome for all VendorOrders;
- full Parent Order cancellation/refund only: no partial post-payment cancellation or partial refund;
- no normal cancellation after any shipment starts: shipment start blocks normal cancellation;
- full shipping-fee refund before shipment starts: shipping fees are fully refundable only when the entire Parent Order is cancelled before shipment starts;
- no automatic shipping-fee refund after shipment starts: post-shipment shipping-fee refunds remain outside the normal MVP workflow;
- simulated financial accounting only: all financial records are demonstration-only;
- Stripe Test Mode and local mock provider only: no live credentials or real money.

Retry behavior does not alter these rules. Retries reuse the same logical Payment and Refund records, preserve auditable attempt history, prevent duplicate successful charges or refunds, and do not create partial financial outcomes.

### Remaining Unresolved Lifecycle Decisions — UNRESOLVED

- Final approval of the proposed lifecycle state machines and cancellation/refund eligibility.
- Failed-payment retry window, retry limits, and Parent Order expiration policy.
- Any exceptional post-shipment cancellation/refund policy, if ever added in a future phase.
- Admin permission provisioning/seed design.
- Exact supported-country and supported-currency allowlists.

Implementation details such as payment attempt-history storage, refund attempt-history storage, idempotency key scope and persistence, provider outcome reconciliation, compare-and-set updates, and transaction handling are technical concerns to resolve during implementation. They do not change the approved business rules.

For each unresolved decision, the database, APIs, financial integrity, and implementation dependencies are affected by the approved transition rules.

## Lifecycle Review Notes — APPROVED WITH REMAINING UNRESOLVED DECISIONS

These notes document the approved lifecycle model and its remaining unresolved decisions.

### Conflicts and Tradeoffs

- The single-payment model prevents partial post-payment cancellation. Vendor inability to fulfill before shipment starts uses full Parent Order cancellation and full refund. Replacement or reassignment is not proposed for the MVP.
- Keeping Shipment minimal (`PENDING`, `SHIPPED`, `DELIVERED`) avoids an unapproved `FAILED` state. Delivery exceptions are handled through approved cancellation/refund reasons or manual resolution.
- Keeping `REFUND_PENDING` out of Payment makes `Refund` the sole source of truth for refund progress. This avoids contradictory payment states but requires correct status reconciliation.
- Customer cancellation after shipment starts is unavailable in the normal MVP workflow. This avoids conflicts with vendor fulfillment but leaves exceptional disputes outside the normal workflow.
- A failed refund leaves the Parent Order `CANCELLED` with an unreconciled Payment. This preserves cancellation state but requires safe retry handling to avoid duplicate refunds.
- Payment retry after expiration or cancellation can create a provider charge that must not confirm the order. Such events require exception handling and possible refund or manual resolution.
- Shipping fees are fully refundable before shipment starts, but shipping-fee refunds after shipment starts remain outside the normal MVP workflow.
- Parent Order completion depends on all VendorOrders being `FULFILLED`. Customer receipt confirmation is optional and not required unless a clear technical reason justifies it.

### Remaining Unresolved Lifecycle Questions

- Final approval of the proposed lifecycle state machines and cancellation/refund eligibility.
- Failed-payment retry window, retry limits, and Parent Order expiration policy.
- Any exceptional post-shipment cancellation/refund policy, if ever added in a future phase.
- Admin permission provisioning/seed design.
- Exact supported-country and supported-currency allowlists.

Implementation details such as payment attempt-history storage, refund attempt-history storage, idempotency key scope and persistence, provider outcome reconciliation, compare-and-set updates, and transaction handling are technical concerns to resolve during implementation. They do not change the approved business rules.

For each unresolved question, database enums, API authorization, financial snapshots, inventory behavior, and audit requirements are affected.

## 9. Remaining Unresolved Decisions
### Supported Country and Currency Lists — UNRESOLVED

Business question: what are the exact supported countries and currencies, and how is the excluded market represented in policy?

Viable options:
- A. Platform-managed allowlists configured outside application code.
- B. Hard-coded supported lists in application configuration.
- C. Vendor/customer self-selection with platform moderation.

Recommended MVP option: A.

ERD/database impact: optional policy tables or configuration records if allowlists are database-backed.

API impact: validation errors and onboarding/listing eligibility checks reference the approved policy.

Security/financial risks: incorrect or unreviewed lists can expose unsupported markets or currencies.

Blocked modules: Catalog, Cart, Checkout, Orders, Payments, Admin/Analytics (permission provisioning/seed design remains unresolved).

### Coupon Ownership — RESOLVED BY APPROVAL

Platform-owned coupons only in MVP. Vendor-owned coupons are deferred.

## 10. Final Validation

- APPROVED decisions: pricing, 10% commission, cart/checkout, approved Order, Payment, Refund, VendorOrder, and Shipment lifecycle state machines and cancellation/refund eligibility, single Parent Order payment and full Parent Order cancellation/refund, Stripe Test Mode payment provider with local mock provider, simulated payout accounting only, proportional coupon discount allocation, shipping, reviews, admin permission keys and management scope, coupons, multi-country support, multi-currency support, single-currency checkout.
- DEFERRED decisions: per-vendor commission overrides, guest carts, external carrier integrations, partial refunds, vendor-owned coupons, payout execution, automatic currency conversion.
- UNRESOLVED decisions: failed-payment retry window, retry limits, and Parent Order expiration policy; admin permission provisioning/seed design; any exceptional post-shipment cancellation/refund policy in a future phase; exact supported-country and supported-currency allowlists.
- Technical implementation details to resolve during implementation without changing approved business rules: payment/refund attempt-history storage, idempotency key scope and persistence, provider outcome reconciliation, compare-and-set updates, and transaction handling.
- APPROVED lifecycle refinements: lifecycle state machines, cancellation/refund eligibility, payment retry behavior rules, refund retry/idempotency rules, minimal shipment lifecycle, optional customer delivery confirmation, and final consistency validation. Retry window, retry limits, and Parent Order expiration policy remain unresolved owner decisions.
- The 10% commission rate is recorded consistently.
- Portfolio scope: all commerce and financial behavior is simulation-only; no real-money operations, live payment credentials, paid services, or real vendor settlements are permitted.
- No implementation scope was expanded.
- Only `docs/architecture/remaining-business-decisions.md` was changed.