# Buildora — Catalog Architecture (S1)

**Status:** Approved catalog decisions recorded. Documentation only. This document does not
authorize or implement application code, Prisma models, migrations, controllers, services,
or tests.

**Companion document:** `docs/architecture/identity-access-schema.md` (identity, access,
vendor RBAC, platform RBAC, locking, seed/bootstrap). Catalog entities are explicitly out
of scope there (§1, "Out of scope").

**Source of approved decisions:** Approved project-planning catalog decisions (S1) and the
identity/access architecture document, especially §4.1 (locking/authorization context) and
§19 (seed/bootstrap). This document records those decisions for implementation; it does
not reopen them.

---

## 1. Purpose and scope

This document defines the approved Catalog architecture decisions for Buildora.

In scope:

- Platform-global catalog entities: `Category`, `Product`, `ProductVariant`.
- Vendor listings created against `ProductVariant`s.
- Category tree shape and rules.
- Attribute assignment, modes, and variant-defining attributes.
- Product/variant/category states and lifecycle (no deletion).
- Attribute value payloads and variant identity.
- Deactivation and reparenting rules.
- Public visibility rules.
- S1 public categories endpoint contract.
- RBAC S17 Option A and the deferral of Bootstrap S20.

Out of scope for this document:

- Identity, session, authentication, and vendor membership architecture (companion
  document).
- Inventory, cart, checkout, orders, payments, shipping, reviews, and other business
  modules.
- Bootstrap CLI / `SECURITY DEFINER` function implementation (deferred milestone S20).

---

## 2. Relationship to identity and access

- Catalog mutations that are platform-administrative are guarded by
  `platform.catalog.manage` (approved decision 17).
- Public read of categories requires no permission (approved decision 12).
- The platform authorization foundation exists at
  `src/common/auth/platform-authorization.module.ts` and is not yet registered in
  `AppModule` as of the RBAC seed milestone. Catalog modules must import it and apply
  its guard explicitly.
- Catalog entities (`Category`, `Product`, `ProductVariant`) are platform-global and are
  not tenant-scoped by vendor. Vendor-specific offers, pricing, and availability are
  represented by `VendorListing` against `ProductVariant`, consistent with the README
  decision "Product separate from VendorListing".
- Tenant-isolation rules in the companion document apply to vendor-owned data, not to
  platform-global catalog rows. Catalog globality is an explicit approved exception, not
  a contradiction.
- Migration workflow (create-only generation, review, deploy) and locking conventions
  from the companion document (§18.1, §4.1) apply when catalog schema is implemented.
- `prisma/seed.ts` seeds only `SUPER_ADMIN` and `platform.catalog.manage` plus their
  grant. No catalog rows are seeded (approved decision 17).

---

## 3. Approved decisions

The following decisions are approved and must be preserved. Numbering matches the
approved decision list.

1. Platform-global `Category`, `Product`, and `ProductVariant` entities. Vendors create
   `VendorListing`s against `ProductVariant`s.
2. A product has exactly one Primary category and may have Additional categories.
   Primary controls applicability. No category overlap.
3. Attributes are global and explicitly assigned. Attribute applicability is controlled
   by Primary category only.
4. Variant-defining attributes come only from the Primary category. If none are
   selected, the product has one default variant.
5. Categories use a strict single-parent tree. No aliases, DAG, or inheritance.
6. Attribute modes: predefined-only, free-form-only, or both. Option labels are
   editable. Requiredness is enforced at publication.
7. No deletion. Product states: `DRAFT`/`PUBLISHED`/`ARCHIVED`. Variant and Category
   states: `ACTIVE`/`INACTIVE`. Restore preserves identity.
8. Attribute values use typed Text/Number/Boolean payloads. Used payloads are
   immutable. Variant identity is based on typed semantic payload, not option ID or
   label.
9. Deactivation preserves children and assignments. An inactive immediate parent blocks
   new child creation and new assignments only.
10. Public visibility requires the category and all its ancestors to be `ACTIVE`.
11. An `ACTIVE` category hidden by an inactive ancestor remains assignable. An
    `INACTIVE` category may be reparented under an `ACTIVE` parent. An `ACTIVE`
    category may be reparented under a stored-`ACTIVE` parent even if that parent is
    derivatively hidden. Root reparenting preserves status.
12. Public endpoint `GET /api/v1/catalog/categories` is included in S1, is public, and
    requires no permission.
13. Public visibility follows the approved ancestor visibility rule. No stored
    visibility flags.
14. Exact response shape, within the existing response envelope:
    - `id`
    - `name`
    - `parentId`
    - `children`

    Roots have `parentId: null`; leaves have `children: []`.
15. Siblings are ordered by `name ASC`, then `id ASC`.
16. No pagination, caching, slug, description, `imageUrl`, or `sortOrder` in this
    public endpoint.
17. RBAC S17 Option A is approved: seed only `SUPER_ADMIN` and
    `platform.catalog.manage`; defer other platform permissions and `SUPPORT`.
18. Bootstrap S20 is a separate deferred milestone and is not authorized by this
    task.

The following additional decisions were approved during the Category Foundation
design review and are equally binding:

19. Category names are unique per parent, including root categories. The same
    name may exist under different parents.
20. Category name uniqueness is case-insensitive.
21. No hard maximum category depth.
22. Newly created categories default to `ACTIVE`.
23. Renaming an `INACTIVE` category is allowed.
24. Reparenting preserves the category's existing status, whether `ACTIVE` or
    `INACTIVE`, including root reparenting.
25. Administrative responses may include `id`, `name`, `parentId`, `status`,
    `createdAt`, and `updatedAt`. Nested `children` are included only for
    endpoints that return a tree; not every admin operation must return a full
    tree.
26. Maximum category name length is 120 characters.

---

## 4. Grouped elaboration (derived, not new rules)

This section restates approved decisions grouped for implementation planning. It adds no
new business rule.

### 4.1 Entity model and ownership

- `Category`, `Product`, and `ProductVariant` are platform-global.
- `VendorListing` is created by a vendor against a `ProductVariant`.
- A `Product` has exactly one Primary category and zero or more Additional
  categories. Primary controls applicability (attributes and variant-defining
  attributes). No category may appear in both roles for the same product.

### 4.2 Category tree

- Strict single-parent tree: each category has at most one parent.
- Root categories are represented by `parentId = null`; no sentinel value is used.
- No aliases, DAG edges, or inheritance.
- No hard maximum category depth.
- Tree construction and traversal must safely handle deep trees without relying
  on unbounded call-stack recursion.
- Category names are unique per parent, case-insensitively.
- Application-level cycle prevention under the category-tree advisory lock is
  mandatory.

### 4.3 Attributes and variants

- Attributes are global and explicitly assigned.
- Attribute applicability is controlled by Primary category only.
- Variant-defining attributes come only from the Primary category.
- If no variant-defining attributes are selected, the product has one default
  variant.
- Attribute modes: predefined-only, free-form-only, or both.
- Option labels are editable.
- Requiredness is enforced at publication.

### 4.4 States and lifecycle

- No hard deletion. Restore preserves identity.
- Product states: `DRAFT`, `PUBLISHED`, `ARCHIVED`.
- Variant and Category states: `ACTIVE`, `INACTIVE`.
- Newly created categories default to `ACTIVE`.
- Renaming is allowed for `ACTIVE` and `INACTIVE` categories.
- Reparenting preserves the category's existing status.

### 4.5 Attribute values and variant identity

- Attribute values use typed Text/Number/Boolean payloads.
- Used payloads are immutable.
- Variant identity is based on the typed semantic payload, not on option ID or label.

### 4.6 Deactivation

- Deactivation preserves children and assignments.
- An inactive immediate parent blocks new child creation and new assignments only.

### 4.7 Visibility

- Public visibility requires the category and all of its ancestors to be `ACTIVE`.
- No stored visibility flags; visibility is computed from ancestor states.
- An `ACTIVE` category hidden by an inactive ancestor remains assignable.
- An `INACTIVE` category may be reparented under an `ACTIVE` parent.
- An `ACTIVE` category may be reparented under a stored-`ACTIVE` parent even if
  that parent is derivatively hidden.
- Root reparenting preserves status.

### 4.8 Public categories endpoint (S1)

- Route: `GET /api/v1/catalog/categories`.
- Public; no permission required.
- Response uses the existing response envelope.
- Each node: `id`, `name`, `parentId`, `children`.
- Roots: `parentId: null`. Leaves: `children: []`.
- Siblings ordered by `name ASC`, then `id ASC`.
- No pagination, caching, slug, description, `imageUrl`, or `sortOrder`.

### 4.9 RBAC

- Seed only `SUPER_ADMIN` and `platform.catalog.manage` plus their grant.
- Defer other platform permissions and `SUPPORT`.

### 4.10 Bootstrap

- Bootstrap S20 is a separate deferred milestone and is not authorized by this task.

---

### 4.11 Administrative responses

- Administrative responses may include `id`, `name`, `parentId`, `status`,
  `createdAt`, and `updatedAt`.
- Nested `children` are included only for endpoints that return a tree.
- This does not change the exact public response contract.

### 4.12 Name normalization

- Trim leading and trailing whitespace before saving a category name.
- Reject names that become empty after trimming.
- Preserve the intended display casing of the name.
- Apply consistent normalization and case-insensitive uniqueness rules across DTO
  validation, service logic, and database constraints.
- The approved 120-character maximum must be enforced consistently across DTO
  validation and database storage, with service-level normalization and
  validation kept consistent.
- Do not silently introduce accent-insensitive matching or other Unicode
  equivalence rules without an explicit decision.

## 5. Implementation details to be designed

These are not approved decisions. They must be designed during implementation without
altering approved decisions.

- Prisma model definitions and column types for `Category` (and later `Product`,
  `ProductVariant`, attribute, option, value, and assignment models).
- Root categories use nullable `parentId`; no sentinel value is used. Cycle
  prevention for the single-parent tree remains required.
- Name normalization and the approved 120-character maximum length, applied
  consistently in DTO validation, service logic, and database constraints.
- Deep-tree construction and traversal without unbounded call-stack recursion.
- Admin mutation API contract (create, rename, reparent, activate, deactivate,
  restore), request/response DTOs, and validation limits.
- Error codes and HTTP status mapping for invalid parent, inactive-parent blocks,
  and visibility-related outcomes.
- Concurrency and locking strategy for tree mutations and ordering, as specified
  in §5.1.
- Database uniqueness strategy, as specified in §5.2.
- Deep-tree handling, as specified in §5.3.
- Whether Additional categories are stored as separate assignment rows.
- Attribute model details: assignment to categories, mode representation, option
  storage, typed value payload storage, immutability enforcement, and variant
  identity normalization/equality.
- Public endpoint serialization, controller placement, and integration with the
  response envelope.
- Sorting implementation (database `ORDER BY` vs. application-level).
- Administrative response fields, as specified in §4.11.
- Test strategy (unit and e2e), including test-only insertion of
  `UserPlatformRole` for permission-guarded paths.
- Recommended first implementation slice: categories (schema + public read API +
  admin mutations guarded by `platform.catalog.manage`), then attributes, products,
  variants, and vendor listings.

---

### 5.1 Category-tree mutation concurrency

- All category-tree mutations acquire the same fixed PostgreSQL transaction-level
  advisory lock.
- Acquire the advisory lock before any category row lock.
- Use `READ COMMITTED`.
- Re-read the latest committed tree state after acquiring the advisory lock.
- Perform cycle detection after acquiring the lock and before updating.
- Acquire affected category row locks in ascending ID order.
- Perform validation and updates in the same transaction.
- Use conditional updates as the final claim.
- No external calls inside the transaction.
- The advisory lock is released automatically at commit or rollback.
- Do not lock the acting user row for category mutations.
- Do not automatically require product/category assignment operations to acquire
  the tree advisory lock unless a specific protected invariant requires it.
- The advisory lock serializes category-tree mutations and prevents concurrent
  reparent operations from creating cycles.

### 5.2 Database uniqueness strategy

- Non-root sibling uniqueness is enforced across `(parent_id, lower(name))`.
- Root uniqueness requires a separate partial unique index on `lower(name)`
  where `parent_id IS NULL`.
- A normal composite unique constraint does not prevent duplicate root names
  because PostgreSQL treats NULL values as distinct by default.
- Keep the direct self-parent `CHECK` constraint as a supplementary safeguard
  only; it does not prevent longer cycles.
- Application-level cycle detection under the advisory lock remains mandatory.

### 5.3 Deep-tree handling

- Unlimited depth does not permit unsafe recursive implementation.
- Tree construction and traversal must safely handle deep trees without relying
  on unbounded call-stack recursion.
- Preserve the approved public tree response and visibility rules.

## 6. Genuine unresolved questions

These cannot be answered from the approved decisions or existing repository
documentation and require a design decision before or during implementation.

1. Exact admin endpoint paths, payloads, and validation limits.
2. Rename-related technical implications for categories, limited to validation
   after name normalization, handling uniqueness conflicts during rename or
   reparent, and preserving category identity and references. The following are
   already approved and must not be reopened: renaming `INACTIVE` categories is
   allowed; category names are unique per parent, case-insensitively; and
   reparenting preserves status.

---

## 7. Contradictions discovered

No contradictions were found between the approved catalog decisions and the existing
repository documentation or code reviewed.

Clarifications recorded (not contradictions):

- Catalog entities are platform-global, while vendor-owned data remains tenant-scoped.
  This is an explicit approved exception.
- "No deletion" applies to catalog entities. It does not conflict with cascade
  behavior defined for identity/vendor tables in the companion document, which is a
  separate scope.
- The existing `Catalog` Swagger tag and the `platform.catalog.manage` permission key
  are consistent with approved decisions.

---

## 8. Readiness for review

This document is ready for review. It records approved decisions, separates them from
implementation details to be designed, and lists genuine unresolved technical
questions. It does not implement, migrate, seed, or test anything, and it does not
modify RBAC or bootstrap decisions. Implementation remains a separate, subsequent task.
