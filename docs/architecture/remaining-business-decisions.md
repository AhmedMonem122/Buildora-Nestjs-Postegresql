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

### Remaining Order/Payment Decisions — UNRESOLVED

Business question: what are the exact valid state transitions and cancellation/refund eligibility?

Provider note: the payment provider is approved as Stripe Test Mode with a local mock provider; provider selection is no longer unresolved.

Viable options:
- A. Strict linear transitions with explicit cancellation/refund eligibility.
- B. Flexible transitions with admin override.
- C. Provider-defined transitions.

Recommended MVP option: A, using the approved Stripe Test Mode and local mock provider abstraction.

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

### Shipment Lifecycle — UNRESOLVED

Business question: what is the approved shipment lifecycle and allowed transitions?

Viable options:
- A. `PENDING`, `SHIPPED`, `DELIVERED`.
- B. `PENDING`, `SHIPPED`, `IN_TRANSIT`, `DELIVERED`, `FAILED`.
- C. Carrier-defined statuses.

Recommended MVP option: A unless additional statuses are explicitly approved.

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

### Shipping Refund Treatment — UNRESOLVED

Business question: are shipping fees refunded on cancellation or refund, and under what conditions?

Viable options:
- A. Shipping fees are non-refundable.
- B. Shipping fees are refunded only when the vendor cancels before shipment.
- C. Shipping fees follow the product refund outcome.

Recommended MVP option: B, unless another rule is approved.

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

## 7. Admin and Analytics — APPROVED WITH SCOPE LIMITS

Approved initial platform permission keys:
- `platform.admin.view`
- `platform.admin.manage`

Requirements:
- `platform.admin.view` gates read-only platform administration and analytics capabilities.
- `platform.admin.manage` gates approved platform configuration and management operations.
- Do not reuse `platform.catalog.manage` as a substitute for these permissions.
- Do not grant either permission automatically to vendors.
- Do not automatically grant permissions to existing users.
- Seed changes require a separately reviewed authorization design.
- Keep sensitive operations separable in the future; do not assume `platform.admin.manage` should permanently cover every financial or user-management operation.

### Unresolved Admin/Analytics Decisions

Business question: which operations are permitted under `platform.admin.manage`, and when are permission seeds approved?

Viable options:
- A. Define an explicit allowlist of manageable operations before seeding.
- B. Grant broad admin management now and refine later.
- C. Defer admin management entirely and implement view-only analytics first.

Recommended MVP option: A for management operations; C is acceptable if no management scope is approved.

ERD/database impact: no new tables initially; permission rows seeded only after approval.

API impact: admin/analytics endpoints gated by approved permissions.

Security/financial risks: overbroad admin permissions can expose sensitive operations.

Blocked modules: Admin/Analytics.

## 8. Coupons — APPROVED

- Platform-owned coupons only in MVP.
- Supported types: percentage and fixed amount.
- No coupon stacking.
- Support start/end dates and global/per-user usage limits.
- Persist redemption records.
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

### Country and Currency Validation Rules

- Validate customer and vendor onboarding against the platform supported-country policy.
- Validate vendor country eligibility server-side.
- Validate listing currency against the platform supported-currency policy.
- Validate checkout currency consistency before order creation.
- Treat historical order currency as immutable.

## Order, Payment, Refund, and Shipment Lifecycles — PROPOSED

These lifecycles are **PROPOSED**, not approved. They preserve all approved financial rules, especially one atomic Parent Order payment, full Parent Order refund only, no partial post-payment cancellation, and simulation-only financial behavior. They are intended as the simplest coherent MVP design.

### Parent Order — PROPOSED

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

### VendorOrder — PROPOSED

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

### Payment — PROPOSED

States: `PENDING`, `PAID`, `FAILED`, `REFUNDED`.

- `PENDING -> PAID`: verified provider event or authorized internal workflow. Side effects: Parent Order and VendorOrders move to `CONFIRMED`. Reversible: no.
- `PENDING -> FAILED`: provider failure or timeout. Side effects: Parent Order may remain `PENDING` for retry while it remains eligible and unexpired, or move to `CANCELLED` if retry is not allowed or the order expires. Reversible: no.
- `FAILED -> PENDING`: retry initiated for an eligible, unexpired Parent Order through a verified provider event or authorized internal workflow. Preconditions: no successful charge exists; retry is idempotent. Side effects: none until payment succeeds. Reversible: no.
- `PAID -> REFUNDED`: only after Refund reaches `SUCCEEDED`. Side effects: Parent Order and VendorOrders are already or become `CANCELLED`. Reversible: no.

Failed-payment retries must not create duplicate successful charges or duplicate Payment records. A successful retry moves the same Payment record to `PAID`.

Payment has no `REFUND_PENDING` state in this proposal. `Refund` remains the separate source of truth for refund progress. Duplicate payment events are ignored using event identifiers and idempotency keys. Delayed events are reconciled against current order state. Payment success after cancellation or expiration does not confirm the order; it is recorded as an exception and resolved through refund or manual handling.

### Refund — PROPOSED

States: `PENDING`, `SUCCEEDED`, `FAILED`.

- `PENDING -> SUCCEEDED`: provider confirms the full refund. Side effects: Payment becomes `REFUNDED`; Parent Order and VendorOrders are `CANCELLED`; inventory is released. Reversible: no.
- `PENDING -> FAILED`: provider rejects or times out. Side effects: Parent Order becomes or remains `CANCELLED`; Payment remains `PAID` with an outstanding refund; retry is allowed. Reversible: no.
- `FAILED -> PENDING`: retry initiated for the same full refund using the same idempotency key. Preconditions: Parent Order remains `CANCELLED` and Payment remains unreconciled. Side effects: none until refund succeeds. Reversible: no.

MVP supports full refunds only. `CANCELLED` never implies that a refund succeeded. Refund is a separate auditable entity. A failed refund leaves the Parent Order `CANCELLED` and the Payment unreconciled until a successful retry or manual resolution.

### Shipment — PROPOSED

States: `PENDING`, `SHIPPED`, `DELIVERED`.

- `PENDING`: shipment record exists but shipment has not started.
- `SHIPPED`: shipment has started and tracking/details have been recorded.
- `DELIVERED`: delivery has been recorded.

Allowed transitions:
- `PENDING -> SHIPPED`: owning vendor records shipment and tracking details. This transition is the proposed definition of shipment start. Reversible: no.
- `SHIPPED -> DELIVERED`: owning vendor or an approved delivery-confirmation actor records delivery. Reversible: no.

A vendor may act only on shipments for its own VendorOrders. Customers may read shipment details for their own orders only. The owning vendor records delivery. The customer may separately confirm receipt, but customer confirmation is not required for MVP completion unless a clear technical reason justifies it. A `FAILED` shipment state is not proposed for MVP; delivery exceptions are handled through approved cancellation/refund reasons or manual resolution unless an additional state is explicitly approved.

### Cancellation and Refund Eligibility — PROPOSED

- Before payment: customer cancellation cancels the entire pending Parent Order and releases inventory.
- After payment, before shipment starts: customer cancellation is allowed for the entire Parent Order and requires one full refund. Vendor inability to fulfill a VendorOrder uses the same full Parent Order cancellation and full refund.
- After shipment starts: normal customer cancellation is unavailable in the MVP. Exceptional post-shipment disputes or cancellation handling are outside the normal MVP workflow.
- Vendor cancellation after payment is not supported for an individual VendorOrder. Replacement or reassignment is not proposed for the MVP.
- Shipping fees are fully refundable when the entire Parent Order is cancelled before any shipment starts.
- After shipment starts, shipping-fee refunds are not automatic and remain outside the normal MVP workflow.
- Payment success after cancellation or expiration: do not confirm the order. Record the event and initiate refund or manual resolution.
- Duplicate or concurrent cancellation/refund requests: use idempotency keys, unique constraints, transactions, and compare-and-set status updates. Only the first accepted request changes state; later requests return current state.

### Completion and Delivery Confirmation — PROPOSED

- Parent Order becomes `COMPLETED` only when every VendorOrder is `FULFILLED`.
- A VendorOrder becomes `FULFILLED` only after its shipment is marked `DELIVERED` or approved fulfillment evidence exists.
- The owning vendor records delivery. The customer may separately confirm receipt, but customer confirmation is not required for MVP completion unless a clear technical reason justifies it.
- If one VendorOrder cannot be fulfilled, the Parent Order does not partially complete. Under the single-payment model, use full Parent Order cancellation and full refund.

### Financial Effects — PROPOSED

- Cancellation and refund do not mutate immutable order snapshots. Refund amounts are recorded separately on Payment and Refund records.
- Full refund releases inventory and reverses simulated payout balances.
- Shipping fees are fully refundable when the entire Parent Order is cancelled before any shipment starts.
- After shipment starts, shipping-fee refunds remain outside the normal MVP workflow.
- Vendor payout amount remains the commission base minus commission, plus any shipping-fee component only under an approved payout rule.
- No partial refund, partial post-payment cancellation, replacement, or reassignment is proposed for the MVP.

### Proposed Recommendation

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

### Lifecycle Decisions Requiring Approval

- Whether customer cancellation is allowed after shipment starts under any exceptional reason.
- Whether shipping fees are refundable after shipment starts, or whether that remains outside the normal MVP workflow.
- When exactly a Parent Order becomes `COMPLETED`.
- Who may confirm delivery and whether customer receipt confirmation is required for a clear technical reason.
- Failed-payment retry window, retry limits, and duplicate-charge prevention details.
- Failed-refund retry behavior and unreconciled-state handling.
- Whether shipment failure requires a separate `FAILED` state.
- Exact order expiration and abandoned-payment handling.

For each unresolved decision, the database, APIs, financial integrity, and implementation dependencies are affected by the approved transition rules.

## Lifecycle Review Notes — PROPOSED

These notes are **PROPOSED**, not approved. They refine the lifecycle model above while preserving all approved decisions.

### Conflicts and Tradeoffs

- The single-payment model prevents partial post-payment cancellation. Vendor inability to fulfill before shipment starts uses full Parent Order cancellation and full refund. Replacement or reassignment is not proposed for the MVP.
- Keeping Shipment minimal (`PENDING`, `SHIPPED`, `DELIVERED`) avoids an unapproved `FAILED` state. Delivery exceptions are handled through approved cancellation/refund reasons or manual resolution.
- Keeping `REFUND_PENDING` out of Payment makes `Refund` the sole source of truth for refund progress. This avoids contradictory payment states but requires correct status reconciliation.
- Customer cancellation after shipment starts is unavailable in the normal MVP workflow. This avoids conflicts with vendor fulfillment but leaves exceptional disputes outside the normal workflow.
- A failed refund leaves the Parent Order `CANCELLED` with an unreconciled Payment. This preserves cancellation state but requires safe retry handling to avoid duplicate refunds.
- Payment retry after expiration or cancellation can create a provider charge that must not confirm the order. Such events require exception handling and possible refund or manual resolution.
- Shipping fees are fully refundable before shipment starts, but shipping-fee refunds after shipment starts remain outside the normal MVP workflow.
- Parent Order completion depends on all VendorOrders being `FULFILLED`. Customer receipt confirmation is optional and not required unless a clear technical reason justifies it.

### Unresolved Lifecycle Questions

- Whether customer cancellation is allowed after shipment starts under any exceptional reason.
- Whether shipping fees are refundable after shipment starts, or whether that remains outside the normal MVP workflow.
- When exactly a Parent Order becomes `COMPLETED`.
- Who may confirm delivery and whether customer receipt confirmation is required for a clear technical reason.
- Failed-payment retry window, retry limits, and duplicate-charge prevention details.
- Failed-refund retry behavior and unreconciled-state handling.
- Whether shipment failure requires a separate `FAILED` state.
- Exact order expiration and abandoned-payment handling.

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

Blocked modules: Catalog, Cart, Checkout, Orders, Payments, Admin/Analytics.

### Coupon Ownership — RESOLVED BY APPROVAL

Platform-owned coupons only in MVP. Vendor-owned coupons are deferred.

## 10. Final Validation

- APPROVED decisions: pricing, 10% commission, cart/checkout, order/payment lifecycle, single Parent Order payment and full Parent Order cancellation/refund, Stripe Test Mode payment provider with local mock provider, simulated payout accounting only, proportional coupon discount allocation, shipping, reviews, admin permission keys, coupons, multi-country support, multi-currency support, single-currency checkout.
- DEFERRED decisions: per-vendor commission overrides, guest carts, external carrier integrations, partial refunds, vendor-owned coupons, payout execution, automatic currency conversion.
- UNRESOLVED decisions: approval of proposed lifecycle transitions, cancellation eligibility, retry behavior, and refund eligibility; shipping refund treatment after shipment starts; admin management scope; exact supported-country and supported-currency lists.
- The 10% commission rate is recorded consistently.
- Portfolio scope: all commerce and financial behavior is simulation-only; no real-money operations, live payment credentials, paid services, or real vendor settlements are permitted.
- No implementation scope was expanded.
- Only `docs/architecture/remaining-business-decisions.md` was changed.