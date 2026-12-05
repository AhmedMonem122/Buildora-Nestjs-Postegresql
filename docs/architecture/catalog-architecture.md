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
- No aliases, DAG edges, or inheritance.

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

## 5. Implementation details to be designed

These are not approved decisions. They must be designed during implementation without
altering approved decisions.

- Prisma model definitions and column types for `Category` (and later `Product`,
  `ProductVariant`, attribute, option, value, and assignment models).
- Root-parent storage representation (nullable `parentId` vs. sentinel) and cycle
  prevention for the single-parent tree.
- Category name uniqueness scope and collation/case sensitivity.
- Default status for newly created categories.
- Admin mutation API contract (create, rename, reparent, activate, deactivate,
  restore), request/response DTOs, and validation limits.
- Error codes and HTTP status mapping for invalid parent, inactive-parent blocks,
  and visibility-related outcomes.
- Concurrency and locking strategy for tree mutations and ordering.
- Whether Additional categories are stored as separate assignment rows.
- Attribute model details: assignment to categories, mode representation, option
  storage, typed value payload storage, immutability enforcement, and variant
  identity normalization/equality.
- Public endpoint serialization, controller placement, and integration with the
  response envelope.
- Sorting implementation (database `ORDER BY` vs. application-level).
- Test strategy (unit and e2e), including test-only insertion of
  `UserPlatformRole` for permission-guarded paths.
- Recommended first implementation slice: categories (schema + public read API +
  admin mutations guarded by `platform.catalog.manage`), then attributes, products,
  variants, and vendor listings.

---

## 6. Genuine unresolved questions

These cannot be answered from the approved decisions or existing repository
documentation and require a design decision before or during implementation.

1. Category name uniqueness scope and case sensitivity (global vs. per parent;
   case-sensitive vs. case-insensitive).
2. Maximum category depth, if any, and the mechanism for preventing cycles.
3. Default status of newly created categories (`ACTIVE` vs. `INACTIVE`).
4. Exact admin endpoint paths, payloads, and validation limits.
5. Concurrency semantics for simultaneous tree mutations (locking and ordering).
6. Rename-related technical implications for categories (validation, ordering, and
   any internal identifier or reference handling), excluding uniqueness scope and
   case sensitivity, which are covered by question 1.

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
