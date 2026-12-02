# Buildora — Stage 3: Identity, Access Management & Authentication

**Status:** Proposal, revision 10.10 — **READY FOR INDEPENDENT REVIEW — NOT APPROVED**. This revision is **not** approved and does not authorize
implementation. `prisma/schema.prisma` is unchanged, no packages were installed,
no migration exists, and no application code was written. Revision 10 was a
documentation-only correction of revision 9; revision 10.1 was a strictly
targeted errata patch on revision 10 (migration verification table count,
observer privilege, production cookie setting); **revision 10.2 is a
documentation-only correction of the independent review findings F1–F11**;
**revision 10.2.1 was a narrowly scoped documentation-only correction to F6 email
canonicalization; revision 10.2.2 is a documentation-only wording correction to
its parity description**; **revision 10.3 is a documentation-only correction pass
applying the confirmed findings D2–D6 and the credential-redaction clarification
D1 from the independent review**; **revision 10.4 recorded one disposition for
each RV-01–RV-26, CL-01–CL-40, and PR-01–PR-17 and reopened class 1 as OPEN PENDING
FRESH REVIEW**; **revision 10.5 is a documentation-only correction pass
applying the original NEW-01–NEW-23 independent-review findings**;
**revision 10.6 is a documentation-only correction of the NEW-09 bootstrap
least-privilege locking contradiction**; **revision 10.7 is a
documentation-only correction of the §18.5 function-ownership provisioning
sequence and the definer's column-level `UPDATE` grants**; **revision 10.8
is a documentation-only correction that makes the §18.5 function creation and
security-ACL transition atomic and hardens the pinned `SECURITY DEFINER`
`search_path`**; **revision 10.9 is a documentation-only correction that
places the `public` schema `PUBLIC`-ACL hardening inside that same provisioning
transaction before `COMMIT`**; and **revision 10.10 is a documentation-only
correction that completes the public-schema trust-boundary verification by
identifying the only trusted DDL principals and enumerating every role with
effective `CREATE` on `public`**. No revision changed an implemented artifact. The 10.1 errata
are recorded in §23 ("Revision 10.1 — targeted errata"); the 10.2 corrections
are recorded in §23 ("Revision 10.2 — independent review corrections") and
traced in §24; the F6 refinement is recorded in §23, §24, and §25; the 10.3,
10.4, 10.5, 10.6, 10.7, 10.8, 10.9, and 10.10 corrections are recorded in §23, §24, and §25.
Revisions 10.8, 10.9, and 10.10 claim no implementation, migration, test execution, runtime
check, logger inspection, database query, role provisioning, function creation,
transaction execution, grant, environment change, or deployment verification.

**Revision 10 closes the audit findings H1–H5, M1–M8, and L1–L6** without
redesigning the previously accepted architecture decisions. It changes no
tenancy, ownership, RBAC separation, session-model, or lock-order decision.
The corrections are:

1. **H1 — migration workflow.** The initial migration is generated with
   `migrate dev --create-only` (or `migrate diff`), the raw-SQL constraints are
   appended **before** the migration is applied, the file is verified object by
   object, and only then is it applied with `migrate deploy`. A migration is
   never edited after it has been applied (§18.1).
2. **H2 — last active owner.** Deactivation and administrative suspension count
   the **remaining** active owners with the departing user excluded, per affected
   vendor, under the vendor lock, and abort atomically with
   `409 LAST_VENDOR_OWNER` (§8, §12.8, §12.9).
3. **H3 — reactivation.** `SUSPENDED → ACTIVE` is a conditional update that
   includes `status = 'SUSPENDED'`, requires exactly one affected row, and
   rejects `INVITED`, `ACTIVE`, and `REMOVED` (§10).
4. **H4 — role and grant writes.** Every vendor role/grant create, update, and
   delete is access-granting: actor `users FOR KEY SHARE` → `vendors FOR UPDATE`
   → roles/grants, with the actor's status revalidated under the lock (§4.1,
   §11).
5. **H5 — invitation resend.** Only an `INVITED` membership with an unconsumed,
   unrevoked invitation is resendable; `ACTIVE`, `SUSPENDED`, and `REMOVED` are
   rejected before any token is created or email sent (§9).
6. **Medium findings M1–M8.** Route-scoped logout idempotency (§12.5),
   distributed rate limiting (§12.10), explicit refresh-token transport and CSRF
   policy (§12.1), immutable system roles (§11.3), vendor write gates (§13),
   password policy (§12.5.2), administrative suspension (§12.9), and the
   concurrent-refresh policy (§12.4).
7. **Low findings L1–L6.** `sessions.absolute_expires_at` index (§6.2),
   removal of the unused `TOKEN_EXPIRED` and a defined `ACCESS_TOKEN_EXPIRED`
   (§14), one email canonicalization policy (§4.2), a 365-day `SecurityEvent`
   retention policy with PII rules (§18.4), an idempotent platform-role CLI
   (§19), and least-privilege `pg_stat_activity` observer permissions (§20).

Each finding is traced in §24. Nothing in this revision is claimed as implemented
or verified: every test in §20 is a specification, not an executed result.

**Revision 10.2 resolves or explicitly defers F1–F11 without redesigning the
tenancy, ownership, RBAC, session, or lock-order architecture:**

1. **F1 — CSRF delivery.** Split-origin browser clients receive the CSRF token
   in the login and refresh response bodies and can recover it after a reload
   from `GET /auth/csrf`; the token is session-bound and rotates with the refresh
   token. The raw refresh token never enters JavaScript (§12.1, §14).
2. **F2 — last platform administrator.** Suspension, self-deactivation, and any
   future platform-role change are serialized on the platform-role row and
   cannot remove the last active holder of `platform.role.manage`
   (`409 LAST_PLATFORM_ADMIN`); a reviewed break-glass procedure covers
   exceptional recovery (§12.9, §18.6).
3. **F3 — `rate_limit_counters` migrations.** The table is to be declared as a
   Prisma 7 externally managed table (proposed model declaration; Migrate skips
   it once declared), so shadow databases and later migrations cannot propose
   dropping it; a CI destructive statement guard and drift checks are specified
   (§6.18, §18.1, §18.7).
4. **F4 — vendor suspension.** Stage 3 explicitly **defers** vendor
   suspend/reactivate endpoints. User suspension is not vendor suspension;
   containment is a reviewed DBA runbook recorded as an external action (§13,
   §21, §24).
5. **F5–F8 — precision defects.** Both `sessions.ip_address` and
   `security_events.ip_address` are `inet`; email
   acceptance is explicitly ASCII-only with matching JavaScript and PostgreSQL
   case folding; `ACTIVE` users cannot retain `deactivatedAt`; retention
   predicates get the indexes they actually need (§4.2, §6.1, §6.17, §18.4).
6. **F9 — database roles.** Runtime, migration, prune, and observer roles are
   specified with least-privilege grants, ownership separation, rotation, and
   verification SQL; provisioning is an external action (§18.5, §24).
7. **F10–F11 — contracts and scope.** Login, refresh, logout, CSRF recovery, and
   error responses are one coherent contract for browser and non-browser
   clients (§12.1, §12.2, §12.4, §14); MFA/step-up is explicitly deferred and
   its risk is stated (§12.11, §21).
8. **Finding classification.** Findings are separated into architecture-approval,
   feature-implementation, migration, production-launch, and technical-debt
   classes; no F1–F11 finding is presented as an architecture-approval blocker
   after this revision (§24 "Blocker classification").

### Revision 10.5 summary (documentation only)

Revision 10.5 preserves every earlier revision record and corrects the 10.4
document only. It corrects the original NEW-01–NEW-23 documentation findings in
the active specification: conflicting invitation error maps, cancellation
idempotency after pruning, re-invitation source states, the `meta` response
envelope, rate-limit route coverage, the Prisma external-table requirement, the
production email guard, bootstrap CLI/provisioning privileges, error-code
attribution, mapped raw SQL table names, ERD labeling, `/auth/me` response shape,
enumeration wording, decision chronology, CL-13/CL-18 cross-references, H2 case
count, checksum authority, permission re-resolution, recorded logout-bypass/LRU
decisions, the deactivation guarded set, Unicode code-point password bounds, and
CL-28 test alignment. The identifiers follow the original review mapping; ancillary
corrections are recorded separately in §23. All RV/CL/PR entries still have
exactly one disposition.
Items marked `runtime or implementation verification` remain unverified evidence
requirements; PR-11 remains `accepted limitation`; PR-17 remains `deferred to
later stage`; and CL-35 and PR-07 are recorded as decisions already present in
the active specification, not as unresolved implementation choices. Class 1 is
**OPEN PENDING FRESH REVIEW**, and implementation remains **NOT APPROVED**. No
test result, migration application, runtime observation, logger/provider
inspection, database check, role grant, or deployment change is claimed.

### Revision 10.6 summary (documentation only)

Revision 10.6 preserves every earlier revision record and corrects only the
NEW-09 bootstrap privilege contradiction. PostgreSQL requires `UPDATE` privilege
on at least one column of a table in addition to `SELECT` for `SELECT ... FOR
KEY SHARE`, so the revision 10.5 CLI could not execute its documented ordered
locks with `buildora_bootstrap`'s `SELECT`/`INSERT`-only grants. The corrected
design keeps the same deterministic `users` → `platform_roles` →
`user_platform_roles` sequence but executes it inside a narrowly scoped
`SECURITY DEFINER` function owned by a dedicated `NOLOGIN` definer role. The
bootstrap login role has no direct table DML and only `EXECUTE` on that function;
the runtime role keeps `SELECT` only on `user_platform_roles`. No function,
migration, grant, role, script, test, or runtime behavior is claimed as
implemented or verified. Class 1 stays **OPEN PENDING FRESH REVIEW**, and
implementation stays **NOT APPROVED**.

### Revision 10.7 summary (documentation only)

Revision 10.7 preserves the 10.6 NEW-09 design and corrects two §18.5
provisioning details without changing the lock order, CLI privilege boundary,
RBAC model, exit codes, or approval status.

1. **Ownership transfer.** The 10.5-derived illustrative SQL created
   `public.grant_bootstrap_super_admin(text)` under one role, revoked `CREATE`
   from the intended `NOLOGIN` owner, and then executed
   `ALTER FUNCTION ... OWNER TO buildora_bootstrap_definer`. PostgreSQL requires
   the executing role to own the function, be able to `SET ROLE` to the new owner,
   and require the new owner to have `CREATE` on the function's schema (unless a
   superuser bypasses those checks). Revision 10.7 makes the DBA/provider
   provisioning identity explicit, grants temporary `SET`-capable membership and
   temporary schema `CREATE` to the definer before the ownership transfer, and
   revokes both immediately afterward. No superuser is assumed.
2. **Column-level locking privilege.** `FOR KEY SHARE` requires `SELECT` on the
   columns read and `UPDATE` on at least one column of each locked table.
   Revision 10.7 replaces table-wide `UPDATE` on `users` and `platform_roles`
   with `UPDATE (updated_at)` on each, plus column-scoped `SELECT` on only the
   columns the function reads. The function still issues no `UPDATE` statement;
   the privilege exists solely to satisfy PostgreSQL's locking rule.

The final definer remains `NOLOGIN`, owns the function, has no permanent schema
`CREATE`/DDL privilege, no `DELETE`, no unrelated table access, and no leftover
role membership. Class 1 stays **OPEN PENDING FRESH REVIEW**, and implementation
stays **NOT APPROVED**. No function, role, grant, migration, test, or runtime
behavior is claimed as implemented or verified.

### Revision 10.8 summary (documentation only)

Revision 10.8 preserves the 10.7 NEW-09 ownership and least-privilege design and
corrects two §18.5 security details without changing the function behavior,
lock order, CLI privilege boundary, RBAC model, exit codes, or approval status.

1. **Atomic function/ACL provisioning.** PostgreSQL grants `EXECUTE` on a newly
   created function to `PUBLIC` by default. The 10.7 illustrative SQL created
   `public.grant_bootstrap_super_admin(text)` and revoked `PUBLIC EXECUTE` only
   after ownership transfer and temporary-privilege cleanup, so autocommit
   execution could leave a committed privileged function executable by `PUBLIC`.
   Revision 10.8 places the complete bootstrap-definer provisioning sequence in
   one explicit `BEGIN`/`COMMIT` transaction and revokes `PUBLIC EXECUTE`
   immediately after `CREATE FUNCTION`, before any later provisioning statement.
   Any required step that fails rolls the whole transaction back. The procedure
   must enforce this boundary rather than rely on an operator enabling
   transaction mode manually.
2. **Pinned `search_path`.** The function now declares
   `SET search_path = pg_catalog, public, pg_temp` so `pg_temp` is explicit and
   last. All application objects remain schema-qualified (`public.users`,
   `public.platform_roles`, `public.user_platform_roles`, `public.user_status`);
   no unqualified application-table reference is introduced.

The final owner is still the `NOLOGIN` `buildora_bootstrap_definer` with only the
§18.5 column grants, no permanent schema `CREATE`/DDL, no `DELETE`, no unrelated
tables, and no leftover role membership. `EXECUTE` is still granted only to
`buildora_bootstrap`, and no `PUBLIC` or unrelated-role execution is permitted at
commit. Class 1 remains **OPEN PENDING FRESH REVIEW**, implementation remains
**NOT APPROVED**, and no function creation, grant, transaction, or runtime
behavior is claimed as executed or verified.

### Revision 10.9 summary (documentation only)

Revision 10.9 preserves every earlier revision record and the complete NEW-09
security model. It corrects one remaining §18.5 ordering gap: 10.8 placed
`REVOKE ALL ON SCHEMA public FROM PUBLIC` **after** `COMMIT`, so the transaction
that made the `SECURITY DEFINER` function visible did not itself establish the
trusted `public` schema ACL. Revision 10.9 moves that revoke **inside** the same
explicit provisioning transaction, **before** `CREATE FUNCTION` and therefore
before the function can become visible at `COMMIT`. The explicit `USAGE` grants
for `buildora_app`, `buildora_pruner`, `buildora_bootstrap`, and
`buildora_bootstrap_definer`, the schema owner's privileges, and the non-superuser
ownership-transfer sequence are unchanged. No separate post-`COMMIT` schema ACL
step is required, and a failure anywhere in the block rolls back the schema ACL
together with the function, ownership, ACLs, membership, and temporary
privileges. The approved setting
`SET search_path = pg_catalog, public, pg_temp` is not changed: `public` remains
in the pinned search path, and the contract now states that every schema on that
path is trusted and cannot be modified by untrusted roles at commit. §18.5, §19,
§20 L5/F9, §22, §23, §24, and §25 are reconciled. This is documentation only;
no transaction, grant, role, ACL, function, or runtime behavior is claimed as
executed or verified, and implementation remains **NOT APPROVED**.

### Revision 10.10 summary (documentation only)

Revision 10.10 preserves every earlier revision record and the complete 10.9
NEW-09 security model. It closes one verification gap: revoking `public` schema
privileges from `PUBLIC` does not revoke direct grants to named roles, and the
10.9 checks named only four roles. The trusted DDL principals for schema `public`
are now explicit: the documented schema owner / `buildora_migrator` where
applicable; the explicitly identified `<dba_admin>` or provider-managed
administrative identity where it legitimately requires schema DDL privileges;
and any other principal only if its DDL responsibility is explicitly documented
and reviewed. No other application, runtime, pruner, bootstrap, observer, or
unrelated role may have effective `CREATE` on `public`; role existence,
`USAGE`, or reviewed function `EXECUTE` does not make a role trusted.

The verification contract now enumerates **all** database roles and checks
effective `CREATE` on `public` with
`has_schema_privilege(role_oid, 'public', 'CREATE')`, including inherited role
memberships. It separately inspects membership, `SET ROLE`, and `ADMIN OPTION`
escalation paths so no untrusted principal can become a trusted owner or another
role with `CREATE`, using provider-supported membership semantics and recording provider limitations
as external evidence. The `PUBLIC` ACL check now uses
`aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner)))`, checks every
privilege type, and expects no `PUBLIC` privilege rows; it remains distinct from
named-role effective-privilege and membership checks. No grant, revoke, object,
function body, search path, CLI rule, EXIT code, output rule, or approval status
changes. This is documentation only; no catalog query, role, ACL, transaction,
function, migration, test, or runtime behavior is claimed as executed or
verified, and implementation remains **NOT APPROVED**.

**Revision 9 corrects the two-level blocking test.** Revision 8's protocol tried
to prove `users → vendors` with one pair of sessions, which is not a reachable
state: while A holds the User row, B cannot pass its own User-lock step; once B
holds that lock, A is no longer blocking it. Revision 9 splits the proof into two
phases over three sessions plus an observer connection:

1. **Phase 1 (A, B)** proves B blocks on the User row while A holds it, releases
   A, confirms B acquires the User lock, and parks B at a test-harness barrier
   placed immediately after B's User-lock statement and before its Vendor
   statement. The barrier takes no database lock and changes no production
   semantics.
2. **Phase 2 (B, C)** starts independent session C holding the Vendor row, then
   releases B's barrier and proves B now blocks behind C on the Vendor statement.
   Releasing C lets B complete; the final state and absence of `40P01` are
   asserted.
3. If the harness cannot install that barrier without changing production
   semantics, the protocol requires the fallback — statement-order instrumentation
   plus separately demonstrated User-blocking and Vendor-blocking tests — and
   forbids claiming that a single test proved the complete cross-level sequence.
4. No lock order, ownership rule, invariant, or acceptance criterion changes, and
   `pg_locks` remains non-evidence of held row locks or ordering (§20).

**Revision 8 corrected the concurrency-test evidence rules.** Revision 7's plan
asked tests to prove specific row-level locks and their acquisition order with
`pg_locks`. PostgreSQL keeps row-level locks primarily in tuple headers, and
`pg_locks` reliably shows them only while a process is waiting, so it cannot
enumerate the locks a transaction holds. Revision 8:

1. Replaces "assert the row locks in `pg_locks`" with a two-session blocking
   protocol: session A holds the documented lock, session B runs the competing
   operation, and the test proves the wait with `pg_blocking_pids(pid)` and
   `pg_stat_activity`, then releases A and asserts B's result and the final state
   (§20).
2. States the limit of every instrument: `pg_blocking_pids()` proves a blocking
   relationship, `pg_stat_activity` shows wait information, and `pg_locks` is
   supplementary diagnostic data only — never sole evidence that a particular
   row lock is held (§20).
3. States explicitly that exact wall-clock acquisition order across concurrent
   transactions is established by deterministic statement order through
   test instrumentation plus blocking evidence, not by `pg_locks` (§20; the
   two-level blocking sequence is corrected in Revision 9).
4. Changes no ownership decision, lock order, invariant, or acceptance criterion:
   every revision-7 race assertion is retained and re-expressed with the
   corrected evidence (§20).

**Revision 7 corrected ownership concurrency.** The Revision 6 review found that
ownership transfer and co-owner addition locked only the actor's `users` row, so
a concurrent deactivation or administrative suspension of the **target** could
commit after the target check and before the OWNER grant. Revision 7 fixes that
without changing the ownership model:

1. **Ownership transfer and co-owner addition** lock **both** the actor and
   target `users` rows with `FOR KEY SHARE`, in ascending User ID order, in one
   deterministic statement, before the `vendors` lock. Actor status, target
   status, and target email verification are revalidated from the locked rows
   (§8).
2. **Self-targeting** (`actorId == targetUserId`) is rejected with
   `409 OWNERSHIP_SELF_TARGET` before any lock or write; no duplicate or
   ambiguous locking sequence is executed (§8, §14).
3. **Co-owner removal** is confirmed as access-reducing: it takes no `users`
   lock, but still takes `vendors FOR UPDATE` and the ownership guard, so the
   last-active-owner invariant remains correct (§8).
4. The ownership lock matrix, deactivation/suspension race outcomes, and
   real-PostgreSQL concurrency tests are expanded accordingly (§8, §20).

**Revision 6 resolved the `users.status` locking inconsistency** left by
revision 5. The universal wording of rule 10 is replaced by an operation-specific
account-state contract, and the previously implicit exceptions become explicit:

1. **Access-granting** team mutations (invitation creation/first creation,
   resend, acceptance, membership reactivation, role assignment, ownership
   changes, provisioning) take a `users` lock and revalidate the acting or
   subject account status under it. Acceptance uses `FOR UPDATE` on the invitee;
   the other granting flows use `FOR KEY SHARE` on the actor (§4.1, §9, §10).
2. **Access-reducing** mutations (invitation cancellation, membership suspension,
   membership removal) take no `users` lock. They cannot escalate access, and
   deactivation revokes every session, so only a request already in flight can
   complete. This is documented as a security contract, not an accident of FK
   behaviour (§9, §10).
3. The cancellation contract and the suspend/reactivate/remove/role-assignment
   transaction sequences are written out explicitly, with their deactivation
   races (§9, §10, §12.8).
4. The concurrency plan adds real-PostgreSQL deactivation × every team mutation
   scenario and deadlock verification (§20).

**Revision 5 resolved the two lifecycle/concurrency issues** raised by the review
of revision 4:

1. Invitation acceptance now locks the invitee `User` row **first**, re-reads
   every record under lock, and revalidates the full account state, so it
   serializes with account deactivation and can never activate a membership from
   a stale account read (§9, §12.8).
2. Vendor lifecycle status is enforced through one matrix across creation, first
   creation, resend, cancel, acceptance, and membership mutation, always under
   the vendor row lock (§13).

**Revision 4 resolved the five issues** raised by the review of revision 3:

1. One canonical `User → AuthToken` lock order for issuance, consumption,
   deactivation, and password changes.
2. One canonical `VendorMember → VendorInvitation` lock order for acceptance,
   resend, cancel, and creation.
3. First-invitation creation when no `VendorMember` row exists (Vendor-row
   serialization plus the existing unique constraint).
4. A bounded response-time floor against forgot-password timing enumeration.
5. An explicit boundary between permanently retained identity records and
   prunable authentication artifacts.

**Revision 3 corrected seven specific architectural issues** found in revision 2:

1. Refresh-token reuse classification (`consumedAt` vs `revokedAt`).
2. Concurrency-safe `AuthToken` issuance under a user-row lock.
3. `SecurityEvent` atomicity: revoke first, record best-effort afterwards.
4. Session TTLs: 30-day idle / 90-day absolute with one exact expiry rule.
5. Email retry worst case (35 s) and explicit HTTP latency behavior.
6. `SessionToken` replacement-chain integrity via a composite FK.
7. Expired-invitation handling under an immutable partial-index predicate.

All revision 1–8 decisions remain in force. Revision 2 established: full
refresh-token history, session-scoped reuse revocation, token-based invitations,
a locked ownership workflow, reactivatable `REMOVED` memberships, throttled
`lastActiveAt`, `PENDING` vendor restrictions, and bounded email retries without
a job system. Revision 3 added the transactional corrections listed above;
revision 4 made lock ordering canonical and separated retained identity records
from prunable auth artifacts. Revision 5 made invitation acceptance serialize with
account deactivation and applied the vendor lifecycle matrix to every invitation
mutation. Revision 6 replaced ambiguous locking language with one
operation-specific account-state contract. Revision 7 made ownership transfer and
co-owner addition lock both the actor and the target account, and confirmed the
co-owner-removal invariant. Revision 8 corrected how concurrency tests prove
blocking and lock ordering. Revisions 8 and 9 changed no decision: revision 8
corrected the evidence rules, and revision 9 corrected the two-level blocking
sequence (§20). **Revision 10 changes no ownership, tenancy, RBAC, session, or
lock-order decision either**: it makes existing rules enforceable (migration
order, last-owner arithmetic, conditional state transitions, actor locking for
privilege changes, resend eligibility, logout idempotency, distributed rate
limiting, refresh-cookie transport, system-role immutability, vendor write gates,
password policy, administrative suspension, refresh reuse policy) and closes the
six low-severity findings. Every change is recorded against its finding id in §23
and traced in §24.

**Scope:** identity (`User`, `Session`, `SessionToken`, `AuthToken`), vendor
membership (`Vendor`, `VendorMember`, `VendorInvitation`,
`ContractorProfile`), vendor RBAC, platform RBAC, authentication/session
lifecycle, transactional deactivation, ownership transfer, and the transactional
email abstraction.

**Out of scope:** Catalog, Inventory, Orders, Payments, Shipping, reviews,
realtime, general audit-log storage, background job infrastructure, invitations
for unregistered users, and any business module.

---

## 1. Cumulative schema changes (revisions 2–10.10)

| # | Change | Models / columns | Reason |
| --- | --- | --- | --- |
| 1 | Removed `refresh_token_hash` and `previous_refresh_token_hash` from `Session` | `Session` | Replaced by a full token chain so reuse is detectable after any number of rotations. |
| 2 | Renamed `Session.lastUsedAt` → `lastActiveAt` | `Session.last_active_at` | The column records activity, not only refresh usage; policy is documented in §12.3. |
| 3 | Added `SessionToken` | new model | One hashed row per issued refresh token, with rotation lineage and per-token expiry/consumption/revocation. |
| 4 | Added `VendorInvitation` | new model | Single-use, expiring, hashed invitation tokens; membership stays `INVITED` until acceptance. |
| 5 | Added `SecurityEvent` + `SecurityEventType` | new model + enum | Persisted security record for refresh-token reuse and ownership changes; general audit log is still out of scope. |
| 6 | `VendorMember` gains `invitations`; `INVITED` becomes a real lifecycle state | `VendorMember` | Membership is created `INVITED` and only becomes `ACTIVE` on acceptance. |
| 7 | `VendorMemberRole` unchanged, but OWNER rows are writable only by the ownership workflow | service rule | Role endpoints cannot grant or remove OWNER. |
| 8 | New indexes / raw constraints | `session_tokens`, `vendor_invitations`, `security_events` | Token lookup, active-invitation uniqueness, event querying. |
| 9 | Model count | 14 → **17** | `SessionToken`, `VendorInvitation`, `SecurityEvent`. |
| 10 | `SessionToken` chain integrity | composite unique + composite self-FK on `(replaced_by_token_id, session_id)` | A replacement token can only belong to the same session; see §6.3. |
| 11 | Added `AuthToken.revokedAt` | `auth_tokens.revoked_at` | Distinguishes invalidation-from-supersession from consumption; enables the locked issuance flow in §6.4. |
| 12 | Session TTL defaults | idle 30 days, absolute 90 days | The idle window must be able to slide without the absolute cap being equal; see §6.2 and §15. |
| 13 | Explicit refresh error classification | error semantics only | `TOKEN_REUSE_DETECTED`, `SESSION_REVOKED`, and `SESSION_EXPIRED` are now distinct outcomes; see §12.4. |
| 14 | Added `sessions.absolute_expires_at` index | `sessions` | The pruning query filters on `absolute_expires_at`; without it every prune batch scans the table (L1; §6.2, §18.4.3). |
| 15 | Added `rate_limit_counters` infrastructure table | new raw-SQL table; mapped as an externally managed Prisma declaration in 10.2 (§6.18) | Distributed fixed-window counters for the actor- and target-based limits that a platform edge cannot enforce (M2; §6.18, §12.10). |
| 16 | Canonical-email CHECK constraints extended to vendor and invitation emails | `vendors.email`, `vendor_invitations.invitee_email` | The single normalization policy is enforced by the database, not only by DTO code (L3; §4.2, §6.5, §6.7). |
| 17 | New `SecurityEventType` values | `USER_SUSPENDED`, `USER_REACTIVATED`, `VENDOR_ROLE_CHANGED`, `VENDOR_ROLE_PERMISSIONS_CHANGED` | Administrative suspension and system/custom role mutability need a durable trail (M4, M7; §5, §6.17, §11.3, §12.9). |
| 18 | Domain-label length enforcement documented for the initial migration | `users.email`, `vendors.email`, `vendor_invitations.invitee_email` | The 63-octet DNS label limit is added to application validation and to database CHECKs so the D5 parity requirement is enforceable (revision 10.3; §4.2, §18.1, §20). No schema object has been created. |

No permission model, vendor model, or platform-RBAC model changes were needed.
Model count remains **17**; revision 3 added one column (`auth_tokens.revoked_at`)
and one composite constraint. **Revision 4 adds no schema object at all**: it
standardizes lock ordering (§4.1), defines first-invitation concurrency (§9),
adds a forgot-password timing mitigation (§12.6), and separates retained
identity records from prunable auth artifacts (§18.4). **Revision 5 also adds no
schema object**: it changes the documented lock sequence and revalidation of the
invitation acceptance transaction (§9), applies the existing §13 vendor status
rules to every invitation/membership mutation, and extends the concurrency test
plan (§20). **Revision 6 adds no schema object either**: it replaces rule 10 with
an operation-specific account-state contract (§4.1), documents the cancellation
and membership-mutation security contracts (§9, §10), and extends the
concurrency plan (§20). **Revision 7 also adds no schema object**: it changes the
documented ownership locking sequence to lock the actor and target Users
ascending before the Vendor (§8), documents the self-target error, confirms the
co-owner-removal contract, and extends the concurrency plan (§20). **Revision 8
added no schema object either**: it corrected the concurrency-test evidence rules
(§20) and changed no locking, ownership, or authorization behavior. **Revision 9
also adds no schema object**: it corrects only the two-level blocking test
sequence in §20. **Revision 10 adds one index, one infrastructure table, two CHECK
constraints, and four enum values; it adds no Prisma model and changes no
relationship.** The **target managed** Prisma model count remains **17**; the
application/infrastructure table count is **18** because `rate_limit_counters`
(§6.18) is created by raw SQL and the specification requires an externally
managed Prisma model declaration that Migrate will not manage. Prisma's
`_prisma_migrations` metadata table is not part of that count (see §18.1).

**Revision 10.2 adds no managed Prisma model and no table.** It adds one
required externally managed model declaration (`RateLimitCounter`) to the
specification, mapping the proposed raw-SQL table. It corrects two documented
column/index details before any migration exists: both `sessions.ip_address` and
`security_events.ip_address` are
`inet` (not `varchar(45)`, F5), and `rate_limit_counters` must be declared so
future migrations cannot drop it (F3). It adds one retention index
(`security_events.created_at`, F8), one partial invitation-prune index (F8), one
`users` status/timestamp consistency CHECK (F7), one ASCII-email CHECK per email
column (F6), and two host-only `inet` CHECKs (F5). The target managed model count
stays **17** (plus the one required `RateLimitCounter` external declaration), the
application/infrastructure table count stays **18**, and no tenancy, ownership,
RBAC, session, or lock-order decision changes. The external declaration does not
add a table: it maps the proposed raw-SQL table and tells Migrate not to manage it.

**Revisions 10.2.1 and 10.2.2 change no schema object and no architecture
decision.** In chronological order, revision 10.2.1 corrected F6 so database
canonical checks use deterministic ASCII `translate()` instead of
locale-dependent `lower()`, documented deterministic `C` collation for all three
email columns, and added application/database parity vectors. Revision 10.2.2
then clarified that application-side email canonicalization occurs before
persistence, that the database CHECK rejects noncanonical values rather than
rewriting them, and that direct SQL mixed-case inserts fail with `23514`. The
ASCII-only policy, the three canonical/ASCII CHECKs per affected field, and the
single `users.email` unique constraint are unchanged.

**Revision 10.3 changes no implemented schema object and no architecture
decision.** It corrects documentation defects found in 10.2.2: administrative
reactivation now follows the universal `users.status` writer lock rule (D2); the
`platform_roles` mutex has one unconditional policy for deactivation and
administrative suspension (D3); the Prisma `RateLimitCounter` declaration and raw
DDL are made exactly consistent (D4); the ASCII email policy gains a 63-octet
per-label DNS limit with matching application and documented database CHECKs
(D5); the §25 email-CHECK chronology is corrected (D6); and credential-bearing
request/response logging paths are explicitly restricted (D1). These are
specification corrections only; no test, migration, logger configuration, or
runtime behavior is claimed as verified.

**Revision 10.4 is a documentation-only correction pass and changes no
implemented artifact.** It makes explicit the administrative-reactivation lock
and revalidation contract (actor and target `users FOR UPDATE` in ascending id
order, actor `ACTIVE` + `platform.user.manage` revalidated, target
`status = 'SUSPENDED'` rechecked under the locks, exactly one affected row),
preserves the two-step `INACTIVE → SUSPENDED → ACTIVE` administrative path with
direct `INACTIVE → ACTIVE` reserved to successful credential login, adds the
missing `INVITED → REMOVED` membership transition with a source-state predicate
and `rowCount` check on every lifecycle write, states the vendor read gate
(`SUSPENDED` readable, `INACTIVE` tenant-invisible as `404 VENDOR_NOT_FOUND`,
`POST /vendors` the sole creation exception), adds the `users.status` recheck
under the user lock to auth-token issuance/consumption and live-token revocation
on login reactivation, defines the LRU tie-break as `lastActiveAt` → `createdAt`
→ session id, and fixes the expiry/retention predicates in §6.18. §8 now states
the removal-vs-transfer lock order and the multi-vendor deactivation guarded set
explicitly. No implementation, migration, test, runtime, logger, database, or
role verification is claimed; no schema object, model, table, index, constraint,
or relationship is added or changed. The target managed Prisma model count
remains **17**, the required externally managed `RateLimitCounter` declaration
remains the only extra declaration, and the application/infrastructure table
count remains **18**.
The document status after this pass is **READY FOR INDEPENDENT REVIEW — NOT APPROVED**.

**Revision 10.5 is a documentation-only correction pass and changes no
implemented artifact.** It applies the original NEW-01–NEW-23 independent-review
findings to the active specification and its traceability, without approving the
architecture. It makes the invitation error maps operation-specific; preserves
cancellation idempotency after invitation pruning; aligns re-invitation source
states; uses the authoritative `meta` envelope and removes the `error.details`
dependency; completes the rate-limit route table; labels the proposed Prisma
external-table configuration and domain error codes as requirements rather than
current code; fixes the production email guard, bootstrap CLI/provisioning
privileges, mapped raw-SQL table names, ERD invitation label, `/auth/me` response
shape, password code-point wording, suspension source-state contract, decision
chronology, CL-13/CL-18 cross-references, H2 case count, checksum authority,
permission re-resolution, recorded CL-35/PR-07 decisions, guarded-set wording, and
CL-28 test alignment; and corrects stale historical dispositions. Class 1 stays
**OPEN PENDING FRESH REVIEW**, implementation stays **NOT APPROVED**, and no
implementation, migration, test, runtime, logger, provider, database, role,
environment, or deployment verification is claimed. No schema object, model,
table, index, constraint, or relationship is added or changed.

**Revision 10.6 changes no implemented schema object and no architecture
decision.** It preserves the NEW-09 lock order and corrects the 10.5
least-privilege contradiction by placing the ordered
`users` → `platform_roles` → `user_platform_roles` writes in a narrowly scoped
`SECURITY DEFINER` function owned by a dedicated `NOLOGIN` definer. The
`buildora_bootstrap` login role keeps no direct table DML and only `EXECUTE` on
that function; later revisions refine its provisioning without changing this
privilege boundary. No function, migration, grant, role, script, test, or runtime
behavior is claimed as implemented or verified.

**Revision 10.7 changes no implemented schema object and no architecture
decision.** It corrects only the illustrative §18.5 provisioning sequence: the
function is created by an explicit DBA/provider provisioning identity, temporary
`SET` membership and schema `CREATE` make the `ALTER FUNCTION ... OWNER TO`
operation executable by that non-superuser identity, both temporary grants are
revoked, and the definer receives column-scoped `SELECT`/`UPDATE` and `INSERT`
privileges instead of table-wide `UPDATE`. The lock order, function body, CLI
contract, role separation, and approval status are unchanged.

**Revision 10.8 also changes no implemented schema object and no architecture
decision.** It wraps the complete §18.5 bootstrap-definer provisioning sequence
in one explicit transaction, revokes the default `PUBLIC EXECUTE` immediately
after function creation, and pins `search_path = pg_catalog, public, pg_temp`.
The function body's locks, eligibility checks, seeded-role lookup, idempotent
insert, result tokens, and exit-code contract are unchanged. No transaction,
function, grant, or runtime behavior is claimed as executed or verified.

**Revision 10.9 likewise changes no implemented schema object and no architecture
decision.** It moves `REVOKE ALL ON SCHEMA public FROM PUBLIC` into the same
§18.5 provisioning transaction, before `CREATE FUNCTION` and before `COMMIT`,
so the pinned `SECURITY DEFINER` search path is trusted at the atomic visibility
boundary. The explicit `USAGE` grants, schema owner privileges, ownership
transfer, function body, search_path, and approval status are unchanged. No
schema ACL, transaction, function, grant, or runtime behavior is claimed as
executed or verified.

**Revision 10.10 likewise changes no implemented schema object and no architecture
decision.** It identifies the reviewed trusted DDL principals for schema `public`
and strengthens the catalog verification to cover every role's effective
`CREATE`, membership/`SET` paths, and all `PUBLIC` ACL privilege types with a
null-ACL fallback. The 10.9 transaction placement, explicit `USAGE` grants,
ownership transfer, final definer privileges, function body, search_path, CLI
contract, and approval status are unchanged. No catalog query, role, ACL, grant,
transaction, function, or runtime behavior is claimed as executed or verified.

### New decisions introduced by revisions 2–10.10

| # | Decision | Default in this proposal |
| --- | --- | --- |
| 19 | Invitation expiry | 7 days (`AUTH_INVITATION_TTL_HOURS=168`). |
| 20 | Email verification before accepting an invitation | **Required.** Login is allowed unverified; acceptance is not. |
| 21 | Initial roles on an invitation | Allowed, validated within the vendor, OWNER excluded; inert until the membership becomes `ACTIVE`. |
| 22 | Ownership transfer default | Target gains OWNER, actor loses OWNER, in one locked transaction; co-owner addition/removal uses separate endpoints. |
| 23 | Account-wide revocation on reuse | **Off by default**; `AUTH_REVOKE_ALL_SESSIONS_ON_REUSE=true` enables it. |
| 24 | Security events storage | Minimal append-only table; not a general audit log; **retained 365 days** (`SECURITY_EVENT_RETENTION_DAYS`) and then pruned in bounded batches; see §18.4 (superseded revision 9's "indefinite" default, finding L4). |
| 25 | Session activity touch | Throttled write every 300 s on authenticated requests; refresh/login always write. |
| 26 | Declining an invitation | Out of scope; invitations expire or are cancelled by vendor staff. |
| 27 | Email send latency budget | Delivery is awaited inside the request: worst case 35 s (3 × 5 s timeouts + 2 × 10 s `Retry-After`); see §16. |
| 28 | Global lock order | `users → vendors → platform_roles (every deactivation/administrative suspension and every future holder-changing platform-role flow) → vendor_members → vendor children → auth_tokens → sessions → session_tokens`; see §4.1. |
| 29 | Forgot-password response floor | Both eligible and ineligible branches wait for a configurable floor plus bounded jitter; see §12.6. |
| 30 | Retention boundary | Business identity rows are retained; only expired/consumed/revoked auth artifacts and `SecurityEvent` rows older than the retention window are pruned; see §18.4. |
| 31 | Invitation acceptance lock order | `users` (`FOR UPDATE`, invitee) → `vendors` (`FOR UPDATE`) → `vendor_members` → `vendor_invitations`; every revalidation uses the locked rows, never the initial lookup; see §9. |
| 32 | Vendor lifecycle gate for team operations | Invitation and membership mutations require `vendor.status ∈ {PENDING, ACTIVE}` under the vendor row lock; `SUSPENDED` remains readable but rejects these writes with `403 VENDOR_NOT_ACTIVE`, while `INACTIVE` is tenant-invisible and returns `404 VENDOR_NOT_FOUND`; see §13. |
| 33 | Acceptance revalidation set | User existence/status/verification, invitation state, vendor/membership relationships, vendor status, membership eligibility, and role validity (no OWNER) are all checked after locking; see §9. |
| 34 | Account-state validation is operation-specific | **Access-granting** team mutations lock a `users` row and revalidate status under it; **access-reducing** mutations take no user lock. There is no universal "every mutation locks `users`" rule; see §4.1. |
| 35 | Access-reducing mutations | Invitation cancellation, membership suspension, and membership removal take `vendors → vendor_members → vendor children` only. They cannot escalate access, and an in-flight request may complete after actor deactivation; see §9 and §10. |
| 36 | Invitation cancellation contract | Requires an `ACTIVE` actor membership, in-transaction `vendor.member.manage` re-resolution, and the §13 vendor gate under the vendor lock; takes no `users` lock; keeps the idempotent `200 { cancelled: true }` contract even after invitation pruning; see §9. |
| 37 | Membership mutation contract | Suspend/remove are access-reducing (no user lock); reactivate and role assignment are access-granting (actor `FOR KEY SHARE` + status revalidation); see §10. |
| 38 | Ownership target locking | Ownership transfer and co-owner addition lock **both** the actor and target `users` rows with `FOR KEY SHARE` in ascending User ID order before `vendors`, then revalidate actor status, target status, and target email verification under those locks; see §8. |
| 39 | Ownership self-targeting | Transfer or co-owner addition where the actor and target are the same User returns `409 OWNERSHIP_SELF_TARGET` before any lock or write; see §8 and §14. |
| 40 | Co-owner removal contract | Access-reducing and invariant-preserving: no `users` lock; `vendors FOR UPDATE` plus the ownership guard under that lock; the last active owner cannot be removed; see §8. |
| 41 | Initial migration workflow | Generate with `migrate dev --create-only` (or `migrate diff`), append every raw-SQL object, verify completeness, **then** apply with `migrate deploy`; never edit an applied migration; see §18.1. |
| 42 | Last-active-owner arithmetic | Deactivation and administrative suspension count the **remaining** owners with the departing user excluded, for every affected vendor, under the vendor lock, atomically; see §8. |
| 43 | Membership reactivation | Conditional `UPDATE ... WHERE status = 'SUSPENDED'` with exactly one affected row; `INVITED`, `ACTIVE`, and `REMOVED` are rejected; see §10. |
| 44 | Role and grant mutability | All vendor role/grant CRUD is access-granting (actor `FOR KEY SHARE` → vendor → roles/grants); system roles and their grants are immutable; see §11.3. |
| 45 | Invitation resend eligibility | Only `INVITED` with an unconsumed, unrevoked invitation (expired link allowed); `ACTIVE`, `SUSPENDED`, `REMOVED` are rejected before any token or email; see §9. |
| 46 | Logout idempotency | Route-scoped relaxed session check for `POST /auth/logout` only; every other route stays strict; see §12.5. |
| 47 | Distributed rate limiting | Platform edge limits are authoritative for IP-based limits; a PostgreSQL-backed store enforces actor/target limits in production; the in-process limiter is dev-only; see §12.10. |
| 48 | Browser refresh transport | HttpOnly + Secure + SameSite cookie scoped to the auth path by default; Origin check on the cookie-authenticated CSRF read and Origin + CSRF header on cookie-authenticated refresh; Bearer logout is not cookie-authenticated; body transport for non-browser clients only; the CSRF token delivery is refined by decision 53 (F1); see §12.1. |
| 49 | Vendor write gate | Vendor profile, contractor profile, and role/grant writes require `PENDING` or `ACTIVE` under the vendor lock; `SUSPENDED` is read-only with `403 VENDOR_NOT_ACTIVE`, and `INACTIVE` is tenant-invisible with `404 VENDOR_NOT_FOUND`; see §13. |
| 50 | Password policy | 12–128 Unicode code points, NFC-normalized, never trimmed, no composition rules; Argon2 parameters are separate from acceptance policy; see §12.5.2. |
| 51 | Administrative user suspension | `SUSPENDED` + `suspendedAt`, ownership guard first, sessions and outstanding auth tokens revoked; see §12.9. |
| 52 | Concurrent refresh policy | Strict reuse detection retained, no server-side grace window; clients must single-flight and persist the rotated token before use; see §12.4. |

### New decisions introduced by revision 10.2

| # | Decision | Default in this proposal |
| --- | --- | --- |
| 53 | Browser CSRF token delivery | The CSRF token is returned in the login/refresh body and recoverable from `GET /auth/csrf`; it is derived from the session and current refresh-token id, so it rotates on every refresh and survives a page reload without exposing the refresh token; see §12.1, §14. |
| 54 | Last active platform administrator | No transaction may leave zero `ACTIVE` users holding `platform.role.manage`; platform-administration membership changes serialize on the permission's `platform_roles` rows and return `409 LAST_PLATFORM_ADMIN`; a reviewed break-glass procedure is the only manual recovery; see §12.9, §18.6. |
| 55 | `rate_limit_counters` migration ownership | The table must be declared as a Prisma 7 externally managed table (proposed model declaration; Migrate skips it once declared); every migration is generated create-only, diffed, reviewed, and guarded by a CI check that rejects destructive statements; see §6.18, §18.1, §18.7. |
| 56 | Email character policy | Stage 3 accepts **ASCII** mailbox addresses only (internationalized addresses are rejected before persistence); application `asciiLower()` and database `translate()` perform the same explicit A–Z→a–z mapping, and email columns use deterministic `C` collation; see §4.2. |
| 57 | MFA / step-up authentication | **Deferred** for Stage 3; password-only authentication is an explicit scope limitation, and enabling real platform administration in production requires either a later MFA stage or a recorded risk acceptance; see §12.11, §24. |

### New decisions introduced by revision 10.4

| # | Decision | Default in this proposal |
| --- | --- | --- |
| 58 | Administrative reactivation locking and revalidation | `POST /platform/users/:userId/reactivate` locks the actor and target `users` rows `FOR UPDATE` in ascending id order in one statement, revalidates the actor under the lock (`ACTIVE` and `platform.user.manage`), rechecks `status = 'SUSPENDED'` on the locked target, and requires exactly one affected row from the conditional status update; see §4.1, §6.1, §12.9. |
| 59 | Two-step administrative reactivation path | Administrative restoration is `INACTIVE → SUSPENDED → ACTIVE` only. Direct `INACTIVE → ACTIVE` occurs only on successful credential login; administrative reactivation never writes it. All existing status/timestamp invariants are preserved; see §6.1, §12.8, §12.9. |
| 60 | VendorMember lifecycle completeness and conditional writes | §6.6 includes `INVITED → REMOVED` (invitation cancellation). Every membership lifecycle write is a conditional update whose `WHERE` includes the exact allowed source-state set; zero rows is a conflict and never an unconditional repair, except the explicit idempotent cancellation case where an already-`REMOVED` membership returns `200 { cancelled: true }`; see §6.6, §9, §10. |
| 61 | Vendor read gate | `SUSPENDED` vendors remain readable; `INACTIVE` vendors are tenant-invisible and return `404 VENDOR_NOT_FOUND`; `POST /vendors` is the sole creation exception. This is a read/creation rule distinct from the §13 write gate and supersedes any older wording that conflates `INACTIVE` with a readable `403`; see §6.5, §8, §13. |
| 62 | Auth-token account-state recheck | Auth-token issuance and consumption re-read `users.status` under the owning `users FOR UPDATE` lock and apply the flow's documented eligibility rule; login reactivation (`INACTIVE → ACTIVE`) revokes every live reset/verification `AuthToken` in the same transaction, in `users → auth_tokens → sessions → session_tokens` order; see §4.1, §6.4, §12.6–§12.8. |
| 63 | LRU eviction tie-break | Max-session eviction orders by `lastActiveAt` ascending, then `createdAt` ascending, then session id, so equal activity timestamps have a deterministic victim; see §6.2, §12.3. |
| 64 | Expiry and retention predicates | Rate-limit window expiry is `window_expires_at <= $1` for both the logical increment test (`$1 = now()`) and physical row pruning (`$1 = prune cutoff`); security-event retention remains `created_at < $1` (`$1 = now() - SECURITY_EVENT_RETENTION_DAYS`); see §6.18, §18.4.4, §18.4.5. |
| 65 | Ownership and deactivation lock explicitness | §8 states explicitly that co-owner removal starts at `vendors`, never acquires level 1, and locks only a `vendor_members` row whose `vendor_id` equals `$vendorId`, while transfer/co-owner addition take `users → vendors → vendor_members → vendor_roles`, and that multi-vendor deactivation guards exactly the vendors where the user holds an `ACTIVE` membership, locked in ascending id order, aborting the whole transaction if any of them would be left with zero active owners; see §8. |

---

## 2. Current foundation (verified during inspection)

| Area | State |
| --- | --- |
| `prisma/schema.prisma` | Generator + datasource only. No models. |
| `prisma/migrations/` | Does not exist. |
| `prisma migrate status` | `No migration found in prisma/migrations` / `The current database is not managed by Prisma Migrate`. |
| Prisma | `7.10.1`, `prisma-client` generator, ESM output, `@prisma/adapter-pg`, lazy connect. |
| Prisma config | `prisma.config.ts` currently declares no `experimental.externalTables` or `tables.external`; the §6.18/§18.7 declaration is a proposed implementation requirement, not a present setting. |
| HTTP layer | Global prefix `api/v1`, response envelope, exception filter, request IDs, Helmet, CORS, validation pipe, Swagger. |
| Cross-cutting | `@Public()`, global `RateLimitGuard` + `@RateLimit()`, `PrismaErrorMapper`, `PrismaService`. |
| Config | Typed namespaced config (`app`, `http`, `database`, `swagger`, `logging`, `rateLimit`) validated by `class-validator`. |
| Auth code | None yet: no guard, no JWT, no password hashing, no email provider. |

`@default(uuid(7))` was validated against Prisma 7.10.1 before writing this
proposal, so UUIDv7 primary keys need no application-side generator.

**Two verified limitations that revision 10 had to address.** The existing
`RateLimitGuard` keeps counters in process memory (one map per serverless
instance) and the repository contains **no** WAF configuration. §12.10 defines the
distributed strategy and records the WAF as an external action; neither
limitation is presented here as already solved.

---

## 3. Fixed decisions from the previously accepted architecture

1. A user may belong to many vendors; a membership may hold many roles.
2. Platform roles/permissions and vendor roles/permissions are separate
   storages, separate keyspaces, and separate guards.
3. Vendor permissions can never be evaluated as platform permissions.
4. Every vendor-scoped query is tenant-scoped in SQL, not filtered in memory.
5. Each vendor has an ownership model, and the last active owner cannot be
   removed or deactivated — including under concurrent requests.
6. Refresh tokens are stored only as hashes; rotation and reuse detection are
   mandatory; sessions can be revoked individually or globally.
7. `DELETE /users/me` deactivates, never deletes. Valid credentials reactivate.
8. Password recovery responses must not reveal whether an account exists.
9. The app runs locally with no Brevo credentials.
10. No secrets, password hashes, or raw tokens ever leave the server.

---

## 4. Conventions

| Concern | Decision |
| --- | --- |
| Primary keys | `String @id @default(uuid(7)) @db.Uuid`. Time-ordered, index-friendly, non-guessable. |
| Table names | Plural `snake_case` via `@@map` (`users`, `vendor_member_roles`, ...). |
| Column names | `snake_case` via `@map`. Prisma field names stay `camelCase`. |
| Timestamps | `DateTime @db.Timestamptz(3)`, always UTC. |
| Enums | `@@map` to `snake_case` type names; values stored as `SCREAMING_SNAKE_CASE` strings. |
| Deletion | Business identity rows are never hard-deleted: membership uses `status = REMOVED`, users use `status = INACTIVE`, and role/ownership history is preserved. Only temporary authentication artifacts are pruned, per §18.4. `onDelete` clauses are defensive only. |
| Email storage | One deterministic ASCII canonical form (§4.2), applied before validation, uniqueness checks, persistence, and comparison; `CHECK` constraints enforce the same `translate()` mapping as the application on every email column, and the columns use `C` collation. |
| Phone storage | E.164 when present. |
| Free-text lengths | Bounded in DTOs and `@db.VarChar`; `Text` only for genuinely long fields (`description`, `bio`). |
| IDs in URLs | Must be valid UUIDs; invalid UUIDs return `400` before touching the DB. |
| Raw secrets | Exist only in memory and in the delivered email link. Never logged, never persisted. |

### 4.1 Transaction boundaries and global lock order

This subsection is the single source of truth for lock ordering. Every flow in
§6, §8, §9, §10, and §12 that takes more than one row lock refers back here.

**Canonical acquisition order (outermost → innermost):**

| Level | Row(s) | Typical flows |
| --- | --- | --- |
| 1 | `users` | Account mutex (`FOR UPDATE`) for auth flows, login, deactivation, administrative suspension and reactivation, and invitation acceptance; `FOR KEY SHARE` for user rows referenced by an FK insert and for the actor of an access-granting team mutation |
| 2 | `vendors` | Invitation creation/resend/cancel/accept and membership changes (status gate), ownership, provisioning, deactivation |
| 2b | `platform_roles` | Platform-administration mutex: all role rows granting `platform.role.manage` are locked `FOR UPDATE`, in ascending id order, by every deactivation and administrative suspension, and by future role/grant changes that can alter the active holder set (§12.9, §18.6). The lock is taken even when the current target holds no administrator role, so the mutex and its statement order are unconditional for these flows. A flow that takes this level takes it only after `users` and, where it already takes them, `vendors`; no flow takes `platform_roles` before either |
| 3 | `vendor_members` | Invitation create/resend/cancel/accept, membership lifecycle |
| 4 | Vendor children: `vendor_invitations`, `vendor_member_roles`, `vendor_role_permissions`, `contractor_profiles`, `vendor_roles` | Child-table work after level 3 |
| 5 | `auth_tokens` | Only after `users` |
| 6 | `sessions` | Login, password change/reset, deactivation, refresh, logout |
| 7 | `session_tokens` | Only after `sessions` |

**Flow → locks (in order):**

| Flow | Locks |
| --- | --- |
| AuthToken issuance (reset or verification) | `users` → `auth_tokens` |
| Password-reset consumption | `users` → `auth_tokens` → `sessions` → `session_tokens` |
| Email-verification consumption | `users` → `auth_tokens` |
| Password change | `users` → `auth_tokens` → `sessions` → `session_tokens` |
| Account deactivation | `users` → `vendors` (ascending id) → `platform_roles` (last-administrator guard) → `auth_tokens` → `sessions` → `session_tokens` |
| Login, normal (`ACTIVE` account) | `users` → `sessions` → `session_tokens` |
| Login reactivation (`INACTIVE → ACTIVE`, §12.8; revision 10.4) | `users` (`FOR UPDATE`; status rechecked) → `auth_tokens` (revoke every live reset/verification token) → `sessions` → `session_tokens` |
| Refresh rotation / logout (one session, default) | `sessions` → `session_tokens` |
| Refresh rotation or reuse with `AUTH_REVOKE_ALL_SESSIONS_ON_REUSE=true` | `users` → `sessions` → `session_tokens` |
| Logout-all | `users` → `sessions` → `session_tokens` |
| Invitation creation (membership may be missing) | `users` (`FOR KEY SHARE`: actor + invitee, ascending id; actor status revalidated) → `vendors` (`FOR UPDATE`; status gate) → `vendor_members` → `vendor_invitations` / `vendor_member_roles` |
| Invitation acceptance | `users` (`FOR UPDATE`: invitee; status revalidated) → `vendors` (`FOR UPDATE`; status gate) → `vendor_members` → `vendor_invitations` (roles re-read) |
| Invitation resend | `users` (`FOR KEY SHARE`: actor; status revalidated) → `vendors` (`FOR UPDATE`; status gate) → `vendor_members` → `vendor_invitations` |
| Invitation cancel (access-reducing) | `vendors` (`FOR UPDATE`; status gate) → `vendor_members` → `vendor_invitations` / `vendor_member_roles`; no `users` lock |
| Membership suspend / remove (access-reducing) | `vendors` (`FOR UPDATE`; status gate; ownership check) → `vendor_members` → `vendor_member_roles`; no `users` lock |
| Membership reactivate (access-granting) | `users` (`FOR KEY SHARE`: actor; status revalidated) → `vendors` (`FOR UPDATE`; status gate) → `vendor_members` → `vendor_member_roles` |
| Membership role assignment (access-granting) | `users` (`FOR KEY SHARE`: actor; status revalidated) → `vendors` (`FOR UPDATE`; status gate; ownership check) → `vendor_members` → `vendor_member_roles` |
| Vendor role or grant create/update/delete (access-granting, H4) | `users` (`FOR KEY SHARE`: actor; status revalidated) → `vendors` (`FOR UPDATE`; status gate) → `vendor_roles` → `vendor_role_permissions` |
| Vendor profile update (tenant content) | `vendors` (`FOR UPDATE`; status gate) → `vendor_members` (actor membership re-read, `ACTIVE`); no `users` lock and no vendor-child write |
| Contractor profile create/update (tenant content) | `vendors` (`FOR UPDATE`; status gate) → `vendor_members` (actor membership re-read, `ACTIVE`) → `contractor_profiles`; no `users` lock |
| Administrative user suspension (access-reducing, invariant guard, M7) | `users` (`FOR UPDATE`: target) → `vendors` (ascending id; ownership guard excluding the target) → `platform_roles` (unconditional `FOR UPDATE`, ascending id; last-administrator guard) → `auth_tokens` → `sessions` → `session_tokens` |
| Administrative user reactivation (access-granting account-state writer, M7/F7; revision 10.4) | `users` (`FOR UPDATE`: actor + target in ascending id order, one statement; actor `status = 'ACTIVE'` and `platform.user.manage` revalidated, target `status = 'SUSPENDED'` rechecked under the locks) → conditional `UPDATE users SET status = 'ACTIVE', suspended_at = NULL, deactivated_at = NULL WHERE id = $targetId AND status = 'SUSPENDED'` with `rowCount = 1`; no vendor, `platform_roles`, `auth_tokens`, `sessions`, or `session_tokens` lock because reactivation only adds an eligible owner/administrator and cannot reduce an invariant; `SUSPENDED → ACTIVE` only, never `INACTIVE → ACTIVE` |
| Platform grant **removal** or permission removal from an administrator role (future; §18.6) | `users` (affected users `FOR KEY SHARE`, ascending id) → `platform_roles` (`FOR UPDATE`, ascending id; last-administrator guard re-evaluated against the **resulting** grant set) → `user_platform_roles` / `platform_role_permissions` |
| Platform role **grant only** (bootstrap CLI; §19) | The CLI connects only as `buildora_bootstrap` and calls the narrow `SECURITY DEFINER` function `public.grant_bootstrap_super_admin(text)` (§18.5). That function takes `users` (`FOR SHARE` on the target user) → `platform_roles` (`FOR UPDATE` on the seeded `SUPER_ADMIN` role) → `user_platform_roles` insert with `ON CONFLICT ... DO NOTHING`, in that order, using the function owner's privileges. The bootstrap login role executes no locking statement and has no direct table DML; it has only `EXECUTE` on the function. The definer satisfies PostgreSQL's row-locking privilege rule with column-scoped `UPDATE (updated_at)` on each locked table, not table-wide `UPDATE`; it issues no `UPDATE` statement. `FOR SHARE` is the weakest user-row mode that conflicts with an ordinary `UPDATE` to `status` or `email_verified_at` (which takes only `FOR NO KEY UPDATE`), while `FOR UPDATE` on the role row also blocks the foreign-key `KEY SHARE` check from any concurrent grant insert. The runtime role keeps `SELECT` only on `user_platform_roles`. Grant-only cannot remove an administrator, so no invariant re-count is needed, but the explicit ordered locks match the `FOR UPDATE` paths, order the implicit FK locks, and avoid deadlock (§18.5, §19). The function runs under the default PostgreSQL `READ COMMITTED` isolation level; no higher isolation is assumed or required. Eligibility (`ACTIVE` status and non-null `email_verified_at`) is evaluated at grant time under the user lock; the grant does not imply the target user remains `ACTIVE` afterward, and later suspension continues to be enforced by the existing authorization logic. |
| Ownership transfer (access-granting) | `users` (`FOR KEY SHARE`: actor + target, ascending User ID; both statuses and target email revalidated) → `vendors` (`FOR UPDATE`; status gate) → `vendor_members` (ascending member ID: actor + target) → `vendor_roles` (owner role) / `vendor_member_roles` |
| Co-owner addition (access-granting) | `users` (`FOR KEY SHARE`: actor + target, ascending User ID; both statuses and target email revalidated) → `vendors` (`FOR UPDATE`; status gate) → `vendor_members` (ascending member ID: actor + target) → `vendor_roles` (owner role) / `vendor_member_roles` |
| Co-owner removal (access-reducing, invariant guard) | `vendors` (`FOR UPDATE`; status gate) → `vendor_members` (tenant-scoped `FOR UPDATE` predicate includes `vendor_id = $vendorId`) → `vendor_roles` (owner role) / `vendor_member_roles`; no `users` lock |
| Vendor provisioning (access-granting) | `users` (`FOR KEY SHARE`: creator; status revalidated) → new vendor/role/membership rows |

Rules that make the order deadlock-free:

1. **Never reverse a level.** In particular, no transaction locks
   `auth_tokens` and then `users`, no transaction locks `vendor_members` and
   then `vendors`, and no transaction locks `session_tokens` and then
   `sessions`. A flow that only needs inner levels (a default refresh) never
   escalates to an outer one; the opt-in account-wide refresh path acquires
   `users` first and is listed that way in the table.
2. **Same-level locks use a deterministic key.** Multiple vendor rows are locked
   in ascending `id` order (deactivation); multiple sessions are updated set-wise
   rather than row-by-row in an arbitrary order. Any flow that revokes more than
   one session for a user (`logout-all`, password change/reset, deactivation)
   locks the `users` row first, so two set-based session updates for the same
   account cannot interleave. A single-session flow (guard activity touch,
   `logout`) takes only session-level locks (`sessions` and `session_tokens`),
   not the `users` mutex, and cannot form a cycle. The
   `AUTH_REVOKE_ALL_SESSIONS_ON_REUSE` flag is deploy-time configuration and
   must be uniform across instances: when it is enabled, **every** refresh path
   locks `users` first, so the level order never depends on which request wins.
3. **Re-read after waiting.** `SELECT ... FOR UPDATE` (or the locking `UPDATE`
   that follows it) can wait; after it returns, the row is re-read and all
   preconditions are checked again. A stale pre-lock read is never trusted.
4. **Conditional updates are the final claim.** Consumption/rotation updates and
   every lifecycle transition include the full validity predicate in the `WHERE`
   clause, including the exact expected **source-state set** (`status =
   'SUSPENDED'` for reactivation, `status = 'INVITED'` for acceptance,
   `status IN ('INVITED','REMOVED')` for invitation creation/replacement,
   `status IN ('ACTIVE','SUSPENDED')` for member removal, and
   `consumed_at IS NULL AND revoked_at IS NULL` for invitation replacement).
   Zero affected rows means "lost the race or invalid source state", never
   "retry blindly": the service re-reads the row and returns the documented
   domain error. A conditional transition never falls back to an unconditional
   `UPDATE` ("repair") in the same request. The only zero-row success case is
   invitation cancellation after the membership is already `REMOVED`, where the
   idempotent `200` is an explicit contract exception (§9, decision 36).
5. **No network call inside a transaction.** Email delivery (Brevo or console)
   happens only after `COMMIT`. No row lock is held for the 35 s worst-case email
   budget. The same rule applies to any future external call.
6. **One transaction per business operation.** Multi-row writes commit or roll
   back together. Best-effort `SecurityEvent` recording is the deliberate
   exception and runs after commit (§6.17).
7. **Unique and conflict errors are deliberate.** The services catch PostgreSQL
   `23505` / Prisma `P2002` and map it per flow (§9, §12.6, §12.7). A `40P01`
   deadlock or `40001` serialization failure (Prisma `P2034`) aborts the whole
   transaction; the service may retry the **entire** transaction once only when
   it is idempotent and has produced no external effect, otherwise it surfaces as
   a retryable `409`/`503`. A partial write is impossible.
8. **New rows are safe.** Ordering applies to locks on pre-existing rows. A
   transaction that inserts a new membership, role, or token owns that row and
   cannot conflict on it before commit.
9. **Foreign-key checks are row locks.** PostgreSQL takes a `KEY SHARE` lock on
   every referenced row when a row with a foreign key is inserted or its FK
   columns change. A check must not reach back to an outer level:
   - Before a vendor or membership lock, a flow that will insert a row
     referencing `users` takes `FOR KEY SHARE` on those user rows in ascending
     id order. Invitation creation locks the actor and the invitee; resend, role
     assignment, and provisioning lock the actor/creator; ownership transfer and
     co-owner addition lock **both the actor and the target** in one ascending-id
     statement, because the target receives an OWNER grant and its account state
     is part of the authorization decision (§8). Any flow that references more
     than one `users` row, including the platform-role bootstrap function (§19), uses the same
     ascending-id order. A `FOR KEY SHARE` lock does not block another
     `FOR KEY SHARE`, but it blocks a concurrent `FOR UPDATE` (deactivation,
     password change, login), which is the intended brief serialization.
   - Writes to a vendor child that carries `vendor_id` (`vendor_roles`,
     `vendor_role_permissions`, `vendor_member_roles`, `contractor_profiles`,
     `vendor_invitations`) hold the `vendors` lock first, so the FK check is at
     the same or an earlier level. This is why resend also takes the vendor row
     before the membership, even though it does not change the vendor.
   - `SecurityEvent` inserts pre-lock their `users` rows with `FOR KEY SHARE`
     before the insert. Reuse events reference users and sessions; ownership
     events reference users and vendors. No event mixes `sessions` with
     `vendors`, so its post-commit insert cannot acquire levels in reverse.
10. **Account-state validation is operation-specific (revisions 6–7, extended
    in revision 10).** For team, ownership, RBAC, and provisioning mutations
    there are exactly four contracts; a flow belongs to one of them and must not
    mix them:
    - **Access-granting mutations** — invitation creation/first creation,
      resend, acceptance, membership reactivation, role assignment, **vendor
      role and permission-grant create/update/delete**, ownership transfer,
      co-owner addition, and provisioning — must keep the acting account
      `ACTIVE` for the whole transaction. Acceptance locks the invitee
      `users` row `FOR UPDATE`. Ownership transfer and co-owner addition lock
      **both** the actor and target `users` rows `FOR KEY SHARE` in one
      ascending-User-ID statement before `vendors`, and require the actor to be
      `ACTIVE`, the target to be `ACTIVE`, and the target email to be verified
      (§8). Every other granting flow locks the actor `users` row
      `FOR KEY SHARE` before `vendors` and reads `status` from that locked row.
      `FOR KEY SHARE` conflicts with the `FOR UPDATE` taken by deactivation and
      admin suspension, so the two serialize: either the mutation commits first,
      or deactivation commits first and the mutation re-reads
      `INACTIVE`/`SUSPENDED` and aborts. An ineligible actor maps to
      `401 SESSION_REVOKED` (`INACTIVE`) or `403 ACCOUNT_SUSPENDED`
      (`SUSPENDED`); an ineligible target maps to
      `409 OWNERSHIP_TARGET_NOT_ELIGIBLE` (or `403 EMAIL_NOT_VERIFIED` when only
      verification is missing).
    - **Access-reducing mutations** — invitation cancellation, membership
      suspension, membership removal, and co-owner removal — take no `users`
      lock and do not revalidate the actor's account status inside the
      transaction. They only revoke a pending grant or remove access, so a
      concurrent deactivation or administrative suspension cannot turn them into
      an escalation. Deactivation and suspension revoke every session in the
      same transaction that writes `users.status`, so no new request can start;
      only a request already past the guard can finish. Invitation/membership
      reductions still take `vendors FOR UPDATE` (status gate), re-read the
      actor's `vendor_members` row under that lock, and re-resolve the required
      `vendor.member.manage` permission from the locked vendor-role tables; co-owner
      removal additionally runs the ownership guard under that same vendor lock
      (§8). Permission re-resolution adds no `users` lock level, so the
      access-reducing class cannot close a lock cycle.
    - **Tenant-content writes** — vendor profile update and contractor profile
      create/update — grant no access and write no `users` foreign key. They take
      `vendors FOR UPDATE` (status gate, §13), re-read the actor's
      `vendor_members` row under that lock, and write the profile row. They do
      **not** take a `users` lock: a concurrent deactivation cannot be turned
      into an escalation because the operation changes no permission,
      membership, ownership, or account-state row. They are writes for the
      §13 gate (`SUSPENDED` writes return `403 VENDOR_NOT_ACTIVE`;
      `INACTIVE` is tenant-invisible with `404 VENDOR_NOT_FOUND`) but take no
      part in the account-state contract.
    - **The ownership guard's `users.status` reads are plain reads**, never a
      serialization mechanism. They are safe only because every writer of
      `users.status` re-runs the same guard under the same vendor lock (§8).
    A pre-lock read may choose an early error; it never authorizes a write. A
    plain `SELECT` never serializes with deactivation and is never described as
    doing so. Invitee status at invitation creation is **not** an authorization
    input: the invitee `FOR KEY SHARE` exists to order the FK check, and the
    invitee's status is revalidated at acceptance. This contract depends on every
    writer of `users.status` taking `SELECT ... FOR UPDATE` on every row whose
    state or permission participates in the decision, exactly as deactivation,
    administrative suspension, and administrative reactivation (§4.1, §12.9)
    do. A bare `UPDATE users SET status = ...` takes only `FOR NO KEY
    UPDATE`, which `FOR KEY SHARE` does **not** block; such a path would bypass
    the serialization and is therefore forbidden (§21). Self-targeting ownership
    operations are rejected before locking (§8).

    **Writers of `users.status` count the *remaining* owners (H2).**
    Deactivation (§12.8) and administrative suspension (§12.9) take the target
    `users` row `FOR UPDATE`, lock every vendor where the target currently has an
    `ACTIVE` membership in ascending id order (§8, decision 65), and evaluate the
    **resulting** owner set with the departing user excluded. Plain `ACTIVE`
    memberships with no OWNER grant are in the guarded set but pass with
    `departing_is_owner = 0`. The departing user is never counted, even though
    their `users.status` is still `ACTIVE` at that moment. A vendor that would be
    left with zero active owners aborts the whole transaction with `409
    LAST_VENDOR_OWNER`; no status change and no revocation is committed. This is
    the single definition of the guard used by deactivation, suspension, and
    co-owner removal (§8).
    **Writers of `users.status` also protect the last platform administrator
    (F2).** The same deactivation and suspension transactions, after the vendor
    guard, unconditionally lock every `platform_roles` row that grants
    `platform.role.manage` (`FOR UPDATE`, ascending id), including when the target
    currently holds no administrator role, and count `ACTIVE` holders other than
    the departing user. If the departure would leave zero active holders, the
    whole transaction aborts with `409 LAST_PLATFORM_ADMIN`. The role-row lock is
    the platform-administration mutex: two administrators deactivating or
    suspending each other serialize on it, and the loser re-counts the committed
    state and aborts. The unconditional mutex also serializes these status writes
    against future grant/permission changes, so a role change cannot race a count
    taken for a target that was not an administrator when the transaction began.
    Administrative reactivation locks **both** the acting platform user and the
    target `users` rows `FOR UPDATE` in ascending id order in one statement,
    revalidates the actor under that lock (`status = 'ACTIVE'` and
    `platform.user.manage`), and rechecks `status = 'SUSPENDED'` on the locked
    target before its conditional status update (revision 10.4). It adds an
    eligible owner/administrator and cannot remove the last holder, so it still
    needs neither the ownership guard nor the platform mutex. A future
    platform-role assignment/revocation, or a CLI revoke, must use the same guard
    and order; the proposed CLI grants only, so it cannot reduce the administrator
    set (§12.9, §18.6).

    Administrative restoration of a previously deactivated account follows the
    two-step `INACTIVE → SUSPENDED → ACTIVE` path: the suspension step is an
    ordinary administrative suspension and the reactivation step above never
    writes `INACTIVE → ACTIVE` directly. Direct `INACTIVE → ACTIVE` remains the
    credential-login path only (§6.1, §12.8).
11. **Vendor lifecycle gate.** Every operation that creates, replaces, consumes,
    or cancels an invitation, or that changes a membership, requires the locked
    vendor to be `PENDING` or `ACTIVE` (§13). The gate runs after
    `SELECT ... FROM vendors ... FOR UPDATE`, so a concurrent suspension cannot
    interleave between the check and the write. A blocked operation changes no
    row.
12. **Platform-administration mutex.** `platform_roles` is a later level than
   `users` and `vendors`. Every deactivation and administrative suspension takes
   it unconditionally after those levels; future flows that can change the active
   administrator set take it after the users they affect. It is never taken
   before `users`, never together with `vendor_members` or a vendor child, and
   the count of active holders is always re-read **after** the lock is acquired.
   The mutex row set is every platform role whose grants include
   `platform.role.manage`, locked in ascending id order; a future custom platform
   role automatically joins the set through its grant, so the guard cannot be
   bypassed by inventing a role. Taking the mutex for non-administrator targets is
   deliberate: it keeps one canonical lock sequence and makes every status writer
   serialize with concurrent role/grant changes, without weakening the invariant.

**User-lock and account-state matrix (revisions 6–7, extended in 10.4):**

| Operation | Actor | `users` lock | `users.status` revalidated under lock | Direction |
| --- | --- | --- | --- | --- |
| Invitation creation / first creation | member with `vendor.member.manage` | `FOR KEY SHARE` actor + invitee, ascending id | actor yes; invitee no (FK ordering only) | grants an access path |
| Invitation resend | member with `vendor.member.manage` | `FOR KEY SHARE` actor | yes | re-issues an access path |
| Invitation acceptance | invitee (self) | `FOR UPDATE` invitee | yes | converts a grant into access |
| Invitation cancel | member with `vendor.member.manage` | none | no | revokes a pending grant |
| Membership suspend | member with `vendor.member.manage` | none | no | reduces access |
| Membership remove | member with `vendor.member.manage` | none | no | reduces access |
| Membership reactivate | member with `vendor.member.manage` | `FOR KEY SHARE` actor | yes | restores access |
| Role assignment | member with `vendor.member.role.manage` | `FOR KEY SHARE` actor | yes | grants permissions |
| Vendor role / grant create, update, delete | member with `vendor.role.manage` | `FOR KEY SHARE` actor | yes | grants permissions |
| Vendor profile update | member with `vendor.update` | none | no | tenant content |
| Contractor profile create/update | member with `vendor.contractor_profile.manage` | none | no | tenant content |
| Ownership transfer | active owner | `FOR KEY SHARE` actor + target, ascending User ID | actor yes; target yes (must be `ACTIVE` + verified) | transfers ownership |
| Co-owner addition | active owner | `FOR KEY SHARE` actor + target, ascending User ID | actor yes; target yes (must be `ACTIVE` + verified) | grants ownership |
| Co-owner removal | active owner | none | no (invariant checked under the vendor lock) | reduces ownership |
| Vendor provisioning | verified authenticated creator | `FOR KEY SHARE` creator | yes | creates an owner membership |
| Administrative suspension | platform actor with `platform.user.manage` (not locked) | `FOR UPDATE` target | writes the status; the ownership guard excludes the target; the platform guard excludes the target | revokes all access |
| Administrative reactivation | platform actor with `platform.user.manage` | `FOR UPDATE` actor + target, ascending id, one statement | actor `ACTIVE` + `platform.user.manage` revalidated; target `status = 'SUSPENDED'` rechecked under both locks before the conditional write (`rowCount = 1`); no reducing guard is needed | grants access |
| Account deactivation | self | `FOR UPDATE` self | writes the status; the ownership guard excludes self; the platform guard excludes self | revokes all access |

**Implicit foreign-key locks on `users` (revisions 6–7, extended in 10.4).** Question 5–6 of the
review ("does it write a User foreign key?" and "can PostgreSQL take an implicit
`KEY SHARE`?") are answered per operation here. An implicit `KEY SHARE` is never
the reason an access-granting flow is safe; it only explains which extra lock
PostgreSQL would add on its own.

| Operation | Writes a `users` FK? | Implicit FK `KEY SHARE`? | Explicit `users` lock |
| --- | --- | --- | --- |
| Invitation creation / first creation | yes: `vendor_members.user_id`, `vendor_members.invited_by_user_id`, `vendor_member_roles.assigned_by_user_id`, `vendor_invitations.invited_by_user_id` | yes, on actor and invitee | `FOR KEY SHARE` both, taken first |
| Invitation resend | yes: `vendor_invitations.invited_by_user_id` (`vendor_members.invited_by_user_id` is updated too) | yes, on actor | `FOR KEY SHARE` actor, taken first |
| Invitation acceptance | no FK column changes: the membership's `user_id` already exists and `vendor_invitations` has no user FK | no | `FOR UPDATE` invitee, for account state |
| Invitation cancel | no: updates `vendor_members.status`/`vendor_invitations.revoked_at`, deletes `vendor_member_roles` | no | none |
| Membership suspend | no: updates `vendor_members.status` only | no | none |
| Membership remove | no FK column changes: updates `vendor_members.status`, deletes `vendor_member_roles` | no | none |
| Membership reactivate | no: updates `vendor_members.status` only | no | `FOR KEY SHARE` actor, for account state |
| Role assignment | yes: inserts `vendor_member_roles.assigned_by_user_id` | yes, on actor | `FOR KEY SHARE` actor, taken first |
| Vendor role / grant create, update, delete | no: `vendor_roles` references `vendors`; `vendor_role_permissions` references `vendor_roles` and the global `vendor_permissions` | no | `FOR KEY SHARE` actor, for account-state serialization |
| Vendor profile update | no: updates `vendors` itself | no | none |
| Contractor profile create/update | no: `contractor_profiles` references `vendor_members` and `vendors` only | no | none |
| Ownership transfer | yes where the target grant is inserted (`assigned_by_user_id` = actor); never changes `vendor_members.user_id` | yes, on actor when the grant is written | `FOR KEY SHARE` actor + target, taken first |
| Co-owner addition | yes where the target grant is inserted (`assigned_by_user_id` = actor); never changes `vendor_members.user_id` | yes, on actor when the grant is written | `FOR KEY SHARE` actor + target, taken first |
| Co-owner removal | no: deletes `vendor_member_roles` only | no | none |
| Vendor provisioning | yes: inserts `vendor_members.user_id` and owner grants | yes, on creator | `FOR KEY SHARE` creator, taken first |
| Administrative suspension | no: it updates `users` itself | no | `FOR UPDATE` target |
| Administrative reactivation | no: it updates `users` itself | no | `FOR UPDATE` actor + target, ascending id |
| Account deactivation | no: it updates `users` itself | no | `FOR UPDATE` self |

Acceptance is the important row: it does **not** need the user lock for FK
ordering, yet it still takes `FOR UPDATE`. The lock exists to serialize the
account-state decision (§9). Ownership transfer and co-owner addition are the
other case where the extra lock is for authorization, not FK ordering: the
**target** user row is locked because the target's account status and email
verification are part of the grant decision (§8).

**Documented lock exceptions** (each is proven not to create a cycle):

- **Access-reducing mutations skip level 1.** Cancellation, membership
  suspension, and membership removal start at `vendors` and never request a
  `users` lock. A level-1 holder that later wants the vendor row can wait for
  them, but they never wait for a level-1 holder, so they cannot close a cycle.
  They also insert or update no user-referencing row and change no FK column, so
  PostgreSQL adds no implicit `KEY SHARE`; that is a consequence of the design,
  not its justification. The authorization justification is that these
  operations only reduce access.
- **Co-owner removal also skips level 1, but it is not justified by access
  reduction alone.** It deletes an OWNER grant, so it must preserve the
  last-active-owner invariant. It takes `vendors FOR UPDATE` first and runs the
  ownership guard under that lock; it never requests a `users` lock, so it cannot
  wait on a level-1 holder. The target's `users.status` is read plainly only
  inside the guard. A stale `ACTIVE` read cannot violate the invariant: removal
  only decreases the owner count, and any concurrent deactivation re-runs the
  same guard after it acquires the vendor lock. Either removal commits first and
  the deactivation then sees the reduced owner set (and rejects if the actor
  would be the last owner), or deactivation commits first and the removal's
  guard excludes the now-`INACTIVE` target. The final owner set always has at
  least one active owner. Revision 10 makes the arithmetic explicit: the guard
  that deactivation and suspension run counts owners **other than** the user
  whose status is being written, so the departing user can never satisfy the
  invariant by being counted one last time (§8).
- **Tenant-content writes skip level 1.** Vendor profile updates and contractor
  profile writes take `vendors FOR UPDATE`, re-read the actor membership under
  that lock, and write a row that carries no user reference. They grant no
  access, so a concurrent deactivation cannot be turned into an escalation, and
  they never request a `users` lock after the vendor lock, so they cannot close
  a cycle.
- **Administrative reactivation takes `users` locks although it changes no user
  FK.** It acquires both the acting platform user and the target `users` rows
  `FOR UPDATE` in ascending id order in one statement, revalidates the actor's
  `ACTIVE` status and `platform.user.manage` under the lock, and rechecks the
  target's `SUSPENDED` source state before the conditional write (revision 10.4).
  This is deliberate: reactivation is access-granting, so the actor's account
  status and permission must be stable for the transaction, and the target's
  source state must be read under the lock. The locks are for status/permission
  serialization and state validation, not for PostgreSQL's FK check. Credential
  login (the only direct `INACTIVE → ACTIVE` path) is a different flow and is
  listed separately in the flow table.
- **Ownership transfer and co-owner addition lock the target as well as the
  actor.** The target row is not needed for the FK ordering of most writes; it is
  needed because the grant decision requires the target to be `ACTIVE` and
  email-verified. Both rows are acquired in one ascending-ID `FOR KEY SHARE`
  statement, so the pair cannot deadlock with itself, and the later `vendors`
  lock remains level 2.
- **The ownership guard reads `users.status` without locking** while holding
  `vendors` (§8). That is a plain read, not a lock, so it creates no wait edge.
  It is safe only because every writer of `users.status` takes the user row
  first and re-runs the same ownership guard under the same vendor lock, so a
  stale count is corrected before the invariant can be violated.
- **Acceptance's initial token lookup is unlocked.** It resolves
  `(invitationId, vendorId, vendorMemberId, userId)` only; the transaction
  re-reads all four under lock before any decision. A stale value from this
  lookup is rejected by the unlocked-id pre-check (which never authorizes) and
  again by the locked revalidation.

Under PostgreSQL `READ COMMITTED`, two transactions that follow this order can
still block one another, but they cannot form a cycle: each waits only on a
later level, and the holder of a later level never needs an earlier one.
Access-reducing flows are allowed to skip level 1 precisely because they never
later ask for it; a level-1 holder waiting for their vendor row is a wait, not a
cycle.

**Prisma mechanics.** Prisma's query API cannot express `FOR UPDATE` or
`FOR KEY SHARE`; those locking reads and the prune script's `SKIP LOCKED`
batches run as parameterized raw SQL inside `prisma.$transaction(...)`.
Conditional claims use `updateMany` with the full validity predicate where the
enclosing user/session lock already serializes writers (for example token
consumption); a claim that must itself take a lock uses raw SQL. Interactive
transactions are kept short and never wrap an email/provider call. If a
multi-vendor deactivation approaches Prisma's default 5 s interactive-transaction
timeout, the timeout is raised for that transaction (or the vendor set is
reduced); the transaction is never split, because splitting would break the
all-or-nothing ownership guard. A plain `findUnique` is a read, not a lock, and
is never treated as one.

### 4.2 Email canonicalization (one policy, L3; ASCII decision, F6)

Every email that enters the system is converted to one canonical form by
`normalizeEmail()` before it is validated, compared, looked up, or persisted.
Normalization is not a display concern and is never deferred to the client.

**Character policy (revision 10.2, F6; refined in 10.2.1).** Stage 3 accepts **ASCII mailbox
addresses only**. Internationalized email addresses (EAI/SMTPUTF8, non-ASCII
local parts, raw Unicode domain labels) are rejected with
`400 VALIDATION_ERROR` before any database write. This is an explicit decision,
not an accident of the implementation:

- PostgreSQL's `lower()` is locale- and Unicode-version-dependent, so it is
  **not** used for canonicalization. The database uses the explicit ASCII
  `translate()` expression in this section, and the application uses the
  equivalent `asciiLower()`; restricting input to `U+0021`–`U+007E` makes the two
  mappings identical for every accepted input without relying on a database
  locale.
- End-to-end EAI would additionally require provider, header, and mail-route
  support that Stage 3 does not have. Accepting it in the database but not in
  delivery would create identities that cannot receive invitations or resets.
- An internationalized domain is accepted only in its **ASCII A-label**
  (`xn--…`) form. The client may convert a user-facing IDN with the browser's
  `URL`/`punycode` support before submitting; the API does not perform IDN
  conversion or punycode decoding. An A-label is an opaque ASCII domain label and
  counts toward the same DNS limits as any other label: the `xn--` prefix is part
  of the 63-octet maximum.
- The column is `varchar(320)` for forward-compatible headroom, but validation
  caps a mailbox at **254 ASCII octets** (RFC 5321 path limit), the local part at
  **64 octets**, the domain at **255 octets**, and **each domain label at 63
  octets** (DNS maximum). Because the accepted set is ASCII-only, one character
  equals one octet. A longer value is rejected; the column bound is not a claim
  that 320-octet addresses are valid.

**Algorithm (exact):**

```text
normalizeEmail(input):
  s = input.trim()                                   -- Unicode whitespace trim
  if s = ""                                        -> 400 VALIDATION_ERROR
  if any code point outside U+0021-U+007E           -> 400 VALIDATION_ERROR  (printable ASCII only;
                                                                               no internal space,
                                                                               DEL, or control char)
  if length(s) > 254                                -> 400 VALIDATION_ERROR  (RFC 5321 path)
  s = asciiLower(s)                                  -- A-Z -> a-z only; mirrors SQL translate() below
  if s does not contain exactly one "@"             -> 400 VALIDATION_ERROR
  local, domain = split at that "@"
  if local = "" or domain = ""                      -> 400 VALIDATION_ERROR
  if length(local) > 64 or length(domain) > 255     -> 400 VALIDATION_ERROR
  if local starts/ends with "." or contains ".."    -> 400 VALIDATION_ERROR
  if local has characters outside the dot-atom set
     A-Z a-z 0-9 ! # $ % & ' * + - / = ? ^ _ ` { | } ~ .
                                                    -> 400 VALIDATION_ERROR
  if any domain label is empty, starts/ends with "-",
     or contains a character outside A-Z a-z 0-9 -  -> 400 VALIDATION_ERROR
  if any domain label has more than 63 octets       -> 400 VALIDATION_ERROR
  if domain has no "."                              -> 400 VALIDATION_ERROR
  return s
```

`asciiLower()` is an explicit `A`–`Z` mapping (or `toLowerCase()` after the ASCII
check). Its database counterpart is the explicit `translate(value,
'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz')` mapping below; both
operate only on the accepted ASCII set and do not call a locale-sensitive case
function. It is not a general Unicode case fold, and no Unicode normalization
(NFC/NFKC) is applied: the accepted set is already unambiguous, and applying a
Unicode transform would only create a second spelling of the same ASCII identity.

**Deliberately not applied:** no dot-stripping, no `+tag` removal, no
provider-specific aliasing, no Unicode confusable folding. The local part is
treated as case-insensitive because the product has no provider-specific identity
model and two spellings of the same mailbox must not create two accounts.

**Where it is mandatory:**

| Location | Rule |
| --- | --- |
| `users.email` | Normalized before the uniqueness check and before every `findUnique`; the unique index therefore operates on canonical values only. |
| Registration | `normalizeEmail()` runs **before** validation, uniqueness check, and insert; the stored value is the returned canonical string. |
| Login lookup | Input normalized before lookup; the comparison is `users.email = $canonical`. Registration and login call the same function, so a value that can be registered can always be looked up. |
| Forgot-password lookup | Same canonical lookup; the response floor is unchanged (§12.6). |
| `vendors.email` | Normalized on create and on every update; nullable. |
| `vendor_invitations.invitee_email` | Normalized snapshot; used only for audit, never for authorization (§6.7). |
| Invitation target resolution | The request email is normalized, then resolved to a `User`; the invitation flow stores that canonical value. |
| Any identity comparison | Both sides normalized (or both already canonical); a raw request value is never compared to a stored value. |

**Database enforcement (not only DTO code):** every affected column is
`varchar(320) COLLATE "C"` in the initial migration (§18.1), and every canonical
CHECK uses the same explicit ASCII mapping as `asciiLower()`. Prisma keeps
`@db.VarChar(320)` for these fields; schema-level collation is not expressible as
a Prisma native type, so the migration DDL is reviewed for the explicit `C`
collation.

```sql
ALTER TABLE users
  ALTER COLUMN email TYPE varchar(320) COLLATE "C",
  ADD CONSTRAINT users_email_canonical
      CHECK (email = translate(
        email,
        'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
        'abcdefghijklmnopqrstuvwxyz')),
  ADD CONSTRAINT users_email_ascii
      CHECK (email ~ '^[\x21-\x7E]+$'),
  ADD CONSTRAINT users_email_shape
      CHECK (
        octet_length(email) <= 254
        AND email LIKE '%@%'
        AND email NOT LIKE '%@%@%'
        AND octet_length(split_part(email, '@', 1)) <= 64
        AND split_part(email, '@', 1) ~ '^[A-Za-z0-9!#$%&''*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&''*+/=?^_`{|}~-]+)*$'
        AND octet_length(split_part(email, '@', 2)) <= 255
        AND split_part(email, '@', 2) ~ '^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$'
      );
ALTER TABLE vendors
  ALTER COLUMN email TYPE varchar(320) COLLATE "C",
  ADD CONSTRAINT vendors_email_canonical
      CHECK (email IS NULL OR email = translate(
        email,
        'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
        'abcdefghijklmnopqrstuvwxyz')),
  ADD CONSTRAINT vendors_email_ascii
      CHECK (email IS NULL OR email ~ '^[\x21-\x7E]+$'),
  ADD CONSTRAINT vendors_email_shape
      CHECK (
        email IS NULL OR (
          octet_length(email) <= 254
          AND email LIKE '%@%'
          AND email NOT LIKE '%@%@%'
          AND octet_length(split_part(email, '@', 1)) <= 64
          AND split_part(email, '@', 1) ~ '^[A-Za-z0-9!#$%&''*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&''*+/=?^_`{|}~-]+)*$'
          AND octet_length(split_part(email, '@', 2)) <= 255
          AND split_part(email, '@', 2) ~ '^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$'
        )
      );
ALTER TABLE vendor_invitations
  ALTER COLUMN invitee_email TYPE varchar(320) COLLATE "C",
  ADD CONSTRAINT vendor_invitations_email_canonical
      CHECK (invitee_email = translate(
        invitee_email,
        'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
        'abcdefghijklmnopqrstuvwxyz')),
  ADD CONSTRAINT vendor_invitations_email_ascii
      CHECK (invitee_email ~ '^[\x21-\x7E]+$'),
  ADD CONSTRAINT vendor_invitations_email_shape
      CHECK (
        octet_length(invitee_email) <= 254
        AND invitee_email LIKE '%@%'
        AND invitee_email NOT LIKE '%@%@%'
        AND octet_length(split_part(invitee_email, '@', 1)) <= 64
        AND split_part(invitee_email, '@', 1) ~ '^[A-Za-z0-9!#$%&''*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&''*+/=?^_`{|}~-]+)*$'
        AND octet_length(split_part(invitee_email, '@', 2)) <= 255
        AND split_part(invitee_email, '@', 2) ~ '^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$'
      );
```

The domain regex enforces the 63-octet label maximum by allowing one leading
character, zero to 61 interior characters, and one trailing character per label
(`{0,61}`), so a 64-octet label fails; it also forbids empty labels,
leading/trailing hyphens, and non-DNS characters. The `xn--` prefix is included
in that count. Because the accepted input is ASCII-only, `octet_length` and
character length agree.

The CHECK constraints are part of the initial migration (§18.1), so a code path
that forgets to normalize fails loudly instead of creating a second identity.
The canonical CHECK uses `translate()` rather than `lower()` because `lower()`
can vary with locale; the ASCII CHECK rejects non-ASCII input such as `İ`, `ß`,
or a full-width character before any case mapping is considered. The shape CHECK
enforces the same length, `@`, local-part, and domain-label rules as
`normalizeEmail()`. The `C` collation makes the global `users.email` unique
constraint compare canonical bytes; no `citext`, ICU/nondeterministic collation,
or functional unique index is used. DTOs still normalize (and therefore also
reject input that is not an email); the constraints are the second line of
defence.

**Parity vectors (specification, §20).** The application `asciiLower()` and the
database `translate()`-based canonical CHECK must agree on the expected canonical
representation for every accepted input. The application canonicalizes to
lowercase before persistence; the database does not automatically normalize or
rewrite the stored value. Its CHECK computes the expected ASCII-lowercase value
with `translate()` and rejects a noncanonical persisted value.

| Input | Expected behavior |
| --- | --- |
| `User@Example.com` | The application canonicalizes to `user@example.com` before persistence, and the application-persisted value resolves to one identity. The database does not rewrite the value: a direct SQL insert containing `User@Example.com` fails `users_email_canonical` with SQLSTATE `23514` rather than storing `user@example.com`. |
| `user@example.com` | Remains `user@example.com` in both. |
| ASCII uppercase `I` | Maps deterministically to ASCII lowercase `i`. |
| ASCII lowercase `i` | Remains `i` unchanged. |
| Non-ASCII email characters (for example `İ`, `ß`, Kelvin sign, full-width `Ａ`, `user@exämple.com`) | Rejected by application validation with `400 VALIDATION_ERROR` and by the corresponding `*_email_ascii` CHECK with `23514`. |
| Valid ASCII A-label domain (for example `user@xn--exmple-cua.com`) | Accepted when it satisfies the existing local-part, label, and length policy; canonical form is unchanged. |
| Domain label at the 63-octet maximum (`<63 × 'a'>@example.com`) | Accepted by `normalizeEmail()` and by the corresponding `*_email_shape` CHECK. |
| Domain label one octet over the limit (`<64 × 'a'>@example.com`) | Rejected by application validation with `400 VALIDATION_ERROR` and by the corresponding `*_email_shape` CHECK with `23514`; the ASCII and canonical CHECKs alone do not reject it. |
| Overlong IDNA A-label (`xn--` + 60 ASCII characters = 64 octets, `@example.com`) | Rejected by application and database shape validation. A 63-octet A-label (`xn--` + 59 ASCII characters, or a valid shorter label such as `xn--bcher-kva`) is accepted. |
| Raw Unicode domain (`user@bücher.example.com`) | Rejected by the ASCII-only policy before any shape check; no Unicode domain label is converted by the API. |

Parity is defined as: for every test input, `normalizeEmail(input)` succeeds if
and only if a direct SQL insert of its canonical ASCII value satisfies all three
email CHECKs on the affected column; canonicalization and shape rejection reasons
must agree. The shape vectors above are required for all three email columns, not
only `users.email`.

The tests must run against the production configuration (including the `C`
collation on email columns) and at least one alternate database locale. They must
not rely solely on the current development database locale; the assertion is that
canonicalization is locale-independent.

---

## 5. Enums

```prisma
enum UserStatus {
  ACTIVE
  INACTIVE
  SUSPENDED

  @@map("user_status")
}

enum VendorStatus {
  PENDING
  ACTIVE
  SUSPENDED
  INACTIVE

  @@map("vendor_status")
}

enum VendorMemberStatus {
  INVITED
  ACTIVE
  SUSPENDED
  REMOVED

  @@map("vendor_member_status")
}

enum AuthTokenType {
  EMAIL_VERIFICATION
  PASSWORD_RESET

  @@map("auth_token_type")
}

enum SessionRevocationReason {
  LOGOUT
  LOGOUT_ALL
  PASSWORD_CHANGED
  PASSWORD_RESET
  TOKEN_REUSE
  ACCOUNT_DEACTIVATED
  ADMIN_ACTION

  @@map("session_revocation_reason")
}

enum SecurityEventType {
  REFRESH_TOKEN_REUSE
  OWNERSHIP_TRANSFERRED
  OWNERSHIP_GRANTED
  OWNERSHIP_REVOKED
  USER_SUSPENDED
  USER_REACTIVATED
  VENDOR_ROLE_CHANGED
  VENDOR_ROLE_PERMISSIONS_CHANGED

  @@map("security_event_type")
}
```

Deliberate omissions:

- No `DELETED` user status: `INACTIVE` is the terminal-by-user state; no hard
  delete exists.
- No `VendorMemberStatus.DELETED`: `REMOVED` preserves the membership row and is
  reactivatable only through a new invitation.
- No `SessionRevocationReason.EXPIRED`: expiry is `expiresAt`, not revocation.

---

## 6. Models (17) and infrastructure tables

### 6.1 `User`

```prisma
model User {
  id                String     @id @default(uuid(7)) @db.Uuid
  email             String     @unique @db.VarChar(320)
  passwordHash      String     @map("password_hash") @db.VarChar(255)
  firstName         String     @map("first_name") @db.VarChar(100)
  lastName          String     @map("last_name") @db.VarChar(100)
  phone             String?    @unique @db.VarChar(32)
  avatarUrl         String?    @map("avatar_url") @db.VarChar(2048)
  status            UserStatus @default(ACTIVE)
  emailVerifiedAt   DateTime?  @map("email_verified_at") @db.Timestamptz(3)
  deactivatedAt     DateTime?  @map("deactivated_at") @db.Timestamptz(3)
  suspendedAt       DateTime?  @map("suspended_at") @db.Timestamptz(3)
  passwordChangedAt DateTime?  @map("password_changed_at") @db.Timestamptz(3)
  lastLoginAt       DateTime?  @map("last_login_at") @db.Timestamptz(3)
  createdAt         DateTime   @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt         DateTime   @updatedAt @map("updated_at") @db.Timestamptz(3)

  sessions          Session[]
  authTokens        AuthToken[]
  vendorMemberships VendorMember[]
  platformRoles     UserPlatformRole[]
  invitedMembers    VendorMember[]     @relation("VendorMemberInviter")
  assignedRoles     VendorMemberRole[] @relation("VendorMemberRoleAssigner")
  grantedPlatformRoles UserPlatformRole[] @relation("UserPlatformRoleAssigner")
  sentInvitations   VendorInvitation[] @relation("VendorInvitationInviter")
  securityEventsAsActor   SecurityEvent[] @relation("SecurityEventActor")
  securityEventsAsSubject SecurityEvent[] @relation("SecurityEventSubject")

  @@index([status])
  @@map("users")
}
```

Rules:

- `email` is unique globally and stored in deterministic ASCII canonical form
  (§4.2). In migration DDL the column is `varchar(320) COLLATE "C"`, so the
  unique constraint compares canonical bytes and does not depend on the database
  locale. Prisma keeps `@unique @db.VarChar(320)`; the explicit collation is
  migration DDL, not a Prisma native type. Login compares the normalized form.
- `passwordHash` is an `argon2id` PHC string. It is excluded from every response
  type by construction (dedicated response mappers), never by deleting fields
  ad hoc.
- Status transitions and timestamps (revision 10.2, F7; reactivation refined in
  revision 10.4):
  - `ACTIVE → INACTIVE` only via `DELETE /users/me` (`deactivatedAt = now()`).
  - `INACTIVE → ACTIVE` only via successful credential login
    (`deactivatedAt` cleared; old sessions and tokens stay revoked forever).
    This is the **only** direct `INACTIVE → ACTIVE` path: administrative
    reactivation cannot perform it. An account that must be restored by an
    administrator follows the two-step `INACTIVE → SUSPENDED → ACTIVE` path
    below; the user-initiated deactivation is preserved as a real state before
    the administrative suspension.
  - `ACTIVE → SUSPENDED` or `INACTIVE → SUSPENDED` is the administrative
    suspension of §12.9 (`platform.user.manage`); it sets `suspendedAt = now()`
    and revokes every authentication artifact in the same transaction. Suspending
    an `INACTIVE` account is allowed because `INACTIVE` can be reactivated by
    login; the suspension blocks that path. `deactivatedAt` is retained on the
    row while the account is `SUSPENDED` as the record of the earlier user
    deactivation. `INACTIVE → SUSPENDED` is the first step of the two-step
    administrative restoration path; the reverse is never a direct
    `INACTIVE → ACTIVE` administrative write.
  - `SUSPENDED → ACTIVE` is the administrative reactivation in §12.9 (revision
    10.4). It locks both the acting platform user and the target `users` rows
    `FOR UPDATE` in ascending id order in one statement, revalidates the actor
    under that lock (`status = 'ACTIVE'` and `platform.user.manage`), rechecks
    `status = 'SUSPENDED'` on the locked target, then sets `suspendedAt = NULL`
    **and** `deactivatedAt = NULL` with a conditional update whose `WHERE`
    repeats `status = 'SUSPENDED'` and which requires exactly one affected row
    (`rowCount = 1`). It does not restore any previous session or token, and
    requires the user to log in again. Clearing both timestamps is what prevents
    an `ACTIVE` row from carrying a stale deactivation timestamp. This is the
    second step of the two-step `INACTIVE → SUSPENDED → ACTIVE` path.
  - `ACTIVE` always has `deactivatedAt IS NULL` and `suspendedAt IS NULL`;
    `INACTIVE` always has `deactivatedAt IS NOT NULL` and `suspendedAt IS NULL`;
    `SUSPENDED` always has `suspendedAt IS NOT NULL` (and may retain
    `deactivatedAt`). The initial migration enforces this with
    `users_status_timestamps` (raw SQL, §18.1 step 5), so no application path can
    produce `status = 'ACTIVE'` with a stale deactivation timestamp.
  - The `USER_SUSPENDED` and `USER_REACTIVATED` events record the administrative
    action after commit (§6.17). The earlier user-initiated deactivation is not a
    separate event type in Stage 3; the cleared `deactivatedAt` is not a history
    table. This is an explicit, documented audit limitation, not a claim that the
    deactivation never happened.
- Every writer of `users.status` takes `SELECT ... FOR UPDATE` on every row whose
  state or permission participates in the decision (§4.1 rule 10): deactivation
  and administrative suspension lock the target; administrative reactivation
  locks the actor and the target in ascending id order (revision 10.4). A bare
  `UPDATE users SET status = ...` is forbidden because it takes only `FOR NO KEY
  UPDATE`, which `FOR KEY SHARE` does not block.
- When the user is an active owner of any vendor, the status write also runs the
  ownership guard and counts the **remaining** owners with that user excluded
  (§8, §12.8, §12.9).
- Ownership checks count a user as an active owner only when
  `users.status = ACTIVE` **and** the membership is `ACTIVE` (§8).
- No `failedLoginAttempts` column in Phase 1: brute force is handled by the rate
  limiter plus a per-email counter inside the auth service.

### 6.2 `Session`

One row per successful login. It is the refresh-token family, the revocation
unit, and the authorization anchor for access tokens.

```prisma
model Session {
  id                String                   @id @default(uuid(7)) @db.Uuid
  userId            String                   @map("user_id") @db.Uuid
  expiresAt         DateTime                 @map("expires_at") @db.Timestamptz(3)
  absoluteExpiresAt DateTime                 @map("absolute_expires_at") @db.Timestamptz(3)
  lastActiveAt      DateTime                 @map("last_active_at") @db.Timestamptz(3)
  revokedAt         DateTime?                @map("revoked_at") @db.Timestamptz(3)
  revokedReason     SessionRevocationReason? @map("revoked_reason")
  ipAddress         String?                  @map("ip_address") @db.Inet
  userAgent         String?                  @map("user_agent") @db.VarChar(512)
  createdAt         DateTime                 @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt         DateTime                 @updatedAt @map("updated_at") @db.Timestamptz(3)

  user          User            @relation(fields: [userId], references: [id], onDelete: Cascade)
  tokens        SessionToken[]
  securityEvents SecurityEvent[]

  @@index([userId, revokedAt])
  @@index([expiresAt])
  @@index([absoluteExpiresAt])
  @@map("sessions")
}
```

Design notes:

- No token hashes live on `Session`; the full chain is in `SessionToken` (§6.3).
- TTL model (revision 3, correction 4):
  - `expiresAt` is the **idle deadline**. It is set at login to
    `min(now + AUTH_REFRESH_IDLE_TTL_DAYS, absoluteExpiresAt)` and recomputed on
    every rotation from the rotation time.
  - `absoluteExpiresAt` is fixed at login to
    `now + AUTH_SESSION_ABSOLUTE_TTL_DAYS` and is **never** modified by
    rotation, activity, or any other request.
  - A session is valid only while `now < expiresAt`,
    `now < absoluteExpiresAt`, and `revokedAt IS NULL`. Effective expiration is
    `min(expiresAt, absoluteExpiresAt)`.
  - Defaults: **idle 30 days, absolute 90 days**. An active client can keep
    sliding for up to 90 days; an idle client is logged out after 30 days.
  - Rotation updates only `expiresAt` and `lastActiveAt`; it never extends the
    absolute cap.
- `lastActiveAt` is the first activity timestamp used for LRU eviction and the
  session list. When the session cap is exceeded, eviction orders by ascending
  `lastActiveAt`, then ascending `createdAt`, then ascending session id, so the
  victim is deterministic even when activity timestamps tie (decision 63,
  revision 10.4). Its write policy is defined in §12.3.
- Revocation never deletes the row (audit + reuse detection).
- `ipAddress` is a PostgreSQL `inet` host address (revision 10.2, F5), matching
  `security_events.ip_address` (§6.17). The application validates the resolved
  client IP with `net.isIP()` before insert (and passes `null` if invalid rather
  than failing login), and the migration enforces a host-only address with
  `CHECK (ip_address IS NULL OR masklen(ip_address) = CASE family(ip_address) WHEN 4 THEN 32 ELSE 128 END)`.
- `@@index([absoluteExpiresAt])` exists for the pruning query only
  (`DELETE FROM sessions WHERE absolute_expires_at <= $1`, §18.4.3). The
  idle-deadline index (`expiresAt`) is not usable for that predicate because a
  session can be idle-expired long before its absolute deadline; without the
  second index every prune batch would scan `sessions`. Both indexes match the
  queries that actually run: `expiresAt` for expiry checks, `absoluteExpiresAt`
  for retention. No index is added for a query that does not exist.
- **No `sessions(revoked_at)` retention index (revision 10.2, F8).** Revocation
  is a security state, not a retention trigger: a revoked session is retained
  until its absolute deadline plus the retention window (§18.4.2). The prune
  predicate never filters on `revoked_at`, so an index on it would add write cost
  for no reader. The session guard reads by primary key and the per-user
  revocation paths use `@@index([userId, revokedAt])`.

### 6.3 `SessionToken` (new)

One row per issued refresh token, including the first token of a session.

```prisma
model SessionToken {
  id                String    @id @default(uuid(7)) @db.Uuid
  sessionId         String    @map("session_id") @db.Uuid
  tokenHash         String    @unique @map("token_hash") @db.VarChar(64)
  expiresAt         DateTime  @map("expires_at") @db.Timestamptz(3)
  consumedAt        DateTime? @map("consumed_at") @db.Timestamptz(3)
  revokedAt         DateTime? @map("revoked_at") @db.Timestamptz(3)
  replacedByTokenId String?   @map("replaced_by_token_id") @db.Uuid
  createdAt         DateTime  @default(now()) @map("created_at") @db.Timestamptz(3)

  session         Session       @relation(fields: [sessionId], references: [id], onDelete: Cascade)
  replacedByToken SessionToken? @relation("SessionTokenRotation", fields: [replacedByTokenId, sessionId], references: [id, sessionId], onDelete: NoAction, onUpdate: NoAction)
  replacesToken   SessionToken? @relation("SessionTokenRotation")

  @@unique([id, sessionId])
  @@unique([replacedByTokenId, sessionId])
  @@index([sessionId, createdAt])
  @@index([sessionId, expiresAt])
  @@index([expiresAt])
  @@map("session_tokens")
}
```

Semantics:

- `tokenHash` = SHA-256 hex of the opaque 32-byte refresh token. The raw token is
  never stored.
- `consumedAt` is set exactly when a token is rotated. `revokedAt` is set when
  the session is revoked (logout, password change, deactivation, reuse) or the
  token is invalidated without being used. The two states are **not
  interchangeable** and drive different responses (§12.4).
- `replacedByTokenId` is the forward link of the rotation chain. The composite FK
  `(replaced_by_token_id, session_id) → (id, session_id)` guarantees that a
  replacement token belongs to the **same session**; the composite unique
  constraint guarantees one replacement per token. Walking backwards through
  `replacesToken` means reuse of **any** historical token is detectable.
- `onDelete: NoAction` on the self-relation: tokens are deleted with their
  session (cascade) or by the pruning command, never individually while
  referenced. The chain remains auditable for the session's lifetime.
- `SessionToken` rows are the complete reuse history for the session. A token
  presented after `consumedAt` is a reuse signal even if it is many rotations
  old.
- Growth is bounded by the session absolute lifetime and the pruning command in
  §18.4; there is no per-request row creation.

### 6.4 `AuthToken`

Email-verification and password-reset tokens. These never authenticate requests.

```prisma
model AuthToken {
  id         String        @id @default(uuid(7)) @db.Uuid
  userId     String        @map("user_id") @db.Uuid
  type       AuthTokenType
  tokenHash  String        @unique @map("token_hash") @db.VarChar(64)
  expiresAt  DateTime      @map("expires_at") @db.Timestamptz(3)
  consumedAt DateTime?     @map("consumed_at") @db.Timestamptz(3)
  revokedAt  DateTime?     @map("revoked_at") @db.Timestamptz(3)
  createdAt  DateTime      @default(now()) @map("created_at") @db.Timestamptz(3)

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, type])
  @@index([expiresAt])
  @@map("auth_tokens")
}
```

Rules:

- A token is **valid** only when `consumedAt IS NULL`, `revokedAt IS NULL`, and
  `expiresAt > now()`.
- Issuance is concurrency-safe (revision 3, correction 2; account-state recheck
  added in revision 10.4). One transaction:
  ```text
  BEGIN
    account = SELECT id, status FROM users WHERE id = $userId FOR UPDATE;  -- per-user mutex
    if !account -> ROLLBACK; 404 USER_NOT_FOUND
    if account.status != 'ACTIVE' -> ROLLBACK; <the flow's documented generic error>
    UPDATE auth_tokens SET revoked_at = now()
      WHERE user_id = $userId AND type = $type
        AND consumed_at IS NULL AND revoked_at IS NULL;   -- includes expired rows
    INSERT INTO auth_tokens (user_id, type, token_hash, expires_at)
      VALUES ($userId, $type, $tokenHash, $expiresAt);
  COMMIT
  ```
  The user-row lock serializes concurrent issuance for the same user and makes
  `users.status` authoritative at the moment of issue: the locked row, not the
  earlier lookup, decides eligibility. The status recheck uses the flow's
  documented error mapping — forgot-password issues no token for a `SUSPENDED`
  account and still returns the uniform `202`, while authenticated verification
  resend rejects a non-`ACTIVE` account without revealing which status it has.
  The second request waits, then revokes the token the first one created for
  that type and inserts its own; exactly one token per type is valid when both
  commit. Different users never block each other; verification and reset
  issuance for the same user serialize briefly on the same user row, which is
  acceptable and keeps the lock order simple.
- Expired-but-unconsumed tokens are revoked by the same statement, so they do
  not linger as "active" rows. Consumed tokens are left untouched for audit.
- No partial unique index is used for this invariant: PostgreSQL index
  predicates must be immutable, so `expires_at > now()` cannot be part of the
  predicate, and an expired-but-unrevoked row would block a legitimate reissue.
  The row lock plus the invalidation update provides the guarantee.
- Lookup is by hash (unique index); the raw token exists only in the email link.
- Issuance and every invalidation/consumption path follow §4.1: lock the owning
  `users` row first, then `auth_tokens`; `sessions`/`session_tokens` come after
  `auth_tokens` when the flow also revokes sessions. No auth-token flow may lock
  an `auth_tokens` row and then wait for a `users` row.
- Consumption locates the row by hash **without a lock**, locks the owning user
  row `FOR UPDATE`, re-reads `users.status` from that locked row and applies the
  flow's documented eligibility rule (revision 10.4), then re-reads/claims the
  token with one conditional update
  (`consumed_at IS NULL AND revoked_at IS NULL AND expires_at > now()`). The
  claim requires exactly one affected row (`rowCount = 1`); the conditional
  update is the single-use guarantee, and a plain read is never sufficient. A
  non-`ACTIVE` account, or zero affected rows, means
  invalid/expired/consumed/superseded/revoked → the flow's generic error (reset
  and verification both return `400 INVALID_TOKEN`; reset never reveals which
  condition failed or which status the account has).
- Issuance supersession, password change, password reset, deactivation, and
  login reactivation all use the same user-first order (§4.1, §12.6–§12.8). The
  user row is the account-level
  mutex: once held, all `auth_tokens`/`sessions` work for that account is
  serialized, so the inner order between them can never cycle.
- Password reset additionally revokes every session and rejects tokens issued
  before `passwordChangedAt`; verification only marks the email verified.
- Auth-token flows never take a vendor or membership lock, so they cannot
  deadlock with ownership or invitation flows.
- The issuance transaction commits **before** the email is sent; no row lock is
  held while the provider is called (§4.1, §16).
- **Login reactivation revokes live auth tokens (revision 10.4).** The only
  direct `INACTIVE → ACTIVE` transition is successful credential login (§6.1,
  §12.8). In that same transaction the `users FOR UPDATE` lock is followed by
  `UPDATE auth_tokens SET revoked_at = now() WHERE user_id = $userId AND
  consumed_at IS NULL AND revoked_at IS NULL;` before session creation, so no
  reset or verification token survives the deactivation to become usable again
  after reactivation. The lock order is
  `users → auth_tokens → sessions → session_tokens` (§4.1); ordinary login of an
  already-`ACTIVE` account creates no revocation work and keeps
  `users → sessions → session_tokens`. This is defence in depth in addition to
  the revocation already performed at deactivation, not a new grant path.

### 6.5 `Vendor`

```prisma
model Vendor {
  id          String       @id @default(uuid(7)) @db.Uuid
  name        String       @db.VarChar(160)
  slug        String       @unique @db.VarChar(80)
  legalName   String?      @map("legal_name") @db.VarChar(200)
  email       String?      @db.VarChar(320)
  phone       String?      @db.VarChar(32)
  description String?      @db.VarChar(4000)
  logoUrl     String?      @map("logo_url") @db.VarChar(2048)
  status      VendorStatus @default(PENDING)
  verifiedAt  DateTime?    @map("verified_at") @db.Timestamptz(3)
  suspendedAt DateTime?    @map("suspended_at") @db.Timestamptz(3)
  createdAt   DateTime     @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt   DateTime     @updatedAt @map("updated_at") @db.Timestamptz(3)

  members         VendorMember[]
  roles           VendorRole[]
  contractors     ContractorProfile[]
  invitations     VendorInvitation[]
  securityEvents  SecurityEvent[]

  @@index([status])
  @@map("vendors")
}
```

Rules:

- `slug` is unique, lowercase kebab-case, immutable after creation (decision
  #11; platform staff may change it later, out of scope).
- `email` is optional, non-unique contact data stored in deterministic ASCII
  canonical form (§4.2). It is `varchar(320) COLLATE "C"` in migration DDL and
  guarded by `vendors_email_canonical` (using `translate()`) and
  `vendors_email_ascii`. It is never used to resolve a user, a login, or an
  invitation; those use `users.email` only.
- Vendor rows are never hard-deleted in Stage 3; lifecycle is `status`.
- No `ownerUserId` column: ownership lives in the owner role plus active
  memberships (§8), so there is a single source of truth.
- `PENDING` vendors can onboard but cannot publish or transact (§13).

### 6.6 `VendorMember`

```prisma
model VendorMember {
  id              String             @id @default(uuid(7)) @db.Uuid
  vendorId        String             @map("vendor_id") @db.Uuid
  userId          String             @map("user_id") @db.Uuid
  status          VendorMemberStatus @default(INVITED)
  jobTitle        String?            @map("job_title") @db.VarChar(120)
  invitedByUserId String?            @map("invited_by_user_id") @db.Uuid
  joinedAt        DateTime?          @map("joined_at") @db.Timestamptz(3)
  suspendedAt     DateTime?          @map("suspended_at") @db.Timestamptz(3)
  removedAt       DateTime?          @map("removed_at") @db.Timestamptz(3)
  createdAt       DateTime           @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt       DateTime           @updatedAt @map("updated_at") @db.Timestamptz(3)

  vendor    Vendor @relation(fields: [vendorId], references: [id], onDelete: Cascade)
  user      User   @relation(fields: [userId], references: [id], onDelete: Restrict)
  invitedBy User?  @relation("VendorMemberInviter", fields: [invitedByUserId], references: [id], onDelete: SetNull)

  roles             VendorMemberRole[]
  contractorProfile ContractorProfile?
  invitations       VendorInvitation[]

  @@unique([vendorId, userId])
  @@unique([id, vendorId]) // composite-FK target, never used as a business key
  @@index([userId, status])
  @@index([vendorId, status])
  @@map("vendor_members")
}
```

Rules:

- `@@unique([vendorId, userId])` = one membership row per user per vendor.
  Re-inviting a `REMOVED` user reactivates the same row (§10).
- `@@unique([id, vendorId])` lets child tables carry `vendorId` and reference
  `(id, vendorId)`, making cross-vendor rows structurally impossible (§7).
- `INVITED` memberships grant no access. Every authorization lookup requires
  `status = ACTIVE`.
- Membership never grants platform privileges.

**State transitions (single table; every write includes the exact allowed
source-state set in its predicate and requires exactly one affected row except
the documented cancellation idempotency case):**

| From | To | Trigger | Predicate checked in the `UPDATE` |
| --- | --- | --- | --- |
| — | `INVITED` | Invitation creation / first creation (§9) | insert; a `REMOVED` or `ACTIVE` row is not inserted over |
| `INVITED` | `ACTIVE` | Invitation acceptance (§9) | `status = 'INVITED'` + unconsumed invitation |
| `INVITED` | `REMOVED` | Invitation cancellation (§9; §10 lifecycle table; revision 10.4) | `status = 'INVITED'`; invitation revoked, `removedAt = now()`, role assignments deleted, all in the same transaction |
| `ACTIVE` | `SUSPENDED` | Member suspension (§10) | `status = 'ACTIVE'` |
| `SUSPENDED` | `ACTIVE` | Member reactivation (§10, H3) | `status = 'SUSPENDED'` only |
| `ACTIVE`, `SUSPENDED` | `REMOVED` | Member removal (§10) | `status IN ('ACTIVE','SUSPENDED')` |
| `REMOVED`, `INVITED` | `INVITED` | **Creation flow only** (§9) — never resend | `status IN ('REMOVED','INVITED')`; roles cleared, `removedAt`/`suspendedAt`/`joinedAt` cleared, new invitation inserted in the same transaction |

No other transition exists. In particular `REMOVED → ACTIVE` directly, and
`INVITED → SUSPENDED`, are not implemented; a reactivation of a `REMOVED` row
returns `409 MEMBERSHIP_STATE_INVALID` (H3) and the creation flow is the only way
back. `INVITED → REMOVED` is the cancellation path already listed in the §10
lifecycle table; it is added here so §6.6 and §10 expose the same state set.
Every lifecycle write is a conditional update whose `WHERE` clause names the
exact allowed source-state set, and the service checks `rowCount = 1` on the
result. Zero affected rows means "state changed under me" and returns the
documented conflict, never a forced unconditional `UPDATE`. The sole exception
is invitation cancellation after the membership is already `REMOVED`, which is
an idempotent `200 { cancelled: true }` contract (§9, decision 36).

### 6.7 `VendorInvitation` (new)

```prisma
model VendorInvitation {
  id              String    @id @default(uuid(7)) @db.Uuid
  vendorId        String    @map("vendor_id") @db.Uuid
  vendorMemberId  String    @map("vendor_member_id") @db.Uuid
  invitedByUserId String?   @map("invited_by_user_id") @db.Uuid
  inviteeEmail    String    @map("invitee_email") @db.VarChar(320)
  tokenHash       String    @unique @map("token_hash") @db.VarChar(64)
  expiresAt       DateTime  @map("expires_at") @db.Timestamptz(3)
  consumedAt      DateTime? @map("consumed_at") @db.Timestamptz(3)
  revokedAt       DateTime? @map("revoked_at") @db.Timestamptz(3)
  createdAt       DateTime  @default(now()) @map("created_at") @db.Timestamptz(3)

  vendor       Vendor       @relation(fields: [vendorId], references: [id], onDelete: Cascade)
  vendorMember VendorMember @relation(fields: [vendorMemberId, vendorId], references: [id, vendorId], onDelete: Cascade)
  invitedBy    User?        @relation("VendorInvitationInviter", fields: [invitedByUserId], references: [id], onDelete: SetNull)

  @@index([vendorId])
  @@index([vendorMemberId])
  @@index([expiresAt])
  @@map("vendor_invitations")
}
```

Rules:

- The token is 32 random bytes (base64url); only the SHA-256 hash is stored.
- `expiresAt` defaults to 7 days. Single use is enforced by a conditional
  update on `consumedAt`.
- `inviteeEmail` is a deterministic ASCII canonical snapshot for audit (§4.2).
  The column is `varchar(320) COLLATE "C"` in migration DDL and is guarded by
  `vendor_invitations_email_canonical` (using `translate()`) and
  `vendor_invitations_email_ascii`; authorization uses `vendorMemberId`,
  which is bound to a real `User` row. Because both sides are normalized before
  persistence, the snapshot always equals the canonical `users.email` of the
  invited account at invitation time, which is what makes it usable as evidence
  and useless as an authorization input.
- The composite FK `(vendor_member_id, vendor_id) → vendor_members(id, vendor_id)`
  makes a cross-vendor invitation impossible.
- At most one live invitation per membership, enforced in SQL:
  `CREATE UNIQUE INDEX vendor_invitations_one_active_per_member ON vendor_invitations (vendor_member_id) WHERE consumed_at IS NULL AND revoked_at IS NULL;`
  Because index predicates must be immutable, the predicate cannot include
  `expires_at > now()`. Expired-but-unconsumed invitations are therefore revoked
  explicitly by the creation/resend flow, which locks the parent `vendors` row
  when the membership may not exist, then the membership row, and revokes every
  unconsumed invitation before inserting the new one (§4.1, §9).
- Pending and consumed invitation rows are never deleted; resending revokes the
  old row and creates a new one, preserving the trail. Expired or revoked
  unconsumed rows may be pruned after the retention window (§18.4).
- **Prune index (revision 10.2, F8).** The retention query is
  `consumed_at IS NULL AND (revoked_at < $cutoff OR expires_at < $cutoff)`.
  `@@index([expiresAt])` already serves the expiry branch. The revoked branch
  has no usable leading column in any existing index, so the initial migration
  adds a raw partial index:
  `CREATE INDEX vendor_invitations_prune_revoked_idx ON vendor_invitations (revoked_at) WHERE consumed_at IS NULL AND revoked_at IS NOT NULL;`.
  It is partial because a consumed invitation is history and is never pruned; the
  predicate is immutable, as PostgreSQL requires. This is the only new index
  here; no `vendor_invitations(created_at)` index is added because no query uses
  creation time for retention.

### 6.8 `ContractorProfile`

```prisma
model ContractorProfile {
  id                String   @id @default(uuid(7)) @db.Uuid
  vendorMemberId    String   @map("vendor_member_id") @db.Uuid
  vendorId          String   @map("vendor_id") @db.Uuid
  companyName       String?  @map("company_name") @db.VarChar(200)
  taxId             String?  @map("tax_id") @db.VarChar(64)
  licenseNumber     String?  @map("license_number") @db.VarChar(64)
  specialization    String?  @db.VarChar(160)
  yearsOfExperience Int?     @map("years_of_experience")
  bio               String?  @db.VarChar(2000)
  createdAt         DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt         DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  vendorMember VendorMember @relation(fields: [vendorMemberId, vendorId], references: [id, vendorId], onDelete: Cascade)
  vendor       Vendor       @relation(fields: [vendorId], references: [id], onDelete: Cascade)

  // 1:1 with the membership. The vendor column is part of the key because the
  // composite FK requires it; a member can only ever have one vendor, so this
  // is still one profile per member.
  @@unique([vendorMemberId, vendorId])
  @@index([vendorId])
  @@map("contractor_profiles")
}
```

- 1:1 with `VendorMember`: contractor identity is scoped to the vendor
  relationship, not the person. `vendor` is also a direct cascade parent, so
  deleting a vendor deletes its contractor profiles independently of the
  membership FK.
- SQL check: `years_of_experience IS NULL OR years_of_experience BETWEEN 0 AND 80`.
- A profile must not be created or written for an `INVITED` membership. Profile
  writes require an `ACTIVE` membership under the vendor status gate; after
  acceptance the membership is `ACTIVE`, not `INVITED`.

### 6.9 `VendorRole`

```prisma
model VendorRole {
  id          String   @id @default(uuid(7)) @db.Uuid
  vendorId    String   @map("vendor_id") @db.Uuid
  key         String   @db.VarChar(64)
  name        String   @db.VarChar(120)
  description String?  @db.VarChar(500)
  isSystem    Boolean  @default(false) @map("is_system")
  isOwner     Boolean  @default(false) @map("is_owner")
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt   DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  vendor      Vendor               @relation(fields: [vendorId], references: [id], onDelete: Cascade)
  permissions VendorRolePermission[]
  members     VendorMemberRole[]

  @@unique([vendorId, key])
  @@unique([id, vendorId]) // composite-FK target
  @@map("vendor_roles")
}
```

Rules:

- Roles are per vendor, seeded from templates at vendor creation, so tenants can
  customize non-system roles independently.
- `isSystem = true` roles (`OWNER`, `ADMIN`, `MEMBER`) are **immutable**:
  `key`, `name`, `description`, `isOwner`, and **their permission grants**
  cannot be changed by any administrative operation (M4; §11.3). Only a code
  change plus a reviewed data migration may alter a template.
- Grants for a system role are written only by `VendorProvisioningService` at
  vendor creation, from the versioned template in `permission-catalog.ts`. There
  is no admin endpoint that adds or removes a grant on a system role.
- Custom roles (`isSystem = false`) may be created, renamed, and deleted, and
  their grants may be changed, subject to the access-granting lock sequence and
  the OWNER exclusions in §11.3.
- The owner role cannot be created, renamed, or deleted through the role API;
  it is provisioned by `VendorProvisioningService` (§8). Its grants are not used
  by the resolver (OWNER bypasses permission lookup), so granting or revoking a
  row on the owner role must not be exposed at all.
- At most one owner role per vendor, enforced in SQL:
  `CREATE UNIQUE INDEX vendor_roles_one_owner_per_vendor ON vendor_roles (vendor_id) WHERE is_owner;`

### 6.10 `VendorPermission` (global catalog)

```prisma
model VendorPermission {
  id          String   @id @default(uuid(7)) @db.Uuid
  key         String   @unique @db.VarChar(100)
  description String?  @db.VarChar(500)
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz(3)

  roles VendorRolePermission[]

  @@map("vendor_permissions")
}
```

- Catalog rows are global; assignment is per vendor through
  `VendorRolePermission`.
- `key` must start with `vendor.`:
  `CHECK (key LIKE 'vendor.%')`.
- Seeded from a typed constant shared by seed and guards.

### 6.11 `VendorRolePermission`

```prisma
model VendorRolePermission {
  vendorId     String @map("vendor_id") @db.Uuid
  vendorRoleId String @map("vendor_role_id") @db.Uuid
  permissionId String @map("permission_id") @db.Uuid

  vendorRole VendorRole       @relation(fields: [vendorRoleId, vendorId], references: [id, vendorId], onDelete: Cascade)
  permission VendorPermission @relation(fields: [permissionId], references: [id], onDelete: Restrict)

  @@id([vendorRoleId, permissionId])
  @@index([vendorId])
  @@index([permissionId])
  @@map("vendor_role_permissions")
}
```

- The composite FK means a grant can only exist for a role in the same vendor
  as the `vendor_id` stored on the row.
- `onDelete: Restrict` for permissions prevents silently dropping grants.

### 6.12 `VendorMemberRole`

```prisma
model VendorMemberRole {
  vendorId         String   @map("vendor_id") @db.Uuid
  vendorMemberId   String   @map("vendor_member_id") @db.Uuid
  vendorRoleId     String   @map("vendor_role_id") @db.Uuid
  assignedAt       DateTime @default(now()) @map("assigned_at") @db.Timestamptz(3)
  assignedByUserId String?  @map("assigned_by_user_id") @db.Uuid

  vendorMember VendorMember @relation(fields: [vendorMemberId, vendorId], references: [id, vendorId], onDelete: Cascade)
  vendorRole   VendorRole   @relation(fields: [vendorRoleId, vendorId], references: [id, vendorId], onDelete: Cascade)
  assignedBy   User?        @relation("VendorMemberRoleAssigner", fields: [assignedByUserId], references: [id], onDelete: SetNull)

  @@id([vendorMemberId, vendorRoleId])
  @@index([vendorId])
  @@index([vendorRoleId])
  @@map("vendor_member_roles")
}
```

This is the tenant-isolation keystone:

- Both composite FKs include `vendor_id`, so assigning vendor A's role to a
  member of vendor B is rejected by PostgreSQL, not only by application code.
- The primary key prevents duplicate grants.
- The `OWNER` row is created/removed only by the ownership workflow; the role
  endpoints reject it before touching this table (§8).

### 6.13 `PlatformRole`

```prisma
model PlatformRole {
  id          String   @id @default(uuid(7)) @db.Uuid
  key         String   @unique @db.VarChar(64)
  name        String   @db.VarChar(120)
  description String?  @db.VarChar(500)
  isSystem    Boolean  @default(true) @map("is_system")
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt   DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  permissions PlatformRolePermission[]
  users       UserPlatformRole[]

  @@map("platform_roles")
}
```

### 6.14 `PlatformPermission`

```prisma
model PlatformPermission {
  id          String   @id @default(uuid(7)) @db.Uuid
  key         String   @unique @db.VarChar(100)
  description String?  @db.VarChar(500)
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz(3)

  roles PlatformRolePermission[]

  @@map("platform_permissions")
}
```

`key` must start with `platform.`:
`CHECK (key LIKE 'platform.%')`.

### 6.15 `PlatformRolePermission`

```prisma
model PlatformRolePermission {
  platformRoleId       String @map("platform_role_id") @db.Uuid
  platformPermissionId String @map("platform_permission_id") @db.Uuid

  platformRole       PlatformRole       @relation(fields: [platformRoleId], references: [id], onDelete: Cascade)
  platformPermission PlatformPermission @relation(fields: [platformPermissionId], references: [id], onDelete: Restrict)

  @@id([platformRoleId, platformPermissionId])
  @@index([platformPermissionId])
  @@map("platform_role_permissions")
}
```

### 6.16 `UserPlatformRole`

```prisma
model UserPlatformRole {
  userId           String   @map("user_id") @db.Uuid
  platformRoleId   String   @map("platform_role_id") @db.Uuid
  assignedAt       DateTime @default(now()) @map("assigned_at") @db.Timestamptz(3)
  assignedByUserId String?  @map("assigned_by_user_id") @db.Uuid

  user         User         @relation(fields: [userId], references: [id], onDelete: Cascade)
  platformRole PlatformRole @relation(fields: [platformRoleId], references: [id], onDelete: Cascade)
  assignedBy   User?        @relation("UserPlatformRoleAssigner", fields: [assignedByUserId], references: [id], onDelete: SetNull)

  @@id([userId, platformRoleId])
  @@index([platformRoleId])
  @@map("user_platform_roles")
}
```

Platform roles have no `vendor_id` anywhere. There is no join path from a vendor
role to a platform permission.

### 6.17 `SecurityEvent` (new)

Minimal, append-only security record. This is **not** the future audit log.

```prisma
model SecurityEvent {
  id            String            @id @default(uuid(7)) @db.Uuid
  type          SecurityEventType
  actorUserId   String?           @map("actor_user_id") @db.Uuid
  subjectUserId String?           @map("subject_user_id") @db.Uuid
  sessionId     String?           @map("session_id") @db.Uuid
  vendorId      String?           @map("vendor_id") @db.Uuid
  ipAddress     String?           @map("ip_address") @db.Inet
  userAgent     String?           @map("user_agent") @db.VarChar(512)
  metadata      Json?
  createdAt     DateTime          @default(now()) @map("created_at") @db.Timestamptz(3)

  actor   User?    @relation("SecurityEventActor", fields: [actorUserId], references: [id], onDelete: SetNull)
  subject User?    @relation("SecurityEventSubject", fields: [subjectUserId], references: [id], onDelete: SetNull)
  session Session? @relation(fields: [sessionId], references: [id], onDelete: SetNull)
  vendor  Vendor?  @relation(fields: [vendorId], references: [id], onDelete: SetNull)

  @@index([createdAt])
  @@index([type, createdAt])
  @@index([actorUserId, createdAt])
  @@index([subjectUserId, createdAt])
  @@index([vendorId, createdAt])
  @@map("security_events")
}
```

- `ipAddress` is a PostgreSQL `inet` host address (revision 10.2, F5). The
  application validates with `net.isIP()` before insert and never stores a
  network/prefix; the migration adds
  `CHECK (ip_address IS NULL OR masklen(ip_address) = CASE family(ip_address) WHEN 4 THEN 32 ELSE 128 END)`
  so a `/24` or other network value cannot be written. `inet` canonicalizes the
  text form on output and gives correct containment operators for investigation
  queries (`ip_address << inet '10.0.0.0/8'`); no index is added for address
  lookup in Stage 3 because there is no query API and retention is by
  `created_at`.
- `@@index([createdAt])` exists for the retention predicate
  `created_at < $cutoff` (§18.4.5). The four existing composite indexes all lead
  with a filter column (`type`, actor, subject, vendor), so none can serve a
  table-wide age scan; the dedicated index is the one the prune query actually
  needs (F8).

- Written for `REFRESH_TOKEN_REUSE`, `OWNERSHIP_TRANSFERRED`,
  `OWNERSHIP_GRANTED`, `OWNERSHIP_REVOKED`, `USER_SUSPENDED`,
  `USER_REACTIVATED`, `VENDOR_ROLE_CHANGED`, and
  `VENDOR_ROLE_PERMISSIONS_CHANGED`.
- `metadata` holds non-secret, allow-listed context only and never tokens, token
  hashes, action links, email addresses, names, or free text. The allow-list per
  type is fixed:
  - `REFRESH_TOKEN_REUSE`: `{ "revokedSessionCount": n, "consumedAgeMs": n }`;
  - ownership types: `{ "targetMemberId": uuid, "roleId": uuid }`;
  - `USER_SUSPENDED` / `USER_REACTIVATED`: `{ "reasonCode": "..." }` from a
    closed enumeration (`ADMIN_ACTION`, `POLICY_VIOLATION`, `SUPPORT_REQUEST`);
  - `VENDOR_ROLE_CHANGED`: `{ "roleId": uuid, "change": "created|updated|deleted" }`;
  - `VENDOR_ROLE_PERMISSIONS_CHANGED`: `{ "roleId": uuid, "addedKeys": string[],
    "removedKeys": string[] }` (permission keys are public catalog identifiers,
    never secrets).
  Any field outside the allow-list is rejected by the recorder in development and
  dropped with a warning in production, so a future caller cannot turn the table
  into an ad-hoc audit log with PII in it (L4).
- **Write order (revision 3, correction 3):** the security-critical state change
  (session/token revocation, ownership change) commits first in its own
  transaction. Only after that commit succeeds does
  `SecurityEventRecorder.record()` insert the event in a **separate**
  transaction. If the insert fails, the revocation or ownership change is never
  undone; a structured fallback log (`security.event_persist_failed`) is emitted
  with the same non-secret fields. The HTTP response is never changed because of
  an event-write failure.
- The recorder pre-locks every referenced `users` row with `FOR KEY SHARE` in
  ascending id order before inserting, because the event's FK checks would
  otherwise take level-1 locks after the insert begins. Reuse events reference
  users and sessions; ownership events reference users and vendors. No event
  references both a session and a vendor, so the post-commit insert follows
  §4.1 and cannot acquire a level in reverse.
- The recorder never throws and never participates in the business transaction.
  This is the only atomicity model possible with ordinary PostgreSQL
  transactions: either the event joins the business transaction (and can roll
  it back) or it runs after it (and can be lost).
- No raw refresh, invitation, reset, or verification token is written to the
  event table or to logs.
- Append-only during its retention window. `scripts/prune-auth-data.mjs`
  deletes events whose `created_at` is older than
  `SECURITY_EVENT_RETENTION_DAYS` (default 365) in bounded batches, and nothing
  else ever deletes them. The retention policy, PII rules, and operational
  ownership are defined in §18.4.5. No query API is exposed in Stage 3.
- `ipAddress` and `userAgent` are the only free-form personal data stored on the
  row. `actorUserId`, `subjectUserId`, `sessionId`, `vendorId`, and `vendorMemberId`,
  together with allow-listed metadata identifiers such as `targetMemberId` and
  `roleId`, are linkable identifiers and are treated as personal data for
  retention/privacy classification because they can be joined to a person. All
  are retained for the investigation window and then deleted with the row; the
  user agent is truncated to 512 characters before insert. No email addresses,
  names, tokens, token hashes, action links, or free text are copied into
  `SecurityEvent`.

### 6.18 `rate_limit_counters` (infrastructure table; externally managed, F3)

Shared fixed-window counters for the limits that the platform edge cannot key on
(an authenticated actor id, a target email). It is created by raw SQL in the
initial migration and accessed only through raw parameterized statements. Its
lifecycle is deliberately **outside Prisma Migrate**: revision 10.2 specified it
as a Prisma 7 **externally managed table**, so later migrations cannot propose to
drop or alter it, while the proposed schema declaration describes its columns
for validation and (optionally) read-only tooling (§18.1, §18.7).

**Prisma representation (proposed implementation requirement).** The
`RateLimitCounter` model below is the declaration implementation must add to
`schema.prisma`; it is not a current model. The current `prisma.config.ts`
declares **no** `experimental.externalTables` and **no** `tables.external` entry.
The following must be added and verified during implementation; it is not a
statement of current configuration:

```prisma
/// Externally managed; created by raw SQL in the initial migration.
/// The raw DDL also enforces counter >= 0 as a database-only CHECK.
model RateLimitCounter {
  bucketKey       String   @id @map("bucket_key") @db.Text
  windowStartedAt DateTime @map("window_started_at") @db.Timestamptz(3)
  windowExpiresAt DateTime @map("window_expires_at") @db.Timestamptz(3)
  counter         Int      @default(0)

  @@index([windowExpiresAt], map: "rate_limit_counters_expires_at")
  @@map("rate_limit_counters")
}
```

```ts
// prisma.config.ts (excerpt)
export default defineConfig({
  // ...
  experimental: { externalTables: true },
  tables: { external: ["public.rate_limit_counters"] },
});
```

- **Why not `@@ignore`.** `@@ignore` hides a model from the generated Prisma
  Client; it does not tell Prisma Migrate that the table is externally owned.
  The shadow-database diff would still compare the migration history (which
  contains the table) with the schema and propose `DROP TABLE
  rate_limit_counters`. External tables are the supported mechanism that makes
  Migrate skip the table; `@@ignore` is therefore not used for this purpose.
  (It may still be used on individual fields for unrelated reasons.)
- **Why not a normal managed model.** A fully managed model also prevents the
  drop, but it would let a future migration alter the table's DDL and would
  invite accidental ORM access. The external-table declaration keeps the DDL
  owned by the reviewed raw-SQL migration.
- **Preview dependency.** External tables are a Prisma 7 preview feature. The
  implementation must enable `experimental.externalTables` and verify, in the
  implementation spike, that `prisma migrate dev --create-only` and
  `prisma migrate diff` do not emit DDL for `rate_limit_counters`. The spike must
also confirm the `--from-config-datasource` / `--to-schema` diff flags used in
§18.1 and §18.7 against the pinned Prisma 7 CLI, because earlier CLI versions
used different flag names. If the pinned
  Prisma version does not support the feature, the fallback is a fully mapped
  normal model (which also removes the phantom drop) plus the CI destructive
  guard in §18.7. The architecture does not depend on the preview flag for
  safety; the CI guard and the create-only review are the final controls.
- The only application access path is `RateLimitStore` via raw SQL. The mapped
  model is not used by domain services; a lint/review rule rejects
  `prisma.rateLimitCounter` outside that store.

```sql
CREATE TABLE rate_limit_counters (
  bucket_key        text                   PRIMARY KEY,
  window_started_at timestamptz(3)         NOT NULL,
  window_expires_at timestamptz(3)         NOT NULL,
  counter           integer                NOT NULL DEFAULT 0 CHECK (counter >= 0)
);

CREATE INDEX rate_limit_counters_expires_at
  ON rate_limit_counters (window_expires_at);
```

- **Canonical column contract.** The raw DDL is the canonical definition and
  matches the Prisma declaration in §6.18 exactly: both timestamp columns are
  `timestamptz(3) NOT NULL`; `counter` is `integer NOT NULL DEFAULT 0`; and the
  non-negative invariant is enforced by the database CHECK
  `counter >= 0`. The Prisma `@default(0)` is a client-side default; it does not
  create a database default by itself, so the raw DDL supplies the database
  default explicitly. The CHECK is intentionally database-only: an externally
  managed Prisma declaration does not enforce or verify CHECK constraints. The
  existing raw `INSERT ... ON CONFLICT` always supplies `counter = 1` explicitly,
  but the default keeps any Client-facing fallback declaration and any reviewed
  raw insert consistent with the schema (§18.7). A fallback declaration never
  becomes the DDL owner.
- `bucket_key` is a namespaced, non-reversible string:
  `"{scope}:{windowSeconds}:{hex(HMAC-SHA256(AUTH_RATE_LIMIT_HASH_SECRET, subject))}"`
  where `subject` is an IP, a user id, or a canonical email. Raw emails are never
  stored in the key, and the secret prevents an offline dictionary attack on a
  known email space.
- Atomic increment (one statement, no read-modify-write race):

  ```sql
  INSERT INTO rate_limit_counters AS c
         (bucket_key, window_started_at, window_expires_at, counter)
  VALUES ($key, $1, $1 + $window, 1)
  ON CONFLICT (bucket_key) DO UPDATE
     SET counter = CASE WHEN c.window_expires_at <= $1 THEN 1
                        ELSE c.counter + 1 END,
         window_started_at = CASE WHEN c.window_expires_at <= $1
                                  THEN $1 ELSE c.window_started_at END,
         window_expires_at = CASE WHEN c.window_expires_at <= $1
                                  THEN $1 + $window ELSE c.window_expires_at END
  RETURNING counter, window_expires_at;
  ```

  `$1` is the application-supplied current UTC time bound as a parameter; it
  replaces the previously spelled-out `now()` so the **logical** expiry test is
  exactly `window_expires_at <= $1` (revision 10.4). `$key` and `$window` remain
  separate bound parameters. The **physical** prune uses its own `$1` cutoff
  value (§18.4.4); the two `$1` values are per-statement and need not be equal.

- The row count is bounded by the number of active windows, not by traffic.
  Two distinct expiry predicates are used, both written with a bound parameter
  `$1` and both using `<=` (revision 10.4): **logical** window expiry is
  `window_expires_at <= $1` with `$1 = now()`, and is the test above that
  resets/rotates a window on the atomic increment; **physical** row removal is
  `window_expires_at <= $1` with `$1` = the prune cutoff (currently
  `now() - interval '1 hour'`), and is the predicate used by
  `scripts/prune-auth-data.mjs` in the same batched style as §18.4.3, whose
  counter-specific form is in §18.4.4. No reader or prune predicate embeds a
  bare `now()` comparison with `<`. This is deliberately different from
  `SecurityEvent` retention, whose predicate is `created_at < $1` with
  `$1 = now() - SECURITY_EVENT_RETENTION_DAYS` (§6.17, §18.4.5): events use
  `<`, counters use `<=`.
- The table stores no personal data beyond a salted hash in the key, no token,
  and no account identifier in clear text.
- Table count: **18** application/infrastructure tables, excluding Prisma's
  `_prisma_migrations` metadata table. **17** of them are managed Prisma models;
  the eighteenth is this externally managed table, whose DDL remains raw SQL. The
  Prisma schema contains 18 model declarations (17 managed + `RateLimitCounter`).

---

## 7. Relationships

```mermaid
erDiagram
  users ||--o{ sessions : owns
  users ||--o{ auth_tokens : requests
  users ||--o{ vendor_members : joins
  users ||--o{ user_platform_roles : holds
  users ||--o{ vendor_invitations : sends
  users ||--o{ security_events : actor_or_subject
  sessions ||--o{ session_tokens : issues
  sessions ||--o{ security_events : context
  vendors ||--o{ vendor_members : has
  vendors ||--o{ vendor_roles : defines
  vendors ||--o{ vendor_invitations : receives
  vendors ||--o{ security_events : context
  vendors ||--o{ contractor_profiles : has_direct_profile
  vendor_members ||--o{ vendor_invitations : targets
  vendor_members ||--o| contractor_profiles : has
  vendor_members ||--o{ vendor_member_roles : receives
  vendor_roles ||--o{ vendor_member_roles : grants
  vendor_roles ||--o{ vendor_role_permissions : includes
  vendor_permissions ||--o{ vendor_role_permissions : catalog
  platform_roles ||--o{ platform_role_permissions : includes
  platform_permissions ||--o{ platform_role_permissions : catalog
  platform_roles ||--o{ user_platform_roles : assigned
```

| Relationship | Cardinality | Delete behavior |
| --- | --- | --- |
| User → Session | 1:N | Cascade (sessions are disposable) |
| Session → SessionToken | 1:N | Cascade |
| User → AuthToken | 1:N | Cascade |
| User → VendorMember | 1:N | Restrict (users are deactivated, never deleted) |
| Vendor → VendorMember | 1:N | Cascade |
| VendorMember → VendorInvitation | 1:N | Cascade |
| VendorMember → ContractorProfile | 1:1 | Cascade |
| Vendor → ContractorProfile | 1:N (direct FK on `vendor_id`) | Cascade |
| Vendor → VendorRole | 1:N | Cascade |
| VendorRole ↔ VendorPermission | M:N via `vendor_role_permissions` | Cascade / Restrict |
| VendorMember ↔ VendorRole | M:N via `vendor_member_roles` | Cascade / Cascade |
| PlatformRole ↔ PlatformPermission | M:N via `platform_role_permissions` | Cascade / Restrict |
| User ↔ PlatformRole | M:N via `user_platform_roles` | Cascade / Cascade |
| User/Session/Vendor → SecurityEvent | 1:N, nullable | SetNull (events survive) |
| SessionToken → SessionToken (replacement) | 1:1 optional | NoAction; composite FK keeps both rows in the same session |

Target model count after implementation: **17 managed Prisma models** plus one
required externally managed `RateLimitCounter` declaration. Application/infrastructure
table count: **18**
— the extra table is the `rate_limit_counters` infrastructure table (§6.18),
which has no foreign key into any domain table and whose DDL remains raw SQL.
Prisma's `_prisma_migrations` metadata table is excluded from this count (§18.1).

**Revision 10.4 (documentation-only) adds no relationship.** This pass changes
no entity set, relationship, cardinality, nullable FK, or delete behavior; the
diagram and table above are unchanged from revision 10.3. The
administrative-reactivation locking and revalidation change (§4.1, §6.1), the
`INVITED → REMOVED` membership transition (§6.6), and the vendor read gate
(§6.5, §13) are state, locking, and visibility rules and do not add, remove, or
retype any edge above. `rate_limit_counters` remains a standalone
infrastructure table with no foreign key into any domain table, and the
externally managed `RateLimitCounter` declaration remains outside these
relationships. The target counts above are unchanged: 17 managed models, one
required external declaration, 18 application/infrastructure tables.

---

## 8. Ownership, co-owners, and ownership transfer

### Ownership model

- Every vendor is provisioned transactionally with exactly one owner role
  (`vendor_roles.is_owner = true`, `key = 'OWNER'`) and the creator's
  `VendorMember` holding it.
- Multiple active members may hold the owner role. The invariant is "at least
  one active owner", not "exactly one".
- `VendorRole` guarantees at most one owner **role** per vendor; members can
  share it.

### What "active owner" means

A membership counts as an active owner only when all of the following hold:

1. `vendor_members.status = 'ACTIVE'`.
2. The membership holds the `is_owner` role.
3. `users.status = 'ACTIVE'` (an `INACTIVE` or `SUSPENDED` user does not count,
   even if the membership was never touched).

Point 3 is why the check joins `users`, not just `vendor_members`. Administrative
suspension (§12.9) runs the same ownership check; this is a platform rule, not a
convention.

### OWNER is not a normal role

- `POST/PUT /vendors/:vendorId/members/:memberId/roles` rejects any payload that
  contains the owner role id → `409 OWNER_ROLE_RESERVED`.
- `PATCH /vendors/:vendorId/members/:memberId` and
  `DELETE /vendors/:vendorId/members/:memberId` reject an owner member →
  `409 OWNERSHIP_TRANSFER_REQUIRED`.
- Role CRUD rejects create/update/delete of an `isOwner` role →
  `409 SYSTEM_ROLE_IMMUTABLE`.
- The only ways to grant or remove OWNER are the dedicated ownership endpoints.
  This keeps "vendor.role.manage" from ever being an ownership-escalation path.

### Ownership endpoints

| Endpoint | Actor requirement |
| --- | --- |
| `POST /vendors/:vendorId/ownership/transfer` | Active owner; target is an `ACTIVE` member with an `ACTIVE`, email-verified user; actor and target must be different Users. |
| `POST /vendors/:vendorId/ownership/co-owners` | Active owner; target is an `ACTIVE` member with an `ACTIVE`, email-verified user; actor and target must be different Users. |
| `DELETE /vendors/:vendorId/ownership/co-owners/:memberId` | Active owner; must not remove the last active owner. |

`transfer` grants OWNER to the target and removes OWNER from the actor in one
transaction (default, decision #22). `co-owners` add/remove handles additional
owners without demoting the actor. There is no "leave vendor" endpoint that can
bypass these rules.

### Ownership lock matrix

| Operation | User rows locked | Lock mode | Vendor lock | Target status revalidated |
| --- | --- | --- | --- | --- |
| Ownership transfer | Actor + target | `FOR KEY SHARE`, ascending User IDs, one statement | `FOR UPDATE` | Yes: `ACTIVE` user, verified email, `ACTIVE` membership |
| Co-owner addition | Actor + target | `FOR KEY SHARE`, ascending User IDs, one statement | `FOR UPDATE` | Yes: `ACTIVE` user, verified email, `ACTIVE` membership |
| Co-owner removal | None | — | `FOR UPDATE` | No user lock; the ownership guard reads target status plainly under the vendor lock |

The matrix matches the pseudocode below. Transfer and addition acquire level 1
before level 2. Removal starts at level 2 and never acquires level 1.

**Explicit removal-vs-transfer lock order (revision 10.4).** Transfer and
co-owner addition take `users` (actor + target, `FOR KEY SHARE`, ascending User
ID, one statement) → `vendors FOR UPDATE` → `vendor_members` (ascending member
ID) → `vendor_roles` / `vendor_member_roles`. Co-owner removal takes **no**
level-1 lock at all: `vendors FOR UPDATE` → `vendor_members` → `vendor_roles` /
`vendor_member_roles`. The two orders cannot deadlock against each other. A
transfer holding a `users` row may wait for the vendor row held by a removal,
but the removal never requests a `users` row after the vendor lock, so it never
waits back on the transfer; if the removal obtains the vendor row first, it
commits and the later transfer re-reads the committed owner set under that same
vendor lock. This is why removal may skip level 1 and transfer may not.

### Concurrency-safe invariant

A database constraint cannot express "at least one active member holds the owner
role", so the invariant is enforced in a transaction that serializes all
ownership-affecting writes **per vendor**. Transfer and co-owner addition share
one lock and validation skeleton:

```text
-- discovery only (no lock; never authorizes)
targetRef = SELECT m.id AS member_id, m.user_id, m.vendor_id
              FROM vendor_members m
             WHERE m.id = $targetMemberId;
if !targetRef or targetRef.vendor_id != $vendorId
   -> 404 (foreign-tenant resource, no information leak)
if targetRef.user_id = $actorId
   -> 409 OWNERSHIP_SELF_TARGET             -- before any lock or write

BEGIN
  -- level 1: both User rows in one deterministic statement
  accounts = SELECT id, status, email_verified_at
               FROM users
              WHERE id IN ($actorId, targetRef.user_id)
              ORDER BY id
              FOR KEY SHARE;
  actor  = accounts[$actorId];
  target = accounts[targetRef.user_id];

  if !actor                         -> ROLLBACK; 401 SESSION_REVOKED
  if actor.status = 'INACTIVE'      -> ROLLBACK; 401 SESSION_REVOKED
  if actor.status = 'SUSPENDED'     -> ROLLBACK; 403 ACCOUNT_SUSPENDED
  if !target                        -> ROLLBACK; 404 USER_NOT_FOUND
  if target.status != 'ACTIVE'      -> ROLLBACK; 409 OWNERSHIP_TARGET_NOT_ELIGIBLE
  if target.email_verified_at IS NULL
                                    -> ROLLBACK; 403 EMAIL_NOT_VERIFIED

  -- level 2
  vendor = SELECT ... FROM vendors WHERE id = $vendorId FOR UPDATE;
  if !vendor                        -> ROLLBACK; 404 VENDOR_NOT_FOUND
  if vendor.status = 'INACTIVE'     -> ROLLBACK; 404 VENDOR_NOT_FOUND  -- §13 read gate
  if vendor.status = 'SUSPENDED'    -> ROLLBACK; 403 VENDOR_NOT_ACTIVE  -- §13 write gate

  -- level 3: resolve the actor membership under the vendor lock, then lock
  -- both memberships in ascending member-id order
  actorMemberId = SELECT id FROM vendor_members
                   WHERE vendor_id = $vendorId AND user_id = $actorId;
  if !actorMemberId                 -> ROLLBACK; 403 VENDOR_PERMISSION_DENIED
  members = SELECT ... FROM vendor_members
             WHERE id IN (actorMemberId, targetRef.member_id)
             ORDER BY id
             FOR UPDATE;
  actorMember  = members[actorMemberId];
  targetMember = members[targetRef.member_id];

  if !actorMember
     or actorMember.vendor_id != vendor.id
     or actorMember.user_id != $actorId
     or actorMember.status != 'ACTIVE'
                                    -> ROLLBACK; 403 VENDOR_PERMISSION_DENIED
  if !targetMember
     or targetMember.vendor_id != vendor.id
     or targetMember.user_id != target.id
     or targetMember.status != 'ACTIVE'
                                    -> ROLLBACK; 409 OWNERSHIP_TARGET_NOT_ELIGIBLE
  if targetMember.user_id = $actorId
                                    -> ROLLBACK; 409 OWNERSHIP_SELF_TARGET

  -- level 4: the single owner role row, then its grants
  ownerRole = SELECT id FROM vendor_roles
               WHERE vendor_id = $vendorId AND is_owner
               FOR UPDATE;
  if !ownerRole                     -> ROLLBACK; 409 LAST_VENDOR_OWNER  -- data-integrity guard
  if NOT EXISTS (
       SELECT 1 FROM vendor_member_roles
        WHERE vendor_member_id = actorMember.id
          AND vendor_role_id = ownerRole.id)
                                    -> ROLLBACK; 409 OWNERSHIP_TRANSFER_REQUIRED

  -- apply, all-or-nothing
  -- OWNERSHIP TRANSFER:
  DELETE FROM vendor_member_roles
   WHERE vendor_member_id = actorMember.id
     AND vendor_role_id = ownerRole.id;
  INSERT INTO vendor_member_roles
         (vendor_id, vendor_member_id, vendor_role_id, assigned_by_user_id)
  VALUES ($vendorId, targetMember.id, ownerRole.id, $actorId)
    ON CONFLICT (vendor_member_id, vendor_role_id) DO NOTHING;  -- no duplicate OWNER

  -- CO-OWNER ADDITION: only the INSERT above; the actor keeps OWNER.

  -- invariant check after the change, under the same locks
  activeOwners = SELECT count(*) FROM vendor_members m
                   JOIN vendor_member_roles mr
                     ON mr.vendor_member_id = m.id
                   JOIN users u ON u.id = m.user_id
                  WHERE m.vendor_id = $vendorId
                    AND m.status = 'ACTIVE'
                    AND mr.vendor_role_id = ownerRole.id
                    AND u.status = 'ACTIVE';
  if activeOwners = 0               -> ROLLBACK; 409 LAST_VENDOR_OWNER
COMMIT
```

Discovery is non-authoritative: the locked re-read of the target User row and the
target membership row is what authorizes the grant. The target grant is inserted
with `ON CONFLICT ... DO NOTHING` because `(vendor_member_id, vendor_role_id)` is
the primary key; an existing OWNER row is never duplicated.

### Ownership transfer semantics

- The actor must be an active owner: `ACTIVE` user, `ACTIVE` membership, and an
  existing OWNER grant, all checked after the locks. Otherwise
  `403 VENDOR_PERMISSION_DENIED` or `409 OWNERSHIP_TRANSFER_REQUIRED`.
- The target must be an `ACTIVE` member of the same vendor, with an `ACTIVE`
  user and a verified email, checked on the locked rows. Otherwise
  `409 OWNERSHIP_TARGET_NOT_ELIGIBLE` or `403 EMAIL_NOT_VERIFIED`.
- The transaction deletes the actor's OWNER grant and inserts the target's OWNER
  grant atomically. There is no intermediate committed state in which neither is
  an owner: the delete and insert are in the same transaction, and the invariant
  check runs before commit.
- Transfer can never leave the vendor without an active owner: the target is
  validated as an active, verified member and receives OWNER in the same
  transaction. If the target already holds OWNER, the grant insert is a
  conflict-safe no-op and only the actor's OWNER is removed.
- The §13 vendor gate is applied under the vendor lock: a `SUSPENDED` vendor
  returns `403 VENDOR_NOT_ACTIVE`, while an `INACTIVE` vendor is tenant-invisible
  and returns `404 VENDOR_NOT_FOUND`; neither path changes a row.
- The last-active-owner invariant is preserved as a consequence of the target
  validation and the post-change count. A transfer away from the last owner
  still leaves the target as an active owner.

### Co-owner addition semantics

- Same User locks, same target validation, same vendor gate, same membership
  locks, and the same owner-role check as transfer.
- The transaction only inserts the target's OWNER grant; the actor remains an
  owner. The post-change active-owner count is therefore at least the actor, and
  zero is impossible unless the data was already corrupt.
- Adding a target who already holds OWNER is idempotent at the row level: the
  primary key prevents a duplicate grant and the response reports the unchanged
  owner set.
- The existing one-owner-role-per-vendor constraint is untouched: the OWNER
  **role** is shared; only the grant is added.

### Co-owner removal semantics

Co-owner removal is **access-reducing** but it is also **invariant-preserving**.
It takes no `users` lock; the Vendor lock and ownership guard are sufficient:

```text
BEGIN
  -- no users lock: access-reducing, see the justification below
  vendor = SELECT ... FROM vendors WHERE id = $vendorId FOR UPDATE;   -- level 2
  if !vendor                        -> ROLLBACK; 404 VENDOR_NOT_FOUND
  if vendor.status = 'INACTIVE'     -> ROLLBACK; 404 VENDOR_NOT_FOUND  -- §13 read gate
  if vendor.status = 'SUSPENDED'    -> ROLLBACK; 403 VENDOR_NOT_ACTIVE  -- §13 write gate
  actorMember = SELECT ... FROM vendor_members
                  WHERE vendor_id = $vendorId AND user_id = $actorId;
  if !actorMember or actorMember.status != 'ACTIVE'
                                    -> ROLLBACK; 403 VENDOR_PERMISSION_DENIED

  targetMember = SELECT ... FROM vendor_members
                   WHERE id = $memberId AND vendor_id = $vendorId
                   FOR UPDATE;                                        -- level 3
  if !targetMember
                                    -> ROLLBACK; 404 (foreign-tenant resource)

  ownerRole = SELECT id FROM vendor_roles
               WHERE vendor_id = $vendorId AND is_owner
               FOR UPDATE;                                            -- level 4
  if !ownerRole                     -> ROLLBACK; 409 LAST_VENDOR_OWNER

  -- the actor must be an active owner (self-removal is allowed only if another
  -- active owner remains)
  if NOT EXISTS (
       SELECT 1 FROM vendor_member_roles
        WHERE vendor_member_id = actorMember.id
          AND vendor_role_id = ownerRole.id)
                                    -> ROLLBACK; 409 OWNERSHIP_TRANSFER_REQUIRED
  if NOT EXISTS (
       SELECT 1 FROM vendor_member_roles
        WHERE vendor_member_id = targetMember.id
          AND vendor_role_id = ownerRole.id)
                                    -> ROLLBACK; 409 OWNERSHIP_TARGET_NOT_ELIGIBLE

  DELETE FROM vendor_member_roles
   WHERE vendor_member_id = targetMember.id
     AND vendor_role_id = ownerRole.id;

  -- guard: the vendor must still have at least one active owner
  activeOwners = SELECT count(*) FROM vendor_members m
                   JOIN vendor_member_roles mr
                     ON mr.vendor_member_id = m.id
                   JOIN users u ON u.id = m.user_id
                  WHERE m.vendor_id = $vendorId
                    AND m.status = 'ACTIVE'
                    AND mr.vendor_role_id = ownerRole.id
                    AND u.status = 'ACTIVE';
  if activeOwners = 0               -> ROLLBACK; 409 LAST_VENDOR_OWNER
COMMIT
```

The `vendor_id = $vendorId` predicate is part of the locking statement, not a
post-lock filter: a member id belonging to another vendor is rejected without
acquiring that foreign member row's lock. The vendor row is still locked first,
so the global `vendors → vendor_members → vendor_roles` order and the ownership
guard are unchanged.

**Why no User lock is safe here.** Removal only deletes an OWNER grant; it cannot
grant access or create a new owner. A stale plain read of `users.status` cannot
break the invariant because every path that reduces the owner count runs the
same guard under the same vendor lock:

- If removal commits first, a concurrent deactivation of the actor or target
  acquires the user row, then waits for the vendor lock, and re-runs the guard
  against the reduced owner set. It cannot commit an `INACTIVE` status that
  leaves zero active owners; it returns `409 LAST_VENDOR_OWNER` instead.
- If deactivation commits first, removal acquires the vendor lock, sees the
  committed `INACTIVE` user in the guard, and either finds another active owner
  (removal succeeds) or aborts with `409 LAST_VENDOR_OWNER`.
- The target's own account status does not authorize the removal; it only feeds
  the count. Removing an already-`INACTIVE` target is harmless, and removing the
  last active owner is always rejected.

The last active owner can never be removed: self-removal is allowed only when
another active owner remains, and removal of another owner is allowed only
because the acting owner is itself active. Both cases are re-checked after the
delete by the same guard.

### Deactivation and suspension: the remaining-owner guard (H2)

The revision 9 deactivation flow ran the ownership guard **before** writing
`users.status`, so the guard counted the user being deactivated as an active
owner. With that ordering the "last owner" condition could never fire: a sole
owner always saw at least one active owner (themselves) and the deactivation
committed, leaving the vendor with zero active owners. The guard must evaluate
the **resulting** state, not the current one.

**Rule.** When a user's `users.status` is about to leave `ACTIVE` (deactivation
or administrative suspension):

1. The departing user never counts as a remaining owner, even though the status
   write has not happened yet.
2. The guarded set is every vendor where the user **currently** holds an
   `ACTIVE` membership, not only vendors with an OWNER grant. A plain `ACTIVE`
   member with no OWNER grant stays in the set but passes with
   `departing_is_owner = 0` (§1 decision 65).
3. Every affected vendor must retain at least one *other* active owner:
   `vendor_members.status = 'ACTIVE'` **and** the `is_owner` role **and**
   `users.status = 'ACTIVE'` **and** `vendor_members.user_id <> $userId`.
4. The check and the status write are one transaction. If any vendor fails, the
   whole transaction rolls back: no status change, no `deactivatedAt` /
   `suspendedAt`, no token or session revocation.

**Lock order (revision 10.2, F2)** is `users → vendors ascending →
platform_roles (last-administrator guard) → auth_tokens → sessions →
session_tokens`; the `platform_roles` level is added after `vendors` and before
any inner-level write. The guard reads `vendor_members`, `vendor_member_roles`,
`vendor_roles`, and `users` without locking them, exactly as in §8: the vendor
row is the serialization point for every owner-count-reducing path, and a
`users` lock cannot be taken after the vendor lock without reversing level 1 and
2.

**Why the affected vendor set cannot grow after the user lock.** Ownership
transfer and co-owner addition lock the **target** user row `FOR KEY SHARE`
(§8), which conflicts with the `FOR UPDATE` this flow already holds on the
departing user. Once the user row is locked, no concurrent operation can grant
that user a new OWNER membership. The set can only shrink (co-owner removal), and
that shrink is serialized by the same vendor lock, so either the removal commits
first (and this guard sees the smaller set) or this guard commits first (and the
removal then re-evaluates with the departing user excluded).

**Explicit multi-vendor guarded set (revision 10.4).** For deactivation and
administrative suspension the guarded set is exactly the vendors returned by the
unlocked discovery query: the distinct `vendor_id`s where the departing user has
a `vendor_members.status = 'ACTIVE'` row, ordered by `id`. All of those rows are
locked `FOR UPDATE` in that ascending order in one statement before any decision
is made. Every vendor in the set is checked with the remaining-owner query; a
vendor where the user is only a plain `ACTIVE` member with no OWNER grant is
still in the set but yields `departing_is_owner = 0` and passes. Vendors outside
the set are neither guarded nor modified. If **any** vendor in the set would be
left with `departing_is_owner = 1 AND remaining_owners = 0`, the whole
transaction rolls back with `409 LAST_VENDOR_OWNER` and the full list of
offending ids; no vendor is skipped and no subset is committed. The set cannot
gain a vendor after the user row is locked (transfer and co-owner addition take
`FOR KEY SHARE` on the target), and its only possible shrink — co-owner removal —
is serialized by the same vendor lock.

**SQL: authoritative guard, per locked vendor**

```sql
-- Run after: SELECT ... FROM users WHERE id = $userId FOR UPDATE
--            and after locking the candidate vendor rows in ascending id order.
WITH owners AS (
  SELECT m.user_id
    FROM vendor_members m
    JOIN vendor_member_roles mr
      ON mr.vendor_member_id = m.id
     AND mr.vendor_id       = m.vendor_id
    JOIN vendor_roles r
      ON r.id          = mr.vendor_role_id
     AND r.vendor_id    = m.vendor_id
    JOIN users u
      ON u.id = m.user_id
   WHERE m.vendor_id = $vendorId
     AND m.status    = 'ACTIVE'
     AND r.is_owner
     AND u.status    = 'ACTIVE'
)
SELECT count(*) FILTER (WHERE user_id <> $userId) AS remaining_owners,
       count(*) FILTER (WHERE user_id  = $userId) AS departing_is_owner
  FROM owners;
```

Required outcome for every locked vendor:
`departing_is_owner = 0` **or** `remaining_owners >= 1`. Anything else aborts the
transaction with `409 LAST_VENDOR_OWNER` and the offending vendor ids in top-level
`meta.vendorIds` (§14).

**Transaction pseudocode (deactivation; suspension is identical from step 3)**

```text
BEGIN
  -- level 1
  user = SELECT id, status, password_hash FROM users
          WHERE id = $userId FOR UPDATE;
  if !user                          -> ROLLBACK; 404 USER_NOT_FOUND
  if user.status = 'SUSPENDED'      -> ROLLBACK; 403 ACCOUNT_SUSPENDED
  if user.status = 'INACTIVE'       -> ROLLBACK; 401 SESSION_REVOKED
  if !verify(currentPassword, user.password_hash)
                                    -> ROLLBACK; 401 INVALID_CREDENTIALS

  -- discovery only (no lock, never authorizes): candidate vendors are the
  -- vendors where this user holds an ACTIVE membership
  vendorIds = SELECT DISTINCT vendor_id FROM vendor_members
               WHERE user_id = $userId AND status = 'ACTIVE'
               ORDER BY vendor_id;

  -- level 2: ordered, deterministic lock of the whole candidate set
  SELECT id, status FROM vendors
   WHERE id = ANY($vendorIds) ORDER BY id FOR UPDATE;

  offending = []
  for each vendor in vendorIds (ascending):
      owners = <the SQL above, run against the locked vendor row>
      if owners.departing_is_owner = 1 and owners.remaining_owners = 0:
          offending.append(vendor.id)
  if offending is not empty         -> ROLLBACK; 409 LAST_VENDOR_OWNER
                                       meta.vendorIds = offending

  -- level 2b (F2): last active platform administrator guard.
  adminRoleIds = SELECT id FROM platform_roles WHERE id IN (
                   SELECT prp.platform_role_id
                     FROM platform_role_permissions prp
                     JOIN platform_permissions pp
                       ON pp.id = prp.platform_permission_id
                    WHERE pp.key = 'platform.role.manage')
                 ORDER BY id FOR UPDATE;
  if the departing user holds any adminRoleId
     and count of ACTIVE holders of any adminRoleId, excluding $userId, = 0
          -> ROLLBACK; 409 LAST_PLATFORM_ADMIN
  -- the count is read after the locks, so a concurrent removal is either
  -- committed and visible here, or waits behind these rows (§4.1 rule 12)

  -- level 1 write, conditional on the source state (defence in depth)
  claimed = UPDATE users
               SET status = 'INACTIVE', deactivated_at = now()
             WHERE id = $userId AND status = 'ACTIVE'
             RETURNING id;
  if claimed.rowCount != 1          -> ROLLBACK; 409 USER_STATE_INVALID (re-read,
                                       re-classify; never force the update)

  -- level 5: outstanding auth tokens (reset + verification)
  UPDATE auth_tokens SET revoked_at = now()
   WHERE user_id = $userId
     AND consumed_at IS NULL AND revoked_at IS NULL;

  -- level 6
  UPDATE sessions SET revoked_at = now(),
                      revoked_reason = 'ACCOUNT_DEACTIVATED'
   WHERE user_id = $userId AND revoked_at IS NULL;

  -- level 7
  UPDATE session_tokens SET revoked_at = now()
   WHERE session_id IN (SELECT id FROM sessions WHERE user_id = $userId)
     AND consumed_at IS NULL AND revoked_at IS NULL;
COMMIT
-- SecurityEvent (USER_SUSPENDED / deactivation telemetry) is recorded after
-- COMMIT in its own transaction (§6.17).
```

- The `UPDATE ... WHERE status = 'ACTIVE' RETURNING id` is the final claim. With
  the row locked it always affects exactly one row; a zero row count means the
  transaction is operating on a state it did not read and must roll back rather
  than overwrite it. The application checks `rowCount`, not the success of the
  statement.
- The guard runs **before** the status write but evaluates the post-change set.
  It does not read `users.status` for the departing user at all, so the ordering
  that produced the revision 9 defect cannot reappear.
- Administrative suspension (§12.9) uses the same steps with
  `status = 'SUSPENDED'`, `suspended_at = now()`, `revoked_reason =
  'ADMIN_ACTION'`, and the same `409 LAST_VENDOR_OWNER` rule. A suspended owner
  no longer counts as an active owner (§8 "What active owner means"), so
  suspending the last owner must be rejected for exactly the same reason.
- Both deactivation and suspension also run the level-2b last-platform-
  administrator guard shown above (F2, §18.6): if the departing user is the last
  `ACTIVE` holder of `platform.role.manage`, the transaction aborts with `409
  LAST_PLATFORM_ADMIN` before any status or token write. The `platform_roles`
  row locks serialize this check with concurrent administrator-removing actions;
  a zero-row claim after the locked read maps to `409 USER_STATE_INVALID`, not
  to either ownership/invariant conflict.
- An `INACTIVE` user is rejected with `401 SESSION_REVOKED` because deactivation
  always revokes sessions in the same transaction; there is no session left to
  call the endpoint with.
- The transaction can touch many vendors. If it approaches Prisma's interactive
  transaction timeout, the timeout is raised for this transaction only; it is
  never split, because splitting would break the all-or-nothing invariant
  (§4.1 "Prisma mechanics").

### Ownership deactivation and suspension races

Transfer and co-owner addition hold `FOR KEY SHARE` on both User rows. PostgreSQL
`FOR KEY SHARE` conflicts with `FOR UPDATE`, so both operations serialize with
every account-status writer that follows the contract in §4.1 and §12.8. They do
**not** conflict with `FOR NO KEY UPDATE`; a bare `UPDATE users SET status = ...`
would bypass the serialization and is therefore forbidden (§21).

| Race | Outcome |
| --- | --- |
| Ownership mutation acquires both User locks first | It validates the actor and target on the locked rows, proceeds through `vendors → vendor_members → vendor_roles`, and commits. A later deactivation or suspension of either account then applies §12.8 to the committed ownership state. If the target became the sole active owner, the later deactivation is rejected with `409 LAST_VENDOR_OWNER` instead of leaving zero owners. |
| Actor deactivation or suspension acquires the actor User lock first | The ownership mutation waits, then re-reads the actor's committed status. `INACTIVE` → `401 SESSION_REVOKED`; `SUSPENDED` → `403 ACCOUNT_SUSPENDED`. No OWNER grant or transfer is written; the transaction is empty. |
| Target deactivation or suspension acquires the target User lock first | The ownership mutation waits, then re-reads the target's committed status. The target is no longer `ACTIVE`, so the operation returns `409 OWNERSHIP_TARGET_NOT_ELIGIBLE`. No OWNER grant is written, no transfer partial state exists, and the last-owner invariant is untouched. |
| Co-owner removal vs actor deactivation | No shared User lock. Removal holds the vendor lock and runs the guard. Either removal commits first and the deactivation then re-runs the guard against the reduced owner set (returning `409 LAST_VENDOR_OWNER` if the actor would be the last owner), or deactivation commits first and removal's guard excludes the now-`INACTIVE` actor. The final state always has at least one active owner. |
| Co-owner removal vs target deactivation | Removal deletes the target's OWNER grant under the vendor lock. Whether deactivation commits before or after, the target is either inactive before the delete or deleted before the status change; the post-change guard sees a valid owner set. No `users` lock is required because the operation only removes a grant. |
| Two transfers or additions on the same vendor | User rows are locked in ascending User ID order and the vendor row is next, so the pair is deterministic. The later request observes the committed grants; no duplicate OWNER row can exist because the grant table's primary key rejects it. |
| Two removals, or removal vs transfer | Both take the vendor lock first; the later request observes the committed owner set and returns the documented `409`/`404` instead of acting on a stale view. |

- Every path that can reduce the owner count uses the same vendor lock and guard:
  transfer (removes the actor's grant), co-owner removal, member
  suspension/removal (which are rejected outright for owner targets), and
  account deactivation.
- Ownership transfer, co-owner addition, and co-owner removal are member-role
  mutations, so they are subject to the §13 matrix: a `SUSPENDED` vendor returns
  `403 VENDOR_NOT_ACTIVE` after the same vendor lock, while an `INACTIVE` vendor
  is tenant-invisible and returns `404 VENDOR_NOT_FOUND`; neither path changes a
  row. `PENDING` and `ACTIVE` vendors are unaffected.
- The vendor **read/creation** gate is specified in §6.5/§13 (revision 10.4):
  `SUSPENDED` vendors remain readable, `INACTIVE` vendors are tenant-invisible
  (`404 VENDOR_NOT_FOUND`), and `POST /vendors` is the sole creation exception.
  That rule concerns read visibility and vendor creation; it changes no lock
  order or write gate in this section. The ownership endpoints continue to apply
  the §13 write gate under `vendors FOR UPDATE` exactly as stated above.
- The ownership guard only **reads** `vendor_members`, `vendor_member_roles`, and
  the `users.status` predicate while holding the `vendors` lock. Those reads are
  plain `SELECT`s, never `FOR UPDATE`: a user lock is level 1 and cannot be taken
  after the level-2 vendor lock. The guard does not take a membership lock,
  which would reverse the order. A plain status read is **not** a serialization
  with deactivation. It is safe because every path that can reduce the owner
  count takes the same vendor lock first (§4.1), and every writer of
  `users.status` (deactivation §12.8, administrative suspension §12.9) takes that
  user's row first and then re-runs this same guard under the same vendor lock. A
  stale `ACTIVE` read therefore cannot survive: the later status writer either
  sees the new owner count and rejects the change, or the count still has another
  active owner.
- Administrative reactivation (revision 10.4) locks the actor and target
  `FOR UPDATE` in ascending id order but runs no reducing guard, because it only
  adds an eligible owner or administrator; it is specified in §4.1 rule 10 and
  §6.1.
- `DELETE /users/me` for a user who owns several vendors locks all affected
  vendor rows in deterministic id order (avoids deadlocks), verifies **for every
  one of them** that another active owner remains — counting owners other than
  the departing user — and aborts the whole transaction with
  `409 LAST_VENDOR_OWNER` listing the offending vendor ids. Partial deactivation
  is impossible.
- Invitation acceptance takes the same `users` lock first (§9). Deactivation and
  acceptance therefore serialize on the account row: acceptance either commits
  before deactivation (and the new `ACTIVE` membership is immediately subject to
  the deactivation rules) or reads `INACTIVE` and fails without activating. The
  two flows cannot wait on each other's vendor rows while holding a user row,
  because both acquire `users` before `vendors`.
- After the ownership transaction commits, `SecurityEvent` rows
  (`OWNERSHIP_TRANSFERRED`, `OWNERSHIP_GRANTED`, `OWNERSHIP_REVOKED`) are
  recorded in a separate best-effort transaction (§6.17). A failed insert never
  rolls back the ownership change; it only produces a structured fallback log.

### Why not `Vendor.ownerUserId`

A single `owner_user_id` column cannot represent co-owners, ignores membership
and user status, and drifts from `VendorMemberRole`. The role + membership model
has one source of truth and is still guarded by a row lock.

---

## 9. Vendor invitations

Scope: **existing registered users only**. Inviting an email that has no `User`
row returns `404 USER_NOT_FOUND`; there is no pending-email signup flow in this
stage. An existing `User` with no membership, an `INVITED` membership, or a
`REMOVED` membership proceeds to the creation/replace flow; an `ACTIVE`
membership returns `409 ALREADY_MEMBER` and a `SUSPENDED` membership returns
`409 MEMBERSHIP_STATE_INVALID`. The invitee's account status is not checked at
creation and is revalidated at acceptance. This endpoint therefore reveals
account existence by design; that is the accepted invitation-enumeration
exception recorded in §12.10 and §21, not a general non-enumeration guarantee.

### Lifecycle

```text
staff invites existing user
  -> VendorMember created with status = INVITED        (no access)
  -> VendorInvitation created with hashed token, expires in 7 days
  -> email contains a single-use link with the raw token

invitee (authenticated, email verified) accepts
  -> token is atomically consumed
  -> membership status = ACTIVE, joinedAt = now
  -> roles attached at invitation time become effective

invitee ignores / staff cancels / token expires
  -> membership stays INVITED or is marked REMOVED by cancellation
  -> a new invitation can be issued (old one revoked)
```

### Rules

- Creating an invitation requires `vendor.member.manage`, an `ACTIVE` user
  account and an `ACTIVE` membership for the actor, a verified actor email, and
  a vendor whose status is `PENDING` or `ACTIVE` (§13). A `SUSPENDED` vendor
  returns `403 VENDOR_NOT_ACTIVE`; an `INACTIVE` vendor is tenant-invisible and
  returns `404 VENDOR_NOT_FOUND`. `POST /vendors` is the sole creation exception
  to the `INACTIVE` read gate (§13).
- The invited user must already exist. No matching `User` row returns
  `404 USER_NOT_FOUND`, which intentionally distinguishes an unregistered email
  from a registered one (§12.10, §21). An existing user with no membership, an
  `INVITED` membership, or a `REMOVED` membership may be invited; an `ACTIVE`
  membership returns `409 ALREADY_MEMBER` and a `SUSPENDED` membership returns
  `409 MEMBERSHIP_STATE_INVALID`.
- Token: 32 random bytes, base64url, SHA-256 stored, 7-day expiry, single use.
- **Lock order (revision 4 corrections 2/3; revisions 5–6):** every lifecycle
  operation follows the global order in §4.1. **Access-granting** operations
  (creation, first creation, resend, acceptance) lock `users` first; acceptance
  uses `FOR UPDATE` on the invitee and the others use `FOR KEY SHARE` on the
  actor (plus the invitee at creation) and revalidate the actor's status under
  that lock. They then take `vendors` (`FOR UPDATE`, status gate) →
  `vendor_members` → `vendor_invitations` / `vendor_member_roles`.
  **Access-reducing** cancellation deliberately skips level 1 and takes
  `vendors` → `vendor_members` → `vendor_invitations` (§9 cancel contract). No
  transaction locks an invitation and then waits for a membership or vendor row.
  Every flow, including cancellation, re-resolves its required
  `vendor.member.manage` permission from the actor membership and vendor-role
  tables under the already-held vendor lock before the write; this adds no new
  lock level and cannot close a cycle because access-reducing flows never wait
  on a `users` row.
- **Vendor lifecycle gate (revision 5, correction 2):** every operation below
  re-reads `vendors.status` **after** taking `FOR UPDATE` on the vendor row and
  requires `PENDING` or `ACTIVE`. A pre-lock status read is never trusted. A
  blocked operation changes no invitation and no membership row.
- **Creating a first invitation when no membership exists (revision 4,
  correction 3):**
  ```text
  BEGIN
    invitee = SELECT id FROM users WHERE email = $normalizedEmail;   -- no lock
    if !invitee -> ROLLBACK; 404 USER_NOT_FOUND
    actors = SELECT id, status, email_verified_at FROM users
               WHERE id IN ($actorId, invitee.id)
               ORDER BY id FOR KEY SHARE;               -- §4.1 level 1 (FK + actor status)
    actor = the $actorId row in actors;
    if !actor or actor.status = 'INACTIVE' -> ROLLBACK; 401 SESSION_REVOKED
    if actor.status = 'SUSPENDED'           -> ROLLBACK; 403 ACCOUNT_SUSPENDED
    if actor.email_verified_at IS NULL      -> ROLLBACK; 403 EMAIL_NOT_VERIFIED
    invitee = the invitee.id row in actors;             -- FK target only; status checked at acceptance
    if !invitee -> ROLLBACK; 404 USER_NOT_FOUND         -- deleted between lookup and lock
    vendor = SELECT ... FROM vendors WHERE id = $vendorId FOR UPDATE; -- parent mutex
    if !vendor -> ROLLBACK; 404 VENDOR_NOT_FOUND
    if vendor.status = 'INACTIVE' -> ROLLBACK; 404 VENDOR_NOT_FOUND  -- §13 read gate
    if vendor.status = 'SUSPENDED' -> ROLLBACK; 403 VENDOR_NOT_ACTIVE  -- §13 write gate
    -- the actor's membership cannot change while this vendor lock is held:
    -- every membership mutation also takes the vendor row first (§4.1)
    actorMember = SELECT ... FROM vendor_members
                    WHERE vendor_id = $vendorId AND user_id = $actorId;
    if !actorMember or actorMember.status != 'ACTIVE'
       -> ROLLBACK; 403 VENDOR_PERMISSION_DENIED
    if NOT hasVendorPermission(actorMember.id, 'vendor.member.manage')
       -> ROLLBACK; 403 VENDOR_PERMISSION_DENIED  -- resolved under vendor lock
    member = SELECT * FROM vendor_members
               WHERE vendor_id = $vendorId AND user_id = $invitee.id;
    if member:
        memberId = member.id;
        SELECT ... FROM vendor_members WHERE id = memberId FOR UPDATE;
        re-read status; if ACTIVE -> ROLLBACK; 409 ALREADY_MEMBER
                        if SUSPENDED -> ROLLBACK; 409 MEMBERSHIP_STATE_INVALID
                        -- only INVITED and REMOVED continue: creation replaces the link
    else:
        INSERT INTO vendor_members (vendor_id, user_id, status, joined_at,
                                    invited_by_user_id)
          VALUES ($vendorId, invitee.id, 'INVITED', NULL, $actorId)
          RETURNING id INTO memberId;       -- unique (vendor_id, user_id) is the backstop
    -- vendor -> member lock is now held; every lifecycle write names its source
    -- state and requires exactly one affected row (decision 60)
    claimed = UPDATE vendor_members
      SET status = 'INVITED', removed_at = NULL, suspended_at = NULL,
          joined_at = NULL, invited_by_user_id = $actorId
      WHERE id = $memberId AND status IN ('INVITED','REMOVED')
      RETURNING id;
    if claimed.rowCount != 1 -> ROLLBACK; 409 MEMBERSHIP_STATE_INVALID
    DELETE FROM vendor_member_roles WHERE vendor_member_id = $memberId;
    INSERT INTO vendor_member_roles (vendor_id, vendor_member_id, vendor_role_id,
                                     assigned_by_user_id)
      VALUES ($vendorId, $memberId, $roleId, $actorId);
                                             -- validated same vendor, OWNER excluded
    UPDATE vendor_invitations SET revoked_at = now()
      WHERE vendor_member_id = $memberId
        AND consumed_at IS NULL AND revoked_at IS NULL;   -- includes expired
    INSERT INTO vendor_invitations (vendor_id, vendor_member_id, invitee_email,
                                    token_hash, expires_at, invited_by_user_id)
      VALUES ($vendorId, $memberId, $normalizedEmail, $tokenHash,
              now() + interval '7 days', $actorId);
  COMMIT
  -- email is sent only after COMMIT; no lock is held during delivery
  ```
  The actor and invitee `users` rows are key-share locked first for two distinct
  reasons. Both are FK targets of the later `vendor_members`, `vendor_member_roles`,
  and `vendor_invitations` inserts, so the pre-lock keeps those checks at level 1
  and the flow in canonical order (§4.1, rule 9). The actor row is additionally
  the account-state guard for an access-granting mutation: its status is read
  under the lock and must be `ACTIVE`, which serializes with deactivation
  (§4.1, rule 10). The invitee's status is **not** an authorization input at
  creation; it is revalidated at acceptance. The `vendors` row is
  the serialization point: it is guaranteed to exist before the membership, so
  it serializes first-invitation creation for that vendor without a table lock.
  Two concurrent requests for the same normalized email observe one membership:
  the second waits on the vendor row, then takes the existing membership branch.
  The unique `(vendor_id, user_id)` constraint remains the final integrity
  guarantee if a path ever bypasses the lock. The same vendor row is the
  lifecycle gate: `PENDING` and `ACTIVE` proceed; `SUSPENDED` aborts with `403
  VENDOR_NOT_ACTIVE`; `INACTIVE` is tenant-invisible and aborts with `404
  VENDOR_NOT_FOUND` (§13). Because every membership mutation also takes the
  vendor row first, the actor's `ACTIVE` re-check and the invitee's membership
  state are stable for the remainder of the transaction.
  - A `P2002`/`23505` on `vendor_members` (possible only through a path that
    missed the vendor lock or manual SQL) rolls the transaction back, re-reads
    the membership, and retries the flow **once**; if it is now `ACTIVE`, return
    `409 ALREADY_MEMBER`; if it is `SUSPENDED`, return
    `409 MEMBERSHIP_STATE_INVALID`.
  - A `P2002`/`23505` on the partial live-invitation index rolls back and retries
    once with a fresh token; if it persists, return `409 INVITATION_CONFLICT`
    (defensive, expected to be unreachable when every path takes the membership
    lock).
  - Membership and invitation are inserted in the same transaction, so a
    rollback leaves no orphan invitation and no orphan membership.
- **Re-invitation and reactivation:** for an existing `INVITED` or `REMOVED`
  membership, the same flow locks the vendor (and applies the same
  `PENDING`/`ACTIVE` gate), then the membership, revokes the
  live invitation (including expired ones), replaces the role assignments with
  the supplied set, and applies one conditional
  `UPDATE ... WHERE status IN ('INVITED','REMOVED')` that requires `rowCount =
  1` (clearing `removedAt`/`suspendedAt`/`joinedAt`) before inserting the new
  invitation. This `REMOVED → INVITED` path is **creation flow only**: never the
  resend or reactivation endpoint, with existing role rows cleared and a new
  invitation inserted; those other endpoints must not reuse it.
  `REMOVED → INVITED` is the documented reactivation;
  `INVITED → INVITED` is the explicit replacement of the pending link. An
  `ACTIVE` member cannot be re-invited (`409 ALREADY_MEMBER`); a `SUSPENDED`
  member cannot be re-invited either (`409 MEMBERSHIP_STATE_INVALID`) — staff
  either reactivate it (§10, H3) or remove it first.
  Creating a new invitation for an already-`INVITED` member is a deliberate
  replace: the last link wins and the previous link stops working.
- A partial unique index guarantees the invariant structurally:
  `CREATE UNIQUE INDEX vendor_invitations_one_active_per_member ON vendor_invitations (vendor_member_id) WHERE consumed_at IS NULL AND revoked_at IS NULL;`
  Expired invitations are therefore revoked explicitly by the flow above rather
  than by the index predicate.
- Acceptance is authenticated: `POST /vendors/invitations/accept` with the raw
  token. The token resolves the membership and therefore the expected `userId`;
  if the authenticated user is different, the response is
  `404 INVITATION_INVALID` (no information leak). This early check is only a
  filter: the transaction repeats it on the locked membership before changing
  anything.
- **Email verification is required before acceptance** (decision #20). Login
  remains allowed unverified, so the user can verify first and then accept.
  Otherwise `403 EMAIL_NOT_VERIFIED`.
- Accepting while the user is `SUSPENDED` is rejected (`403 ACCOUNT_SUSPENDED`).
  An `INACTIVE` user is rejected too: deactivation revokes every session in the
  same transaction that sets `INACTIVE`, so the request is answered
  `401 SESSION_REVOKED`. Login reactivates the account (decision #7), after which
  the invitation can be accepted normally.
- Initial roles supplied by the inviter are validated against the same vendor,
  cannot include OWNER, and are written to the `INVITED` membership under the
  same membership lock. They grant nothing until the membership becomes
  `ACTIVE`; activation and the role set therefore become effective atomically.
- **Acceptance (revision 5, corrections 1–3):** the initial token lookup is a
  discovery step only. It may choose an early `404`, but it never authorizes a
  state change; every condition below is re-evaluated on rows re-read after all
  four locks are held, in the canonical order
  `users → vendors → vendor_members → vendor_invitations`.
  ```text
  -- 1. discovery only: resolve IDs, never decide
  lookup = SELECT i.id, i.vendor_id, i.vendor_member_id, m.user_id
             FROM vendor_invitations i
             JOIN vendor_members m ON m.id = i.vendor_member_id
            WHERE i.token_hash = $hash;
  if !lookup -> 404 INVITATION_INVALID
  -- 2. non-authoritative identity filter: no lock, no cross-user leak
  if lookup.user_id != $authenticatedUserId -> 404 INVITATION_INVALID

  BEGIN
    -- 3. level 1: invitee account mutex; serializes with deactivation
    user = SELECT ... FROM users WHERE id = $authenticatedUserId FOR UPDATE;
    if !user -> ROLLBACK; 404 INVITATION_INVALID
    -- 4. level 2: vendor, exclusive; lifecycle gate
    vendor = SELECT ... FROM vendors WHERE id = lookup.vendor_id FOR UPDATE;
    if !vendor -> ROLLBACK; 404 INVITATION_INVALID
    if vendor.status = 'INACTIVE' -> ROLLBACK; 404 VENDOR_NOT_FOUND  -- §13 read gate
    if vendor.status = 'SUSPENDED' -> ROLLBACK; 403 VENDOR_NOT_ACTIVE  -- §13 write gate
    -- 5. level 3: membership
    membership = SELECT ... FROM vendor_members
                   WHERE id = lookup.vendor_member_id FOR UPDATE;
    if !membership -> ROLLBACK; 404 INVITATION_INVALID
    -- 6. level 4: invitation re-read under every other lock
    invitation = SELECT ... FROM vendor_invitations
                   WHERE id = lookup.id FOR UPDATE;
    if !invitation -> ROLLBACK; 404 INVITATION_INVALID   -- pruned or replaced

    -- 7. authoritative revalidation on locked, current rows
    if user.status = 'INACTIVE' -> ROLLBACK; 401 SESSION_REVOKED
    if user.status = 'SUSPENDED' -> ROLLBACK; 403 ACCOUNT_SUSPENDED
    if user.email_verified_at IS NULL -> ROLLBACK; 403 EMAIL_NOT_VERIFIED
    if invitation.vendor_id != vendor.id
       or membership.vendor_id != vendor.id
       or membership.id != invitation.vendor_member_id
       or membership.user_id != user.id -> ROLLBACK; 404 INVITATION_INVALID
    if invitation.consumed_at != NULL -> ROLLBACK; 409 INVITATION_ALREADY_ACCEPTED
    if invitation.revoked_at != NULL -> ROLLBACK; 404 INVITATION_INVALID
    if membership.status IN ('ACTIVE','SUSPENDED') -> ROLLBACK; 409 ALREADY_MEMBER
    if membership.status = 'REMOVED' -> ROLLBACK; 404 INVITATION_INVALID
    if membership.status != 'INVITED' -> ROLLBACK; 404 INVITATION_INVALID

    if invitation.expires_at <= now():
        UPDATE vendor_invitations SET revoked_at = now()
          WHERE id = invitation.id
            AND consumed_at IS NULL AND revoked_at IS NULL;
        COMMIT; 400 INVITATION_EXPIRED      -- membership stays INVITED

    -- roles are stable: role assignment also takes this vendor lock first
    roles = SELECT r.id, r.vendor_id, r.is_owner
              FROM vendor_member_roles mr
              JOIN vendor_roles r ON r.id = mr.vendor_role_id
             WHERE mr.vendor_member_id = membership.id;
    if any role.vendor_id != vendor.id -> ROLLBACK; 409 ROLE_NOT_ASSIGNABLE
    if any role.is_owner               -> ROLLBACK; 409 OWNER_ROLE_RESERVED

    -- 8. consume and activate atomically
    UPDATE vendor_invitations SET consumed_at = now()
      WHERE id = invitation.id AND consumed_at IS NULL
        AND revoked_at IS NULL AND expires_at > now();
    if 0 rows -> ROLLBACK; re-read, then re-classify consumed/revoked (409/404)
    activated = UPDATE vendor_members
      SET status = 'ACTIVE', joined_at = now(),
          removed_at = NULL, suspended_at = NULL
      WHERE id = membership.id AND status = 'INVITED'
      RETURNING id;
    if activated.rowCount != 1 -> ROLLBACK; 409 MEMBERSHIP_STATE_INVALID
  COMMIT
  ```
  Outcome mapping (no row changes on failure, except the expired link):

  | Condition | Result |
  | --- | --- |
  | consumed | `409 INVITATION_ALREADY_ACCEPTED` |
  | revoked, pruned, replaced, or foreign | `404 INVITATION_INVALID` |
  | expired but still live | invitation revoked, `400 INVITATION_EXPIRED`; membership stays `INVITED` |
  | user `INACTIVE` | `401 SESSION_REVOKED`; deactivation revoked the session |
  | user `SUSPENDED` | `403 ACCOUNT_SUSPENDED` |
  | email unverified | `403 EMAIL_NOT_VERIFIED` |
  | vendor `SUSPENDED` | `403 VENDOR_NOT_ACTIVE`; nothing consumed |
  | vendor `INACTIVE` | `404 VENDOR_NOT_FOUND` (tenant-invisible); nothing consumed |
  | membership `ACTIVE`/`SUSPENDED` | `409 ALREADY_MEMBER` |
  | role set invalid | `409 ROLE_NOT_ASSIGNABLE` or `409 OWNER_ROLE_RESERVED`; nothing consumed |

  The conditional `UPDATE ... WHERE consumed_at IS NULL AND revoked_at IS NULL
  AND expires_at > now()` is the final single-use claim. If it affects zero rows
  after the locks were taken, the transaction re-reads the row and re-classifies
  it; it never retries blindly and never activates the membership.
- **Resend (revision 5, correction 2; account-state contract revision 6;
  eligibility made explicit in revision 10, H5):** requires
  `vendor.member.manage`, an `ACTIVE` user account, and an `ACTIVE` actor
  membership. It locks the actor's `users` row, then the vendor (status gate),
  then the same membership row, re-reads the invitation, and replaces it **only
  when the membership is still in a pending-invitation state**.

  **Resend eligibility (membership × invitation state):**

  | Membership status | Invitation state | Resend |
  | --- | --- | --- |
  | `INVITED` | unconsumed, unrevoked, not expired | **Allowed** — replaces the live link |
  | `INVITED` | unconsumed, unrevoked, **expired** | **Allowed** — the expired row is revoked and a fresh link is issued |
  | `INVITED` | no invitation row | `404 INVITATION_INVALID` (nothing to resend; use creation) |
  | `INVITED` | revoked | `404 INVITATION_INVALID` (not the current link) |
  | `INVITED` | consumed | `409 INVITATION_ALREADY_ACCEPTED` (defensive; a consumed link implies activation) |
  | `ACTIVE` | any | `409 ALREADY_MEMBER` — the invitation was accepted; nothing to resend |
  | `SUSPENDED` | any | `409 MEMBERSHIP_STATE_INVALID` — the membership was accepted and then suspended; resend must not revive it |
  | `REMOVED` | any | `409 MEMBERSHIP_STATE_INVALID` — re-invitation is the creation flow (§9), which resets the row to `INVITED` |

  The check is made **inside the transaction on the locked rows**, and the
  invitation replacement is a conditional update. An ineligible resend performs
  no insert, creates no token, and sends no email: the email is dispatched only
  after `COMMIT` on the success path (§4.1 rule 5, §16).

  ```text
  BEGIN
    actor = SELECT id, status FROM users WHERE id = $actorId FOR KEY SHARE; -- §4.1 level 1
    if !actor or actor.status = 'INACTIVE' -> ROLLBACK; 401 SESSION_REVOKED
    if actor.status = 'SUSPENDED'           -> ROLLBACK; 403 ACCOUNT_SUSPENDED

    vendor = SELECT ... FROM vendors WHERE id = $vendorId FOR UPDATE;  -- level 2
    if !vendor -> ROLLBACK; 404 VENDOR_NOT_FOUND
    if vendor.status = 'INACTIVE' -> ROLLBACK; 404 VENDOR_NOT_FOUND  -- §13 read gate
    if vendor.status = 'SUSPENDED' -> ROLLBACK; 403 VENDOR_NOT_ACTIVE  -- §13 write gate

    actorMember = SELECT ... FROM vendor_members
                    WHERE vendor_id = $vendorId AND user_id = $actorId;
    if !actorMember or actorMember.status != 'ACTIVE'
       -> ROLLBACK; 403 VENDOR_PERMISSION_DENIED
    if NOT hasVendorPermission(actorMember.id, 'vendor.member.manage')
       -> ROLLBACK; 403 VENDOR_PERMISSION_DENIED  -- resolved under vendor lock

    membership = SELECT ... FROM vendor_members WHERE id = $memberId FOR UPDATE; -- level 3
    if !membership or membership.vendor_id != $vendorId
        -> ROLLBACK; 404 INVITATION_INVALID

    -- H5: the membership state is authoritative and is checked under the lock
    if membership.status = 'ACTIVE'     -> ROLLBACK; 409 ALREADY_MEMBER
    if membership.status = 'SUSPENDED'  -> ROLLBACK; 409 MEMBERSHIP_STATE_INVALID
    if membership.status = 'REMOVED'    -> ROLLBACK; 409 MEMBERSHIP_STATE_INVALID
    if membership.status != 'INVITED'   -> ROLLBACK; 409 MEMBERSHIP_STATE_INVALID

    invitation = SELECT ... FROM vendor_invitations
                   WHERE id = $invitationId AND vendor_member_id = $memberId
                   FOR UPDATE;                                        -- level 4
    if !invitation -> ROLLBACK; 404 INVITATION_INVALID
    if invitation.consumed_at != NULL -> ROLLBACK; 409 INVITATION_ALREADY_ACCEPTED
    if invitation.revoked_at  != NULL -> ROLLBACK; 404 INVITATION_INVALID
    -- expired but still live is allowed: it is revoked and replaced

    -- conditional replacement: the final claim, row count checked
    revoked = UPDATE vendor_invitations SET revoked_at = now()
                WHERE id = invitation.id
                  AND consumed_at IS NULL AND revoked_at IS NULL
                RETURNING id;
    if revoked.rowCount != 1:
        ROLLBACK
        re-read membership first, then invitation
        membership ACTIVE     -> 409 ALREADY_MEMBER
        membership SUSPENDED/REMOVED -> 409 MEMBERSHIP_STATE_INVALID
        consumed -> 409 INVITATION_ALREADY_ACCEPTED
        revoked  -> 404 INVITATION_INVALID
        otherwise -> 409 INVITATION_CONFLICT

    INSERT INTO vendor_invitations (vendor_id, vendor_member_id, invitee_email,
                                    token_hash, expires_at, invited_by_user_id)
      VALUES ($vendorId, $memberId, invitation.invitee_email, $tokenHash,
              now() + interval '7 days', $actorId);
    -- the membership row is not modified: resend never changes status
  COMMIT
  -- email dispatched only now, after COMMIT
  ```

  - The partial unique index
    `vendor_invitations_one_active_per_member` is the structural backstop. A
    `P2002`/`23505` on it rolls the transaction back and retries **once** with a
    fresh token; a second conflict returns `409 INVITATION_CONFLICT`.
  - Resend never flips `REMOVED → INVITED` and never clears `suspendedAt` or
    `removedAt`. Those are creation-flow semantics; mixing them into resend would
    let a staff member bypass the creation-time validation of roles and the
    target account state.
  - A `SUSPENDED` or `REMOVED` membership cannot be revived by resending an old
    link, so a stale invitation cannot resurrect access. The membership stays
    exactly as it was, and an invalid resend leaves the previous invitation row
    untouched.
  - Accept × resend races have one deterministic precedence: membership state is
    checked before invitation state. If accept commits first, the locked
    membership is `ACTIVE` and resend returns `409 ALREADY_MEMBER`, even though
    the invitation is also consumed. If resend commits first, the old invitation
    is revoked and accept with that link returns `404 INVITATION_INVALID`.
    `409 INVITATION_ALREADY_ACCEPTED` remains the defensive result for an
    `INVITED` membership with a consumed invitation (an integrity anomaly), not
    a second loser code for the same accept-wins race.
  - The membership stays `INVITED` on success; the old link stops working
    immediately. The new invitation email is sent only after `COMMIT`; no
    transaction or row lock is held during delivery (§4.1).
- **Cancel (revision 5, correction 2; contract completed in revision 6):**
  locks the vendor (status gate), then the membership, re-reads the invitation,
  and only cancels a still-pending invitation:
  ```text
  BEGIN
    -- no users lock: access-reducing, see the contract below
    vendor = SELECT ... FROM vendors WHERE id = $vendorId FOR UPDATE;  -- level 2
    if !vendor -> ROLLBACK; 404 VENDOR_NOT_FOUND
    if vendor.status = 'INACTIVE' -> ROLLBACK; 404 VENDOR_NOT_FOUND  -- §13 read gate
    if vendor.status = 'SUSPENDED' -> ROLLBACK; 403 VENDOR_NOT_ACTIVE  -- §13 write gate
    actorMember = SELECT ... FROM vendor_members
                    WHERE vendor_id = $vendorId AND user_id = $actorId;
    if !actorMember or actorMember.status != 'ACTIVE'
       -> ROLLBACK; 403 VENDOR_PERMISSION_DENIED
    if NOT hasVendorPermission(actorMember.id, 'vendor.member.manage')
       -> ROLLBACK; 403 VENDOR_PERMISSION_DENIED  -- resolved under vendor lock
    membership = SELECT ... FROM vendor_members WHERE id = $memberId FOR UPDATE;
    if !membership or membership.vendor_id != $vendorId
        -> ROLLBACK; 404 INVITATION_INVALID
    -- Optional: the invitation may already have been pruned.
    invitation = SELECT ... FROM vendor_invitations
                   WHERE id = $invitationId AND vendor_member_id = $memberId
                   FOR UPDATE;                -- no row is not yet an error

    if membership.status = 'REMOVED':
        -- idempotent: no membership write; revoke a still-live link if present
        if invitation and invitation.consumed_at IS NULL
                       and invitation.revoked_at IS NULL:
            UPDATE vendor_invitations SET revoked_at = now() WHERE id = invitation.id;
        COMMIT; 200 { cancelled: true }
    if membership.status IN ('ACTIVE','SUSPENDED')
       -> ROLLBACK; 409 MEMBERSHIP_STATE_INVALID
    if membership.status != 'INVITED' -> ROLLBACK; 404 INVITATION_INVALID
    -- Precedence: membership state, then invitation presence, then consumed,
    -- then revoked. A missing/pruned link is 404 for an INVITED membership;
    -- a present revoked link does not block access-reducing cancellation.
    if !invitation -> ROLLBACK; 404 INVITATION_INVALID
    if invitation.consumed_at != NULL -> ROLLBACK; 409 INVITATION_ALREADY_ACCEPTED

    -- Expiry-independent: an expired-but-unrevoked invitation is revoked here;
    -- an already-revoked link is left as-is while membership still transitions.
    UPDATE vendor_invitations SET revoked_at = now()
      WHERE id = invitation.id AND consumed_at IS NULL AND revoked_at IS NULL;
    -- source-state predicate + row-count check on the membership write (§6.6,
    -- decision 60); a zero-row read is unreachable under this row lock and is
    -- handled as a conflict, not as a forced repair
    claimed = UPDATE vendor_members
                SET status = 'REMOVED', removed_at = now()
                WHERE id = membership.id AND status = 'INVITED'
                RETURNING id;
    if claimed.rowCount != 1 -> ROLLBACK; 409 MEMBERSHIP_STATE_INVALID
    DELETE FROM vendor_member_roles WHERE vendor_member_id = membership.id;
  COMMIT
  200 { cancelled: true }
  ```
  Cancelling an invitation never marks an `ACTIVE` or `SUSPENDED` membership
  `REMOVED`; the only legal membership write is `INVITED → REMOVED`.

  **Cancellation security contract (revision 6).** Cancellation is
  access-reducing and is deliberately not serialized with the actor's account
  lifecycle:

  - **Authentication and actor eligibility.** The request must carry a session
    that was valid when it passed the guard, and the actor's `vendor_members`
    row must be `ACTIVE`, re-read under the `vendors` lock. The actor's
    `users.status` is **not** checked inside the transaction.
  - **Vendor lifecycle.** Cancellation takes `vendors FOR UPDATE` before the
    membership and invitation, and applies the §13 gate under that lock.
    It therefore serializes with vendor suspension: suspension first →
    `403 VENDOR_NOT_ACTIVE`, nothing changed; cancellation first → the
    invitation is revoked and the suspension applies afterwards.
  - **Deactivation race.** Cancellation never waits on a `users` row. A
    deactivation (or administrative suspension) may wait on cancellation's
    `vendors FOR UPDATE` row, but cancellation never waits back on `users`, so
    no cycle exists. Deactivation does not lock the membership or invitation
    rows held by cancellation.
    If cancellation is already past the guard it may commit after the actor's
    account becomes `INACTIVE` (or `SUSPENDED`); if deactivation commits first, a
    new request cannot start because every session was revoked, and only an
    already in-flight cancellation can finish.
  - **Why this is acceptable.** Cancellation only revokes a pending invitation
    and flips an `INVITED` membership to `REMOVED`. It cannot grant access,
    change an `ACTIVE` membership, delete ownership, or alter roles other than
    the invitation's own pending assignments. A concurrent deactivation
    therefore cannot be turned into an escalation.
  - **Idempotency preserved.** The precedence is membership state first, then
    invitation presence, then invitation `consumed_at`, then revoked state. A
    second cancellation of a `REMOVED` membership returns `200 { cancelled: true }`
    with no membership write even if the invitation row is consumed, revoked,
    pruned, or absent; any still-live invitation is revoked. An `INVITED`
    membership with a missing/pruned invitation returns `404 INVITATION_INVALID`,
    and an `INVITED` membership with a present consumed invitation returns
    `409 INVITATION_ALREADY_ACCEPTED`. If the
    invitation is already revoked but the membership is still `INVITED` (for
    example because expiry revoked the link), cancellation still performs the
    conditional `INVITED → REMOVED` write and returns `200`. If acceptance won
    the race, the membership is `ACTIVE`, so cancellation returns
    `409 MEMBERSHIP_STATE_INVALID`; if the vendor is `SUSPENDED`, it returns
    `403 VENDOR_NOT_ACTIVE`; if the vendor is `INACTIVE`, it returns
    `404 VENDOR_NOT_FOUND`.
  - **Guard status.** The guard's earlier session check is an admission filter
    (it rejects a revoked session; it does not read `users.status`). It is not
    repeated because this operation cannot escalate access; no stale decision can
    grant anything. Resend, by contrast, remains access-granting and does repeat
    the actor check under `FOR KEY SHARE`.
- **Concurrent outcome contract:**

  | Race | Result |
  | --- | --- |
  | accept × accept | one `200`; the other `409 INVITATION_ALREADY_ACCEPTED` |
  | accept × resend | if accept wins: membership state is authoritative, so resend `409 ALREADY_MEMBER`; if resend wins: accept `404 INVITATION_INVALID` (old link revoked) |
  | accept × cancel | if accept wins: membership state is authoritative, so cancel `409 MEMBERSHIP_STATE_INVALID`; if cancel wins: accept `404 INVITATION_INVALID` and the membership is `REMOVED` |
  | resend × resend | membership lock serializes; a request still targeting the replaced invitation gets `404 INVITATION_INVALID`; only the newest link works |
  | cancel × cancel | idempotent `200 { cancelled: true }`; no second state change |
  | first create × first create | vendor lock serializes; one membership and one live invitation; the later request replaces the link |
  | create × accept | if create wins: the old link is revoked, accept `404 INVITATION_INVALID`; if accept wins: create `409 ALREADY_MEMBER` |
  | accept × deactivation | both take `users` first. If accept commits first, deactivation then revokes every session and applies the §12.8 rules to the now-`ACTIVE` membership (it does not reduce the owner count unless the member is an owner). If deactivation commits first, accept reads `INACTIVE`, returns `401 SESSION_REVOKED`, and consumes nothing. |
  | create × actor deactivation | both take the actor's `users` row first (`FOR KEY SHARE` vs `FOR UPDATE`). If create commits first, the membership and invitation exist and deactivation applies afterwards; if deactivation commits first, create re-reads `INACTIVE`/`SUSPENDED`, returns `401`/`403`, and writes nothing. |
  | resend × actor deactivation | same level-1 serialization; resend either commits first or aborts without replacing the link. |
  | cancel × actor deactivation | no shared `users` lock; deactivation may wait on cancellation's `vendors FOR UPDATE` row but cancellation never waits on `users`. Cancellation may commit before or after deactivation; it only revokes a pending invitation and never touches an `ACTIVE` membership, so no stale decision can grant access (§9 cancellation contract). |
  | membership change × actor deactivation | suspend/remove are access-reducing and do not wait on the user row; reactivate and role assignment take `FOR KEY SHARE` first and serialize (§10). |
  | accept × vendor suspension | acceptance takes `vendors` `FOR UPDATE`. If accept commits first, the platform suspension applies afterwards; if suspension commits first, accept returns `403 VENDOR_NOT_ACTIVE` and consumes nothing. A suspended vendor can never finish an acceptance. An `INACTIVE` vendor is tenant-invisible and returns `404 VENDOR_NOT_FOUND` before any lifecycle write. |
  | accept × membership change | the vendor and membership locks serialize both requests; the later one observes the committed status and returns the documented `409`/`404`. |

  Every branch returns a stable code from §14, and no branch leaks another
  tenant's invitation existence. The invitation-creation email oracle is the
  separately documented exception: it intentionally distinguishes an
  unregistered email from a registered user (§9, §12.10, §21).
- Cross-vendor protection is structural: the invitation carries `vendorId` and a
  composite FK to `(vendor_member_id, vendor_id)`, and assigned roles are
  validated against the same `vendorId` (and protected by `VendorMemberRole`
  composite FKs).
- Invitations are visible to the invitee through `GET /vendors/invitations`
  (`INVITED` memberships are not listed by `GET /vendors`).

---

## 10. Membership lifecycle

| Transition | Trigger | Notes |
| --- | --- | --- |
| `(none) → INVITED` | Invitation to an existing user | Membership row created; no access. |
| `INVITED → ACTIVE` | Invitee accepts a valid token | `joinedAt` set; roles become effective. |
| `INVITED → REMOVED` | Staff cancels the invitation | Invitation revoked, `removedAt` set, role assignments deleted. |
| `ACTIVE → SUSPENDED` | Staff suspends a non-owner member | `suspendedAt` set; access lost immediately (the permissions guard re-reads the membership row from the DB). |
| `SUSPENDED → ACTIVE` | Staff reactivates | `suspendedAt` cleared; roles still attached. |
| `ACTIVE/SUSPENDED → REMOVED` | Staff removes a non-owner member | Role assignments are deleted; `removedAt` set. |
| `REMOVED → INVITED` | A new invitation is issued | **Controlled reactivation of the same row**: `removedAt`/`suspendedAt` cleared, `joinedAt` cleared until acceptance. History (membership id, invitations, security events) is preserved. |

`REMOVED` is therefore **not terminal**: it means "this membership is inactive
and has no access". Reactivation is only possible through a new invitation; there
is no direct `REMOVED → ACTIVE` transition and no "add member" endpoint.

Role assignments are deleted on removal so a reactivation never silently
restores old grants; the inviter chooses roles again. This is a deliberate
security choice, documented as part of the reactivation semantics.

Owner members cannot be suspended or removed through member endpoints; the
ownership workflow handles them (§8).

Every transition in this table is a membership mutation and is gated by the
vendor lifecycle matrix in §13: it runs only while the vendor row is locked and
its status is `PENDING` or `ACTIVE`. A `SUSPENDED` vendor accepts no activation,
cancellation, suspension, reactivation, removal, or reactivation-by-invitation
and returns
`403 VENDOR_NOT_ACTIVE`; an `INACTIVE` vendor is tenant-invisible and returns
`404 VENDOR_NOT_FOUND`. Neither changes a row. `INVITED → ACTIVE`
additionally requires the invitee user to be `ACTIVE` and email-verified, checked
on the locked user row (§9).

### Membership mutation contracts (revision 6)

Membership mutations share the same vendor and membership locks but split into
two account-state contracts (§4.1, rule 10):

| Operation | Actor eligibility | Actor `users.status` in transaction | Actor membership | Target rule | `users` lock | Access direction |
| --- | --- | --- | --- | --- | --- | --- |
| Suspend | `vendor.member.manage` | **not rechecked** | `ACTIVE` | non-owner; `ACTIVE → SUSPENDED` | none | reducing |
| Remove | `vendor.member.manage` | **not rechecked** | `ACTIVE` | non-owner; `ACTIVE`/`SUSPENDED → REMOVED`; roles deleted | none | reducing |
| Reactivate | `vendor.member.manage` | `ACTIVE`, rechecked | `ACTIVE` | `SUSPENDED → ACTIVE` only, enforced by a conditional `UPDATE ... WHERE status = 'SUSPENDED'` (H3); every other source state is rejected | `FOR KEY SHARE` actor | granting |
| Role assignment | `vendor.member.role.manage` | `ACTIVE`, rechecked | `ACTIVE` | non-owner; roles from the same vendor; no OWNER | `FOR KEY SHARE` actor | granting |

For every row, the actor-membership check includes re-resolving the named
permission from `vendor_member_roles → vendor_role_permissions →
vendor_permissions` under the already-held `vendors FOR UPDATE` lock, even for
access-reducing operations. This prevents a pre-transaction permission decision
from surviving a concurrent grant change without adding a `users` lock.

Deactivation preserves memberships and role assignments (§12.8), so an
`INACTIVE` actor can still have an `ACTIVE` vendor membership. That is exactly
why the actor membership check is **not** evidence of account state, and why the
two classes differ.

**Access-reducing: suspend and remove.** No `users` lock and no in-transaction
`users.status` read:

```text
BEGIN
  -- no users lock: access-reducing
  vendor = SELECT ... FROM vendors WHERE id = $vendorId FOR UPDATE;      -- level 2
  if !vendor -> ROLLBACK; 404 VENDOR_NOT_FOUND
  if vendor.status = 'INACTIVE' -> ROLLBACK; 404 VENDOR_NOT_FOUND  -- §13 read gate
  if vendor.status = 'SUSPENDED' -> ROLLBACK; 403 VENDOR_NOT_ACTIVE  -- §13 write gate
  actorMember = SELECT ... FROM vendor_members
                  WHERE vendor_id = $vendorId AND user_id = $actorId;    -- under vendor lock
  if !actorMember or actorMember.status != 'ACTIVE'
     -> ROLLBACK; 403 VENDOR_PERMISSION_DENIED
  if NOT hasVendorPermission(actorMember.id, 'vendor.member.manage')
     -> ROLLBACK; 403 VENDOR_PERMISSION_DENIED  -- resolved under vendor lock
  target = SELECT ... FROM vendor_members WHERE id = $memberId FOR UPDATE; -- level 3
  if !target or target.vendor_id != $vendorId -> ROLLBACK; 404
  if target is an owner -> ROLLBACK; 409 OWNERSHIP_TRANSFER_REQUIRED
  -- re-read target state; apply only the transition documented above, with the
  -- source state in the predicate (rule 4) and a row-count check
  claimed = UPDATE vendor_members SET status = 'SUSPENDED', suspended_at = now()
              WHERE id = target.id AND status = 'ACTIVE'
              RETURNING id;
  if claimed.rowCount != 1 -> ROLLBACK; 409 MEMBERSHIP_STATE_INVALID
  -- remove performs:
  -- UPDATE vendor_members SET status = 'REMOVED', removed_at = now()
  --  WHERE id = target.id AND status IN ('ACTIVE','SUSPENDED') RETURNING id;
  -- DELETE FROM vendor_member_roles WHERE vendor_member_id = target.id;
COMMIT
```

The actor's `vendor_members` row is stable under the vendor lock because every
membership mutation takes the vendor row first (§4.1). If the actor's account is
deactivated concurrently, the operation does not wait and may still commit; it
only reduces access, so this cannot escalate privileges. This is the accepted
deactivation race for the access-reducing class.

**Access-granting: reactivate and role assignment.** Both take the actor's
`users` row `FOR KEY SHARE` first and revalidate status under it:

```text
BEGIN
  actor = SELECT id, status FROM users WHERE id = $actorId FOR KEY SHARE; -- level 1
  if !actor or actor.status = 'INACTIVE' -> ROLLBACK; 401 SESSION_REVOKED
  if actor.status = 'SUSPENDED'           -> ROLLBACK; 403 ACCOUNT_SUSPENDED
  vendor = SELECT ... FROM vendors WHERE id = $vendorId FOR UPDATE;       -- level 2
  if !vendor -> ROLLBACK; 404 VENDOR_NOT_FOUND
  if vendor.status = 'INACTIVE' -> ROLLBACK; 404 VENDOR_NOT_FOUND  -- §13 read gate
  if vendor.status = 'SUSPENDED' -> ROLLBACK; 403 VENDOR_NOT_ACTIVE  -- §13 write gate
  actorMember = SELECT ... FROM vendor_members
                  WHERE vendor_id = $vendorId AND user_id = $actorId;
  if !actorMember or actorMember.status != 'ACTIVE'
     -> ROLLBACK; 403 VENDOR_PERMISSION_DENIED
  -- reactivate uses vendor.member.manage; role assignment uses
  -- vendor.member.role.manage; both are re-resolved under the vendor lock
  if NOT hasVendorPermission(actorMember.id, $requiredVendorPermission)
     -> ROLLBACK; 403 VENDOR_PERMISSION_DENIED
  target = SELECT ... FROM vendor_members WHERE id = $memberId FOR UPDATE; -- level 3
  if !target or target.vendor_id != $vendorId -> ROLLBACK; 404
  if target is an owner -> ROLLBACK; 409 OWNERSHIP_TRANSFER_REQUIRED

  -- H3: reactivation is a conditional transition, not an unconditional write.
  -- The current status is re-read under the row lock first (for the error map),
  -- and the UPDATE itself repeats the expected source state.
  if target.status != 'SUSPENDED':
      ACTIVE    -> ROLLBACK; 409 ALREADY_MEMBER
      INVITED   -> ROLLBACK; 409 MEMBERSHIP_STATE_INVALID
      REMOVED   -> ROLLBACK; 409 MEMBERSHIP_STATE_INVALID
      otherwise -> ROLLBACK; 409 MEMBERSHIP_STATE_INVALID
  reactivated = UPDATE vendor_members
                   SET status = 'ACTIVE', suspended_at = NULL
                 WHERE id = target.id
                   AND vendor_id = $vendorId
                   AND status = 'SUSPENDED'
                 RETURNING id;
  if reactivated.rowCount != 1:
      ROLLBACK
      re-read the membership under the still-held lock
      ACTIVE  -> 409 ALREADY_MEMBER
      else    -> 409 MEMBERSHIP_STATE_INVALID      -- never force the update

  -- Role assignment instead requires a locked target in ACTIVE source state;
  -- a non-ACTIVE target is rejected with 409 MEMBERSHIP_STATE_INVALID and no
  -- grant row is written. It validates every requested role against $vendorId
  -- and rejects is_owner (409 ROLE_NOT_ASSIGNABLE / OWNER_ROLE_RESERVED),
  -- then replaces the target's non-owner grants inside a conditional claim:
  -- UPDATE vendor_members SET status = 'ACTIVE'
  --  WHERE id = target.id AND vendor_id = $vendorId AND status = 'ACTIVE'
  --  RETURNING id;  -- rowCount must be 1
  -- DELETE FROM vendor_member_roles WHERE vendor_member_id = target.id;
  -- INSERT INTO vendor_member_roles (vendor_id, vendor_member_id, vendor_role_id,
  --                                  assigned_by_user_id)
  --   VALUES ($vendorId, target.id, $roleId, $actorId);
COMMIT
```

Reactivation changes no User foreign key; role assignment inserts rows whose
`assigned_by_user_id` references `users`. Both take the `users FOR KEY SHARE`
first: reactivation for status serialization only, role assignment for status
serialization and FK ordering. The state transition itself is validated against
the table above; revision 6 does not change which transitions are legal, and
revision 10 makes the transition **enforce its own source state** (H3).

**Deactivation race.** For suspend/remove, deactivation (or administrative
suspension) never waits on the vendor lock held by the mutation, and the
mutation never waits on the user row; an already in-flight request may complete
after the account becomes `INACTIVE`, which is accepted because access only
decreases. For reactivate and role
assignment, deactivation and the mutation serialize on the actor's `users` row:
if deactivation commits first, the mutation returns `401 SESSION_REVOKED` (or
`403 ACCOUNT_SUSPENDED`) and changes nothing; if the mutation commits first, the
membership or grant becomes effective and deactivation afterwards leaves it in
place while revoking every session. No stale authorization decision can grant
access after deactivation.

---

## 11. RBAC model

### 11.1 Permission catalog (proposed)

Vendor permissions (stored in `vendor_permissions`):

| Key | Meaning |
| --- | --- |
| `vendor.read` | Read vendor profile |
| `vendor.update` | Update vendor profile/settings |
| `vendor.member.read` | List members, invitations, and roles |
| `vendor.member.manage` | Invite, cancel invitations, suspend/reactivate/remove non-owner members |
| `vendor.member.role.manage` | Assign/revoke non-owner roles |
| `vendor.role.read` | List roles and permissions |
| `vendor.role.manage` | Create/update/delete non-system roles and grants |
| `vendor.contractor_profile.read` | Read contractor profiles |
| `vendor.contractor_profile.manage` | Create/update contractor profiles |

Platform permissions (`platform_permissions`):

| Key | Meaning |
| --- | --- |
| `platform.vendor.read` | Read any vendor |
| `platform.vendor.manage` | Catalog permission for approve/suspend/activate vendors; **no Stage 3 endpoint exercises it** (vendor lifecycle is deferred, F4, §13) |
| `platform.user.read` | Read any user |
| `platform.user.manage` | Suspend/reactivate users |
| `platform.role.manage` | Manage platform roles and assignments; holders of this permission are the last-administrator invariant (§18.6) |
| `platform.audit.read` | Reserved for the future audit log |

### 11.2 Default role templates (copied per vendor at creation)

| Role | `isSystem` | `isOwner` | Permissions |
| --- | --- | --- | --- |
| `OWNER` | yes | yes | all vendor permissions (resolver bypass) |
| `ADMIN` | yes | no | everything except ownership operations |
| `MEMBER` | yes | no | `vendor.read`, `vendor.member.read`, `vendor.contractor_profile.read` |

Platform roles:

| Role | Permissions |
| --- | --- |
| `SUPER_ADMIN` | all platform permissions (including `platform.role.manage`; the catalog's vendor permission is inert until the deferred endpoint exists) |
| `SUPPORT` | `platform.vendor.read`, `platform.user.read` |

The catalog lists `platform.vendor.manage` so the permission model is complete for
a later stage, but no Stage 3 route requires it. A role holding it gains no
capability in Stage 3 because there is no vendor lifecycle endpoint (§13, F4).

### 11.3 Role and grant mutability (M4)

Revision 9 stated that system roles cannot be deleted or renamed but did not say
whether their **permission grants** may be edited. Revision 10 fixes the policy
explicitly and applies it everywhere:

| Role kind | `key` / `name` / `description` | Permission grants | Create / delete | Notes |
| --- | --- | --- | --- | --- |
| `OWNER` (`isSystem`, `isOwner`) | Immutable | **Immutable and not exposed** — no endpoint may add or remove a grant on the owner role | Never through the role API; provisioned only by `VendorProvisioningService` | The resolver bypasses grant lookup for OWNER, so a grant row would be meaningless and is rejected with `409 SYSTEM_ROLE_IMMUTABLE` |
| `ADMIN`, `MEMBER` (`isSystem`) | Immutable | **Immutable** — written only at provisioning from the versioned template | Never deleted | Changing a template requires a code change plus a reviewed data migration, not an admin call |
| Custom (`isSystem = false`) | Editable | Editable, subject to the catalog | Created/deleted by `vendor.role.manage` | `is_system` and `is_owner` are never accepted from the request body; a custom role is always both `false` |

Rules:

1. **System roles are immutable, including their grants.** No administrative
   operation may modify a system role's permissions. This is a deliberate
   security decision: `ADMIN` and `MEMBER` are the baseline every vendor is
   audited against, and a tenant administrator must not be able to widen a
   system role into a shadow owner role.
2. **OWNER protections apply to grants as well as CRUD.** The owner role cannot
   be created, renamed, deleted, or re-granted through the role API. Ownership
   changes happen only through the dedicated endpoints (§8), which never touch
   `vendor_role_permissions`.
3. **Custom roles are the only mutable kind.** Their permissions are drawn from
   the global catalog and validated against it; unknown keys are rejected with
   `409 ROLE_NOT_ASSIGNABLE` before any write.
4. **Every role/grant write is audited** by a `VENDOR_ROLE_CHANGED` or
   `VENDOR_ROLE_PERMISSIONS_CHANGED` event recorded after commit (§6.17). The
   event carries the actor, vendor, role id, change kind, and the added/removed
   catalog keys — never a token, email, or free text.
5. **Deleting a custom role is access-reducing for its holders** (the cascade
   removes `vendor_member_roles` rows), but it is still executed under the
   access-granting actor lock. Classifying some role writes as reducing and
   others as granting would create two lock sequences for one resource and a
   classification bug would be a privilege-escalation bug; one uniform sequence
   is simpler to verify.

### 11.4 Role and grant write contract (H4)

Creating, updating, or deleting a vendor role, and adding or removing a role's
permission grants, can increase a user's effective privileges. They are
therefore **access-granting** and follow the access-granting contract in §4.1,
not the pre-transaction guard decision alone:

```text
BEGIN
  -- level 1: the acting account must stay ACTIVE for the whole transaction
  actor = SELECT id, status FROM users WHERE id = $actorId FOR KEY SHARE;
  if !actor or actor.status = 'INACTIVE' -> ROLLBACK; 401 SESSION_REVOKED
  if actor.status = 'SUSPENDED'           -> ROLLBACK; 403 ACCOUNT_SUSPENDED

  -- level 2: tenant isolation + vendor lifecycle gate
  vendor = SELECT ... FROM vendors WHERE id = $vendorId FOR UPDATE;
  if !vendor -> ROLLBACK; 404 VENDOR_NOT_FOUND
  if vendor.status = 'INACTIVE' -> ROLLBACK; 404 VENDOR_NOT_FOUND  -- §13 read gate
  if vendor.status = 'SUSPENDED' -> ROLLBACK; 403 VENDOR_NOT_ACTIVE  -- §13 write gate

  -- level 3: actor membership and effective permission, re-read under the lock
  actorMember = SELECT ... FROM vendor_members
                  WHERE vendor_id = $vendorId AND user_id = $actorId;
  if !actorMember or actorMember.status != 'ACTIVE'
     -> ROLLBACK; 403 VENDOR_PERMISSION_DENIED
  if NOT hasVendorPermission(actorMember.id, 'vendor.role.manage')  -- same transaction
     -> ROLLBACK; 403 VENDOR_PERMISSION_DENIED

  -- level 4: the role row, inside this vendor
  role = SELECT ... FROM vendor_roles
           WHERE id = $roleId AND vendor_id = $vendorId FOR UPDATE;
  if !role -> ROLLBACK; 404 ROLE_NOT_FOUND
  if role.is_owner -> ROLLBACK; 409 SYSTEM_ROLE_IMMUTABLE
  if role.is_system -> ROLLBACK; 409 SYSTEM_ROLE_IMMUTABLE

  -- mutation happens only after every check above passed
  -- INSERT / UPDATE / DELETE vendor_roles  (custom roles only)
  -- INSERT / DELETE vendor_role_permissions (custom roles only; catalog-validated)
COMMIT
-- VENDOR_ROLE_CHANGED / VENDOR_ROLE_PERMISSIONS_CHANGED after COMMIT (§6.17)
```

- The permission check is executed **inside** the transaction against the locked
  membership; a permission resolved by the guard before the transaction is not
  sufficient, because the actor's grants or status can change in between.
- `FOR KEY SHARE` conflicts with the `FOR UPDATE` taken by deactivation and
  administrative suspension (§12.8, §12.9), so a concurrent suspension either
  commits first (and this flow re-reads `SUSPENDED` and aborts) or waits until
  the role write has committed. A suspended actor can never complete a privilege
  change.
- No `auth_tokens`, `sessions`, or `session_tokens` lock appears in this flow, so
  it cannot form a cycle with refresh, logout, or deactivation.
- `vendor_role_permissions` writes are covered by the vendor lock (the composite
  FK includes `vendor_id`), so the FK check stays at the same or an earlier
  level (§4.1 rule 9).

### 11.5 Resolution algorithm (per request, per vendor)

1. Deny by default. Every route is authenticated unless marked `@Public()`.
2. Platform permission check (if required) reads `user_platform_roles` only.
3. Vendor permission check:
   - load `vendor_members` by `(vendorId, userId)` with `status = 'ACTIVE'`;
     otherwise `404 VENDOR_NOT_FOUND` (never leak existence to non-members).
   - if any assigned role has `isOwner = true` → allow every `vendor.*`
     permission (still never `platform.*`).
   - otherwise load `vendor_member_roles → vendor_role_permissions →
     vendor_permissions.key` and check the required key.
4. Ownership endpoints additionally require `assertActiveOwner()`; holding
   `vendor.role.manage` is not enough.
5. Role assignment input is validated against the same vendor's roles; the DB
   composite FK is the second line of defence.
6. No permission is ever read from the request body, query string, or JWT.

A permission grant is necessary but not sufficient for a mutation. The
access-granting team operations in §4.1 — including vendor role and grant
create/update/delete (§11.4) — repeat the actor's `users.status` check under
`FOR KEY SHARE` inside the transaction and re-resolve the required permission
from the locked membership. The access-reducing operations re-resolve the same
kind of permission from the locked membership and vendor-role tables under
`vendors FOR UPDATE`, but deliberately do not recheck `users.status` or take a
`users` lock. The guard's session check is an admission filter, never the
authorization for the write (§4.1, rule 10).

A single guard evaluates both kinds but through **separate code paths and
tables**; a vendor role can never satisfy a platform requirement.

### 11.6 Tenant isolation rules

- Every vendor-scoped service method takes `vendorId` as a required parameter and
  includes it in every `where` clause.
- `:vendorId` is validated as a UUID and cross-checked against the membership
  resolved by the guard.
- Controllers never receive a Prisma client; only module services do.
- Composite FKs make cross-tenant child rows impossible even if a service bug
  forgets a filter.
- Integration tests assert that vendor A cannot read or mutate vendor B
  resources and receives `404`, not `403`, for foreign IDs.

---

## 12. Authentication and session design

### 12.1 Tokens

| Token | Format | Lifetime | Storage |
| --- | --- | --- | --- |
| Access | JWT HS256 via `jose` | 15 min (config) | Client memory only; never persisted server-side |
| Refresh | 32 random bytes, base64url, opaque | 30 days idle, **90 days absolute** | SHA-256 hash in `session_tokens`; delivered to browsers in an HttpOnly cookie (§12.1), to non-browser clients in the response body |
| Invitation | 32 random bytes, base64url, opaque | 7 days | SHA-256 hash in `vendor_invitations` |
| Password reset | 32 random bytes, base64url, opaque | 30 min | SHA-256 hash in `auth_tokens` |
| Email verification | 32 random bytes, base64url, opaque | 24 h | SHA-256 hash in `auth_tokens` |

TTL rule (revision 3, correction 4): login sets
`expiresAt = now + AUTH_REFRESH_IDLE_TTL_DAYS` and
`absoluteExpiresAt = now + AUTH_SESSION_ABSOLUTE_TTL_DAYS`. Every rotation sets
`expiresAt = min(rotationTime + AUTH_REFRESH_IDLE_TTL_DAYS, absoluteExpiresAt)`
and never touches `absoluteExpiresAt`. Effective expiration is
`min(expiresAt, absoluteExpiresAt)`; the guard checks both plus `revokedAt`.
Defaults are 30 and 90 days, so an active session can slide for at most 90 days
while an idle one ends after 30.

Access-token claims: `sub`, `sid`, `typ: "access"`, `iss`, `aud`, `iat`, `exp`.
No roles or permissions: they are resolved per request from the database and
cannot go stale. No vendor id, tenant id, role, or permission claim is trusted
from the JWT (§11 tenant isolation rules).

**Runtime key authority.** The deployed process's validated environment values
(`AUTH_JWT_SECRET`, `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE`, and the CSRF/rate-limit
secrets in §15) are authoritative at runtime. Defaults and example values in this
document are design documentation only and never override a configured value; a
missing or invalid required production value stops startup (§15). This document
does not inspect any environment or claim that production keys are set.

**Refresh-token transport, browser storage, and CSRF (M3).** The client contract
is explicit; browser security never depends on unspecified client behaviour.

| Concern | Decision |
| --- | --- |
| Server-side transport mode | `AUTH_REFRESH_COOKIE_ENABLED=true` selects **cookie mode**; `false` selects **body mode**. The server selects the mode from validated startup configuration only, never from `User-Agent`, request headers, or whether a cookie happens to be present. Both login and refresh response shapes follow that one selected mode. |
| Browser transport | In cookie mode, the browser receives **HttpOnly cookie only**. `buildora_refresh` carries the same opaque token that would otherwise be in the body; the server stores only its SHA-256. JavaScript never reads it. A cookie-mode response body never contains `refreshToken`. |
| Browser storage | Cookie only. `localStorage` and `sessionStorage` are forbidden for refresh tokens (and for access tokens, which live in memory). |
| Cookie attributes | `HttpOnly`; `Secure` in production (required, startup validation); `SameSite=Strict` by default; `Path=/api/v1/auth`; **no `Domain` attribute** (host-only, so it is not sent to sibling subdomains); `Max-Age` equal to the remaining idle TTL and refreshed on every rotation. The absolute 90-day cap is enforced server-side and is never extended by the cookie. |
| Same-site deployment (default) | The web app and API share one registrable site (for example `app.example.com` and `api.example.com`, or one origin behind a proxy). `SameSite=Strict` by default is sufficient for the cookie to be sent on same-site `fetch`/XHR calls, and the CSRF control below is still required and still checked. Production evidence must record the exact configured `AUTH_REFRESH_COOKIE_SAME_SITE` value (`strict` or `lax`) and show it in the issued cookie. |
| Split-origin deployment | If the web app and API are on different registrable sites, `SameSite=None` together with `Secure` is required, because `Strict`/`Lax` cookies are not sent on cross-site requests. `AUTH_REFRESH_COOKIE_SAME_SITE=none` records the choice; production validation rejects `none` when `Secure` is off. This mode depends on the browser accepting a third-party cookie. Safari's ITP, Firefox's cookie restrictions, and Chrome's third-party cookie phase-out can block it; when the cookie is blocked the request arrives unauthenticated and refresh returns `401 INVALID_REFRESH_TOKEN`. **A split-origin browser deployment is therefore supported only when the target browser population accepts the third-party cookie, and that must be verified, not assumed.** The recommended deployment is same-site (a shared parent domain or a reverse proxy that serves `/api` from the web origin), which avoids the dependency entirely. |
| CSRF token delivery (F1) | The token is **not** stored in a non-HttpOnly cookie. It is derived server-side from the session id and the current refresh-token id with HMAC-SHA256 under `AUTH_CSRF_SECRET`, and returned in the response body: `csrfToken` on `POST /auth/login` and on every successful `POST /auth/refresh`. It therefore rotates with the refresh token, is bound to the session, and cannot be read by a cross-site attacker (the response is protected by CORS, and the value is never a cookie). |
| CSRF recovery after reload (F1) | The token is not persisted on the client beyond memory. After a page reload both the access token and the CSRF token are gone, but the HttpOnly refresh cookie remains. The client **must call `GET /auth/csrf` first** (cookie-authenticated, no CSRF header required, no state change) to obtain a token for the current refresh-token id, and only then call `POST /auth/refresh` with that token. This ordering is what avoids a circular dependency: `/auth/csrf` is the bootstrap endpoint and never requires the token it returns. On `403 CSRF_VALIDATION_FAILED` (for example a token from before a rotation) a client may call `GET /auth/csrf` once and retry the original request once; it must not loop. Cross-tab coordination is required: the token is per session/refresh-token, so tabs share it through `BroadcastChannel`/`SharedWorker` or a leader-tab refresh, and a tab that observes a rotation adopts the new token instead of refreshing again. A **lost refresh response** is different: the server rotated, the response never arrived, and the old cookie is now a consumed token. `/auth/csrf` cannot repair that session; the next refresh is correctly classified as reuse and the client must re-login (§12.4, M8). If the cookie is absent, expired, revoked, or hashes to a consumed token, `GET /auth/csrf` returns `401 INVALID_REFRESH_TOKEN` with no token body, changes no state, and does not consume the token; the client must re-login. |
| CSRF check | The only cookie-authenticated state-changing auth route is `POST /auth/refresh`; it requires (1) an exact `Origin` match against `AUTH_TRUSTED_ORIGINS` (`Referer` only when `Origin` is absent; anything else is rejected) **and** (2) an `X-CSRF-Token` header equal, in constant time, to the server-derived token for that session and refresh-token id. Missing, stale (from a previous rotation), or mismatched → `403 CSRF_VALIDATION_FAILED`, no state change, and the presented refresh token is **not** consumed. `GET /auth/csrf` is a cookie-authenticated read that returns the current token; it takes no CSRF header because it changes no state, and its body is readable only from an allowlisted origin by CORS. `POST /auth/logout` and `/auth/logout-all` are **not** cookie-authenticated: they require `Authorization: Bearer`, are not CSRF-reachable, and take no CSRF header. `SameSite` is defence in depth, not the only control. |
| Access token | `Authorization: Bearer`, memory only. It is never stored in a cookie, so normal protected endpoints are not CSRF-reachable. |
| CORS | Allowlist only (`AUTH_TRUSTED_ORIGINS`, which includes `WEB_APP_URL`), `credentials: true`, `Vary: Origin`, and `X-CSRF-Token` added to `allowedHeaders` in `configure-application.ts`. A wildcard origin with credentials is forbidden. `GET /auth/csrf` is readable only by an allowed origin; a cross-origin page cannot read the response body. |
| Non-browser clients | In body mode, send `{ refreshToken }` in the request body and store it in OS-provided secure storage (Keychain/Keystore/secret manager). Body mode responses contain `refreshToken` and never `csrfToken` or a refresh `Set-Cookie`. Body transport has no ambient credential and is therefore not a CSRF vector; no CSRF token is issued or required for it. It is still rate-limited and must not conflict with the production cookie-mode guards. |
| Mixed credential | A request that presents both the cookie and a body token is rejected with `400 VALIDATION_ERROR`; the server never guesses which one the caller meant. |
| Rotation and revocation | Every rotation sets a new refresh cookie and returns a new `csrfToken`; the old token value becomes invalid immediately because it is derived from the consumed refresh-token id. Logout and reuse detection clear the current refresh cookie (`Max-Age=0`, same `Path`/attributes) and revoke that session and its unconsumed tokens. A password **change** (`PATCH /users/me/password`) deliberately keeps the caller's current session and its refresh cookie valid; it revokes every **other** session and their unconsumed tokens, so those clients simply receive `401 SESSION_REVOKED` on their next refresh. A password **reset**, deactivation, suspension, and logout-all revoke **all** sessions and their unconsumed tokens; a browser with any of those sessions must re-login and cannot refresh. There is no CSRF cookie to clear, and the client discards its in-memory token when its session ends. |

`AUTH_REFRESH_COOKIE_ENABLED` defaults to **true** in development and test
(browser-first) and selects cookie mode; `false` selects body mode. Production
must set it **explicitly**: the browser-first deployment uses
`AUTH_REFRESH_COOKIE_ENABLED=true`, and a deployment that serves only non-browser
clients may set it to `false`. Production startup refuses to infer the value.
Cookie mode requires `AUTH_CSRF_SECRET`, `AUTH_TRUSTED_ORIGINS`, and
`AUTH_REFRESH_COOKIE_SECURE=true`; body mode requires none of the cookie-only
CSRF/Secure values but must never cause a `Set-Cookie` or a JS-readable
`csrfToken` to be emitted (§15, §24). Tests that exercise body transport must set
`AUTH_REFRESH_COOKIE_ENABLED=false` explicitly rather than relying on the
default.

**Logout guard exception (M1).** `JwtAuthGuard` rejects a revoked session for
every route **except** `POST /auth/logout`, which is annotated with the
route-scoped `@AllowRevokedSession()` marker. That marker relaxes only the
session-state check of that one handler; it never relaxes signature, `iss`/`aud`,
`exp`, or session lookup, and it is not honoured on any other route. The
idempotency contract and its exact semantics are in §12.5.

`JwtAuthGuard` verifies signature + `iss`/`aud`/`exp`, then loads the session by
`sid` and rejects it when `revokedAt IS NOT NULL`, `now >= expiresAt`, or
`now >= absoluteExpiresAt`. This makes logout and deactivation effective
immediately instead of after 15 minutes. The guard does not read `users.status`:
deactivation and administrative suspension revoke every session in the same
transaction that changes the status, so the session check is the account gate.
Access-granting team mutations repeat the status check under a user lock (§4.1).

`@nestjs/jwt` is deliberately **not** used (CommonJS `jsonwebtoken` dependency
and prior Vercel ESM interop issues). `jose` is ESM-native.

### 12.2 Login

```text
normalize email
candidate = findUnique(email)
if !candidate:
    verify(password, dummyHash)            -- equalize timing for unknown emails
    -> 401 INVALID_CREDENTIALS
BEGIN
  user = SELECT ... FROM users WHERE id = candidate.id FOR UPDATE;  -- §4.1 level 1
  if !user -> ROLLBACK; 401 INVALID_CREDENTIALS
  if !verify(password, user.passwordHash) -> ROLLBACK; 401 INVALID_CREDENTIALS
  if user.status == SUSPENDED -> ROLLBACK; 403 ACCOUNT_SUSPENDED
  reactivating = user.status == INACTIVE
  if reactivating:
      status = ACTIVE, deactivatedAt = null
      -- same transaction, users -> auth_tokens -> sessions -> session_tokens
      UPDATE auth_tokens SET revoked_at = now()
       WHERE user_id = user.id AND consumed_at IS NULL AND revoked_at IS NULL;
  enforce max sessions (revoke least-recently-active, with their tokens;
                        ties: lastActiveAt, then createdAt, then session id)
  create Session (expiresAt = now + idleTtl,
                  absoluteExpiresAt = now + absoluteTtl)
  create first SessionToken (hash of new refresh token,
                             expiresAt = min(now + idleTtl, absoluteExpiresAt))
  update lastLoginAt
COMMIT
-- cookie mode:  { user, accessToken, csrfToken, expiresIn } + Set-Cookie
-- body mode:    { user, accessToken, refreshToken, expiresIn }
```

- The CSRF token is computed inside the login transaction from the new session id
  and the first refresh-token id, after both ids exist; it is returned in the
  body and never written to a cookie (F1, §12.1). It is not a bearer credential:
  by itself it authorizes nothing.
- A cookie-mode response never contains `refreshToken`; a body-mode response never
  contains `csrfToken` or a refresh `Set-Cookie`, because body transport has no
  ambient credential and therefore no CSRF exposure. The server derives the shape
  from the selected configuration mode, not from client-supplied hints.

- The user row is locked before any session or token write, matching §4.1 and
  serializing login with deactivation, password change, and auth-token issuance.
  The password is verified against the locked row, so a concurrent password
  change cannot authenticate an old password.

- Password verification runs even for unknown emails against a dummy Argon2id
  hash, so timing does not reveal account existence.
- Messages are identical for unknown email and wrong password.
- Reactivation happens inside the login transaction and never restores old
  sessions or tokens; those rows stay revoked and their hashes are never
  reissued. It also revokes every live password-reset and email-verification
  `auth_tokens` row in the same transaction (revision 10.4, decision 62), so a
  token issued before deactivation cannot be used after the user logs back in.
  Ordinary login of an already-`ACTIVE` account does not add this revocation
  work.

### 12.3 Session activity (`lastActiveAt`)

- The max-session eviction order is deterministic: ascending `lastActiveAt`, then
  ascending `createdAt`, then ascending session id (decision 63, revision 10.4).
  Equal activity timestamps therefore have one specified victim.
- Written on login and on every refresh rotation.
- On authenticated requests, the guard updates the column at most once per
  `AUTH_SESSION_TOUCH_INTERVAL_SECONDS` (default 300) with a conditional update
  (`WHERE id = ? AND revoked_at IS NULL`). Requests inside the window perform no
  write.
- This is a bounded, awaited write (no fire-and-forget), so it cannot be lost in
  a serverless freeze and cannot add a write to every API call.
- `lastActiveAt` is the LRU key for the max-session policy and the display value
  in a future session list. It is explicitly **not** a precise per-request audit
  trail.

### 12.4 Refresh validation and rotation

Reuse, revocation, and expiry are **three different outcomes** (revision 3,
correction 1) and are checked in this exact order:

| # | Condition | Response | Reuse? |
| --- | --- | --- | --- |
| 1 | Hash not found | `401 INVALID_REFRESH_TOKEN` | no |
| 2 | `token.consumedAt != null` | `401 TOKEN_REUSE_DETECTED` | **yes** |
| 3 | `session.revokedAt != null` | `401 SESSION_REVOKED` | no |
| 4 | `token.revokedAt != null` and `consumedAt == null` | `401 SESSION_REVOKED` | no |
| 5 | Token, idle session, or absolute deadline expired | `401 SESSION_EXPIRED` | no |
| 6 | Valid, unconsumed, non-revoked token | Rotate | no |

`consumedAt != null` means the token was already used for a successful rotation.
`revokedAt != null` with `consumedAt == null` means the token was invalidated
without ever being used (logout, password change, deactivation, admin action).
Presenting that token is **not** reuse; it belongs to a revoked session and gets
`SESSION_REVOKED`. A consumed token is always classified as reuse, even when its
session was also revoked afterwards, because rule 2 precedes rule 3.

Session expiry is not revocation: an expired session is not stamped with
`revokedAt`, and no security event is emitted for rule 5.

```text
hash = sha256(presentedToken)
token = sessionToken.findUnique({ where: { tokenHash: hash }, include: { session } })

if !token                                              -> 401 INVALID_REFRESH_TOKEN
if token.consumedAt != null                            -> reuse path
if token.session.revokedAt != null                     -> 401 SESSION_REVOKED
if token.revokedAt != null                             -> 401 SESSION_REVOKED
if token.expiresAt <= now
   or session.expiresAt <= now
   or session.absoluteExpiresAt <= now                  -> 401 SESSION_EXPIRED

-- reuse path
BEGIN
  if AUTH_REVOKE_ALL_SESSIONS_ON_REUSE:
      SELECT id FROM users WHERE id = token.session.userId FOR UPDATE;  -- §4.1 level 1
  revokeSession(sessionId, TOKEN_REUSE)                -- idempotent; revokes its unconsumed tokens
  if AUTH_REVOKE_ALL_SESSIONS_ON_REUSE:
      revokeEverySession(token.session.userId)         -- user lock already held
COMMIT
securityEventRecorder.record(REFRESH_TOKEN_REUSE, ...) -- separate transaction, best effort
-> 401 TOKEN_REUSE_DETECTED

-- rotation path
BEGIN
  if AUTH_REVOKE_ALL_SESSIONS_ON_REUSE:
      SELECT id FROM users WHERE id = token.session.userId FOR UPDATE;  -- §4.1 level 1
  SELECT ... FROM sessions WHERE id = $sessionId FOR UPDATE;  -- serialize with revocation
  re-read the token; apply rules 2-5 again now that the session is locked
  if consumed      -> revoke this session (and every session when the flag is on),
                      COMMIT, record event, -> 401 TOKEN_REUSE_DETECTED
  if revoked/expired -> ROLLBACK; return SESSION_REVOKED / SESSION_EXPIRED
  newId = uuidv7()
  create SessionToken(newId, sessionId, sha256(newRaw),
                      expiresAt = min(now + idleTtl, absoluteExpiresAt))
  claim = updateMany({
    where: { id: token.id, consumedAt: null, revokedAt: null, expiresAt: { gt: now } },
    data:  { consumedAt: now, replacedByTokenId: newId },
  })
  if claim.count == 0:
      ROLLBACK
      re-read the token and apply rules 2-5 (in practice it was consumed by the
      winner -> reuse path; it may also have been revoked or expired)
  update Session: expiresAt = min(now + idleTtl, absoluteExpiresAt),
                  lastActiveAt = now
COMMIT
-- cookie mode:  { accessToken, csrfToken, expiresIn } + rotated Set-Cookie
-- body mode:    { accessToken, refreshToken, expiresIn }
```

- The session row is locked **before** any token write, and the fast-path checks
  are repeated inside the lock. Rotation and revocation therefore use the same
  lock order (session row → `session_tokens` rows): a logout, password change, or
  deactivation either commits entirely before the rotation (the re-check fails)
  or entirely after it (the new token is part of the revoked set). No live token
  can be left behind in a revoked session.
- With `AUTH_REVOKE_ALL_SESSIONS_ON_REUSE=true`, **both** refresh paths acquire
  the `users` row before the `sessions` row (§4.1). The flag is read once at
  startup and must be identical on every instance, so `users` and `sessions` are
  never acquired in opposite orders. With the default `false`, refresh takes only
  `sessions → session_tokens` and never escalates to `users`.
- The conditional update is still the atomic claim; only one concurrent request
  can consume a given token. The loser's inserted token is rolled back by the
  transaction, so no orphan token exists.
- The revocation transaction commits **before** the `SecurityEvent` attempt
  (correction 3). A failed event insert never reverses the revocation and never
  changes the response; it only emits a structured fallback log.
- Reuse revokes **only the affected session** by default (decision #23). The
  account-wide policy is a documented, opt-in flag; it is not the default
  because it lets anyone holding an old token log the user out everywhere.
- Access tokens for other sessions are unaffected. Access tokens of the revoked
  session fail on the next request because the guard checks session state.
- No refresh token is ever returned twice; clients must store the latest value.
- A browser rotation also returns a new `csrfToken` derived from the **new**
  refresh-token id (F1). The previous token fails the constant-time comparison
  immediately, so a tab that missed the rotation receives
  `403 CSRF_VALIDATION_FAILED` and must call `GET /auth/csrf` (not refresh with a
  stale token). Single-flight and cross-tab coordination are what prevent that
  outcome in normal operation (§12.1).
- `AUTH_REVOKE_ALL_SESSIONS_ON_REUSE` is evaluated inside the same revocation
  transaction, and when it is enabled the `users` row is locked first, so the
  account-wide variant is equally atomic and cannot deadlock with password
  change or deactivation.

#### Concurrent refresh and benign retries (M8)

**Current security behaviour.** Rotation is a single-use claim: the presented
token is consumed, its successor is inserted, and both facts commit together
under the session row lock. Presenting a token whose `consumedAt` is set is
classified as reuse (rule 2) before any revocation or expiry check, and the
reuse path revokes the session and all its unconsumed tokens. There is no
idempotent replay: the same token presented twice produces exactly one `200` and
one `401 TOKEN_REUSE_DETECTED`, and the session ends up revoked. That is correct
for theft detection and hostile for a benign retry.

**The benign double-submit scenario.** Two shapes occur in practice:

1. **Parallel requests** — two tabs, a React strict-mode double effect, or a
   retry wrapper fire `POST /auth/refresh` with the same cookie at the same
   time. The second request loses the claim and is classified as reuse.
2. **Lost response** — the first request rotated successfully but the response
   never reached the client. The client still holds the old token, retries, and
   is classified as reuse.

In both cases the server sees only "a consumed token was presented". It cannot
distinguish a retry from an attacker replaying a stolen token, because the
attacker's request is byte-for-byte the same shape.

**Options evaluated.**

| Option | Security effect | Why accepted or rejected |
| --- | --- | --- |
| Strict detection + client single-flight (selected) | Maximum: every replay is treated as theft | Rejected retries cost a re-login. Simple, no new state, no weakened invariant. |
| Grace window that returns the **same** refresh token | None if implemented correctly | **Impossible**: only the SHA-256 hash is stored (decision #10, §6.3). Returning the same raw token would require persisting it, which the architecture forbids. |
| Grace window that **forks** the chain (a consumed token may mint a second successor) | Two live tokens exist for one session during the window; a stolen token replayed inside the window yields a valid session | **Rejected**: it converts theft detection into a timing race and breaks the "one live token per session" property the reuse logic depends on. |
| Encrypted server-side response cache keyed by an idempotency key | Strong if the key is unguessable | **Rejected for Stage 3**: it introduces a new secret-at-rest surface and a second token store, which contradicts "raw secrets are never persisted" and adds an un-audited component for a rare event. |
| Client-generated idempotency key with a cached *hash* only | Prevents double-spend but cannot return the token the client never received | Does not solve the lost-response case, so it adds complexity without removing the re-login. |

**Decision.** Strict reuse detection remains the only mode. No grace window, no
replay cache, and no configuration flag that weakens it. The cost is paid on the
client, which is where the race originates:

- **Single-flight is mandatory.** A browser client must keep at most one refresh
  request in flight per session per browsing context, and coordinate across tabs
  (a `BroadcastChannel`/`SharedWorker` lock or an equivalent leader election).
  Subsequent 401s while a refresh is in flight wait for that result instead of
  starting another refresh.
- **Persist before use.** A body-transport client must durably store the rotated
  token before issuing any other authenticated request. A cookie client gets this
  for free because the browser applies `Set-Cookie` atomically with the response.
- **Treat `TOKEN_REUSE_DETECTED` as terminal.** Clear local session state and
  require a fresh login. Never retry the rejected token, and never "downgrade" to
  the previous token.
- **No automatic infinite retry.** A refresh retry is allowed only for transport
  failures (network error, 5xx) where the request may not have reached the
  server; it must reuse the same in-flight promise, not the old token after a
  `401`.

**Trade-off, stated plainly.** A lost rotation response ends the session and
requires re-login. That is a rare event (the response is small and the request
is only issued near access-token expiry) and it fails closed. The alternative
options all reduce theft detection, and the architecture does not trade that for
convenience.

**Genuine reuse stays detectable.** Nothing in this policy narrows the detection
window: any consumed token presented again, at any age, triggers the reuse path.
`consumedAgeMs` is stored in the `SecurityEvent` metadata (§6.17) so operators can
distinguish a probable retry (milliseconds) from a probable theft (hours), but
the **response and the revocation are identical** in both cases. Telemetry never
changes behaviour.

**Concurrency tests** are specified in §20: two concurrent refreshes with one
token, a sequential retry of a consumed token, a lost-response simulation, and a
cross-session check proving that only the affected session is revoked by default.

### 12.5 Logout, password changes, and revocation

| Action | Effect |
| --- | --- |
| `POST /auth/logout` | Revoke current session (`LOGOUT`) and all its unconsumed tokens. Idempotent 200 while the presented access token is still valid (§12.5.1). Clears the refresh cookie. |
| `POST /auth/logout-all` | Revoke every non-revoked session of the user (`LOGOUT_ALL`). |
| `PATCH /users/me/password` | Verify current password, update hash + `passwordChangedAt`, revoke all **other** sessions (`PASSWORD_CHANGED`) and any outstanding password-reset token. |
| `POST /auth/reset-password` | Consume reset token, update hash + `passwordChangedAt`, revoke **all** sessions (`PASSWORD_RESET`), invalidate outstanding reset tokens. |
| `DELETE /users/me` | Set `INACTIVE` + `deactivatedAt`, revoke all sessions (`ACCOUNT_DEACTIVATED`) in one transaction; the last-platform-administrator guard applies (§12.8, F2). |
| Admin suspension (§12.9) | Set `SUSPENDED` + `suspendedAt`, run the ownership guard with the target excluded and the last-platform-administrator guard, revoke all sessions (`ADMIN_ACTION`) and all outstanding `AuthToken` rows in the order: `users → vendors (remaining-owner guard) → platform_roles (last-administrator guard) → auth_tokens → sessions → session_tokens`. |

Revoking a session always stamps `revokedAt`/`revokedReason` and revokes its
unconsumed `SessionToken` rows. Rows are never deleted, so a token presented
after revocation is still recognized: a previously **consumed** token is reuse
(`TOKEN_REUSE_DETECTED`), while a **revoked-but-unconsumed** token returns
`SESSION_REVOKED` (§12.4). Any security event associated with a revocation is
recorded after the revocation transaction commits, never inside it (§6.17).

#### 12.5.1 Logout idempotency (M1)

Revision 9 described `POST /auth/logout` as idempotent while `JwtAuthGuard`
rejected every revoked session. A client repeating logout with the same access
token therefore received `401 SESSION_REVOKED` instead of the documented `200`.
Two different questions had been conflated: *is this caller allowed to reach this
handler?* and *is this session still active?*

**Resolution.** Admission is separated from session state for exactly one route:

| Layer | Behaviour on `POST /auth/logout` |
| --- | --- |
| Signature, `iss`, `aud`, `exp` | Verified exactly as everywhere else. A malformed token, wrong secret, or wrong issuer/audience → `401 INVALID_ACCESS_TOKEN` (no session lookup is reached); an expired token → `401 ACCESS_TOKEN_EXPIRED`. `SESSION_REVOKED` is never used for a JWT that failed verification (F10, §14). |
| Session lookup by `sid` | Performed. Session row not found (unknown id, or pruned after the retention window) → `401 SESSION_REVOKED`. |
| Session revoked / expired | **Accepted.** The handler still runs; it receives `{ userId: sub, sessionId: sid }` and does not receive any other capability. |
| Handler effect | `UPDATE sessions SET revoked_at = now(), revoked_reason = 'LOGOUT' WHERE id = $sid AND user_id = $sub AND revoked_at IS NULL` (idempotent by construction), then revoke that session's unconsumed `SessionToken` rows. Zero affected rows is a normal, successful outcome. |
| Response | `200 { loggedOut: true }` on the first call and on every repeat while the access token is signature-valid and unexpired. The refresh cookie is cleared in both cases; the CSRF token is not a cookie, and the client discards it. |
| Side effects | No `lastActiveAt` touch, no `SecurityEvent`, no new token. A repeat logout writes nothing. |

**How it cannot weaken authentication.** The relaxation is a **route-scoped
marker** (`@AllowRevokedSession()`) read from handler metadata by the guard. It
cannot be requested by a header, a query parameter, or the token body, and it is
applied to one method only; every other route keeps the strict check. The relaxed
path can do exactly one thing — set `revoked_at` on the session id contained in
its own signature-valid token, for the user in the same token — so a stolen
*already-revoked* access token gains nothing it did not already have (the session
is already dead) and cannot read data, mint tokens, or touch another session.
`logout-all` is deliberately **not** relaxed: it is an account-wide action that
requires a live session, and a repeat call correctly returns `401
SESSION_REVOKED` once the account has no live session left.

**Bounded idempotency.** The window is the access-token lifetime (15 minutes by
default). After the token expires the client no longer has an authenticatable
identity and receives `401 ACCESS_TOKEN_EXPIRED`; there is nothing left to make
idempotent because the user is already logged out. Idempotency is never promised
across token expiry or after the session row has been pruned.

#### 12.5.2 Password policy and DTO validation (M6)

The acceptance policy is deliberately separate from the Argon2 parameters. Argon2
decides how expensive a guess is; this policy decides what a client may submit.

| Rule | Value |
| --- | --- |
| Minimum length | **12** Unicode code points (`AUTH_PASSWORD_MIN_LENGTH`) |
| Maximum length | **128** Unicode code points (`AUTH_PASSWORD_MAX_LENGTH`) |
| Normalization | NFC before hashing and before verification, applied identically in register, change, reset, and login |
| Trimming | **Never.** Leading/trailing whitespace is significant and is stored as typed |
| Composition rules | **None.** No forced upper/lower/digit/symbol classes. Length is the lever (NIST SP 800-63B rationale); arbitrary composition rules push users toward predictable patterns without adding entropy |
| Rejected input | Fewer than 12 or more than 128 code points, NUL, C0 control characters, non-string values → `400 PASSWORD_POLICY_VIOLATION` before any hashing |
| Over-size protection | The 128-cap is enforced **before** Argon2 runs, so a multi-megabyte body cannot turn into a CPU/memory denial of service |
| Applies to | `POST /auth/register`, `PATCH /users/me/password` (`newPassword`), `POST /auth/reset-password` (`newPassword`). `currentPassword` is only bounded by the 128-cap |
| Login | The policy is **not** re-applied as a business rule. Input longer than 128 is rejected with `400 PASSWORD_POLICY_VIOLATION`; a shorter value cannot match a stored hash and follows the normal `401 INVALID_CREDENTIALS` path (with the dummy hash for unknown emails), so login does not become a policy oracle |

Implementation notes:

- DTOs use `@IsString()` and a code-point-aware length validator for both
  bounds (for example a custom validator counting `Array.from(value).length`
  after NFC normalization), together with the existing global `ValidationPipe`
  (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`,
  `validationError: { target: false, value: false }` is already configured) so a
  rejected value is never echoed back in the error. Generic
  `@MinLength`/`@MaxLength` decorators are not normative here and must not be
  used if their implementation counts UTF-16 code units; a valid 128-code-point
  password containing supplementary characters must not be rejected by an
  earlier code-unit check.
- The service re-checks the same bounds and the control-character rule before
  hashing; the DTO is not the only enforcement point. The service count is the
  authoritative check and is an explicit Unicode code-point count (for example
  `Array.from(value).length`, not UTF-16 code-unit length or byte length) after
  NFC normalization and before any `PasswordHasher` call. This document does not
  assume any third-party validator's counting unit; the implementation must
  verify that the selected DTO validator counts code points and cannot reject a
  value the service accepts under the 12/128 code-point policy.
- **Credential-bearing log paths (revision 10.3, D1).** The architecture requires
  an explicit, complete deny-by-default serializer/redaction policy for every
  credential representation. At minimum, the Pino redaction paths must include
  `req.body.password`, `req.body.newPassword`, `req.body.currentPassword`,
  `req.body.token`, `req.body.refreshToken`, `req.headers.authorization`,
  `req.headers.cookie`, `req.headers['x-csrf-token']`, and
  `res.headers['set-cookie']`. Header aliases (`Authorization`, `Cookie`,
  `X-CSRF-Token`, `Set-Cookie`) and body aliases (`password`,
  `currentPassword`, `newPassword`, `token`, `refreshToken`, `csrfToken`,
  `accessToken`, and any nested/renamed response alias) are all denied. The
  endpoint set covered by this requirement is every auth route
  (`/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/csrf`,
  `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email`,
  `/auth/resend-verification`, `/auth/logout`, `/auth/logout-all`) plus every
  invitation route that carries a token. If request or response bodies are
  serialized, the redaction set must include the response aliases listed above.
  The serializers must omit raw `Authorization`, `Cookie`, `X-CSRF-Token`, and
  `Set-Cookie` values rather than log and then mask
  them; no handler may log a raw password, reset/verification token, refresh
  token, access token, CSRF token, or session cookie. This is an architectural
  requirement, not a claim about the current runtime: revision 10.2.2 did not
  enumerate these paths, and this review did not inspect or execute the actual
  logger. Implementation-level Pino configuration, serializer behavior, and
  log-output evidence remain an external implementation audit requirement (§24).
  A missing or incomplete redaction requirement is a specification defect; an
  actual runtime credential exposure has **not** been verified by this document.
- `ARGON2_MEMORY_KIB`, `ARGON2_TIME_COST`, and `ARGON2_PARALLELISM` are unrelated
  to this table. They are validated at startup and recorded in the PHC string;
  this revision does not change them.
- Breach-corpus checks (Pwned Passwords or equivalent) are **out of scope** for
  Stage 3; adding one later is a separate decision and does not change the length
  policy.
- The same policy applies to a password set through support tooling; there is no
  "admin can set a shorter password" path.

`PATCH /users/me/password` uses the global order `users → auth_tokens →
sessions → session_tokens` (§4.1):

```text
BEGIN
  user = SELECT ... FROM users WHERE id = $userId FOR UPDATE;
  if !verify(currentPassword, user.passwordHash) -> ROLLBACK; 401 INVALID_CREDENTIALS
  UPDATE users SET password_hash = $newHash, password_changed_at = now();
  UPDATE auth_tokens SET revoked_at = now()
    WHERE user_id = $userId AND type = 'PASSWORD_RESET'
      AND consumed_at IS NULL AND revoked_at IS NULL;
  UPDATE sessions SET revoked_at = now(), revoked_reason = 'PASSWORD_CHANGED'
    WHERE user_id = $userId AND id <> $currentSessionId AND revoked_at IS NULL;
  UPDATE session_tokens SET revoked_at = now()
    WHERE session_id IN (
      SELECT id FROM sessions WHERE user_id = $userId AND id <> $currentSessionId)
      AND consumed_at IS NULL AND revoked_at IS NULL;
COMMIT
```

The caller's current session stays valid; every other session and every
outstanding password-reset token is invalidated atomically.

`POST /auth/logout-all` locks the user row first (`users → sessions →
session_tokens`) because it revokes more than one session; a plain `logout`
touches only its own session and therefore needs only `sessions →
session_tokens` (§4.1). Administrative suspension (§12.9) reuses the deactivation
order (`users → vendors → platform_roles → auth_tokens → sessions →
session_tokens`); revoking sessions before locking the user row, or taking the
user lock after a vendor lock, is forbidden.

### 12.6 Password recovery and enumeration

- `POST /auth/forgot-password` always returns `202` with the same body, whether
  or not the email exists. It creates and emails a token only for an `ACTIVE`
  account (§6.4); `INACTIVE` and `SUSPENDED` accounts take the ineligible branch.
- **Timing mitigation (revision 4, correction 4):**
  ```text
  started = monotonicNow()
  email = normalize(body.email)
  user = findUnique(email)
  if user and user.status = 'ACTIVE':
      token = issueResetToken(user.id)          -- §6.4; own transaction
      await sendPasswordReset(user, token)      -- existing retry budget; no lock held
  else:
      -- no token, no email, no provider call
  await waitUntil(started + FLOOR + random(0..JITTER))
  return 202 { message: "If an account exists, a reset link was sent." }
  ```
  - `AUTH_FORGOT_PASSWORD_FLOOR_MS` (default 750) applies to **both** branches,
    including the ineligible branch and a fast email failure.
    `AUTH_FORGOT_PASSWORD_JITTER_MS` (default 250) adds bounded randomness on
    top. The wait is bounded by floor + jitter.
  - The floor removes the cheap "no email was sent" fast path that is otherwise a
    strong existence oracle. It costs under a second on an endpoint already
    limited to 3 requests per 15 minutes per IP and per normalized email.
  - **Residual risk:** when delivery exceeds the floor (slow provider, 429
    backoff, retries up to 35 s), the eligible request remains measurably slower.
    Jitter raises the noise floor but cannot remove this. A synchronous
    architecture cannot guarantee identical timing. Only an outbox/queue with
    asynchronous delivery decouples the response from delivery completely, and
    that is explicitly out of scope. This is a partial, documented mitigation,
    not a claim of constant-time behaviour.
  - No email is sent for a non-existent or non-`ACTIVE` account: sending to
    arbitrary addresses would enable provider abuse and cost without improving
    the guarantee.
  - The email call happens after the issuance transaction commits; no row lock or
    transaction is held during delivery (§4.1, §16).
- **Reset consumption** locks the user before the token (§4.1):
  ```text
  lookup = SELECT * FROM auth_tokens
             WHERE token_hash = sha256(body.token) AND type = 'PASSWORD_RESET';
  if !lookup -> 400 INVALID_TOKEN
  BEGIN
    user = SELECT ... FROM users WHERE id = lookup.user_id FOR UPDATE;
    token = SELECT ... FROM auth_tokens WHERE id = lookup.id;   -- re-read
    if !token -> ROLLBACK; 400 INVALID_TOKEN
    if token.consumed_at != NULL or token.revoked_at != NULL
       or token.expires_at <= now()
       or (user.password_changed_at != NULL
           and token.created_at <= user.password_changed_at)
        -> ROLLBACK; 400 INVALID_TOKEN
    claimed = UPDATE auth_tokens SET consumed_at = now()
      WHERE id = token.id AND consumed_at IS NULL
        AND revoked_at IS NULL AND expires_at > now();
    if claimed = 0 -> ROLLBACK; 400 INVALID_TOKEN
    UPDATE users SET password_hash = $newHash, password_changed_at = now()
      WHERE id = user.id;
    UPDATE auth_tokens SET revoked_at = now()
      WHERE user_id = user.id AND type = 'PASSWORD_RESET'
        AND consumed_at IS NULL AND revoked_at IS NULL;
    UPDATE sessions SET revoked_at = now(), revoked_reason = 'PASSWORD_RESET'
      WHERE user_id = user.id AND revoked_at IS NULL;
    UPDATE session_tokens SET revoked_at = now()
      WHERE session_id IN (SELECT id FROM sessions WHERE user_id = user.id)
        AND consumed_at IS NULL AND revoked_at IS NULL;
  COMMIT
  ```
  The conditional update is the single-use claim; the pre-checks only decide the
  generic response. A user row is locked **before** the token is touched, so this
  flow can never wait for a token row while holding a token lock and then ask for
  the user row. Concurrent issuance either commits before the reset (its token is
  superseded → `400`) or after it (it issues a token for the new password), and
  the reset never accepts a token created before `passwordChangedAt`.
- `POST /auth/reset-password` always returns the same `400 INVALID_TOKEN` for an
  unknown, expired, consumed, or superseded token. It never reveals whether the
  account exists or which condition failed.
- `POST /auth/register` with an existing email returns
  `409 EMAIL_ALREADY_REGISTERED` (accepted trade-off from decision #3).
- Rate limits combine per-IP and per-normalized-email counters, so one noisy IP
  cannot lock out an unrelated account and one account cannot be spammed from
  many IPs. The existing `RateLimitService` is an in-process fixed-window map and
  is **not** sufficient on its own: on Vercel every instance keeps its own
  counters (the foundation README records this as an accepted MVP limitation).
  Revision 10 defines the distributed strategy, the invitation-specific limits,
  and the platform-edge controls that must exist before production in §12.10.
  No WAF configuration exists today; §12.10 lists it as an external action with
  an owner and required evidence rather than assuming it.

### 12.7 Email verification

- Registration creates an `EMAIL_VERIFICATION` token and sends a link.
- `POST /auth/verify-email` consumes it and sets `emailVerifiedAt` (idempotent
  for an already-verified account with a valid token). It follows the global
  order `users → auth_tokens` (§4.1):
  ```text
  lookup = SELECT * FROM auth_tokens
             WHERE token_hash = sha256(body.token) AND type = 'EMAIL_VERIFICATION';
  if !lookup -> 400 INVALID_TOKEN
  BEGIN
    user = SELECT ... FROM users WHERE id = lookup.user_id FOR UPDATE;
    token = SELECT ... FROM auth_tokens WHERE id = lookup.id;   -- re-read
    if !token -> ROLLBACK; 400 INVALID_TOKEN
    if token.consumed_at != NULL or token.revoked_at != NULL
       or token.expires_at <= now() -> ROLLBACK; 400 INVALID_TOKEN
    claimed = UPDATE auth_tokens SET consumed_at = now()
      WHERE id = token.id AND consumed_at IS NULL
        AND revoked_at IS NULL AND expires_at > now();
    if claimed = 0 -> ROLLBACK; 400 INVALID_TOKEN
    if user.email_verified_at IS NULL:
        UPDATE users SET email_verified_at = now();
  COMMIT
  ```
  The user lock serializes verification with reset consumption, deactivation,
  and password change; the conditional update guarantees single use. A second
  presentation of a consumed token returns the same generic `400`.
- `POST /auth/resend-verification` is authenticated and returns `202`; it is a
  no-op when already verified. It uses the same user-row-locked issuance flow in
  §6.4, so concurrent resends leave exactly one valid verification token.
- Unverified users can log in and manage their own account, but cannot create
  vendors, send/accept invitations, or perform ownership actions.

### 12.8 Account deactivation

`DELETE /users/me` (returns `200` with the envelope):

1. Requires the current password (decision #17).
2. Runs in one transaction with the canonical order from §4.1:
   (a) lock the user row (`SELECT ... FOR UPDATE`) so it serializes with
   auth-token issuance/consumption and other account-state changes; (b) re-check
   the password hash against the locked row; (c) lock the vendor rows where the
   user has an `ACTIVE` membership in ascending id order and run the ownership
   guard (plain members pass with `departing_is_owner = 0`; §8, decision 65);
   (d) unconditionally lock all `platform_roles` rows that grant `platform.role.manage` and run
   the last-platform-administrator guard (F2); (e) conditionally set
   `status = 'INACTIVE'` and `deactivatedAt = now()` — the write includes
   `WHERE status = 'ACTIVE'` and requires exactly one affected row, so it cannot
   violate `users_status_timestamps` (§4.1 rule 4, §6.1) — and revoke outstanding
   reset/verification `AuthToken` rows via `revokedAt`; (f) revoke all sessions;
   (g) revoke their unconsumed `SessionToken` rows.
   The order is `users → vendors (ascending id) → platform_roles → auth_tokens →
   sessions → session_tokens`. No email or other external call runs inside the
   transaction.
   The ownership guard reads `vendor_members`/`vendor_member_roles` without
   locking them; the vendor lock already serializes every owner-count-reducing
   path (§8), and taking a membership lock would reverse §4.1.
3. Returns `409 LAST_VENDOR_OWNER` (with offending vendor ids in top-level
   `meta.vendorIds`) if the user is the last active owner anywhere. Nothing is
   changed in that case. Returns `409 LAST_PLATFORM_ADMIN` if deactivation would
   leave zero `ACTIVE` users holding `platform.role.manage`; the invariant is
   evaluated under the same `platform_roles` lock that a concurrent
   suspension or future role change uses (F2, §12.9, §18.6). If the conditional
   status claim affects zero rows (the account is no longer `ACTIVE`), the request
   returns `409 USER_STATE_INVALID` and changes nothing.
4. Preserves memberships, role assignments, and all history rows.
5. No endpoint deletes a `User` row.
6. Deactivation shares the level-1 `users` lock with invitation acceptance (§9).
   A pending acceptance either commits first — leaving an `ACTIVE` membership
   that this flow then treats like any other, including the ownership guard — or
   observes `INACTIVE` and aborts. A deactivated user can never gain a newly
   activated membership from a stale acceptance.
7. Deactivation is the Stage 3 writer of `users.status = 'INACTIVE'` (administrative
   suspension writes `SUSPENDED` in the same order, §12.9). Its `FOR UPDATE` on
   the user row conflicts with every `FOR KEY SHARE` held by an access-granting
   team mutation, so it serializes with creation, resend, acceptance,
   reactivation, role assignment, ownership transfer, co-owner addition, and
   provisioning: either those commit first, or they observe the new status and
   abort (§4.1, rule 10). Access-reducing cancellation, membership
   suspension/removal, and co-owner removal take no `users` lock and may complete
   from an already in-flight request after deactivation; they only reduce access
   (§8, §9, §10).
8. Deactivation deliberately does **not** change membership or role rows
   (point 4). A membership remaining `ACTIVE` is therefore not evidence that the
   account is `ACTIVE`; only a `users.status` read under the user lock is
   authoritative for an access-granting decision.
9. Ownership transfer and co-owner addition lock the actor **and** target
   `users` rows `FOR KEY SHARE` in ascending User ID order before the vendor lock
   (§8). Deactivation or administrative suspension of either party therefore
   serializes with them: if the account writer wins the User lock, the ownership
   mutation re-reads the committed status and aborts (`401 SESSION_REVOKED` /
   `403 ACCOUNT_SUSPENDED` for the actor, `409 OWNERSHIP_TARGET_NOT_ELIGIBLE` for
   the target); if the ownership mutation wins, it commits atomically and the
   later account writer applies the §8/§12.8 ownership guard. Co-owner removal
   takes no `users` lock because it only removes an OWNER grant; it remains
   protected by the vendor lock and the last-active-owner guard (§8).

### 12.9 Administrative user suspension (M7)

Stage 3 defines the administrative operation even though the wider platform
surface is out of scope. It is guarded by `platform.user.manage` and exists
because the last-active-owner invariant (§8) and the account-state contract
(§4.1) both require a writer of `users.status = 'SUSPENDED'` that revokes every
authentication artifact in one transaction.

**HTTP surface**

| Method | Path | Permission | Success |
| --- | --- | --- | --- |
| `POST` | `/platform/users/:userId/suspend` | `platform.user.manage` | `200 { status: 'SUSPENDED' }` |
| `POST` | `/platform/users/:userId/reactivate` | `platform.user.manage` | `200 { status: 'ACTIVE' }` |

Both are inside `platform` (never vendor-scoped) and use the platform guard only.
The acting administrator's session is checked by `JwtAuthGuard`. For suspension
the actor's `users` row is **not** locked: this is the same accepted
access-reducing race as cancellation (§9), and an already in-flight suspension
may complete after the administrator's own account is suspended.

**Reactivation is different (revision 10.4, decision 58).** It is access-granting
and locks **both** the acting platform user and the target `users` rows `FOR
UPDATE` in ascending id order in one statement. Under those locks it revalidates
the actor (`status = 'ACTIVE'` and `platform.user.manage`) and rechecks the
target's `SUSPENDED` source state before the conditional status update. The
`platform.user.manage` guard is therefore checked twice: once by the request
guard as admission and once on the locked actor row as the authoritative
decision. Reactivation grants the target eligibility rather than escalating the
actor. It is `SUSPENDED → ACTIVE` only: an administrator restoring a previously
deactivated account uses the two-step `INACTIVE → SUSPENDED → ACTIVE` path, while
direct `INACTIVE → ACTIVE` remains the credential-login path only (§6.1, §12.8).
The target must still authenticate again after reactivation.

**Suspension transaction (one transaction, canonical order)**

```text
BEGIN
  -- level 1: target account mutex
  target = SELECT id, status FROM users WHERE id = $userId FOR UPDATE;
  if !target                          -> ROLLBACK; 404 USER_NOT_FOUND
  if target.status = 'SUSPENDED':      -- idempotent: sweep artifacts, no status write
      goto sweep
  if target.status NOT IN ('ACTIVE','INACTIVE')
                                      -> ROLLBACK; 409 USER_STATE_INVALID

  -- level 2: remaining-owner guard, departing user excluded (§8)
  vendorIds = SELECT DISTINCT vendor_id FROM vendor_members
               WHERE user_id = $userId AND status = 'ACTIVE' ORDER BY vendor_id;
  SELECT id FROM vendors WHERE id = ANY($vendorIds) ORDER BY id FOR UPDATE;
  for each vendor: apply the remaining-owner query (§8);
      if departing_is_owner = 1 and remaining_owners = 0
          -> ROLLBACK; 409 LAST_VENDOR_OWNER  (meta.vendorIds)
  -- an INACTIVE target is never an active owner, so the guard is a no-op for it

  -- level 2b: last-platform-administrator guard (F2)
  -- unconditional mutex: every role granting platform.role.manage is locked
  -- even when this target is not currently an administrator
  adminRoleIds = SELECT id FROM platform_roles
                  WHERE id IN (
                    SELECT prp.platform_role_id
                      FROM platform_role_permissions prp
                      JOIN platform_permissions pp
                        ON pp.id = prp.platform_permission_id
                     WHERE pp.key = 'platform.role.manage')
                  ORDER BY id FOR UPDATE;
  if the target currently holds one of adminRoleIds
     and count of ACTIVE users holding any adminRoleIds, excluding $userId, = 0
          -> ROLLBACK; 409 LAST_PLATFORM_ADMIN
  -- the count is read after the row locks, so a concurrent administrative
  -- suspension or role change either commits first (this count sees it) or waits
  -- on the same mutex rows; a non-admin target still serializes here

  -- conditional status write; exactly one row required
  claimed = UPDATE users
               SET status = 'SUSPENDED', suspended_at = now()
             WHERE id = $userId AND status IN ('ACTIVE','INACTIVE')
             RETURNING id;
  if claimed.rowCount != 1            -> ROLLBACK; 409 USER_STATE_INVALID

sweep:
  -- every remaining authentication artifact, in order; all statements are
  -- idempotent, so the repeat path performs the sweep again
  UPDATE auth_tokens SET revoked_at = now()
   WHERE user_id = $userId
     AND consumed_at IS NULL AND revoked_at IS NULL;      -- reset + verification
  UPDATE sessions SET revoked_at = now(),
                      revoked_reason = 'ADMIN_ACTION'
   WHERE user_id = $userId AND revoked_at IS NULL;
  UPDATE session_tokens SET revoked_at = now()
   WHERE session_id IN (SELECT id FROM sessions WHERE user_id = $userId)
     AND consumed_at IS NULL AND revoked_at IS NULL;
COMMIT
-- USER_SUSPENDED recorded after COMMIT (§6.17), metadata.reasonCode only
```

**Reactivation transaction (one transaction, canonical order; D2)**

```text
BEGIN
  -- level 1: actor + target mutexes, ascending id, one statement (10.4)
  SELECT id, status FROM users
   WHERE id IN ($actorId, $userId)
   ORDER BY id
     FOR UPDATE;
  actor  = the $actorId row;
  target = the $userId row;
  if !target                          -> ROLLBACK; 404 USER_NOT_FOUND
  if !actor or actor.status != 'ACTIVE'
                                      -> ROLLBACK; 403 PLATFORM_PERMISSION_DENIED
  if !hasPlatformPermission(actor.id, 'platform.user.manage')
                                      -> ROLLBACK; 403 PLATFORM_PERMISSION_DENIED
  if actor.id = $userId               -> ROLLBACK; 409 USER_STATE_INVALID
  if target.status <> 'SUSPENDED'     -> ROLLBACK; 409 USER_STATE_INVALID

  -- conditional update repeats the source-state predicate under both locks
  claimed = UPDATE users
               SET status = 'ACTIVE',
                   suspended_at = NULL,
                   deactivated_at = NULL
             WHERE id = $userId AND status = 'SUSPENDED'
             RETURNING id;
  if claimed.rowCount != 1            -> ROLLBACK; 409 USER_STATE_INVALID
COMMIT
-- USER_REACTIVATED recorded after COMMIT (§6.17), metadata.reasonCode only
```

- **Every artifact is covered.** `auth_tokens` includes password-reset **and**
  email-verification rows; a suspended user cannot reset a password or verify an
  address to regain a foothold. Sessions and their unconsumed refresh tokens are
  revoked, so no refresh token survives. Consumed/expired rows are left as
  history, exactly as in deactivation.
- **Already-issued access tokens stop working immediately.** The access token
  itself is not stored server-side, so it cannot be deleted; instead every
  request loads the session by `sid` and `JwtAuthGuard` rejects a revoked session
  (§12.1). The effective lifetime of an already-issued access token after
  suspension is therefore the next request, not the remaining 15 minutes.
- **Refresh, reset, verification, and login** all fail afterwards: refresh
  returns `SESSION_REVOKED`; reset/verification return `400 INVALID_TOKEN`;
  login returns `403 ACCOUNT_SUSPENDED` even with correct credentials.
- **The ownership invariant is checked before the write** and counts the
  remaining owners with the target excluded (H2). Suspending the last active
  owner of a vendor is rejected with `409 LAST_VENDOR_OWNER` and changes nothing,
  which is consistent with `users.status = SUSPENDED` meaning "not an active
  owner" (§8).
- **The last-platform-administrator invariant is checked before the write (F2).**
  The transaction unconditionally locks every platform role carrying
  `platform.role.manage`, in ascending id order, even when the target currently
  holds no administrator role. It then counts the `ACTIVE` holders other than
  the target when the target is one of them. Zero remaining holders →
  `409 LAST_PLATFORM_ADMIN`, no status write, no revocation. The guard covers
  administrative suspension, self-deactivation (§12.8), and any future
  role/grant revocation; the CLI in §19 only grants and therefore cannot reduce
  the set. The `platform_roles` rows are the mutex on which concurrent
  administrator-removing actions and future role/grant changes serialize, and
  the count is always re-read after the locks (§4.1 rule 12). The unconditional
  lock is sufficient for non-administrator targets because those status writes
  cannot reduce the holder set; taking it anyway keeps one canonical lock
  sequence and prevents a role change from racing an earlier holder-set read.
- **Repeated suspension is idempotent**: the status update is skipped when the
  row is already `SUSPENDED`, the sweep runs again, and the response is the same
  `200 { status: 'SUSPENDED' }`. No second `USER_SUSPENDED` event is recorded for
  a no-op repeat (the recorder is called only when the status changed).
- **Reactivation** is `SUSPENDED → ACTIVE` only. It locks the actor and target
  `users` rows `FOR UPDATE` in ascending id order, revalidates the actor's
  `ACTIVE` status and `platform.user.manage` under the locks, rechecks
  `status = 'SUSPENDED'` on the target, and then runs the conditional update
  shown above; exactly one row is required, otherwise `409 USER_STATE_INVALID`.
  The recheck and the repeated `WHERE status = 'SUSPENDED'` predicate ensure the
  conditional update cannot bypass the universal writer rule (§4.1 rule 10).
  Clearing both timestamps is required by the F7 consistency rule: an `ACTIVE`
  row may not carry a stale `deactivatedAt`, and the `users_status_timestamps`
  CHECK enforces it. Reactivation does **not** restore sessions, refresh tokens,
  reset tokens, or verification tokens; the user logs in again and receives a
  fresh session. The ownership and last-administrator guards are not needed
  because reactivation only adds an eligible owner/administrator.
- **Restoring an `INACTIVE` account administratively** is a two-transaction
  path: first ordinary administrative suspension (`INACTIVE → SUSPENDED`), then
  the reactivation above (`SUSPENDED → ACTIVE`). An administrator never writes
  `INACTIVE → ACTIVE` directly (decision 59).
- **Lock order.** Suspension uses the deactivation order (`users → vendors
  ascending → platform_roles → auth_tokens → sessions → session_tokens`), with
  the `platform_roles` mutex taken unconditionally as described in §4.1 rule 12.
  No `vendors` lock is taken for a target that owns nothing, and no membership or
  role row is locked: the ownership guard's reads are plain reads under the
  vendor lock (§8). Reactivation takes only the actor + target `users FOR UPDATE`
  locks in ascending id order; it takes no `vendors`, `platform_roles`,
  `auth_tokens`, `sessions`, or `session_tokens` lock because it cannot remove
  an owner or administrator and revokes no authentication artifact.
- The operation leaves memberships, role assignments, platform roles, and
  ownership grants untouched; it only removes the ability to authenticate. It
  cannot remove the last platform administrator (F2).

### 12.10 Distributed rate limiting and invitation abuse protection (M2)

Revision 9 relied on the in-process `RateLimitGuard` and mentioned a WAF without
specifying it. On a serverless multi-instance deployment that is not a limit at
all: each instance has its own map, so N instances allow N × the configured
requests. This subsection defines three layers with different jobs and states
plainly which of them exist today.

**Responsibility split**

| Layer | Enforces | Distributed? | Status in this proposal |
| --- | --- | --- | --- |
| Platform edge (Vercel Firewall / WAF rate-limit rules) | Coarse IP-based limits, burst suppression, path-based limits, bot/abuse blocking before the function runs | Yes (edge fleet) | **Not configured today.** Required before production; manual provisioning, owner and evidence below |
| Application limiter (`RateLimitGuard` + `RateLimitStore`) | Authenticated-actor limits, target-email limits, and per-resource limits the edge cannot key on | Yes when backed by `rate_limit_counters` (§6.18) | Code exists for the memory store; the PostgreSQL store must be wired before production (`AUTH_RATE_LIMIT_STORE=postgres`) |
| Database invariants | Hard ceilings that hold even if every limiter fails: one live invitation per membership, one membership per `(vendor, user)`, one owner role per vendor | Yes (constraints) | Enforced by the schema (§6.7, §6.6, §6.9) |

**Application limits (authoritative for actor/target dimensions)**

| Endpoint | IP | Actor | Target / resource |
| --- | --- | --- | --- |
| `POST /vendors/:vendorId/invitations` | 10 / 15 min | 30 / hour, 100 / day | 20 **distinct** target emails / hour per actor; 100 live invitations / day per vendor |
| `POST /vendors/:vendorId/invitations/:id/resend` | 20 / 15 min | 30 / hour | 3 / hour and 10 / day per invitation |
| `POST /vendors/invitations/accept` | 10 / 15 min | 20 / hour per user | 5 / hour per invitation token hash |
| `POST /auth/forgot-password` | 3 / 15 min | — | 3 / 15 min per canonical email |
| `POST /auth/login` | 10 / 15 min | — | 5 / 15 min per canonical email |
| `POST /auth/register` | 5 / 15 min | — | 20 / day per IP |
| `POST /auth/reset-password` | 5 / 15 min | — | 5 / 15 min per canonical email |
| `POST /auth/verify-email` | 10 / 15 min | — | 10 / 15 min per verification token hash |
| `POST /auth/resend-verification` | — | 3 / 15 min per user | — |
| `DELETE /vendors/:vendorId/invitations/:id` | 20 / 15 min | 30 / hour | 3 / hour and 10 / day per invitation |
| `POST /auth/refresh` | 30 / min | 30 / min per session | — |
| `GET /auth/csrf` | 60 / min | 30 / min per session | — |
| `POST /auth/logout`, `/auth/logout-all` | 30 / min | 30 / min per user | — |

Where a row lists two windows for one dimension (for example register: 5 / 15 min
and 20 / day per IP), **both** must allow the request; they are cumulative, not
alternatives. §14 shows the short window for readability and this table is
authoritative when the two differ. The cancellation row reuses the resend
dimensions because both operations mutate one invitation under the same vendor
lock and neither sends email; §14 gives no separate cancellation value.

- The guard keys every counter by
  `{scope}:{window}:{HMAC-SHA256(secret, subject)}` and calls
  `RateLimitStore.consume()`; the memory store is used only when
  `AUTH_RATE_LIMIT_STORE=memory` (development, single instance). Production
  validation requires `postgres`.
- The per-actor and per-email dimensions are what stop enumeration and targeted
  flooding. The IP dimension alone is insufficient: a distributed botnet rotates
  addresses, and a shared corporate NAT would punish innocent users if the IP
  limit were the only control.
- "Distinct target emails per actor per hour" is a separate counter from the raw
  invitation count. It bounds an actor enumerating whether addresses have
  accounts, which is the abuse shape that per-request limits miss.
- Limiter failures **fail closed** for every credential and invitation endpoint:
  `POST /auth/register`, `/auth/login`, `/auth/forgot-password`,
  `/auth/reset-password`, `/auth/verify-email`, `/auth/resend-verification`,
  `/auth/refresh`, `GET /auth/csrf`, `POST /vendors/:vendorId/invitations`,
  `/resend`, `DELETE /vendors/:vendorId/invitations/:id`,
  `POST /vendors/invitations/accept`, and the logout routes. A store error
  returns `503 SERVICE_UNAVAILABLE` rather than silently allowing unlimited
  requests. Non-credential read routes keep the previous fail-open behaviour with
  a warning metric, because availability matters more there. This is a required
  behavior specification; no limiter failure was induced or observed by this
  document.
- Responses continue to carry `RateLimit-Limit` / `RateLimit-Remaining` /
  `RateLimit-Reset`, and `429` with `Retry-After`. The guard still uses the same
  proxy-aware client IP resolution as the rest of the app (`trust proxy` is
  already configured in `configure-application.ts`); it must not read
  `X-Forwarded-For` directly.

**Why invitation creation is a special case.** `POST /vendors/:vendorId/invitations`
returns `404 USER_NOT_FOUND` for an address without an account. That is a
deliberate contract (Stage 3 invites registered users only) and it is an
enumeration oracle for anyone holding `vendor.member.manage`. Revision 10 keeps
the contract and bounds the oracle instead of pretending it does not exist:

- the caller must already be an authenticated, email-verified vendor member with
  `vendor.member.manage`;
- the distinct-target counter (20/hour per actor) makes bulk probing expensive
  and visible;
- every creation attempt is rate-limited at the edge as well;
- the error-envelope shape is stable for a target that exists but is already a
  member (`409 ALREADY_MEMBER`) and one that does not exist (`404
  USER_NOT_FOUND`): the body differs only in the documented `code`/`message`,
  so the caller learns only "exists / does not exist", which the product
  contract already exposes;
- this residual risk is recorded as an accepted trade-off in §21, not as an
  unnoticed gap.

The actual API behavior is therefore an account-existence signal: an
unregistered address returns `404 USER_NOT_FOUND`, while an existing user with
no membership, an `INVITED` membership, or a `REMOVED` membership reaches the
creation/replace flow and an `ACTIVE` or `SUSPENDED` membership returns the
documented `409`. The controls above bound abuse; they do not remove the signal.
Removing it would be a different business contract and would require a separate
architecture decision. No signed risk acceptance is claimed by this document.

**Platform edge configuration required before production (external action).**

No WAF rule exists in the repository, and this document does **not** claim one
does. The following must be provisioned manually in the Vercel project and
evidenced before the production launch:

| Setting | Required value | Owner | Evidence required |
| --- | --- | --- | --- |
| WAF rate-limit rule, auth paths (`/api/v1/auth/*`) | 60 requests / minute per IP, 600 / hour per IP, action: `rate_limit` (429) | Platform owner (DevOps) | Exported rule configuration plus a timestamped screenshot of the rule in the Vercel dashboard |
| WAF rate-limit rule, invitation paths (`/api/v1/vendors/*/invitations*`) | 20 requests / minute per IP | Platform owner (DevOps) | Same |
| WAF rate-limit rule, platform paths (`/api/v1/platform/*`) | 30 requests / minute per IP | Platform owner (DevOps) | Same |
| Managed bot protection / attack challenge | Enabled for the auth paths (default Vercel managed ruleset; no custom tuning claimed) | Platform owner (DevOps) | Dashboard state capture |
| `AUTH_RATE_LIMIT_STORE=postgres` in the production environment | Set, with `rate_limit_counters` migrated | Backend owner | Environment variable listing (values redacted) and a successful production smoke call |
| Log drain / alerting on `429`, `TOKEN_REUSE_DETECTED`, and limiter `503` | Configured and routed to the on-call channel | Platform owner (Ops) | Alert rule export and one test notification |

**Verification before production (must be executed, not assumed).**

1. Deploy the candidate build to a preview environment that has the same WAF
   rules.
2. From a controlled IP, run a scripted burst above each threshold
   (for example 80 requests in 60 s to `/api/v1/auth/login`).
3. Assert that responses switch to `429` **at the edge** (the function
   invocation count in the Vercel dashboard stays below the request count) and
   that `Retry-After` is present.
4. Repeat with the WAF rule disabled in a staging project to prove the
   application limiter independently enforces the actor/target limits; re-enable
   the rule afterwards.
5. Record the command output, dashboard captures, and rule export in
   `docs/operations/rate-limit-verification.md` (created during implementation,
   not by this document).
6. The production launch checklist stays **incomplete** until that evidence
   exists. This is an external action, and §24 marks it as such.

### 12.11 MFA and step-up authentication (decision F11)

**Decision: multi-factor authentication and step-up authentication are deferred
for Stage 3.** Authentication is password + session only. This is an explicit
scope limitation with a stated risk, not an oversight, and no part of this
document claims that MFA is implemented or configured.

**Why it is deferred.** Stage 3 has no production platform-administration
surface beyond the two account-state endpoints (§12.9), no second factor
enrolment model (no TOTP secret, recovery-code, WebAuthn credential, or trusted
device table in the schema), and no support workflow for factor loss. Adding a
factor would require new models, new endpoints, recovery codes, re-enrolment,
and a change to the login state machine; that is a separate architecture stage,
not an errata patch.

**Risk that is accepted in Stage 3.** A stolen password (phishing, reuse,
credential stuffing that survives the rate limiter and the password policy) is
sufficient to authenticate. The compensating controls are: Argon2id hashing,
strict refresh-token rotation and reuse detection, the login/forgot-password rate
limits and response floor (§12.6, §12.10), immediate session revocation on
suspension/deactivation, and the requirement that the first platform
administrator is provisioned by a reviewed CLI step (§19). None of these is a
substitute for a second factor.

**What a later MFA stage must define before it can be enabled** (recorded here so
the deferral is bounded, not open-ended):

- a second-factor model (TOTP and/or WebAuthn) with hashed/recoverable secret
  storage, one active factor per user, and audited enrolment/removal;
- recovery codes stored hashed, single-use, and rotation on use;
- a login state machine with `MFA_REQUIRED` / `MFA_CHALLENGE` states, short-lived
  challenge tokens, and no session issuance before the second factor succeeds;
- **step-up re-authentication** for sensitive platform operations (at minimum
  platform-role changes, break-glass recovery, and any future destructive
  administrative action), with a bounded freshness window and an audit event;
- rate limits, lockout, and enumeration behaviour for the challenge endpoint;
- an explicit enforcement policy (mandatory for holders of `platform.role.manage`
  and `platform.user.manage`, optional/encouraged for other users) and a
  migration path for existing accounts.

**Consequence for production.** Enabling real platform administration in
production requires either a later MFA stage or a written, owner-approved risk
acceptance that references this section. That acceptance is an external action
(§24), not satisfied by this document. The deferral does not block architecture
approval or the identity/tenant features; it is a **production-launch**
consideration for the platform-administration scope (§24 blocker classes).

---

## 13. Vendor status restrictions

This section is the single source of truth for the vendor lifecycle. It applies
to every invitation, membership, profile, and role operation in §9, §10, and
§11.

**Write-operation matrix (revision 5, correction 2; profile/role rows added in
revision 10, M5):**

| Vendor status | Invitation creation | Acceptance | Resend | Cancel | Member changes | Vendor profile update | Contractor profile create/update | Role / grant create, update, delete |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `PENDING` | Allowed | Allowed | Allowed | Allowed | Allowed | Allowed | Allowed | Allowed |
| `ACTIVE` | Allowed | Allowed | Allowed | Allowed | Allowed | Allowed | Allowed | Allowed |
| `SUSPENDED` | Blocked | Blocked | Blocked | Blocked | Blocked | Blocked | Blocked | Blocked |
| `INACTIVE` | Blocked | Blocked | Blocked | Blocked | Blocked | Blocked | Blocked | Blocked |

**Read and creation gate (authoritative, revision 10.4).** The matrix above is a
**write** matrix. Reads are separate: `SUSPENDED` vendors remain readable through
tenant routes, while `INACTIVE` vendors are tenant-invisible and return `404
VENDOR_NOT_FOUND`. `POST /vendors` is the sole creation exception to the
`INACTIVE` rule: an authenticated, email-verified user may create a new vendor
even though no pre-existing `INACTIVE` vendor is reachable by tenant read routes.
For writes, `SUSPENDED` returns `403 VENDOR_NOT_ACTIVE` and `INACTIVE` returns
`404 VENDOR_NOT_FOUND`; no write is permitted in either state. Older wording that
treated `INACTIVE` as a readable `403` is superseded by this gate.

**Broader lifecycle view:**

| Status | Onboarding/profile | Members & invitations | Marketplace actions (future) |
| --- | --- | --- | --- |
| `PENDING` | Allowed | Allowed | **Blocked**: no listing publication, no orders, no transactions |
| `ACTIVE` | Allowed | Allowed | Allowed |
| `SUSPENDED` | Read-only | Blocked (no invites, acceptances, or changes) | Blocked |
| `INACTIVE` | Tenant-invisible (`404 VENDOR_NOT_FOUND`); platform-only | Blocked | Blocked |

- "Member changes" means member suspension, reactivation, removal, and role
  assignment.
- This vendor gate is independent of the §4.1 account-state contract. Vendor
  status is re-read under the vendor lock; actor status (for access-granting
  operations) is re-read under the user lock. A `SUSPENDED` vendor returns
  `403 VENDOR_NOT_ACTIVE` regardless of the actor's account state; an `INACTIVE`
  vendor returns `404 VENDOR_NOT_FOUND` because it is tenant-invisible. An
  `INACTIVE`/`SUSPENDED` actor in an access-granting operation aborts before any
  write. Access-reducing cancellation/suspension/removal still apply this vendor
  gate even though they take no user lock.
- Every gate is evaluated **under the vendor row lock**. Each flow takes
  `SELECT ... FROM vendors WHERE id = ... FOR UPDATE`, re-reads `status`, and
  then decides; a guard or unlocked read that ran earlier is never sufficient.
  A blocked operation changes no invitation, membership, profile, role, or grant
  row.
- The error for a blocked team operation is `403 VENDOR_NOT_ACTIVE` when the
  vendor is `SUSPENDED`, or `404 VENDOR_NOT_FOUND` when it is `INACTIVE`. Both
  codes already exist in §14; no new code is introduced. Neither message may
  reveal whether the invitation belongs to another vendor or user.
- The allowed set is operation-specific. Team operations use
  `@RequireVendorStatus(PENDING, ACTIVE)`; future marketplace routes use
  `@RequireVendorStatus(ACTIVE)` and therefore reject `PENDING` as well. Both
  reuse `VENDOR_NOT_ACTIVE`.
- A `PENDING` vendor may complete its profile, roles, and team so it can be
  reviewed and activated. This onboarding behavior is unchanged.
- No new vendor status is added; the meaning of `PENDING`, `ACTIVE`, `SUSPENDED`,
  and `INACTIVE` is unchanged.
- **Every tenant write is gated, not only invitation operations (M5).**
  Revision 9 left vendor profile updates, contractor-profile writes, and
  role/grant CRUD outside the matrix, which implied they stayed writable on a
  `SUSPENDED` or `INACTIVE` vendor. Revision 10 closes that: **all** tenant
  writes — vendor profile (`PATCH /vendors/:vendorId`), contractor profile
  create/update, vendor role and permission-grant create/update/delete — require
  vendor status `PENDING` or `ACTIVE` under `vendors FOR UPDATE` (§4.1, §11.4).
  A `SUSPENDED` vendor returns `403 VENDOR_NOT_ACTIVE`; an `INACTIVE` vendor is
  tenant-invisible and returns `404 VENDOR_NOT_FOUND`. The gate applies before
  any row is written.
  - Rationale: suspending a vendor is an administrative containment action. A
    tenant that can still rewrite its role catalog or contractor records while
    suspended retains the ability to prepare an escalation (for example by
    staging a wide custom role) that takes effect the moment the vendor is
    reactivated. A read-only suspension is the only consistent meaning of
    "contained".
  - Reads (`GET /vendors/:vendorId`, role listing, member listing) stay
    available on `SUSPENDED`; `INACTIVE` vendors are not reachable through tenant
    routes and return `404 VENDOR_NOT_FOUND`, except for `POST /vendors`, which
    creates a new vendor rather than reading an `INACTIVE` one. No write endpoint
    is exempted, and "read-only" never authorizes a write.
  - `PENDING` remains writable so onboarding can complete: a vendor must be able
    to configure its profile and roles before platform review.
- Activation is a platform action (`platform.vendor.manage`) and sets
  `verifiedAt`; it is out of scope for Stage 3 endpoints but the status model
  supports it.
- **Vendor suspension/reactivation is explicitly deferred (revision 10.2, F4).**
  Stage 3 exposes **no** vendor suspend or reactivate endpoint. The two platform
  endpoints in §12.9 operate on `users` and change `users.status`; they never
  touch `vendors.status`. A suspended **user** and a suspended **vendor** are
  different containment scopes: the former loses authentication, the latter
  would have to lose every member's tenant access while preserving the data.
- The `SUSPENDED` and `INACTIVE` vendor states therefore remain part of the
  status model **and of the gate**: if such a row exists, every tenant write is
  blocked, `SUSPENDED` rows remain readable, and `INACTIVE` rows are tenant-invisible
  with `404 VENDOR_NOT_FOUND`. But Stage 3 does
  not provide the transition into `SUSPENDED`; the gate is testable (a seeded or
  SQL-updated row) without shipping an operational endpoint.
- **Containment before the endpoint exists** is a reviewed DBA runbook, not
  ad-hoc SQL: an operator using a reviewed DBA operations identity distinct from
  `buildora_migrator` records a ticket,
  runs a single `UPDATE vendors SET status = 'SUSPENDED', suspended_at = now()
  WHERE id = $1 AND status IN ('PENDING','ACTIVE') RETURNING id` in a transaction
  (the row is the same lock participant as §4.1 level 2), verifies exactly one
  row, records the change in the operations log, and confirms that tenant writes
  now return `403 VENDOR_NOT_ACTIVE`. This is an **external operational action**
  (§24), not an application feature, and it is not claimed as implemented.
  Because it is manual, it is slower and more error-prone than an endpoint; that
  is the accepted cost of deferring the feature, and it is why no automated test
  calls a vendor-suspension API.
- **Activation of a vendor** (`PENDING → ACTIVE`) is likewise deferred; onboarding
  can complete all writes while `PENDING`, and the status model supports the
  transition when the platform surface is built.
- A future vendor suspend/reactivate endpoint must use the same vendor-row lock,
  set/clear `suspendedAt`, avoid deleting data, and be audited; it must not reuse
  the user-suspension endpoint or permission.
- Tenant read routes for a `SUSPENDED` vendor remain available, but future
  **marketplace/listing** reads are a separate surface and exclude `SUSPENDED`
  and `INACTIVE` vendors, so pausing a vendor hides its listings without
  deleting data. This does not override the authoritative §13 tenant read gate:
  `SUSPENDED` is readable and `INACTIVE` returns `404 VENDOR_NOT_FOUND`.

---

## 14. HTTP contracts

All responses use the existing envelope:
`{ success: true, data }` or `{ success: false, error: { code, message }, meta }`.
Additional machine-readable context belongs in top-level `meta`; this contract
does **not** add or depend on `error.details`. For `409 LAST_VENDOR_OWNER`,
`meta.vendorIds` is the array of offending vendor IDs.

### Auth

All auth limits are the actor/target/IP limits of §12.10; the numbers below are
the application-layer values. The coarse platform-edge IP limits must be
provisioned and evidenced before production; they are not configured today
(§12.10).

| Method | Path | Auth | Rate limit | Success | Notes |
| --- | --- | --- | --- | --- | --- |
| POST | `/auth/register` | public | 5 / 15 min per IP | 201 `{ user }` | Sends verification email. No tokens. Password policy §12.5.2. |
| POST | `/auth/login` | public | 10 / 15 min per IP, 5 / 15 min per canonical email | 200 `{ user, accessToken, csrfToken, expiresIn }` + refresh cookie (cookie mode) / `{ user, accessToken, refreshToken, expiresIn }` (body mode) | Reactivates `INACTIVE`. The server-selected `AUTH_REFRESH_COOKIE_ENABLED` mode determines the shape: `refreshToken` is in the body **only** in body mode; `csrfToken` is in the body **only** in cookie mode (§12.1). |
| POST | `/auth/refresh` | cookie in cookie mode, body token in body mode | 30 / min per IP, 30 / min per session | 200 `{ accessToken, csrfToken, expiresIn }` + rotated refresh cookie (cookie mode) / `{ accessToken, refreshToken, expiresIn }` (body mode) | Rotation + full-history reuse detection. Cookie-mode calls require `Origin` + `X-CSRF-Token`; a successful rotation returns a new `csrfToken`. Body-mode calls carry `{ refreshToken }` and never receive a cookie or `csrfToken` (§12.1). |
| GET | `/auth/csrf` | refresh cookie | 60 / min per IP, 30 / min per session | 200 `{ csrfToken }` | No state change and no CSRF header required. Recovers the token after a page reload while the cookie still holds a current (unconsumed) token; bound to the current session and refresh-token id (§12.1). It cannot recover a lost rotation response, because that token is already consumed (§12.4). Missing/expired/revoked/consumed cookie → `401 INVALID_REFRESH_TOKEN` with no token body and no state change; the client must re-login. |
| POST | `/auth/logout` | `Authorization: Bearer` access token | 30 / min per IP, 30 / min per user | 200 `{ loggedOut: true }` | Bearer-authenticated only: not CSRF-reachable and no CSRF header is checked. Idempotent while the access token is signature-valid and unexpired; the only `@AllowRevokedSession()` route (§12.5.1). Clears the refresh cookie; there is no CSRF cookie. |
| POST | `/auth/logout-all` | `Authorization: Bearer` access token | 30 / min per IP, 30 / min per user | 200 `{ revokedSessions: n }` | Bearer-authenticated only, no CSRF header. **Not** relaxed: requires a live session; a repeat call returns `401 SESSION_REVOKED`. |
| GET | `/auth/me` | access token | default | 200 `{ user, platformRoles, vendorMemberships }` | Named superset of `/users/me`; adds `platformRoles` and `vendorMemberships`. |
| POST | `/auth/forgot-password` | public | 3 / 15 min per IP, 3 / 15 min per canonical email | 202 `{ message }` | Always identical; response floor §12.6. |
| POST | `/auth/reset-password` | public | 5 / 15 min per IP, 5 / 15 min per canonical email | 200 `{ message }` | Revokes all sessions. Password policy §12.5.2. |
| POST | `/auth/verify-email` | public | 10 / 15 min per IP, 10 / 15 min per verification token hash | 200 `{ verified: true }` | Single use. |
| POST | `/auth/resend-verification` | access token | 3 / 15 min per user | 202 `{ message }` | No-op if verified. |

Refresh transport rules restated as a contract:

- Browser clients present the `buildora_refresh` HttpOnly cookie and the
  `X-CSRF-Token` header whose value came from the login/refresh body (or
  `GET /auth/csrf`); the response sets new cookies and returns a new `csrfToken`.
  The raw refresh token never appears in a browser response body.
- Non-browser clients send `{ refreshToken }` in the body and receive
  `{ refreshToken }` in the body; no CSRF token is issued or required. Storing it
  in `localStorage` is forbidden (§12.1).
- Presenting both a cookie and a body token on one request is
  `400 VALIDATION_ERROR`; the server does not choose.
- A cookie-authenticated `/auth/refresh` with a missing or mismatched `Origin`
  or CSRF token is `403 CSRF_VALIDATION_FAILED` and changes no state; the
  presented refresh token is not consumed. A client may recover once via
  `GET /auth/csrf` and retry once; repeated retries are not part of the
  contract. `GET /auth/csrf` itself needs no CSRF header, and its failure mode is
  `401 INVALID_REFRESH_TOKEN` (missing/expired/revoked/consumed cookie).
  `/auth/logout` and `/auth/logout-all` take a Bearer access token rather than
  the cookie and therefore have no CSRF requirement.
- A split-origin browser deployment requires `SameSite=None; Secure` and a
  browser that accepts the third-party cookie; when the cookie is blocked the
  request is unauthenticated and refresh returns `401 INVALID_REFRESH_TOKEN`
  (§12.1). Same-site deployment is the recommended default.
- Logout and reuse detection clear the current refresh cookie; password change
  keeps the caller's current session and cookie valid and revokes the other
  sessions; password reset, logout-all, deactivation, and suspension revoke all
  sessions. Where a cookie is cleared it uses `Max-Age=0`, the same `Path`, and
  no `Domain`; the CSRF token is not a cookie and each client discards its
  in-memory token when its session ends (§12.1).

### Users

| Method | Path | Auth | Success | Notes |
| --- | --- | --- | --- | --- |
| GET | `/users/me` | access token | 200 `{ user }` | No hash, no token, no internal fields. |
| PATCH | `/users/me` | access token | 200 `{ user }` | Whitelisted: `firstName`, `lastName`, `phone`, `avatarUrl`. |
| PATCH | `/users/me/password` | access token | 200 `{ message }` | Requires `currentPassword` + `newPassword`; revokes other sessions. |
| DELETE | `/users/me` | access token | 200 `{ status: 'INACTIVE' }` | Requires password; ownership-guarded; `409 LAST_VENDOR_OWNER`; `409 LAST_PLATFORM_ADMIN` when the caller is the last active holder of `platform.role.manage` (F2, §12.8); `409 USER_STATE_INVALID` if the account is no longer `ACTIVE`. |

### Vendors

Every mutating row below requires vendor status `PENDING` or `ACTIVE` under
`vendors FOR UPDATE` (§13). A `SUSPENDED` vendor returns `403 VENDOR_NOT_ACTIVE`;
an `INACTIVE` vendor is tenant-invisible and returns `404 VENDOR_NOT_FOUND`;
neither writes anything. Read routes follow the §13 read gate: `SUSPENDED` is
readable, `INACTIVE` is not. `POST /vendors` is the sole creation exception.

| Method | Path | Requirement |
| --- | --- | --- |
| POST | `/vendors` | authenticated + verified email |
| GET | `/vendors` | authenticated (own `ACTIVE` memberships only) |
| GET | `/vendors/:vendorId` | `vendor.read` |
| PATCH | `/vendors/:vendorId` | `vendor.update`; tenant-content write (no `users` lock, §4.1) |
| GET | `/vendors/:vendorId/members` | `vendor.member.read` |
| PATCH | `/vendors/:vendorId/members/:memberId` | `vendor.member.manage` (non-owner only) |
| DELETE | `/vendors/:vendorId/members/:memberId` | `vendor.member.manage` (non-owner only) |
| PUT | `/vendors/:vendorId/members/:memberId/roles` | `vendor.member.role.manage` (OWNER rejected) |
| GET | `/vendors/:vendorId/roles` | `vendor.role.read` |
| POST | `/vendors/:vendorId/roles` | `vendor.role.manage`; access-granting lock sequence (§11.4) |
| PATCH | `/vendors/:vendorId/roles/:roleId` | `vendor.role.manage`; system roles and OWNER rejected with `409 SYSTEM_ROLE_IMMUTABLE` |
| DELETE | `/vendors/:vendorId/roles/:roleId` | `vendor.role.manage`; system roles and OWNER rejected with `409 SYSTEM_ROLE_IMMUTABLE` |
| POST | `/vendors/:vendorId/contractors` | `vendor.contractor_profile.manage`; tenant-content write |
| PATCH | `/vendors/:vendorId/contractors/:contractorId` | `vendor.contractor_profile.manage`; tenant-content write |

There is no endpoint that adds or removes a permission grant on a role in
isolation in Stage 3: grants are replaced as part of the role
create/update payload, under the same lock sequence and the same system-role
check.

### Invitations

| Method | Path | Requirement |
| --- | --- | --- |
| POST | `/vendors/:vendorId/invitations` | `vendor.member.manage` + verified actor email |
| GET | `/vendors/:vendorId/invitations` | `vendor.member.read` |
| POST | `/vendors/:vendorId/invitations/:invitationId/resend` | `vendor.member.manage` |
| DELETE | `/vendors/:vendorId/invitations/:invitationId` | `vendor.member.manage` |
| GET | `/vendors/invitations` | authenticated; own pending invitations |
| POST | `/vendors/invitations/accept` | authenticated + verified email; body `{ token }` |

`POST /vendors/:vendorId/invitations` body:
`{ email, roleIds?: string[], jobTitle?: string }`.
`POST /vendors/invitations/accept` body: `{ token }`.
Members are never added directly: there is no `POST /vendors/:vendorId/members`.

**Invitation error maps (revision 10.5).** §9 remains authoritative for every
operation; these maps summarize it and must not be read as one shared map.

*Acceptance.*

| Condition | Response |
| --- | --- |
| Unknown, non-current, revoked, replaced, pruned, or foreign token | `404 INVITATION_INVALID` |
| Current token whose `expires_at` has passed | `400 INVITATION_EXPIRED`; the token is revoked and the membership stays `INVITED` |
| Consumed token presented again | `409 INVITATION_ALREADY_ACCEPTED` |
| User `INACTIVE` | `401 SESSION_REVOKED` |
| User `SUSPENDED` | `403 ACCOUNT_SUSPENDED` |
| Email unverified | `403 EMAIL_NOT_VERIFIED` |
| Membership `ACTIVE`/`SUSPENDED` | `409 ALREADY_MEMBER` |
| Membership `REMOVED` or another stale source state | `404 INVITATION_INVALID` |
| Invalid role set | `409 ROLE_NOT_ASSIGNABLE` or `409 OWNER_ROLE_RESERVED` |
| Vendor `SUSPENDED` | `403 VENDOR_NOT_ACTIVE` |
| Vendor `INACTIVE` | `404 VENDOR_NOT_FOUND` (tenant-invisible) |

*Cancellation.*

| Condition | Response |
| --- | --- |
| Membership `INVITED` and no current invitation row | `404 INVITATION_INVALID` |
| Current invitation consumed | `409 INVITATION_ALREADY_ACCEPTED` |
| Membership `INVITED`, current invitation revoked (including expiry revocation) | `200 { cancelled: true }`; membership `INVITED → REMOVED`, already-revoked link left as-is |
| Membership `ACTIVE`/`SUSPENDED` | `409 MEMBERSHIP_STATE_INVALID` (membership state takes precedence over consumed/revoked invitation state) |
| Membership already `REMOVED`, with a consumed, revoked, or pruned invitation or no row | `200 { cancelled: true }`; any still-live invitation is revoked and no membership write occurs (idempotent) |
| Membership `INVITED` with an expired-but-unrevoked invitation | Invitation revoked, membership `INVITED → REMOVED`, `200 { cancelled: true }` |
| Vendor `SUSPENDED` / `INACTIVE` | `403 VENDOR_NOT_ACTIVE` / `404 VENDOR_NOT_FOUND` |

*Creation and resend.*

| Condition | Response |
| --- | --- |
| Invitee email has no `User` | `404 USER_NOT_FOUND` |
| Invitee membership `ACTIVE`/`SUSPENDED` | `409 ALREADY_MEMBER` / `409 MEMBERSHIP_STATE_INVALID` |
| Resend with no current invitation or a revoked invitation | `404 INVITATION_INVALID` |
| Resend of a consumed invitation | `409 INVITATION_ALREADY_ACCEPTED` |
| Actor lacks `vendor.member.manage` or an `ACTIVE` membership | `403 VENDOR_PERMISSION_DENIED` |
| Vendor `SUSPENDED` / `INACTIVE` | `403 VENDOR_NOT_ACTIVE` / `404 VENDOR_NOT_FOUND` |

No success or error body leaks another tenant's invitation existence; this
statement does not narrow the separate, accepted invitation-creation email
oracle described in §9, §12.10, and §21. Every membership write in these flows
carries the exact allowed source-state set and requires `rowCount = 1`, except
the explicit cancellation idempotency case in §6.6/§9 (§6.6, §9, §10).

### Ownership

| Method | Path | Actor |
| --- | --- | --- |
| POST | `/vendors/:vendorId/ownership/transfer` | active owner; body `{ toMemberId }` |
| POST | `/vendors/:vendorId/ownership/co-owners` | active owner; body `{ memberId }` |
| DELETE | `/vendors/:vendorId/ownership/co-owners/:memberId` | active owner |

### Platform (Stage 3 subset)

Only the account-state operations required by §8 and §12.9 are in scope. They
are platform-scoped (`/api/v1/platform/*`) and never vendor-scoped.

| Method | Path | Requirement | Success |
| --- | --- | --- | --- |
| POST | `/platform/users/:userId/suspend` | `platform.user.manage` | 200 `{ status: 'SUSPENDED' }` |
| POST | `/platform/users/:userId/reactivate` | `platform.user.manage` | 200 `{ status: 'ACTIVE' }` |

Suspension runs the remaining-owner guard first and returns
`409 LAST_VENDOR_OWNER` (with `meta.vendorIds`) when the target is the
last active owner of any vendor. It then runs the last-platform-administrator
guard and returns `409 LAST_PLATFORM_ADMIN` when the target is the last `ACTIVE`
holder of `platform.role.manage`; self-deactivation (`DELETE /users/me`) returns
the same code under the same guard (F2). Both endpoints are idempotent in the
sense defined in §12.9: a repeat suspension returns `200` and re-runs the
revocation sweep; a reactivation of a non-`SUSPENDED` user returns
`409 USER_STATE_INVALID`; a successful reactivation clears both `suspendedAt`
and `deactivatedAt` (F7). Administrative reactivation re-locks the actor and
target in ascending id order and revalidates the actor's `ACTIVE` status and
`platform.user.manage` under those locks (§12.9, decision 58); a direct
`INACTIVE → ACTIVE` administrative write is never emitted.

Vendor suspend/reactivate endpoints are **not** in Stage 3 (F4, §13). The
`/platform` surface contains only the two user account-state routes above; a
`vendors.status` change is a reviewed operational runbook until a later stage
adds the endpoint. No permission (`platform.vendor.manage`) is claimed as
implemented.

Platform-role assignment endpoints are **not** exposed in Stage 3. The first
`SUPER_ADMIN` must be provisioned through the proposed reviewed bootstrap CLI
(§19; decision 12); guards are tested against seeded rows. The proposed CLI
grants only, so it cannot remove the last administrator; a future revoke path
must use the `platform_roles` guard (§4.1, §18.6).

### Error-code contract

Generic constants currently defined in `src/common/constants/error-codes.ts`:
`BAD_REQUEST`, `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`,
`METHOD_NOT_ALLOWED`, `CONFLICT`, `PAYLOAD_TOO_LARGE`, `UNPROCESSABLE_ENTITY`,
`TOO_MANY_REQUESTS`, `INTERNAL_ERROR`, `SERVICE_UNAVAILABLE`.

Domain codes required by this API contract (not present in that constants file
today; implementation must add them before the corresponding endpoints are
built):

`INVALID_CREDENTIALS`, `EMAIL_ALREADY_REGISTERED`, `INVALID_TOKEN`,
`INVALID_ACCESS_TOKEN`, `ACCESS_TOKEN_EXPIRED`, `INVALID_REFRESH_TOKEN`, `SESSION_REVOKED`,
`SESSION_EXPIRED`, `TOKEN_REUSE_DETECTED`, `ACCOUNT_SUSPENDED`,
`EMAIL_NOT_VERIFIED`, `CSRF_VALIDATION_FAILED`, `USER_NOT_FOUND`,
`USER_STATE_INVALID`, `ALREADY_MEMBER`, `MEMBERSHIP_STATE_INVALID`,
`INVITATION_INVALID`, `INVITATION_EXPIRED`, `INVITATION_ALREADY_ACCEPTED`,
`INVITATION_CONFLICT`, `LAST_VENDOR_OWNER`, `LAST_PLATFORM_ADMIN`, `OWNERSHIP_TRANSFER_REQUIRED`,
`OWNERSHIP_SELF_TARGET`, `OWNERSHIP_TARGET_NOT_ELIGIBLE`, `OWNER_ROLE_RESERVED`,
`SYSTEM_ROLE_IMMUTABLE`, `VENDOR_NOT_FOUND`, `VENDOR_NOT_ACTIVE`,
`VENDOR_PERMISSION_DENIED`, `PLATFORM_PERMISSION_DENIED`, `ROLE_NOT_FOUND`,
`ROLE_NOT_ASSIGNABLE`, `PASSWORD_POLICY_VIOLATION`.

Status mapping:

| Status | Codes |
| --- | --- |
| 400 | `INVALID_TOKEN`, `INVITATION_EXPIRED`, `PASSWORD_POLICY_VIOLATION`, malformed input (`VALIDATION_ERROR`) |
| 401 | `INVALID_CREDENTIALS`, `INVALID_ACCESS_TOKEN`, `ACCESS_TOKEN_EXPIRED`, `INVALID_REFRESH_TOKEN`, `SESSION_REVOKED`, `SESSION_EXPIRED`, `TOKEN_REUSE_DETECTED` |
| 403 | `ACCOUNT_SUSPENDED`, `EMAIL_NOT_VERIFIED`, `CSRF_VALIDATION_FAILED`, `VENDOR_NOT_ACTIVE`, `VENDOR_PERMISSION_DENIED`, `PLATFORM_PERMISSION_DENIED` |
| 404 | `USER_NOT_FOUND`, `VENDOR_NOT_FOUND`, `ROLE_NOT_FOUND`, `INVITATION_INVALID`, foreign-tenant resource |
| 409 | `EMAIL_ALREADY_REGISTERED`, `USER_STATE_INVALID`, `ALREADY_MEMBER`, `MEMBERSHIP_STATE_INVALID`, `INVITATION_ALREADY_ACCEPTED`, `INVITATION_CONFLICT`, `LAST_VENDOR_OWNER`, `LAST_PLATFORM_ADMIN`, `OWNERSHIP_TRANSFER_REQUIRED`, `OWNERSHIP_SELF_TARGET`, `OWNERSHIP_TARGET_NOT_ELIGIBLE`, `OWNER_ROLE_RESERVED`, `SYSTEM_ROLE_IMMUTABLE`, `ROLE_NOT_ASSIGNABLE` |
| 429 | Rate limit (`TOO_MANY_REQUESTS`, unchanged) |
| 503 | `SERVICE_UNAVAILABLE` when a fail-closed limiter store is unavailable on credential/invitation routes (§12.10) |

**`ACCESS_TOKEN_EXPIRED` replaces the revision 9 `TOKEN_EXPIRED` (L2).**
`TOKEN_EXPIRED` was listed in revision 9's §14 but no flow ever produced it: opaque tokens
(invitations, reset, verification) resolve to `400 INVALID_TOKEN` and
`INVITATION_EXPIRED`, while access-token expiry had no code at all and was
returning a generic `401`. Revision 10 removes the unused code and defines one
precise code for the one case that exists: a signature-valid JWT whose `exp` has
passed returns `401 ACCESS_TOKEN_EXPIRED`. Refresh-token expiry stays
`401 SESSION_EXPIRED` / `401 INVALID_REFRESH_TOKEN` per §12.4. No client should
key on a code that no server path emits, and none now remains in the list.

**`INVALID_ACCESS_TOKEN` (401) is new in revision 10.2 (F10).** A structurally
malformed, wrongly signed, or wrong-`iss`/wrong-`aud` access token fails JWT
verification before any session lookup; the only honest outcome is an
authentication failure, not `SESSION_REVOKED` (which means a session or token
was invalidated) and not `400 VALIDATION_ERROR` (which is request-body
validation). Opaque invitation/reset/verification tokens keep `400
INVALID_TOKEN`; the two code families are deliberately distinct (§12.5.1).

Refresh outcomes are never collapsed into one generic 401: `SESSION_REVOKED`
means "this session or token was invalidated", `SESSION_EXPIRED` means "the idle
or absolute deadline passed", and `TOKEN_REUSE_DETECTED` means "a consumed token
was presented again". Clients can therefore react correctly (re-login vs
recover-after-theft) without guessing.

**`MEMBERSHIP_STATE_INVALID` (409) is new in revision 10 (H3, H5).** It is the
answer when a membership mutation targets a row whose current state makes the
operation meaningless: reactivating a membership that is `INVITED`, `ACTIVE`, or
`REMOVED` (§10), and resending an invitation for a `SUSPENDED` or `REMOVED`
membership (§9). It is distinct from `ALREADY_MEMBER` (the target is already
active) and from `INVITATION_INVALID` (the token/link is not current). Every
one of these responses leaves the membership and invitation rows untouched.

**`LAST_PLATFORM_ADMIN` (409) is new in revision 10.2 (F2).** Self-deactivation
(`DELETE /users/me`), administrative suspension (§12.9), or any future
platform-role change that would leave zero `ACTIVE` users holding
`platform.role.manage` aborts atomically with `409 LAST_PLATFORM_ADMIN` under
the `platform_roles` row lock (§4.1 rule 12).

**`USER_STATE_INVALID` (409)** is the platform suspension/reactivation equivalent
(§12.9): the target's `users.status` is not a legal source state for the
requested transition.

`VENDOR_NOT_ACTIVE` (403) is the single write-gate code for the §13 matrix: the
vendor's current lifecycle status does not permit the requested tenant write. It
is returned for a `SUSPENDED` vendor only; an `INACTIVE` vendor is tenant-invisible
and returns `404 VENDOR_NOT_FOUND`. Its message must not reveal whether the
invitation belongs to another vendor or user. No additional vendor lifecycle code
is added, and it now covers profile and role/grant writes as well as team
operations (M5).

Access-granting team mutations re-read the actor's `users.status` under a
`FOR KEY SHARE` lock (§4.1). If the actor became `INACTIVE`, the same
deactivation transaction revoked the session and the response is
`401 SESSION_REVOKED`; a `SUSPENDED` actor returns `403 ACCOUNT_SUSPENDED`.
Access-reducing cancellation, membership suspension/removal, and co-owner removal
deliberately perform no in-transaction account-status check and return their
normal success or conflict outcome.

Ownership transfer and co-owner addition also validate the **target** under the
same level-1 lock (§8). `409 OWNERSHIP_TARGET_NOT_ELIGIBLE` covers a target that
is no longer an `ACTIVE` user or an `ACTIVE` member of the vendor;
`403 EMAIL_NOT_VERIFIED` covers a target whose email is unverified. A
self-targeting transfer or addition returns `409 OWNERSHIP_SELF_TARGET` before
any lock or write. These two codes are part of the API contract and must be
added to the domain-code set before the ownership endpoints are implemented; no
other code changes meaning.

---

## 15. Configuration additions

Validated in `src/config/environment.validation.ts`, exposed as typed
namespaces in `src/config/configuration.ts`:

```text
AUTH_JWT_SECRET                      required, min 32 chars, no production default
AUTH_JWT_ISSUER                      default "buildora"
AUTH_JWT_AUDIENCE                    default "buildora-api"
AUTH_ACCESS_TOKEN_TTL_SECONDS        default 900
AUTH_REFRESH_IDLE_TTL_DAYS           default 30
AUTH_SESSION_ABSOLUTE_TTL_DAYS       default 90 (must be >= idle TTL)
AUTH_SESSION_TOUCH_INTERVAL_SECONDS  default 300
AUTH_MAX_SESSIONS_PER_USER           default 10
AUTH_REVOKE_ALL_SESSIONS_ON_REUSE    default false
AUTH_INVITATION_TTL_HOURS            default 168
AUTH_PASSWORD_RESET_TTL_MINUTES      default 30
AUTH_EMAIL_VERIFICATION_TTL_HOURS    default 24
AUTH_SESSION_TOKEN_RETENTION_DAYS    default 30 (retention after absolute expiry)
AUTH_FORGOT_PASSWORD_FLOOR_MS        default 750 (response floor, both branches)
AUTH_FORGOT_PASSWORD_JITTER_MS       default 250 (bounded random addition)
AUTH_PASSWORD_MIN_LENGTH             fixed 12 (code points; §12.5.2)
AUTH_PASSWORD_MAX_LENGTH             fixed 128 (code points; enforced before Argon2)
AUTH_REFRESH_COOKIE_ENABLED          default true outside production (browser-first; §12.1); production must set it explicitly
AUTH_REFRESH_COOKIE_NAME             default "buildora_refresh"
AUTH_REFRESH_COOKIE_PATH             default "/api/v1/auth"
AUTH_REFRESH_COOKIE_SAME_SITE        "strict" (default) | "lax" | "none"
AUTH_REFRESH_COOKIE_SECURE           default true; REQUIRED true in production when cookie mode is enabled
AUTH_CSRF_SECRET                     required when AUTH_REFRESH_COOKIE_ENABLED, min 32 chars
AUTH_TRUSTED_ORIGINS                 comma-separated absolute origins; includes WEB_APP_URL
AUTH_RATE_LIMIT_STORE                "memory" (default in dev/test) | "postgres"
AUTH_RATE_LIMIT_HASH_SECRET          required when AUTH_RATE_LIMIT_STORE=postgres, min 32 chars
SECURITY_EVENT_RETENTION_DAYS        default 365; 0 disables pruning; the §18.4.5 freshness check applies only when non-zero
ARGON2_MEMORY_KIB                    default 19456
ARGON2_TIME_COST                     default 2
ARGON2_PARALLELISM                   default 1
EMAIL_PROVIDER                       "console" (dev/test only) | "brevo" (required in production)
BREVO_API_KEY                        required when EMAIL_PROVIDER=brevo
EMAIL_FROM_ADDRESS                   required when EMAIL_PROVIDER=brevo
EMAIL_FROM_NAME                      default "Buildora"
EMAIL_TIMEOUT_MS                     default 5000
EMAIL_RETRY_ATTEMPTS                 default 2 retries (= 3 attempts total)
EMAIL_RETRY_BASE_DELAY_MS            default 500
WEB_APP_URL                          default http://localhost:5173
```

`AUTH_REFRESH_COOKIE_DOMAIN` is **removed** from the configuration surface: the
cookie is host-only by decision (§12.1), and an optional Domain setting is an easy
way to deliberately widen its scope. A deployment that needs a wider scope must
change the architecture, not an environment variable.

Production guard: `NODE_ENV=production` requires `AUTH_JWT_SECRET` (≥32 chars),
an explicit `AUTH_REFRESH_COOKIE_ENABLED` value (no implicit default in
production: the browser-first deployment sets `AUTH_REFRESH_COOKIE_ENABLED=true`),
`AUTH_CSRF_SECRET` (≥32 chars) whenever the cookie transport is enabled,
`AUTH_RATE_LIMIT_STORE=postgres`, `AUTH_RATE_LIMIT_HASH_SECRET` (≥32 chars),
an explicit `AUTH_REFRESH_COOKIE_SAME_SITE` value in cookie mode (`strict`/`lax`
for a same-site deployment; `none` only for a reviewed split-origin deployment),
`AUTH_REFRESH_COOKIE_SECURE=true` when cookie mode is enabled (not required in
body mode), `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, and
`EMAIL_FROM_ADDRESS`. The console provider and any console-email override are
rejected in production; missing Brevo configuration is a production-launch
blocker (§24 class 4), not a claim that a startup guard already exists.
`AUTH_TRUSTED_ORIGINS` must be non-empty and must not contain `*`. Test defaults
are added to `test/setup.ts` (dummy secrets, console provider, memory limiter, no
network); cookie-mode tests set `AUTH_REFRESH_COOKIE_ENABLED=true` with the
cookie-mode CSRF dependencies, and body-mode tests set it explicitly to `false`.

The production value is part of the deployment evidence in §24: a browser-first
deployment must record `AUTH_REFRESH_COOKIE_ENABLED=true` together with
`AUTH_CSRF_SECRET` and `AUTH_TRUSTED_ORIGINS`, because enabling cookie transport
without the CSRF controls is an invalid configuration. This document does not
claim that any environment currently has these values set.

Validation rules:

- `AUTH_REFRESH_IDLE_TTL_DAYS >= 1` and
  `AUTH_SESSION_ABSOLUTE_TTL_DAYS >= AUTH_REFRESH_IDLE_TTL_DAYS`. Equal values
  are allowed but documented as "no sliding extension" (the session dies at the
  same moment either way); the default 30/90 keeps idle and absolute distinct.
- `AUTH_SESSION_TOUCH_INTERVAL_SECONDS < AUTH_REFRESH_IDLE_TTL_DAYS × 86 400`,
  so the throttled touch cannot outlive the idle window.
- In production, `AUTH_REFRESH_COOKIE_ENABLED` must be set explicitly; absence is
  a startup error, not an implicit enable. When it is `true`,
  `AUTH_CSRF_SECRET` (≥32 chars), a non-empty `AUTH_TRUSTED_ORIGINS`, and
  `AUTH_REFRESH_COOKIE_SECURE=true` are all required. When it is `false`,
  `AUTH_CSRF_SECRET` is not used, but body transport remains the non-browser
  contract (§12.1).
- `EMAIL_RETRY_ATTEMPTS >= 0`, `EMAIL_TIMEOUT_MS >= 1 000`,
  `EMAIL_RETRY_BASE_DELAY_MS >= 100`.
- With the defaults, the email delivery worst case is
  `(3 × 5 s) + (2 × 10 s) = 35 s`; see §16. Forgot-password adds its response
  floor and jitter (`AUTH_FORGOT_PASSWORD_FLOOR_MS` +
  `AUTH_FORGOT_PASSWORD_JITTER_MS`, ≤ 1 000 ms with the defaults).
- `AUTH_FORGOT_PASSWORD_FLOOR_MS >= 0`, `AUTH_FORGOT_PASSWORD_JITTER_MS >= 0`,
  and their sum ≤ 5 000 ms. A zero floor disables the wait but not the generic
  response; the timing trade-off is documented in §12.6.
- `EMAIL_PROVIDER=brevo` requires both `BREVO_API_KEY` and
  `EMAIL_FROM_ADDRESS`; `EMAIL_PROVIDER=console` is valid only in development and
  test and is rejected in production. There is no console-email production
  override.
- `AUTH_PASSWORD_MIN_LENGTH = 12` and `AUTH_PASSWORD_MAX_LENGTH = 128` in all
  environments; these are policy constants, not deployment preferences. The
  startup guard must reject any other value, and the service enforces both as
  Unicode code-point counts before hashing (§12.5.2). A configuration lower than
  the policy, or a library decorator that does not count code points, is not an
  acceptable substitute.
- `AUTH_REFRESH_COOKIE_SAME_SITE=none` requires
  `AUTH_REFRESH_COOKIE_SECURE=true` in every environment, and the CSRF controls
  of §12.1 remain mandatory in that mode.
- `AUTH_TRUSTED_ORIGINS` entries must be absolute `http(s)` origins with no path,
  no trailing slash, and no wildcard; every Origin header on a cookie-authenticated
  auth route is compared exactly.
- `AUTH_RATE_LIMIT_STORE=postgres` requires `AUTH_RATE_LIMIT_HASH_SECRET`
  (≥32 chars); the application refuses to start with `postgres` and no secret,
  because an unsalted hash of an email address is reversible by enumeration.
- `SECURITY_EVENT_RETENTION_DAYS >= 30` when non-zero (a shorter window destroys
  investigation value) and `0` explicitly means "pruning disabled"; retention is
  documented in §18.4.5. The freshness verification in §18.4.5 is **conditional**:
  it is specified only for a non-zero value. With `0`, "pruning disabled" is the
  expected state and no `min(created_at)` assertion applies.

`@node-rs/argon2` (native, prebuilt) remains the hashing library; its Vercel
bundle must be verified with the existing local Vercel build harness before
merge, exactly as the Swagger fix was.

---

## 16. Email provider abstraction and delivery reliability

```text
EmailProvider (interface)
  send(message: EmailMessage): Promise<void>

EmailMessage
  to: { email: string; name?: string }
  subject: string
  html: string
  text: string
  tags?: string[]
```

- `BrevoEmailProvider` — direct `fetch` to
  `https://api.brevo.com/v3/smtp/email`; no SDK, no CommonJS dependency.
- `ConsoleEmailProvider` — the default in development/test so the app runs with
  no credentials; it is never selected in production (§15). It logs only a
  non-sensitive delivery summary at `debug`:
  recipient (canonical email, or a redacted identifier in shared logs), subject,
  and template tag. It must **never** log an action link, verification/reset URL,
  raw token, token hash, password, session cookie, CSRF token, API key, or any
  other credential; links stay only inside the rendered message passed to the
  provider. This extends the D1 redaction matrix (§16 "Email-provider redaction
  matrix"; §12.5.2) to provider logging. No logger or provider output was
  inspected.
- `EmailService` — owns templates and public methods
  (`sendEmailVerification`, `sendPasswordReset`, `sendVendorInvitation`).
  Templates are small typed functions returning `{ subject, html, text }`.
- Provider selection is a Nest provider factory bound to `EMAIL_PROVIDER`;
  calling code depends only on the interface (Dependency Inversion).

### Email-provider redaction matrix (D1, extends §12.5.2)

| Field / artifact | Provider log / metric | Rule |
| --- | --- | --- |
| Recipient (canonical email), subject, template tag | Allowed at `debug` | delivery summary only; redact the recipient in shared/production-like logs |
| Provider name, HTTP status, attempt count, user/vendor id in `email.delivery_failed` | Allowed | structured, non-credential |
| Action link, verification/reset URL, raw token, token hash, password, access/refresh/CSRF token, `Cookie`/`Set-Cookie` | **Forbidden** | D1 deny-by-default (§12.5.2); no log-and-mask |
| `BREVO_API_KEY` or any credential/config secret | **Forbidden** | credentials are never logged by any provider |

This is a specification of the deny-by-default matrix, not a claim that a logger,
provider, or runtime output was inspected or is correct.

### Retry policy (no job system)

- Each send has a 5 s timeout (`AbortSignal.timeout`) and up to
  `EMAIL_RETRY_ATTEMPTS` extra attempts.
- Retry only on: network error/timeout, HTTP 429, and HTTP 5xx.
- Honor `Retry-After` (seconds or HTTP date) capped at 10 s; otherwise use
  exponential backoff `base × 2^attempt` with jitter (`500 ms`, `1 s`).
- Never retry other 4xx (bad payload, invalid key) — those are configuration
  errors and are surfaced in logs.
- **Worst-case duration (correction 5):** `(3 attempts × 5 s timeout) +
  (2 retry delays × 10 s Retry-After cap) = 35 s`, plus the business/database
  time already spent. The HTTP request **awaits** the send and its retries
  before returning the business response. The business transaction has already
  committed before the first attempt, so the retry loop never holds a database
  transaction or row lock open (§4.1, rule 5).
- Consequence: `POST /auth/register`, `POST /auth/resend-verification`,
  `POST /auth/forgot-password`, and invitation creation/resend can take up to
  ~35 s in the worst case. Normal Brevo latency is sub-second. Forgot-password
  adds its response floor and jitter on top of whichever branch runs (§12.6).
  The serverless function `maxDuration` must exceed this bound (≥ 45 s
  recommended) or `EMAIL_RETRY_ATTEMPTS`/`EMAIL_TIMEOUT_MS` must be reduced
  operationally. This is an explicit latency trade-off, not a hidden timeout.

### Failure handling

- A failed delivery never rolls back the business operation. The user, token,
  membership, or invitation is still valid and already committed.
- The API response is unchanged by an email failure: registration still returns
  `201`, and resend/forgot-password/invitation endpoints still return their
  normal `200`/`202`. Delivery failure is never exposed to the caller (no
  enumeration signal, no partial-failure status) and is only observable in
  logs/metrics and through the resend flows. Forgot-password applies its floor
  even when delivery fails instantly, so a fast failure is not a timing oracle
  (§12.6).
- Every failure is logged as a structured event (`email.delivery_failed`) with
  the provider, HTTP status, template tag, attempt count, and user/vendor id.
  Tokens, token hashes, action links, verification/reset URLs, passwords, and
  provider credentials/API keys are never logged (D1 matrix above; §12.5.2).
- Recovery is user- or staff-triggered, using endpoints that already exist:
  - `POST /auth/resend-verification` (authenticated, 3/15 min),
  - `POST /auth/forgot-password` (public, 3/15 min; issues a new token and
    invalidates the old one),
  - `POST /vendors/:vendorId/invitations/:invitationId/resend` (staff, revokes
    the old link and creates a new one only when the §9 eligibility table allows
    it).
- Because issuing a new token always invalidates the previous one, a user who
  clicks an older email gets `INVALID_TOKEN` and can request a fresh link.
- No outbox table and no background worker in Stage 3. Documented trade-off: a
  send that exhausts retries is not retried automatically; the operational
  answer is the resend endpoints plus log alerting. A transactional outbox is
  the future upgrade if delivery guarantees become business-critical.

---

## 17. Module layout

The following is the **target layout after implementation**, not a claim that
every file exists today. `prisma/seed.ts` and the prune/bootstrap scripts are
required additions governed by §19; the bootstrap command and its npm alias must
be created as part of implementation.

```text
src/modules/auth/
  auth.module.ts
  auth.controller.ts
  auth.service.ts
  session.service.ts             session create/revoke, LRU, activity touch
  refresh-token.service.ts       rotation + full-history reuse detection
  password-reset.service.ts
  email-verification.service.ts
  auth-cookie.service.ts         Set-Cookie/clear with the §12.1 attributes
  csrf.service.ts                derive/verify the session-bound CSRF token (F1)
  csrf.guard.ts                  Origin + server-derived token check on auth routes
  dto/
  password-policy.ts             12–128 code points, NFC, no trim (§12.5.2)
src/modules/users/
  users.module.ts
  users.controller.ts
  users.service.ts
  dto/
src/modules/vendors/
  vendors.module.ts
  vendors.controller.ts
  vendors.service.ts
  vendor-invitations.service.ts
  vendor-members.service.ts
  vendor-roles.service.ts
  vendor-ownership.service.ts
  vendor-provisioning.service.ts
  dto/
src/modules/platform/
  platform.module.ts
  platform-users.controller.ts   suspend / reactivate (§12.9)
  platform-users.service.ts
src/modules/rbac/
  rbac.module.ts
  platform-roles.service.ts
  permission-catalog.ts
src/common/auth/
  jwt-auth.guard.ts
  allow-revoked-session.decorator.ts   route-scoped marker (§12.5.1)
  permissions.guard.ts
  ownership.service.ts           shared "active owner" predicate + vendor lock
  current-user.decorator.ts
  authenticated-user.interface.ts
  vendor-status.decorator.ts     @RequireVendorStatus (§13)
src/common/rate-limit/
  rate-limit.decorator.ts        existing
  rate-limit.guard.ts            existing
  rate-limit.store.ts            RateLimitStore interface (M2)
  memory-rate-limit.store.ts     development only
  postgres-rate-limit.store.ts   rate_limit_counters (§6.18)
src/infrastructure/security/
  security-event-recorder.ts     SecurityEventRecorder.record(); own transaction
src/infrastructure/crypto/
  password-hasher.ts
  token.service.ts
src/infrastructure/email/
  email.module.ts
  email.provider.ts
  brevo-email.provider.ts
  console-email.provider.ts
  email.service.ts
  templates/
prisma/seed.ts
scripts/grant-platform-role.mjs        required bootstrap CLI; not present today
scripts/prune-auth-data.mjs            required prune job; not present today
```

Dependency direction: controllers → services → Prisma; guards and crypto/email
are injected through interfaces. No service imports a controller or another
module's Prisma queries directly.

---

## 18. Migration plan

### 18.1 Create (corrected workflow, H1)

Revision 9 generated the migration with `migrate dev` and appended the raw SQL
**after** it had already been applied. That is not a valid workflow: an applied
migration is immutable, so the constraints either never existed or existed only
on the author's machine. Revision 10 replaces the sequence with a create-only
path where every object is authored and reviewed **before** the migration is
applied.

**Non-negotiable rules**

1. A migration that has been applied to any shared database is **never edited**.
   Corrections are a new migration.
2. Raw-SQL objects are appended to the generated `migration.sql` **before**
   `migrate deploy`, and the completed file is what gets applied everywhere
   (local, preview, production).
3. The applied migration and the repository file must be provably identical: the
   checksum recorded in `_prisma_migrations` is compared after deploy.
4. A migration is not "done" because a command exited 0. It is done when the
   information-schema verification below passes against the target database.

**Workflow**

1. Write the 17 managed models into `prisma/schema.prisma` exactly as proposed,
   add the `RateLimitCounter` external-table declaration (§6.18), and add the
   `@@index([absoluteExpiresAt])` from §6.2.
2. `npx prisma validate` and `npx prisma format`.
3. Confirm the target database is empty: `npx prisma migrate status` plus a
   read-only `_prisma_migrations` check. Never point this at a database that has
   data.
4. **Generate without applying**:
   `npx prisma migrate dev --name init_identity_access --create-only`.
   If Neon refuses a shadow database, generate the same file with
   `npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script > prisma/migrations/<ts>_init_identity_access/migration.sql`.
   Both paths produce an **unapplied** migration directory. With the
   required external-table declaration active, the generated DDL must contain **no**
   statement for `rate_limit_counters`; step 5 adds that table by raw SQL. Do not
   run `migrate deploy` yet.
5. **Append the raw-SQL objects to that file, before applying.** The file must
   contain, in addition to the generated DDL:
   - raw partial indexes (Prisma `@@index` cannot express a `WHERE` predicate, so
     these are authored in raw SQL; their exact names and predicates are part of
     the reviewed contract and §18.7 guards them against `DROP INDEX`):
     - `CREATE UNIQUE INDEX vendor_roles_one_owner_per_vendor ON vendor_roles
       (vendor_id) WHERE is_owner;`
     - `CREATE UNIQUE INDEX vendor_invitations_one_active_per_member ON
       vendor_invitations (vendor_member_id) WHERE consumed_at IS NULL AND
       revoked_at IS NULL;` (the predicate is immutable, so expired invitations
       are revoked by the invitation flow before a new row is inserted),
   - `vendor_permissions.key LIKE 'vendor.%'`,
   - `platform_permissions.key LIKE 'platform.%'`,
   - deterministic `C` collation on `users.email`, `vendors.email`, and
     `vendor_invitations.invitee_email`: the generated column definitions are
     adjusted in the unapplied migration to `varchar(320) COLLATE "C"` before
     the `users.email` unique constraint is created. Prisma still maps these
     fields as `@db.VarChar(320)`; schema-level collation is set in migration
     DDL, not in Prisma (§4.2, F6);
   - canonical, ASCII, and shape CHECKs using the explicit ASCII mapping
     `translate(value, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz')`
     (never `lower()`): `users_email_canonical`
     (`email = translate(email, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz')`)
     and `users_email_ascii`
     (`email ~ '^[\x21-\x7E]+$'`) (§4.2, F6),
   - `vendors_email_canonical` / `vendors_email_ascii` / `vendors_email_shape` use the same `translate()`
     mapping on nullable `vendors.email` (§4.2, F6),
   - `vendor_invitations_email_canonical` / `vendor_invitations_email_ascii`
     use the same mapping on `invitee_email` (§4.2, F6). `users_email_shape`,
      `vendors_email_shape`, and `vendor_invitations_email_shape` implement the
      D5 parity rule: 254-octet mailbox, 64-octet local part, 255-octet domain,
      single `@`, local dot-atom syntax, and every DNS label 1–63 octets with no
      leading/trailing hyphen; nullable `vendors.email` passes when `NULL`
      (§4.2, F6, D5),
   - `users_status_timestamps` (§6.1, F7):
     `CHECK ((status = 'ACTIVE' AND deactivated_at IS NULL AND suspended_at IS NULL) OR (status = 'INACTIVE' AND deactivated_at IS NOT NULL AND suspended_at IS NULL) OR (status = 'SUSPENDED' AND suspended_at IS NOT NULL))`,
   - host-only `inet` CHECKs for `sessions.ip_address` and
     `security_events.ip_address` (§6.2, §6.17, F5),
   - `contractor_profiles.years_of_experience` range,
   - `sessions.expires_at <= sessions.absolute_expires_at`,
   - `session_tokens` chain consistency:
     `CHECK ((consumed_at IS NULL) = (replaced_by_token_id IS NULL))`, so a
     consumed token always records its replacement and a replacement link is
     never present on an unconsumed token,
   - `CREATE INDEX vendor_invitations_prune_revoked_idx` on
     `vendor_invitations (revoked_at) WHERE consumed_at IS NULL AND revoked_at IS NOT NULL`
     (§6.7, F8),
   - `CREATE TABLE rate_limit_counters` and its expiry index (§6.18, M2).
   The generated Prisma DDL already contains
   `security_events_created_at_idx` from the model's `@@index([createdAt])`;
   the review confirms it is present rather than adding it twice.
6. **Review the complete file before applying.** Read it end to end and check
   each object against this document; the review is of the migration that will
   actually run, not of the schema that generated it. Confirm no `DROP`, no
   `TRUNCATE`, and no statement touching a table outside this scope. This review
   is required for **every** later migration, not only the initial one; §18.7
   defines the permanent guard.
7. **Apply with the deploy command**: `npx prisma migrate deploy` against the
   real (Neon) database. `migrate dev` is not used against a shared database.
8. `npx prisma migrate status` must report the migration as applied, and
   `npx prisma generate` must succeed.
9. **Verify against the database, not against the file**:
   - all **18 application/infrastructure tables** exist (17 managed Prisma
     models plus the externally managed `rate_limit_counters`). Prisma's own
     `_prisma_migrations` table also lives in
     `public` and is **excluded** from this count; it is migration metadata, not
     application schema;
   - the composite FKs exist, including the `session_tokens` self-FK on
     `(replaced_by_token_id, session_id)`;
   - `sessions_absolute_expires_at_idx`,
     `security_events_created_at_idx`, `rate_limit_counters_expires_at`, and
     `vendor_invitations_prune_revoked_idx` exist;
   - the three raw partial indexes exist with their exact names and `WHERE`
     predicates — `vendor_roles_one_owner_per_vendor` (`WHERE is_owner`),
     `vendor_invitations_one_active_per_member` (`WHERE consumed_at IS NULL AND
     revoked_at IS NULL`), and `vendor_invitations_prune_revoked_idx` (`WHERE
     consumed_at IS NULL AND revoked_at IS NOT NULL`); each `indexdef` is
     compared with §18.1 step 5 so a later migration cannot silently drop and
     recreate an index with a broader predicate (§18.7);
   - every CHECK constraint listed in step 5 exists (in particular
     `users_status_timestamps`, the nine email CHECKs (canonical, ASCII, and shape
      on each email column), and both `inet` host
     CHECKs);
   - `users.email`, `vendors.email`, and `vendor_invitations.invitee_email`
     report `attcollation = 'C'`, and the `users.email` unique index uses that
     C-collated column; no email column or unique index uses a
     locale-sensitive or nondeterministic collation (§4.2, F6);
   - the enum `security_event_type` contains all eight values (§5);
   - the checksum in `_prisma_migrations` matches the SHA-256 of the migration
     file in the repository.
10. Record the command output and the verification query results in the Stage 3
    completion report.

After `migrate deploy`, `public` contains **19** tables: the 18
application/infrastructure tables plus Prisma's `_prisma_migrations` metadata
table. The two **count/name queries** below (the `count(*)` assertion and the
`table_name` listing) filter `_prisma_migrations` out explicitly, so an
assertion of "18" always refers to application schema and never silently absorbs
Prisma's bookkeeping row set. The remaining queries below target specific
objects rather than table counts and do not carry that predicate. If a future
migration adds a table, the expected count changes with it; the metadata table
never counts toward it.

```sql
-- Verification (run against the target database, read-only)

-- 18 application/infrastructure tables. _prisma_migrations also lives in
-- public but is Prisma migration metadata, so it is excluded from this count.
SELECT count(*)
  FROM information_schema.tables
 WHERE table_schema = 'public'
   AND table_name <> '_prisma_migrations';
-- expect 18 application/infrastructure tables (17 managed models + rate_limit_counters)

-- The same set as names, to confirm each expected table is present.
SELECT table_name FROM information_schema.tables
 WHERE table_schema = 'public'
   AND table_name <> '_prisma_migrations'
 ORDER BY table_name;

SELECT indexname, indexdef FROM pg_indexes
 WHERE schemaname = 'public'
   AND indexname IN ('sessions_absolute_expires_at_idx',
                     'security_events_created_at_idx',
                     'rate_limit_counters_expires_at',
                     'vendor_invitations_prune_revoked_idx',
                     'vendor_roles_one_owner_per_vendor',
                     'vendor_invitations_one_active_per_member');
-- The three raw partial indexes are checked by exact name AND predicate via
-- indexdef; a missing index or a redefined predicate is a review failure (§18.7).

-- F6 collation evidence: all three email columns must explicitly report C
-- collation, and the users.email unique index must cover that C-collated column.
SELECT c.relname AS table_name, a.attname AS column_name, co.collname
  FROM pg_attribute AS a
  JOIN pg_class AS c ON c.oid = a.attrelid
  JOIN pg_namespace AS n ON n.oid = c.relnamespace
  LEFT JOIN pg_collation AS co ON co.oid = a.attcollation
 WHERE n.nspname = 'public'
   AND ((c.relname = 'users'          AND a.attname = 'email')
     OR (c.relname = 'vendors'        AND a.attname = 'email')
     OR (c.relname = 'vendor_invitations' AND a.attname = 'invitee_email'))
 ORDER BY 1, 2;
-- expect exactly three rows, each with collname = 'C'.

SELECT ui.relname AS index_name, pg_get_indexdef(i.indexrelid) AS indexdef
  FROM pg_index AS i
  JOIN pg_class AS ui ON ui.oid = i.indexrelid
  JOIN pg_class AS t ON t.oid = i.indrelid
  JOIN pg_attribute AS a ON a.attrelid = t.oid
                        AND a.attname = 'email'
                        AND a.attnum = ANY(i.indkey::smallint[])
 WHERE t.relnamespace = 'public'::regnamespace
   AND t.relname = 'users'
   AND i.indisunique;
-- expect the one users.email unique index, whose indexdef uses the C-collated
-- column; missing or nondeterministic-collation evidence is a review failure.

-- External table contract (D4): precision, nullability, and default must match §6.18.
SELECT column_name, data_type, datetime_precision, is_nullable, column_default
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'rate_limit_counters'
 ORDER BY ordinal_position;
-- expect window_started_at/window_expires_at: timestamp with time zone, precision 3,
-- nullable NO, no default; counter: integer, nullable NO, default 0.

SELECT conrelid::regclass AS table_name, conname, pg_get_constraintdef(oid)
  FROM pg_constraint
 WHERE contype = 'c' AND connamespace = 'public'::regnamespace
 ORDER BY 1, 2;

SELECT enumlabel FROM pg_enum
  JOIN pg_type t ON t.oid = pg_enum.enumtypid
 WHERE t.typname = 'security_event_type' ORDER BY enumsortorder;   -- expect 8

SELECT checksum, migration_name, finished_at
  FROM _prisma_migrations ORDER BY started_at;
```

Any mismatch stops the process. The remedy is a **new** migration that adds the
missing object; the applied file is never edited and the database is never
patched by hand.

**Why the create-only step matters.** `migrate dev` applies immediately and then
records a checksum. Appending SQL afterwards changes the file without changing
the recorded checksum, so the database and the repository diverge silently and
every later environment gets a different database from the one that was tested.
`--create-only` plus review plus `migrate deploy` is the only sequence in which
the reviewed artifact is the applied artifact.

No migration is claimed as applied until steps 8–9 run against Neon.

### 18.2 Backfill

None: the database has no identity data and no migrations.

### 18.3 Rollback

`npx prisma migrate resolve --rolled-back` only for a failed in-progress
migration. Destructive rollback of an applied identity migration is not part of
Stage 3; Neon's branch/PITR is the recovery path.

### 18.4 Retention boundaries and pruning

"Identity data is retained" means **business identity records**, not every
authentication artifact. The two classes are deliberately different.

#### 18.4.1 Retained business identity records (and the one time-bounded history class)

| Record | Retention rule |
| --- | --- |
| `users` | Retained permanently. `DELETE /users/me` sets `INACTIVE`; no endpoint or script deletes a user row. |
| `vendors` | Retained permanently. Status changes only. |
| `vendor_members` | Retained permanently, including `REMOVED` rows; reactivation reuses the same row (§10). |
| `vendor_roles`, `vendor_permissions`, `vendor_role_permissions`, `vendor_member_roles`, `platform_*`, `user_platform_roles` | Retained according to the existing role/removal rules. Removing a member deletes its role assignments; the membership row and history remain. OWNER history is **qualified**: the durable record is the current `vendor_member_roles` assignment (and `users.status`), while `SecurityEvent` rows are time-bounded and are pruned at `SECURITY_EVENT_RETENTION_DAYS` (§18.4.5), so an owner change older than that window is not recoverable from the live database. |
| `security_events` | Append-only security history, retained for `SECURITY_EVENT_RETENTION_DAYS` (default **365**) and then deleted in bounded batches (§18.4.5). Not a general audit log. |

Consequences that must remain true:

- Deactivation preserves memberships, role assignments, and all history rows;
  only sessions/tokens are revoked, not deleted.
- Membership removal keeps the `VendorMember` row and its id; a later invitation
  reactivates that same row.
- The pruning script never deletes `users`, `vendors`, `vendor_members`, roles,
  or permission assignments. `SecurityEvent` is the **one** history class with a
  time-based retention rule, and it is defined here rather than left implicit
  (L4): a security event is investigation data with a bounded useful life, not a
  legal record, and keeping PII (IP address, truncated user agent) forever
  without a stated purpose is the larger risk.
- Changing the retention window is a configuration change
  (`SECURITY_EVENT_RETENTION_DAYS`), not a code change; reducing it below the
  configured window immediately makes older rows eligible at the next run.
  Setting it to `0` disables pruning and is only acceptable for a deployment
  that has a separate archival process; it is logged as a warning at startup.
  With `0`, the freshness verification in §18.4.5 is **not applicable** and must
  not be asserted as a failure; the expected state is "no pruning".

#### 18.4.2 Temporary authentication artifacts (prunable)

| Record | Eligible when | Effect |
| --- | --- | --- |
| `sessions` + `session_tokens` | `absolute_expires_at <= $1`, where `$1` is the script-computed cutoff (`now() - AUTH_SESSION_TOKEN_RETENTION_DAYS`) bound as a parameter | The session and all its token-chain rows are deleted. `SecurityEvent.session_id` becomes `NULL` (`onDelete: SetNull`); the event itself survives. |
| `auth_tokens` | `expires_at <= $1` with the same bound cutoff (covers expired, consumed, and revoked rows) | Row deleted. A consumed or revoked row that has not yet expired is retained until the window passes. |
| `vendor_invitations` | `consumed_at IS NULL` **and** (`revoked_at <= $1` or `expires_at <= $1`) with the same bound cutoff | Expired/revoked **unconsumed** rows are deleted; consumed rows are membership history and are never pruned. |

- **Consumed invitations are membership history and are never pruned.** They are
  the record that the member accepted; their growth tracks membership lifecycle
  events, not token rotations.
- Revocation is a security state, not a retention trigger: a revoked session is
  still retained until its absolute lifetime plus the retention window expires.
- A session with a live `absolute_expires_at` is never deleted by the script,
  even if it is revoked or idle.
- Deleting an already-expired session does not delete its user, membership, role
  assignments, or security events.
- After a session is pruned, its refresh tokens are gone: presenting one returns
  `401 INVALID_REFRESH_TOKEN` rather than `SESSION_EXPIRED`/`SESSION_REVOKED`.
  That is acceptable because the retention window is far beyond every session
  deadline.
- A pruned invitation can no longer be resent by id; staff create a new
  invitation for the membership, and the creation flow replaces any live link.
- The script only ever deletes rows that are already unusable. It never deletes a
  row that could still authorize a request.

#### 18.4.3 Growth and pruning mechanics

`session_tokens` grows with every refresh: a 15-minute access token yields ~96
rotations/day. An idle 30-day session accumulates ~2,880 rows (~0.3 MB with
indexes); a session kept active for the full 90-day absolute TTL accumulates
~8,640 rows (~1 MB). `scripts/prune-auth-data.mjs` (manual or scheduled outside
the API process) handles this:

- Each batch is its own short transaction and uses the PostgreSQL clause order
  `DELETE FROM <t> WHERE id IN (SELECT id FROM <t> WHERE <eligibility> ORDER BY
  id LIMIT $batch FOR UPDATE SKIP LOCKED) AND <eligibility>` so concurrent runs
  do not block each other or duplicate work. PostgreSQL 16 parses both the
  `LIMIT $batch FOR UPDATE SKIP LOCKED` and `FOR UPDATE SKIP LOCKED LIMIT $batch`
  orderings; this document standardizes on `LIMIT` before the locking clause.
  `$1` is a bound cutoff instant computed by the script;
  timestamps are never interpolated into SQL text. Batch size is a CLI flag
  (default 1 000), not application config. The concrete forms are:

```sql
DELETE FROM sessions
 WHERE id IN (
   SELECT id FROM sessions
    WHERE absolute_expires_at <= $1
    ORDER BY id
    LIMIT $batch
      FOR UPDATE SKIP LOCKED
 )
   AND absolute_expires_at <= $1;

DELETE FROM auth_tokens
 WHERE id IN (
   SELECT id FROM auth_tokens
    WHERE expires_at <= $1
    ORDER BY id
    LIMIT $batch
      FOR UPDATE SKIP LOCKED
 )
   AND expires_at <= $1;

-- Consumed invitations are excluded from the candidate set AND from the DELETE,
-- so a membership-acceptance row can never be pruned.
DELETE FROM vendor_invitations
 WHERE id IN (
   SELECT id FROM vendor_invitations
    WHERE consumed_at IS NULL
      AND (revoked_at <= $1 OR expires_at <= $1)
    ORDER BY id
    LIMIT $batch
      FOR UPDATE SKIP LOCKED
 )
   AND consumed_at IS NULL;
```

- The command is idempotent, prints affected counts per table, and commits each
  batch independently; a crash leaves the remaining eligible rows for the next
  run.
- It is **not** a background job inside the API and never runs inside a request
  transaction. It holds no lock while the app serves traffic beyond the current
  batch's row locks.
- The retention window is the tuning knob. If volume becomes a concern later,
  change `AUTH_SESSION_TOKEN_RETENTION_DAYS`; no new retention subsystem is
  introduced here.
- The script refuses to delete any row outside the eligibility rules above and
  fails closed if its cutoff computation is invalid.

#### 18.4.4 Rate-limit counter cleanup

`rate_limit_counters` (§6.18) is bounded by the number of active windows, but a
completed window is dead weight and must not accumulate. The **physical** expiry
column is `window_expires_at`; the cutoff is computed by the script (current
time minus the one-hour grace) and bound as `$1`, never interpolated:

```sql
DELETE FROM rate_limit_counters
 WHERE bucket_key IN (
   SELECT bucket_key FROM rate_limit_counters
    WHERE window_expires_at <= $1
    ORDER BY window_expires_at
    LIMIT $batch
      FOR UPDATE SKIP LOCKED
 )
   AND window_expires_at <= $1;
```

- Parameterization and clause order follow §18.4.3: `LIMIT $batch` precedes
  `FOR UPDATE SKIP LOCKED`, and `$1` is a bound `timestamptz`. The **logical**
  expiry of the other temporary artifacts is their `expires_at` column and is
  bounded the same way (`expires_at <= $1`, §18.4.3); `security_events` uses
  `created_at < $1` (§18.4.5).
- Same batch size, same transaction-per-batch, same idempotence as the auth
  pruning above; it runs in the same script and reports its own count.
- The one-hour grace is deliberate: a client whose window just expired must not
  have its counter reset by a concurrent prune before the next request lands, so
  a stale row is harmless and a missing row only restarts a window one hour late
  at worst.
- Missing-table behavior: if `AUTH_RATE_LIMIT_STORE=memory`, the table is still
  expected to exist (it is created by the initial migration in §18.1) and this
  statement affects zero rows. If the table is absent, the script **fails closed**
  with a diagnostic naming the table; absence is not treated as "nothing to
  prune", because it means the externally managed DDL or the migration guard
  (§18.7) has failed. The script does not create the table and does not skip the
  check. This is a required behavior specification, not a claim that a run was
  executed.

#### 18.4.5 `SecurityEvent` retention and PII (L4)

| Aspect | Rule |
| --- | --- |
| Retention | `created_at < $1`, where `$1` is the bound cutoff computed as `now() - SECURITY_EVENT_RETENTION_DAYS`; eligible rows are deleted in batches (§18.4.3). Default **365 days**; `0` disables pruning. |
| Mechanism | The same `scripts/prune-auth-data.mjs`, same `FOR UPDATE SKIP LOCKED` batch style, reported as its own table count. |
| What is deleted | The whole row. There is no partial scrub: free-form IP/user-agent data and all linkable actor/subject/session/vendor/member identifiers leave with it. |
| What survives | Nothing of the event. Ownership history that must outlive the window is represented by the *current* `vendor_member_roles` / `users.status` state, not by events; the event table is investigation data and §18.4.1 qualifies the OWNER-history claim accordingly. |
| PII allow-list | `ipAddress` (PostgreSQL `inet`) and `userAgent` (truncated to 512 characters) are the only free-form personal data. `actorUserId`, `subjectUserId`, `sessionId`, `vendorId`, `vendorMemberId`, and allow-listed metadata identifiers (for example `targetMemberId` and `roleId`) are linkable personal-data identifiers for privacy classification. `metadata` is restricted to the per-type allow-list in §6.17 and never contains email addresses, names, tokens, token hashes, or action links. The recorder drops non-allow-listed keys. |
| Access | Application role: insert + select only; no `UPDATE`/`DELETE` grant. The prune script uses the separate pruner role (§18.5). No query API in Stage 3. |
| Backups | Neon PITR retains deleted rows for the provider's backup window; that window is documented operationally and is outside this table's control. A retention claim applies to the live database, and this document does not claim otherwise. |
| Verification | **Conditional on `SECURITY_EVENT_RETENTION_DAYS > 0`:** `SELECT min(created_at) FROM security_events` must not be older than the configured window plus one prune interval; a test seeds rows on both sides of the cutoff and asserts only the old ones are removed (the test is a specification, not an executed result). With `SECURITY_EVENT_RETENTION_DAYS = 0`, pruning is disabled by design, this freshness assertion is **not applicable**, and the expected observation is that rows on both sides of the cutoff remain. |

Deleting a session row leaves `security_events.session_id` `NULL`
(`onDelete: SetNull`), and pruning events deletes nothing else. The two
retentions are independent: an event does not keep a session alive, and a
session's deletion does not delete an event.

### 18.5 Database roles and least privilege (F9)

The application, the migration job, the pruning job, the bootstrap CLI login,
the non-login function owner used by the bootstrap grant, and the
concurrency-test observer are **different PostgreSQL roles**.
Sharing one role for these duties would
give the running API the ability to drop tables and give a cron job the ability to
read tenant data it never needs. The roles below are the required separation; the
SQL is **illustrative** and must be executed by a DBA or adapted to the hosting
provider's supported mechanism. No password, credential, or provider-specific
capability is invented here, and this document does not claim that any role
exists in any environment.

| Role (illustrative name) | Used by | Owns objects? | Purpose |
| --- | --- | --- | --- |
| `buildora_migrator` | Migration job only (`prisma migrate deploy`) | **Yes** — owns the schema and tables | DDL: create/alter tables, indexes, constraints, enum types |
| `buildora_app` | API runtime | No | DML on domain tables; no DDL, no `TRUNCATE`, no `DELETE` on append-only history |
| `buildora_pruner` | `scripts/prune-auth-data.mjs` only | No | `SELECT`/`DELETE` on the prunable tables only |
| `buildora_bootstrap` | `scripts/grant-platform-role.mjs` only (§19) | No | Login role: `CONNECT`, `USAGE` on `public`, and `EXECUTE` on `public.grant_bootstrap_super_admin(text)` only; **no direct table DML and no DDL** |
| `buildora_bootstrap_definer` | Database function owner only (§19); **no connections** | No | `NOLOGIN` owner of the narrow `SECURITY DEFINER` function; final grants are `USAGE` on `public`, `SELECT (id, email, status, email_verified_at)` and `UPDATE (updated_at)` on `users`, `SELECT (id, key)` and `UPDATE (updated_at)` on `platform_roles`, and `SELECT (user_id, platform_role_id)` plus `INSERT (user_id, platform_role_id)` on `user_platform_roles`; no permanent schema `CREATE`/DDL, no `DELETE`, no unrelated tables, no role membership (including no automatic `CREATEROLE` membership), and no `LOGIN` |
| `buildora_observer` | Test harness only (§20) | No | `pg_read_all_stats`; no table privileges at all |

**Separation rules.**

- The runtime role is **not** the owner of any table and has no `CREATE` on
  schema `public`, no `ALTER`/`DROP` on any table or index, no
  `ALTER DEFAULT PRIVILEGES`, and no `GRANT OPTION`. Runtime access is DML only
  and is granted **explicitly per table**; `_prisma_migrations` is never granted
  to a runtime role. There is no `GRANT ... ON ALL TABLES` anywhere in this
  specification: a new table grants nothing until it is reviewed and added by
  name. A compromised application therefore cannot alter the schema or drop a
  table, and a migration cannot be run accidentally by the API process.
- The migration role is used only by the deployment job. It is never placed in
  the application's environment, and the application's `DATABASE_URL` never
  belongs to it. The reviewed §18.6 break-glass procedure preserves this separation:
   the named human operators use the existing narrow `buildora_bootstrap` principal
   and the reviewed `SECURITY DEFINER` function, never the migration credential
   and never a direct table insert. No new database grant or role is introduced
   for break-glass.
- The pruner role is not the runtime role and has no `UPDATE` on any table. Its
  delete grants are exactly the retention targets: `sessions`, `session_tokens`,
  `auth_tokens`, `vendor_invitations` (unconsumed only; the runtime predicate is
  in the script and is not a grant), `security_events`, and
  `rate_limit_counters`. It has `SELECT` only on those tables because the
  eligibility predicates need to read them; it has no access to `users`,
  `vendors`, `vendor_members`, roles, or grants.
- The bootstrap login role is used only by the reviewed first-admin CLI, which
  connects as `buildora_bootstrap` and never uses the runtime or migration
  credential. It has no `SELECT`, `INSERT`, `UPDATE`, `DELETE`, or DDL grant on
  any domain table; its only domain privilege is `EXECUTE` on
  `public.grant_bootstrap_super_admin(text)`. That function is owned by a
  dedicated `NOLOGIN` definer role with column-scoped `SELECT` on only the
  columns read (including `users.email_verified_at` and the
  `user_platform_roles` key columns), column-scoped `UPDATE (updated_at)` on each
  locked table to satisfy PostgreSQL's row-locking privilege rule, and
  column-scoped `SELECT`/`INSERT` on `user_platform_roles`. The definer cannot
  log in, issues no
  `UPDATE`, has no permanent `CREATE`/DDL, no `DELETE`, no unrelated table
  access, and no final role membership. The runtime role keeps `SELECT` only on
  `user_platform_roles` and cannot grant platform roles (§4.1, §19). Whether the
  definer also needs an explicit `USAGE` grant on `public.user_status` (used by
  the function's `v_user_state` variable) is unresolved: it depends on the live
  ACLs and default privileges of that type in the target database, which this
  document cannot verify. Treat it as an open question requiring a live
  PostgreSQL check; do not assume it is granted by `USAGE` on schema `public`. Granting
  `UPDATE` directly to `buildora_bootstrap` or a table-wide `UPDATE` to the
  definer is explicitly rejected: the locking privilege rule is satisfied by
  the narrow definer identity, not by widening the CLI login role or by
  granting unrelated write capability.
- The observer role is test-only and is created by the test harness, not by a
  migration (§20, §24). It must not exist with `LOGIN` in production.

**Illustrative provisioning (DBA executes; not a migration).**

```sql
-- Roles. Passwords are set out of band (secret manager / provider console);
-- they are deliberately not written here.
CREATE ROLE buildora_migrator  LOGIN;
CREATE ROLE buildora_app       LOGIN;
CREATE ROLE buildora_pruner    LOGIN;
CREATE ROLE buildora_bootstrap LOGIN;

-- The migrator owns the schema objects. Run the migrations as this role.
ALTER SCHEMA public OWNER TO buildora_migrator;
-- After the migration has created the tables, transfer ownership explicitly if
-- the provider created them under a different bootstrap role:
-- ALTER TABLE users OWNER TO buildora_migrator;  -- repeat for every table

-- Runtime: connect, see the schema, and use DML only. No DDL is granted.
GRANT CONNECT ON DATABASE buildora TO buildora_app;
GRANT USAGE  ON SCHEMA public      TO buildora_app;
REVOKE CREATE ON SCHEMA public FROM buildora_app;
-- Explicit per-table grants. _prisma_migrations is deliberately excluded:
-- it is Prisma metadata and no runtime/pruner role accesses it.
GRANT SELECT, INSERT, UPDATE ON users, vendors, vendor_members,
                               contractor_profiles, sessions,
                               session_tokens, auth_tokens,
                               vendor_invitations TO buildora_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON vendor_roles, vendor_permissions,
                               vendor_role_permissions,
                               vendor_member_roles TO buildora_app;
GRANT SELECT ON platform_roles, platform_permissions,
                 platform_role_permissions,
                 user_platform_roles TO buildora_app;
-- Append-only security history: select + insert only, never UPDATE/DELETE.
GRANT SELECT, INSERT ON security_events TO buildora_app;
-- rate_limit_counters is reached only by raw SQL from the rate-limit store.
GRANT SELECT, INSERT, UPDATE ON rate_limit_counters TO buildora_app;

-- Pruner: only the retention targets, explicit per table, no UPDATE/INSERT.
GRANT CONNECT ON DATABASE buildora TO buildora_pruner;
GRANT USAGE  ON SCHEMA public      TO buildora_pruner;
REVOKE CREATE ON SCHEMA public FROM buildora_pruner;
GRANT SELECT, DELETE ON sessions, session_tokens, auth_tokens,
                        vendor_invitations, security_events,
                        rate_limit_counters
  TO buildora_pruner;

-- Bootstrap CLI login role: connect + schema usage + function EXECUTE only.
-- It gets no direct table DML. The 10.5 lookup/insert grants are removed.
--
-- Function owner provisioning (revisions 10.8-10.10). Run from BEGIN through COMMIT
-- as one transaction. <dba_admin>, a DBA/provider administrative identity that
-- is NOT buildora_app, buildora_pruner, buildora_bootstrap, or the definer,
-- performs the ownership transfer. <dba_admin> must own schema public, or hold
-- grant authority sufficient to revoke every privilege actually present that
-- REVOKE ALL ON SCHEMA public FROM PUBLIC must remove; CREATE grant option alone
-- is insufficient if other PUBLIC schema privileges exist. It must have
-- CREATEROLE or the provider equivalent. buildora_migrator owns tables in this
-- design but is NOT assumed to be a superuser or to hold CREATEROLE; if it
-- lacks these provisioning privileges, the provider owner/admin performs this
-- block and the mapping is recorded. When a non-superuser with CREATEROLE
-- creates a role, PostgreSQL 16 automatically grants the created role back to
-- that creator with ADMIN TRUE, SET FALSE, INHERIT FALSE, granted by the
-- bootstrap superuser; a superuser's role creation has no such automatic row.
-- That creator's REVOKE cannot remove the automatic row. The single transaction
-- must therefore be executed
-- through a provider-supported session or mechanism that can both perform the
-- ownership transfer as <dba_admin> and revoke the automatic membership as a
-- bootstrap superuser or provider-equivalent authorized principal before
-- COMMIT. If those actions require separate transactions or cannot be joined
-- atomically, stop: this sequence is not safe under the provider and the
-- prerequisite is external.
--
-- Execute the entire block as one non-autocommit unit with fail-fast error
-- handling. Any failed statement must ROLLBACK the whole block; no step may be
-- committed separately. Do not rely on an operator remembering to enable
-- transaction mode manually.
BEGIN;

-- Schema ACL hardening is part of this transaction, not a post-COMMIT step.
-- Revoke PUBLIC's schema privileges before CREATE FUNCTION so the function can
-- never become visible at COMMIT while PUBLIC can CREATE in schema public.
-- The schema owner keeps its owner privileges; explicit USAGE grants for the
-- runtime, pruner, bootstrap, and definer roles follow below and are unchanged.
-- If this REVOKE fails, fail-fast handling rolls back; no COMMIT path exists
-- while PUBLIC retains CREATE on schema public.
REVOKE ALL ON SCHEMA public FROM PUBLIC;

GRANT CONNECT ON DATABASE buildora TO buildora_bootstrap;
GRANT USAGE  ON SCHEMA public      TO buildora_bootstrap;
REVOKE CREATE ON SCHEMA public FROM buildora_bootstrap;
REVOKE SELECT ON public.users, public.platform_roles FROM buildora_bootstrap;
REVOKE INSERT ON public.user_platform_roles FROM buildora_bootstrap;

CREATE ROLE buildora_bootstrap_definer NOLOGIN;          -- function owner only

-- Temporary: let <dba_admin> SET ROLE to the new owner for ALTER FUNCTION.
-- When a non-superuser with CREATEROLE creates a role, PostgreSQL 16 creates a
-- separate ADMIN TRUE, SET FALSE, INHERIT FALSE membership granted by the
-- bootstrap superuser; a superuser-created role has no such automatic row. This
-- explicit grant is only for SET; it does not replace or remove that row.
GRANT buildora_bootstrap_definer TO CURRENT_USER
  WITH SET TRUE, INHERIT FALSE;

-- Definer's permanent privileges after provisioning. SELECT is limited to the
-- columns actually read. UPDATE (updated_at) on each locked table is the
-- narrowest privilege PostgreSQL accepts for any row-locking clause
-- (FOR KEY SHARE, FOR SHARE, FOR NO KEY UPDATE, or FOR UPDATE); this function
-- uses FOR SHARE on users and FOR UPDATE on platform_roles. It contains no
-- UPDATE statement and changes no domain data through it.
GRANT USAGE  ON SCHEMA public      TO buildora_bootstrap_definer;
REVOKE CREATE ON SCHEMA public FROM buildora_bootstrap_definer;
GRANT SELECT (id, email, status, email_verified_at) ON public.users
  TO buildora_bootstrap_definer;
GRANT UPDATE (updated_at) ON public.users
  TO buildora_bootstrap_definer;
GRANT SELECT (id, key) ON public.platform_roles
  TO buildora_bootstrap_definer;
GRANT UPDATE (updated_at) ON public.platform_roles
  TO buildora_bootstrap_definer;
GRANT SELECT (user_id, platform_role_id) ON public.user_platform_roles
  TO buildora_bootstrap_definer;
GRANT INSERT (user_id, platform_role_id) ON public.user_platform_roles
  TO buildora_bootstrap_definer;

-- Temporary: ALTER FUNCTION OWNER TO requires the new owner to have CREATE on
-- the function's schema at the moment of the transfer. This is revoked below.
GRANT CREATE ON SCHEMA public TO buildora_bootstrap_definer;

-- One narrow SECURITY DEFINER function. Illustrative DBA/DDL specification,
-- not an implemented or applied object. All application objects are qualified.
CREATE FUNCTION public.grant_bootstrap_super_admin(p_canonical_email text)
RETURNS TABLE (grant_result text, canonical_email text, platform_role_key text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
  v_user_id            uuid;
  v_user_email         text;
  v_user_state         public.user_status;
  v_user_verified_at   timestamptz;
  v_role_id            uuid;
  v_inserted           integer;
BEGIN
  -- Level 1 first: lock and re-read the target user under the lock. FOR SHARE
  -- conflicts with the FOR NO KEY UPDATE taken by an ordinary status or
  -- email-verification write, unlike FOR KEY SHARE.
  SELECT u.id, u.email, u.status, u.email_verified_at
    INTO v_user_id, v_user_email, v_user_state, v_user_verified_at
    FROM public.users AS u
   WHERE u.email = p_canonical_email
     FOR SHARE;

  -- "user_not_found" also covers an existing user that is not ACTIVE or whose
  -- email is not verified; no write occurs.
  IF v_user_id IS NULL
     OR v_user_state <> 'ACTIVE'
     OR v_user_verified_at IS NULL THEN
    RETURN QUERY SELECT 'user_not_found'::text, p_canonical_email, 'SUPER_ADMIN'::text;
    RETURN;
  END IF;

  -- Level 2b second: lock the seeded role only after the user lock. FOR UPDATE
  -- also blocks the FK KEY SHARE check from any concurrent grant insert.
  SELECT r.id INTO v_role_id
    FROM public.platform_roles AS r
   WHERE r.key = 'SUPER_ADMIN'
     FOR UPDATE;

  IF v_role_id IS NULL THEN
    RETURN QUERY SELECT 'platform_role_not_found'::text, v_user_email, 'SUPER_ADMIN'::text;
    RETURN;
  END IF;

  -- Idempotent grant-only operation; both implicit FK KEY SHARE checks
  -- now meet locks already held in the canonical order. The held FOR UPDATE on
  -- the role row also excludes a concurrent direct grant for the same role.
  INSERT INTO public.user_platform_roles (user_id, platform_role_id)
  VALUES (v_user_id, v_role_id)
  ON CONFLICT (user_id, platform_role_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN QUERY
    SELECT CASE WHEN v_inserted = 1 THEN 'granted'::text
                ELSE 'already granted'::text END,
           v_user_email, 'SUPER_ADMIN'::text;
END;
$fn$;

-- PostgreSQL grants EXECUTE to PUBLIC by default. Revoke it immediately, while
-- this transaction is still open and before any later provisioning statement.
-- The function is never committed with PUBLIC EXECUTE.
REVOKE ALL ON FUNCTION public.grant_bootstrap_super_admin(text) FROM PUBLIC;

-- <dba_admin> creates and initially owns the function above, so it owns the
-- object. The temporary membership gives it SET ROLE to the definer, and the
-- temporary schema grant gives the new owner CREATE; therefore PostgreSQL
-- permits this ownership transfer without a superuser.
ALTER FUNCTION public.grant_bootstrap_super_admin(text)
  OWNER TO buildora_bootstrap_definer;

-- The temporary schema CREATE is no longer needed once ownership has moved.
REVOKE CREATE ON SCHEMA public FROM buildora_bootstrap_definer;

-- Final function ACL: PUBLIC was revoked immediately after CREATE FUNCTION.
-- The function is now owned by the definer. Exercise the temporary SET-capable
-- membership to grant EXECUTE in the definer's context; INHERIT FALSE means
-- <dba_admin> must not rely on inherited owner privileges. Return to
-- <dba_admin> before the membership itself is revoked.
SET ROLE buildora_bootstrap_definer;
GRANT EXECUTE ON FUNCTION public.grant_bootstrap_super_admin(text)
  TO buildora_bootstrap;
RESET ROLE;

-- Remove the explicit temporary SET-capable grant made above. Execute this
-- statement while acting as the same <dba_admin> grantor that made it; REVOKE
-- removes only grants made by the current grantor and does not remove the
-- PostgreSQL 16 CREATEROLE automatic membership granted by the bootstrap
-- superuser. That automatic row must be revoked in this same transaction by a
-- bootstrap superuser or provider-equivalent authorized principal before the
-- assertions below; no membership to the definer may remain at COMMIT. If the
-- provider cannot perform that revocation atomically with the ownership
-- transfer, do not claim this transaction is safe: record the limitation as an
-- external prerequisite.
REVOKE buildora_bootstrap_definer FROM CURRENT_USER;
-- Required cleanup (not executed or verified by this document). This is an
-- external bootstrap/provider prerequisite, not a completed cleanup: no
-- identity-switch syntax, provider API, or atomic capability is specified or
-- assumed. For a non-superuser CREATEROLE creator, the bootstrap superuser or
-- provider-equivalent principal must execute the following in the same
-- transaction, substituting the actual reviewed creator role name for
-- <dba_admin_role_name>:
--   REVOKE buildora_bootstrap_definer FROM <dba_admin_role_name>;
-- If the provider uses an equivalent mechanism, record that mapping and
-- evidence as an external prerequisite under §10. Until that evidence exists,
-- provisioning remains blocked and must not be represented as executable.
-- The $fn_acl_assert$ gate rejects any surviving definer membership, so this
-- cleanup is mandatory and the final assertion is never weakened.

-- A2 effective function EXECUTE assertion. This block has no EXCEPTION handler:
-- a raised exception aborts the transaction and COMMIT is not reached. It
-- requires PostgreSQL 16+ (or a documented provider-equivalent SET-membership
-- and ADMIN-capability implementation with pg_has_role(..., 'SET') and
-- pg_has_role(..., 'MEMBER WITH ADMIN OPTION') semantics). On stock PostgreSQL
-- 16 these helper functions short-circuit on superuser_arg(member), so a
-- superuser provisioning identity satisfies effective checks for arbitrary
-- roles; the printed empty exception array therefore fails closed, not a claim
-- that this block succeeds for a superuser. Use a reviewed non-superuser
-- provisioning identity, or populate v_exec_exception_oids only from reviewed
-- provider-mapping evidence. Exception OIDs affect only effective membership
-- checks; they never authorize a direct EXECUTE grant or relax definer
-- membership.
DO $fn_acl_assert$
DECLARE
  v_fn                  oid;
  v_bootstrap_oid       oid;
  v_definer_oid         oid;
  v_prosecdef           boolean;
  v_owner               name;
  v_proconfig           text[];
  v_direct_grantees     oid[];
  -- Default to an empty, non-NULL array. Populate only with concrete OIDs for
  -- specifically documented and reviewed provider/admin identities. Exceptions
  -- affect only exception-aware effective membership/actor checks; they never
  -- relax the signature, owner, search_path, PUBLIC EXECUTE, direct-grantee,
  -- grant-option, or hard definer-membership checks, and they never authorize
  -- a direct EXECUTE grant.
  v_exec_exception_oids oid[] := ARRAY[]::oid[];
BEGIN
  IF v_exec_exception_oids IS NULL
     OR EXISTS (SELECT 1
                  FROM unnest(v_exec_exception_oids) AS e(oid)
                 WHERE e.oid IS NULL)
     OR EXISTS (SELECT 1
                  FROM unnest(v_exec_exception_oids) AS e(oid)
                 WHERE NOT EXISTS (SELECT 1
                                     FROM pg_roles AS r
                                    WHERE r.oid = e.oid))
  THEN
    RAISE EXCEPTION 'function EXECUTE exception array must be empty or contain only existing OIDs for documented, reviewed provider/admin roles';
  END IF;

  IF (SELECT count(*)
        FROM pg_proc AS p
       WHERE p.pronamespace = 'public'::regnamespace
         AND p.proname = 'grant_bootstrap_super_admin'
         AND p.prokind = 'f') <> 1
     OR (SELECT count(*)
        FROM pg_proc AS p
       WHERE p.pronamespace = 'public'::regnamespace
         AND p.proname = 'grant_bootstrap_super_admin'
         AND p.prokind = 'f'
         AND pg_get_function_identity_arguments(p.oid) = 'text') <> 1
  THEN
    RAISE EXCEPTION 'bootstrap function signature is not exactly public.grant_bootstrap_super_admin(text)';
  END IF;

  SELECT p.oid, p.prosecdef, pg_get_userbyid(p.proowner), p.proconfig
    INTO v_fn, v_prosecdef, v_owner, v_proconfig
    FROM pg_proc AS p
   WHERE p.pronamespace = 'public'::regnamespace
     AND p.proname = 'grant_bootstrap_super_admin'
     AND p.prokind = 'f'
     AND pg_get_function_identity_arguments(p.oid) = 'text';

  SELECT r.oid INTO v_bootstrap_oid
    FROM pg_roles AS r
   WHERE r.rolname = 'buildora_bootstrap';
  SELECT r.oid INTO v_definer_oid
    FROM pg_roles AS r
   WHERE r.rolname = 'buildora_bootstrap_definer';

  IF v_fn IS NULL OR v_bootstrap_oid IS NULL OR v_definer_oid IS NULL THEN
    RAISE EXCEPTION 'bootstrap function or required role is missing';
  END IF;

  IF NOT v_prosecdef THEN
    RAISE EXCEPTION 'bootstrap function is not SECURITY DEFINER';
  END IF;

  IF v_owner <> 'buildora_bootstrap_definer' THEN
    RAISE EXCEPTION 'bootstrap function owner is invalid: %', v_owner;
  END IF;

  IF v_proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog, public, pg_temp']::text[] THEN
    RAISE EXCEPTION 'bootstrap function search_path is not pinned exactly';
  END IF;

  -- Effective ACL: NULL proacl must be interpreted through acldefault('f', owner).
  IF EXISTS (
    SELECT 1
      FROM pg_proc AS p
      CROSS JOIN LATERAL aclexplode(
             COALESCE(p.proacl, acldefault('f', p.proowner))) AS a
     WHERE p.oid = v_fn
       AND a.privilege_type = 'EXECUTE'
       AND a.grantee = 0
  ) THEN
    RAISE EXCEPTION 'PUBLIC retains effective EXECUTE on bootstrap function';
  END IF;

  SELECT COALESCE(
           array_agg(DISTINCT a.grantee ORDER BY a.grantee)
             FILTER (WHERE a.privilege_type = 'EXECUTE'
                       AND a.grantee <> 0
                       AND a.grantee <> p.proowner),
           ARRAY[]::oid[])
    INTO v_direct_grantees
    FROM pg_proc AS p
    CROSS JOIN LATERAL aclexplode(
           COALESCE(p.proacl, acldefault('f', p.proowner))) AS a
   WHERE p.oid = v_fn;

  IF v_direct_grantees <> ARRAY[v_bootstrap_oid]::oid[] THEN
    RAISE EXCEPTION 'bootstrap function direct EXECUTE grantees are invalid: %', v_direct_grantees;
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_proc AS p
      CROSS JOIN LATERAL aclexplode(
             COALESCE(p.proacl, acldefault('f', p.proowner))) AS a
     WHERE p.oid = v_fn
       AND a.privilege_type = 'EXECUTE'
       AND a.grantee <> 0
       AND a.grantee <> p.proowner
       AND a.is_grantable
  ) THEN
    RAISE EXCEPTION 'bootstrap function direct EXECUTE grantee holds WITH GRANT OPTION';
  END IF;

  -- PostgreSQL 16 CREATEROLE automatic membership is not an INHERIT/SET path:
  -- it has ADMIN TRUE, SET FALSE, INHERIT FALSE and is granted by the bootstrap
  -- superuser, so the creator's REVOKE FROM CURRENT_USER cannot remove it.
  -- Reject every surviving membership row involving the function owner, in
  -- either direction: the definer must not be a granted role or a member of
  -- another role. This includes the automatic CREATEROLE row and the explicit
  -- temporary SET-capable row, without exception. The provisioning sequence
  -- requires the bootstrap superuser or provider-equivalent principal to
  -- revoke the automatic row in this transaction before this assertion runs.
  IF EXISTS (
    SELECT 1
      FROM pg_auth_members AS m
     WHERE v_definer_oid IN (m.roleid, m.member)
  ) THEN
    RAISE EXCEPTION 'surviving membership to bootstrap function owner';
  END IF;

  -- Ordinary access is a separate capability from ADMIN OPTION. Reject direct
  -- and transitive inherited, SET, and mixed SET-then-INHERIT access to the
  -- grantee or owner role. Recursion follows pg_auth_members from roleid (the
  -- role whose privileges are reachable) to member (the role that can use them)
  -- and crosses only INHERIT/SET edges. This check never treats ADMIN OPTION as
  -- ordinary inherited privilege.
  IF EXISTS (
    WITH RECURSIVE privileged_membership_paths AS (
      SELECT p.privileged_role,
             p.privileged_role AS role_oid,
             ARRAY[p.privileged_role] AS path,
             true AS inherits_privileged,
             true AS sets_privileged,
             false AS set_then_inherits
        FROM (VALUES (v_bootstrap_oid), (v_definer_oid))
             AS p(privileged_role)
      UNION ALL
      SELECT pmp.privileged_role,
             m.member AS role_oid,
             pmp.path || m.member,
             pmp.inherits_privileged AND m.inherit_option,
             pmp.sets_privileged AND m.set_option,
             m.set_option AND (pmp.inherits_privileged OR pmp.set_then_inherits)
        FROM privileged_membership_paths AS pmp
        JOIN pg_auth_members AS m ON m.roleid = pmp.role_oid
       WHERE NOT m.member = ANY(pmp.path)
         AND (m.inherit_option OR m.set_option)
         AND (pmp.inherits_privileged OR pmp.sets_privileged OR pmp.set_then_inherits)
    )
    SELECT 1
      FROM privileged_membership_paths AS pmp
     WHERE pmp.role_oid <> pmp.privileged_role
       AND NOT (pmp.role_oid = ANY (
                  ARRAY[v_bootstrap_oid, v_definer_oid] || v_exec_exception_oids))
       AND (pmp.inherits_privileged OR pmp.sets_privileged OR pmp.set_then_inherits)
  ) THEN
    RAISE EXCEPTION 'unauthorized membership path to bootstrap function grantee or owner';
  END IF;

  -- ADMIN OPTION is a separate capability attached to one pg_auth_members row:
  -- it permits that row's member to grant itself INHERIT- or SET-capable
  -- membership in roleid. After that self-grant the member has ordinary access
  -- and can continue through later memberships. An ADMIN-only edge therefore
  -- must be traversed as an escalation-capability edge even when INHERIT and
  -- SET are both false; it is not counted as ordinary inherited privilege.
  --
  -- The escalation-capability closure starts at each protected role and walks
  -- pg_auth_members in the roleid -> member direction. An edge is usable when
  -- INHERIT, SET, or ADMIN is true: INHERIT/SET edges carry ordinary access,
  -- an ADMIN edge lets the member self-grant that access, and a role already in
  -- the closure can exercise ADMIN capability held on roles it can reach. A
  -- role in this closure is rejected unless it is a protected role or a
  -- separately reviewed exception. This detects direct ADMIN on a protected
  -- role and multi-hop chains such as T <- A (INHERIT), A <- B (ADMIN only),
  -- B <- C (ADMIN only): A is ordinary access; B and C are escalation
  -- capabilities and both are rejected. Exception OIDs relax only this
  -- effective membership/actor check; the hard definer-membership check above
  -- has no exception.
  IF EXISTS (
    WITH RECURSIVE privilege_escalation_paths AS (
      SELECT p.privileged_role,
             p.privileged_role AS role_oid,
             ARRAY[p.privileged_role] AS path,
             false AS escalates_privileged,
             true AS usable_path
        FROM (VALUES (v_bootstrap_oid), (v_definer_oid))
             AS p(privileged_role)
      UNION ALL
      SELECT p.privileged_role,
             m.member AS role_oid,
             p.path || m.member,
             p.escalates_privileged OR m.admin_option,
             p.usable_path AND (m.inherit_option OR m.set_option OR m.admin_option)
        FROM privilege_escalation_paths AS p
        JOIN pg_auth_members AS m ON m.roleid = p.role_oid
       WHERE NOT m.member = ANY(p.path)
         AND p.usable_path
         AND (m.inherit_option OR m.set_option OR m.admin_option)
    )
     SELECT 1
       FROM privilege_escalation_paths AS p
      WHERE p.role_oid <> p.privileged_role
        AND NOT (p.role_oid = ANY (
                    ARRAY[v_bootstrap_oid, v_definer_oid] || v_exec_exception_oids))
        AND p.usable_path
        AND p.escalates_privileged
  ) THEN
    RAISE EXCEPTION 'unauthorized ADMIN OPTION escalation path to bootstrap function grantee or owner';
  END IF;

  -- Enumerate every role against the direct ACL, not has_function_privilege:
  -- the exact v_direct_grantees assertion above is authoritative, and this
  -- check makes the no-exception rule explicit. Exception OIDs cannot add a
  -- direct EXECUTE grantee.
  IF EXISTS (
    SELECT 1
      FROM pg_roles AS r
      CROSS JOIN pg_proc AS p
      CROSS JOIN LATERAL aclexplode(
             COALESCE(p.proacl, acldefault('f', p.proowner))) AS a
     WHERE p.oid = v_fn
       AND a.privilege_type = 'EXECUTE'
       AND a.grantee = r.oid
       AND a.grantee <> 0
       AND a.grantee <> p.proowner
       AND r.oid <> v_bootstrap_oid
  ) THEN
    RAISE EXCEPTION 'unauthorized direct EXECUTE ACL grantee on bootstrap function';
  END IF;

  -- PostgreSQL 16+ pg_has_role(..., 'SET') covers SET ROLE paths; USAGE covers
  -- inherited availability without SET ROLE; MEMBER WITH ADMIN OPTION covers
  -- the separately defined ADMIN capability. Stock PostgreSQL 16 short-circuits
  -- these helpers for a superuser member, so a superuser provisioning identity
  -- is handled only through separately reviewed exception OIDs or avoided by
  -- using the documented non-superuser provisioning identity. Exception OIDs
  -- apply only to this effective membership/actor check and must be reviewed.
  IF EXISTS (
    SELECT 1
      FROM pg_roles AS r
     WHERE r.oid <> v_bootstrap_oid
       AND r.oid <> v_definer_oid
       AND NOT (r.oid = ANY (v_exec_exception_oids))
       AND (
            pg_has_role(r.oid, v_bootstrap_oid, 'USAGE')
         OR pg_has_role(r.oid, v_bootstrap_oid, 'SET')
         OR pg_has_role(r.oid, v_bootstrap_oid, 'MEMBER WITH ADMIN OPTION')
         OR pg_has_role(r.oid, v_definer_oid, 'USAGE')
         OR pg_has_role(r.oid, v_definer_oid, 'SET')
         OR pg_has_role(r.oid, v_definer_oid, 'MEMBER WITH ADMIN OPTION')
       )
  ) THEN
    RAISE EXCEPTION 'unauthorized effective membership or ADMIN OPTION EXECUTE path to bootstrap function';
  END IF;
END
$fn_acl_assert$;

-- Schema ACL trust-boundary assertion. This block has no EXCEPTION handler:
-- a raised exception aborts the transaction and COMMIT is not reached. It
-- requires PostgreSQL 16+ (or a documented provider-equivalent membership
-- implementation exposing set_option/SET TRUE, admin_option, and the
-- pg_has_role(..., 'SET') and pg_has_role(..., 'MEMBER WITH ADMIN OPTION')
-- semantics used below). Stock PostgreSQL 16 grants superusers effective
-- privileges on arbitrary objects and roles, so has_schema_privilege(...) and
-- pg_has_role(...) cannot by themselves prove trust for a superuser identity.
-- The printed arrays default empty and therefore fail closed; use a reviewed
-- non-superuser provisioning identity or populate them only from concrete,
-- reviewed provider mapping evidence. Exceptions never add direct ACL grants
-- or relax the hard definer-membership check.
DO $schema_acl_assert$
DECLARE
  v_public_oid                 oid := 'public'::regnamespace::oid;
  v_schema_owner_oid           oid;
  v_trusted_ddl_principal_oids oid[] := ARRAY[]::oid[];
  v_allowed_create_oids        oid[];
BEGIN
  IF v_trusted_ddl_principal_oids IS NULL
     OR EXISTS (SELECT 1
                  FROM unnest(v_trusted_ddl_principal_oids) AS e(oid)
                 WHERE e.oid IS NULL)
     OR EXISTS (SELECT 1
                  FROM unnest(v_trusted_ddl_principal_oids) AS e(oid)
                 WHERE NOT EXISTS (SELECT 1
                                     FROM pg_roles AS r
                                    WHERE r.oid = e.oid))
  THEN
    RAISE EXCEPTION 'trusted DDL principal array must contain only concrete reviewed role OIDs';
  END IF;

  SELECT n.nspowner INTO v_schema_owner_oid
    FROM pg_namespace AS n
   WHERE n.oid = v_public_oid;

  IF v_schema_owner_oid IS NULL THEN
    RAISE EXCEPTION 'schema public is missing';
  END IF;

  v_allowed_create_oids :=
    ARRAY[v_schema_owner_oid]::oid[] || v_trusted_ddl_principal_oids;

  -- PUBLIC must have no effective privilege of any type on schema public.
  IF EXISTS (
    SELECT 1
      FROM pg_namespace AS n
      CROSS JOIN LATERAL aclexplode(
             COALESCE(n.nspacl, acldefault('n', n.nspowner))) AS a
     WHERE n.oid = v_public_oid
       AND a.grantee = 0
  ) THEN
    RAISE EXCEPTION 'PUBLIC retains effective privilege on schema public';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_roles AS r
     WHERE has_schema_privilege(r.oid, 'public', 'CREATE')
       AND NOT (r.oid = ANY (v_allowed_create_oids))
  ) THEN
    RAISE EXCEPTION 'untrusted role has effective CREATE on schema public';
  END IF;

  -- Check direct, inherited, SET, and mixed SET-then-INHERIT paths against
  -- every role with effective CREATE on public, not only the schema owner and
  -- trusted allow-list. has_schema_privilege(..., 'CREATE') enumerates the
  -- effective CREATE targets; PUBLIC is checked through the ACL above.
  -- PostgreSQL 16 records INHERIT and SET per membership, and a principal may
  -- SET ROLE to an intermediate role and then inherit the target through that
  -- role's INHERIT memberships. ADMIN OPTION is checked separately below.
  IF EXISTS (
    WITH RECURSIVE effective_create_roles AS (
      SELECT r.oid
        FROM pg_roles AS r
       WHERE has_schema_privilege(r.oid, 'public', 'CREATE')
    ),
    create_capability_paths AS (
      SELECT t.oid AS target_oid,
             t.oid AS role_oid,
             ARRAY[t.oid] AS path,
             true AS inherits_target,
             true AS sets_target,
             false AS set_then_inherits
        FROM effective_create_roles AS t
      UNION ALL
      SELECT p.target_oid,
             m.member AS role_oid,
             p.path || m.member,
             p.inherits_target AND m.inherit_option,
             p.sets_target AND m.set_option,
             m.set_option AND (p.inherits_target OR p.set_then_inherits)
        FROM create_capability_paths AS p
        JOIN pg_auth_members AS m ON m.roleid = p.role_oid
       WHERE NOT m.member = ANY(p.path)
         AND (m.inherit_option OR m.set_option)
         AND (p.inherits_target OR p.sets_target OR p.set_then_inherits)
    )
    SELECT 1
      FROM create_capability_paths AS p
     WHERE p.role_oid <> p.target_oid
       AND NOT (p.role_oid = ANY (v_allowed_create_oids))
       AND (p.inherits_target OR p.sets_target OR p.set_then_inherits)
  ) THEN
    RAISE EXCEPTION 'unauthorized inherited, SET ROLE, or mixed path to a role with effective CREATE on schema public';
  END IF;

  -- ADMIN OPTION is a separate capability attached to one pg_auth_members row.
  -- It permits that row's member to grant itself INHERIT- or SET-capable
  -- membership in roleid and then continue through later memberships; an
  -- ADMIN-only edge must therefore be traversed as an escalation-capability
  -- edge even when INHERIT and SET are both false.
  --
  -- Starting from every role with effective CREATE on public, walk
  -- pg_auth_members in the roleid -> member direction. An edge is usable when
  -- INHERIT, SET, or ADMIN is true. Reject any untrusted role in this closure
  -- once it has an ADMIN capability in its reachable chain, because it can
  -- self-grant access to a trusted DDL principal and use that principal's
  -- privileges. This covers direct ADMIN and multi-hop ADMIN-only chains.
  -- v_allowed_create_oids contains only the documented trusted DDL principals
  -- and is the sole allow-list for this check.
  IF EXISTS (
    WITH RECURSIVE effective_create_roles AS (
      SELECT r.oid
        FROM pg_roles AS r
       WHERE has_schema_privilege(r.oid, 'public', 'CREATE')
    ),
    create_escalation_paths AS (
      SELECT t.oid AS target_oid,
             t.oid AS role_oid,
             ARRAY[t.oid] AS path,
             false AS escalates_target,
             true AS usable_path
        FROM effective_create_roles AS t
      UNION ALL
      SELECT p.target_oid,
             m.member AS role_oid,
             p.path || m.member,
             p.escalates_target OR m.admin_option,
             p.usable_path AND (m.inherit_option OR m.set_option OR m.admin_option)
        FROM create_escalation_paths AS p
        JOIN pg_auth_members AS m ON m.roleid = p.role_oid
       WHERE NOT m.member = ANY(p.path)
         AND p.usable_path
         AND (m.inherit_option OR m.set_option OR m.admin_option)
    )
    SELECT 1
      FROM create_escalation_paths AS p
     WHERE p.role_oid <> p.target_oid
       AND NOT (p.role_oid = ANY (v_allowed_create_oids))
       AND p.usable_path
       AND p.escalates_target
  ) THEN
    RAISE EXCEPTION 'unauthorized ADMIN OPTION path to a role with effective CREATE on schema public';
  END IF;
END
$schema_acl_assert$;

COMMIT;
-- A failure anywhere above must ROLLBACK the entire block: no partially
-- provisioned function, owner, ACL, role membership, or schema privilege remains.
-- The public schema ACL was hardened inside the transaction, before CREATE
-- FUNCTION and before COMMIT, and the $schema_acl_assert$ gate verifies the
-- effective CREATE trust boundary immediately before COMMIT; no separate
-- post-COMMIT schema ACL hardening step is required or permitted.

-- No GRANT ... ON ALL TABLES and no ALTER DEFAULT PRIVILEGES for runtime roles.
```

**Function-ownership, transaction, and privilege sequence (revisions 10.8–10.10).** The
identity `<dba_admin>` is the DBA/provider administrative session that executes
the bootstrap-function block. The complete bootstrap-definer provisioning
sequence is one explicit `BEGIN`/`COMMIT` transaction. Its first mandatory
statement is `REVOKE ALL ON SCHEMA public FROM PUBLIC`, placed before
`CREATE FUNCTION`; the explicit `USAGE` grants for `buildora_app`,
`buildora_pruner`, `buildora_bootstrap`, and `buildora_bootstrap_definer`, the
schema owner's privileges, and the ownership-transfer prerequisites are
preserved. PostgreSQL grants `EXECUTE` on newly created functions to `PUBLIC` by
default; because the function is created inside the uncommitted transaction and
`PUBLIC EXECUTE` is revoked immediately after `CREATE FUNCTION` and before any
later provisioning statement, the function is never committed while `PUBLIC` can
execute it; schema ownership or grant authority for every privilege actually
present is required for that revoke to succeed. The transaction then performs
the ownership transfer, revokes the temporary schema `CREATE`, grants `EXECUTE`
to `buildora_bootstrap` in the definer's context through the temporary
`SET`-capable membership, resets the role, revokes that explicit membership, requires the bootstrap-superuser or
provider-equivalent revocation of the PostgreSQL 16 automatic `CREATEROLE`
membership in the same transaction, and only then reaches `COMMIT`. No separate
post-`COMMIT` schema ACL hardening step is required or permitted: schema `public`
is already hardened at the same atomic visibility boundary that first exposes
the function, and the transaction cannot commit while `PUBLIC` retains `CREATE`
on `public`. If any required step fails, the entire transaction rolls back,
restoring the prior schema ACL as well as leaving no partially provisioned
function, owner, ACL, role membership, or temporary privilege. The execution
procedure must enforce this boundary with fail-fast, non-autocommit execution;
it must not rely on an operator remembering to enable transaction mode manually
or on a manual schema ACL step after `COMMIT`.

**Search-path schema trust boundary (revision 10.9).** Every schema included in
the SECURITY DEFINER search path is trusted and cannot be modified by untrusted
roles at commit. `pg_catalog` is system-owned; schema `public` has no `PUBLIC`
privileges because the revoke is inside the same transaction, while its owner
retains owner privileges and only explicit, reviewed grants go to named roles.
`pg_temp` is the calling session's temporary-schema state under `SECURITY
DEFINER`; it can be caller-writable and must not be assumed to be unpopulated.
Its placement last in the configured search path, together with schema-qualifying
every application object, is the mitigation: PostgreSQL searches `pg_temp` for
relations and data types after the earlier path entries, so an unqualified
application object cannot be shadowed here. This contract does not change the
approved `SET search_path = pg_catalog, public, pg_temp` setting or remove
`public` from it.

**Trusted DDL principals for `public` (revision 10.10).** Revoking privileges from
`PUBLIC` does not revoke direct grants to named roles, so the ACL revoke alone
does not prove that `public` is unmodifiable by untrusted roles. The only
principals allowed to have effective `CREATE` on schema `public` are:

1. the documented schema owner / `buildora_migrator` where applicable;
2. the explicitly identified `<dba_admin>` or provider-managed administrative
   identity where it legitimately requires schema DDL privileges; and
3. any other principal only if that principal's DDL responsibility is explicitly
   documented and reviewed in the provider mapping.

No other role is trusted merely because it is named, granted `USAGE`, granted
function `EXECUTE`, or used by a reviewed workflow. `buildora_app`,
`buildora_pruner`, `buildora_bootstrap`, `buildora_bootstrap_definer`,
`buildora_observer`, and unrelated roles must not have effective `CREATE` on
`public`. "Effective" includes privileges obtained through inherited role
membership; therefore verification must enumerate every database role with the
role-oid form of `has_schema_privilege(role_oid, 'public', 'CREATE')`, not only
the four roles checked in 10.9.

Membership, `SET ROLE`, and `ADMIN OPTION` paths must be inspected separately.
An untrusted principal must not be able, directly or transitively, to `SET ROLE`
to a trusted schema owner, to `<dba_admin>`, or to any other role with `CREATE`
on `public`, and must not hold `ADMIN OPTION` on a role from which such a path
can be granted. PostgreSQL 16 records `admin_option` independently of
`inherit_option` and `set_option`: an `ADMIN TRUE, INHERIT FALSE, SET FALSE` row
is an escalation capability, not a harmless no-capability membership, because
its holder can grant itself `INHERIT` or `SET` on the granted role. The required
A/B/C case makes this explicit for a protected role `T`: `A` is a member of `T`
with `INHERIT TRUE`; `B` is a member of `A` with `ADMIN TRUE, INHERIT FALSE,
SET FALSE`; `C` is a member of `B` with `ADMIN TRUE, INHERIT FALSE, SET FALSE`.
`A` is detected as ordinary inherited access; `B` is detected and rejected as
an ADMIN escalation capability; `C` must also be rejected even though both of
its edges are ADMIN-only, because `C` can self-grant usable membership in `B`,
exercise `B`'s ADMIN capability on `A`, self-grant usable membership in `A`, and
reach `T`. Both the `$fn_acl_assert$` and `$schema_acl_assert$` gates therefore
compute a separate escalation-capability closure over `admin_option OR
inherit_option OR set_option` edges, include intermediate roles, and reject
untrusted roles in that closure; ordinary `INHERIT`/`SET` closure remains a
separate check. The checks must use the provider's supported membership
semantics, including the `SET` capability where available (`set_option`/`SET
TRUE`) and the separately exposed `ADMIN` capability, and record any
provider-specific limitation as external evidence; a missing capability is not
an assumed-safe condition. The gates enforce this before `COMMIT`; their trusted
OID arrays are populated only from concrete provider-mapping evidence and
default to empty. This contract adds no grant and weakens no existing role
separation or temporary-privilege revocation.

**Function and schema ACL assertion version prerequisite.** The fail-closed
function `EXECUTE` and schema `CREATE` assertions in the provisioning block use
`pg_has_role(..., 'SET')`, per-membership `SET` capability, and the separately
recorded `pg_auth_members.admin_option` / `pg_has_role(..., 'MEMBER WITH ADMIN
OPTION')` capability. The minimum PostgreSQL version for those assertions is
PostgreSQL 16: PostgreSQL 16 documents `GRANT ... WITH SET TRUE` /
`pg_auth_members.set_option`, the `SET` privilege type for `pg_has_role`, and
`WITH ADMIN OPTION` as a separately testable ADMIN capability, while PostgreSQL
15 documents only `MEMBER` and `USAGE` and treats every membership as
`SET`-capable. A provider on an older version must record a version-compatible
equivalent that preserves the same inherited-`USAGE`, `SET ROLE`, and
`ADMIN OPTION` escalation coverage as external evidence; `SET` and `ADMIN` path
coverage must not be silently omitted. This prerequisite is not verified by
this document.

The ownership-transfer prerequisites introduced in 10.7 are unchanged.
`<dba_admin>` creates `public.grant_bootstrap_super_admin(text)`, so it
initially owns the function; it also executes the
`ALTER FUNCTION ... OWNER TO buildora_bootstrap_definer`. That transfer is
permitted for an ordinary non-superuser because (1) `<dba_admin>` owns the
function, (2) the temporary `GRANT ... WITH SET TRUE, INHERIT FALSE` lets it
`SET ROLE` to the new owner, and (3) the temporary `GRANT CREATE ON SCHEMA public`
gives the new owner the schema `CREATE` privilege PostgreSQL requires at transfer
time. The ownership transfer itself does not assume superuser privilege, and
`buildora_migrator` is not assumed to be one. After the ownership transfer,
`<dba_admin>` uses the same temporary `SET`-capable membership to `SET ROLE` to
the definer for the selective `EXECUTE` grant, then `RESET ROLE`; the temporary
schema `CREATE` and the explicit temporary membership are revoked before
`COMMIT`. Because a non-superuser with CREATEROLE additionally creates an
automatic `ADMIN TRUE, INHERIT FALSE, SET FALSE` membership granted by the
bootstrap superuser (no such row is created for a superuser-created role), that
row must also be revoked in the same transaction by a bootstrap superuser or
provider-equivalent authorized principal. Only after both
revocations is the final state a `NOLOGIN` function owner with `USAGE` on
`public`, only the column grants listed above, no schema `CREATE`/DDL, no
`DELETE`, no unrelated table access, and no role membership of any kind,
including no automatic `CREATEROLE` membership.
`PUBLIC EXECUTE` is revoked, the only granted role other than the owner is
`buildora_bootstrap`, and no unrelated role can execute the function. The
function body still contains no `UPDATE` statement; `UPDATE (updated_at)` is
present solely because PostgreSQL's documented rule for any row-locking clause
(`FOR KEY SHARE`, `FOR SHARE`, `FOR NO KEY UPDATE`, or `FOR UPDATE`) requires
`UPDATE` privilege on at least one column of each locked table. The function's
locking reads use `FOR SHARE` on `users` and `FOR UPDATE` on `platform_roles`.

The pinned setting remains, unchanged by 10.9,
`SET search_path = pg_catalog, public, pg_temp`, placing `pg_temp` explicitly
last so a temporary schema cannot shadow application objects; `public` is not
removed from the path. Every application
object in the function remains schema-qualified (`public.users`,
`public.platform_roles`, `public.user_platform_roles`, and the declared
`public.user_status` variable); no unqualified application-table reference is
introduced. This is a hardening change only and does not alter the function's
locks, eligibility checks, seeded-role lookup, idempotent insert, result tokens,
or exit-code mapping.

If a supported provider cannot execute role/DDL/ACL statements in one
transaction, the DBA must use a provider-supported mechanism that produces the
same atomic visibility: no committed state with `PUBLIC EXECUTE`, no committed
state in which `PUBLIC` can `CREATE` in a schema on the pinned search path
(including `public`), no committed state in which an untrusted role has effective
`CREATE` on `public`, an untrusted `SET ROLE` or `ADMIN OPTION` path to a trusted
DDL principal, or a surviving automatic `CREATEROLE` membership to the definer,
no committed incomplete owner/ACL configuration, no required post-`COMMIT` schema
ACL hardening step, and a complete rollback on failure. Provider limitations on
membership `SET` and `ADMIN` semantics, and on atomic revocation of the automatic
membership, are external evidence and are not assumed safe. If the provider cannot grant the temporary membership, revoke the automatic membership, or execute the ownership transfer
as a non-superuser, that is a reviewed deployment exception: the
provider-supported administrative mechanism must still produce the same final
owner and ACL, no temporary privilege may survive, and no direct table DML may be
added to the CLI login role. This qualification applies to managed services such
as Neon, where provider roles such as `neon_superuser` are administrative but
are not full PostgreSQL superusers; the sequence is specified in ordinary
PostgreSQL privilege terms and must be mapped to the provider's supported role
model rather than silently assuming a superuser or weakening the boundary.

- Every grant is explicit and per table; there is no `ON ALL TABLES` and no
  `ALTER DEFAULT PRIVILEGES` for a runtime role. A table created by a later
  migration grants nothing to the runtime or pruner until a reviewed grant adds
  it by name; the §18.7 review checks that a new table did not silently become
  accessible. `_prisma_migrations` is never granted. Runtime roles receive no
  DDL grants at any point, so adding a table cannot turn into DDL capability.
- Neon and other managed providers may not permit arbitrary role creation, the
  precise `SET`-option membership grant, a non-superuser function-ownership
  transfer, or one transaction containing all role/DDL/ACL statements, and may
  require the database owner to be a provider-managed role. In that case the DBA
  maps the listed responsibilities (including the `NOLOGIN` function owner and
  the `<dba_admin>` provisioning identity) onto the provider's supported roles
  and records the mapping; the **separation, atomic ACL transition, trusted schemas on the pinned search_path at the visibility boundary, and final
  ACL** are the requirements, not the literal role names or SQL text. If the
  provider cannot express a non-login definer, that is a reviewed deployment
  exception: the function must still be the only path to the locked insert, with
  the smallest available definer identity and no direct table DML for the CLI
  login role.
  If the provider cannot separate the runtime from the owner, that is a documented
  deployment exception with a compensating control (for example a restricted
  connection pool and a migration-only job identity), reviewed before launch.
- **Rotation.** Credentials live in the platform secret store, never in the
  repository or this document. Rotate the runtime and pruner credentials on a
  schedule and on personnel change; rotation is `ALTER ROLE ... PASSWORD` (or the
  provider equivalent) plus a secret-store update and a rolling restart. The
  migration credential is used only during a deploy and should be rotated after
  any operator departure.
- **Revocation.** Removing a person's access is a role/password change by the
  DBA and a secret-store revocation, not an application change. A departed
  operator must not retain the migration role.
- **Verification.** A deployment check asserts
  `pg_has_role('buildora_app', 'buildora_migrator', 'MEMBER')` is false, the app
  role is not the table owner, the app role cannot `CREATE` in `public`, and it
  has no DDL privilege on any table or index. It also asserts from
  `information_schema.role_table_grants` that runtime and pruner grants match
  the explicit per-table list above exactly, that `_prisma_migrations` appears
  in none of them, and that no role holds `GRANT OPTION` on a domain table. It
  asserts that `buildora_bootstrap` has **no direct grant on any domain table**
  (therefore no `UPDATE`/`DELETE` and no `SELECT`/`INSERT`), that its only domain
  privilege is `EXECUTE` on `public.grant_bootstrap_super_admin(text)`, and that
  the runtime role still has `SELECT` only on `user_platform_roles`.
- **Definer/function verification.** Assert `pg_roles.rolcanlogin = false` and
  `has_schema_privilege('buildora_bootstrap_definer', 'public', 'CREATE') = false`
  for `buildora_bootstrap_definer`. Assert that `pg_auth_members` contains no
  surviving membership involving the definer in either direction (granted role or
  member). Assert from
  `information_schema.role_column_grants` that its only column grants are
  `SELECT (id, email, status, email_verified_at)` and `UPDATE (updated_at)` on
  `users`, `SELECT (id, key)` and `UPDATE (updated_at)` on `platform_roles`, and
  `SELECT (user_id, platform_role_id)` and `INSERT (user_id, platform_role_id)`
  on `user_platform_roles`; no table-wide
  `SELECT`, `UPDATE`, `INSERT`, or `DELETE` and no unrelated table appears. From
  `pg_proc`, assert `prosecdef = true`, owner `buildora_bootstrap_definer`,
  `proconfig` exactly `ARRAY['search_path=pg_catalog, public, pg_temp']::text[]`,
  and the effective function ACL via
  `aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner)))`: no `PUBLIC`
  `EXECUTE`, the owner excluded from non-owner grantee checks, and the only
  non-owner `EXECUTE` grantee is `buildora_bootstrap` without `WITH GRANT
  OPTION`; no exception OID may add a direct `EXECUTE` grantee. Assert
  `has_function_privilege('buildora_bootstrap', ..., 'EXECUTE') = true`.
  Enumerate every role in `pg_roles`: under the documented non-superuser
  provisioning identity or reviewed provider mapping, the only roles with
  effective `has_function_privilege(..., 'EXECUTE')` are the owner and
  `buildora_bootstrap`; a stock-PG16 superuser short-circuit does not make any
  other role trusted. This effective check is separate from the authoritative
  direct ACL check over
  `aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner)))` above; membership
  alone must not create an additional direct grantee. For effective
  membership/actor checks only, reviewed
  provider/admin exceptions may be excluded from `pg_has_role(..., 'USAGE')`,
  `pg_has_role(..., 'SET')`, and `pg_has_role(..., 'MEMBER WITH ADMIN OPTION')`
  checks to `buildora_bootstrap` or `buildora_bootstrap_definer`; no exception
  may relax the direct ACL grantee check or the hard definer-membership check.
  Reject direct and transitive inherited, `SET ROLE`, and `ADMIN OPTION` paths
  into those two roles, including `ADMIN TRUE, INHERIT FALSE, SET FALSE` rows.
  The ADMIN closure crosses ADMIN-only edges and rejects the A/B/C case's `C`,
  not only its `B`; ordinary `INHERIT`/`SET` paths remain separately checked.
  `buildora_app`, `buildora_pruner`, `buildora_migrator`, and unrelated roles
  must have no inherited, `SET ROLE`, or `ADMIN OPTION` path. Both `v_exec_exception_oids` in
  `$fn_acl_assert$` and `v_trusted_ddl_principal_oids` in
  `$schema_acl_assert$` default to empty, fail-closed arrays. Catalog existence
  validation against `pg_roles` proves only that a supplied OID identifies an
  existing role; it does not establish that the role is a legitimate
  provider/admin exception or trusted DDL principal. Every populated OID in
  either array must be backed by separately documented, reviewed provider-mapping
  evidence identifying the exact role and explaining why the exception is
  necessary. No role may be added merely because it exists or is provider-managed.
  Stock PostgreSQL 16 short-circuits effective ACL helpers for superusers, so a
  superuser provisioning identity cannot be treated as an implicitly trusted
  exception: use the documented non-superuser identity or supply a reviewed
  provider mapping. This handling applies only to effective checks; it never
  adds a direct grantee or relaxes hard definer-membership isolation.
- **Atomic provisioning verification.** Review the provisioning procedure and
  its execution evidence to confirm one transaction boundary covering the
  `REVOKE ALL ON SCHEMA public FROM PUBLIC` before `CREATE FUNCTION`, function
  creation, the immediate `PUBLIC EXECUTE` revocation, ownership transfer,
  the definer-context selective `EXECUTE` grant, revocation of the explicit
  temporary membership, and revocation of the PostgreSQL 16 automatic
  `CREATEROLE` membership by the bootstrap superuser or provider-equivalent
  principal, all before `COMMIT`. In a disposable database, a failure injected
  after the schema ACL revoke but before `COMMIT` must restore the prior schema
  ACL and leave no function, no new owner/ACL state, no temporary schema
  `CREATE`, no temporary role membership, and no partially revoked automatic
  membership. A successful run must show no committed state in which `PUBLIC`
  could execute the function or create objects in a schema on its pinned search
  path (including `public`), no untrusted role with effective `CREATE` on
  `public`, no untrusted `ADMIN OPTION` path to a trusted DDL principal or to
  the bootstrap/definer roles, no surviving definer membership (including the
  automatic `CREATEROLE` row), and no separate post-`COMMIT` schema ACL
  hardening step required to establish that boundary. These are specifications; no role,
  function, grant, ACL, membership, or transaction was created or executed by
  this document.
- **PUBLIC schema-ACL verification.** Inspect `pg_namespace.nspacl` with
  `aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner)))`, not
  `has_schema_privilege('PUBLIC', ...)`, so a null ACL falls back to the default
  ACL instead of being treated as empty. Check **every** privilege type and
  expect no `PUBLIC` ACL privilege rows for schema `public` (grantee OID `0`):
  no `CREATE`, no `USAGE`, and no other schema privilege. This is the direct-ACL
  check only; it is distinct from effective named-role privileges and from
  membership/`SET` paths.
- **All-role effective `CREATE` and membership verification.** Enumerate every
  database role and use `has_schema_privilege(role_oid, 'public', 'CREATE')` to
  identify effective `CREATE`, including privileges inherited through role
  membership. The resulting set must be restricted to the explicitly documented
  trusted DDL principals: the schema owner / `buildora_migrator` where
  applicable, `<dba_admin>` or the provider-managed administrative identity
  where it legitimately requires schema DDL, and any other principal only if its
  DDL responsibility is explicitly documented and reviewed. `buildora_app`,
  `buildora_pruner`, `buildora_bootstrap`, `buildora_bootstrap_definer`,
  `buildora_observer`, and unrelated roles must not appear, while the four
  documented roles retain explicit `USAGE`. Separately inspect direct and
  transitive membership paths, including `SET` capability where the provider
  supports it and `pg_auth_members.admin_option`, to prove no untrusted principal
  can `SET ROLE` to a trusted DDL principal or to any other role with `CREATE` on
  `public`, and no untrusted principal holds `ADMIN OPTION` on a role from which
  such a path can be granted. Record provider
  limitations as external evidence rather than assuming safety. Combine these
  catalog checks with `pg_proc.proacl` and `proconfig` to assert that no
  committed state exposes `public.grant_bootstrap_super_admin(text)` while
  `PUBLIC` or an untrusted role can modify a schema on its search path. These
  are specifications only.

Illustrative verification queries (specifications, not executed checks):

```sql
-- PUBLIC is a pseudo-role: inspect the schema ACL instead of calling
-- has_schema_privilege('PUBLIC', ...). COALESCE makes a null nspacl fall back
-- to the schema's default ACL, so default PUBLIC privileges cannot be missed.
-- Check every privilege type, not only CREATE.
SELECT n.nspname, a.grantee, a.privilege_type
FROM pg_namespace AS n
CROSS JOIN LATERAL aclexplode(COALESCE(n.nspacl,
                                      acldefault('n', n.nspowner))) AS a
WHERE n.nspname = 'public'
  AND a.grantee = 0;          -- 0 = PUBLIC
-- expected: no rows; PUBLIC has no CREATE, USAGE, or other privilege on public.
-- Extend the same ACL check to every schema on the pinned search_path before
-- treating it as trusted.

SELECT r.rolname,
       has_schema_privilege(r.oid, 'public', 'USAGE') AS can_use_public,
       has_schema_privilege(r.oid, 'public', 'CREATE') AS can_create_in_public
FROM pg_roles r
WHERE r.rolname IN ('buildora_app', 'buildora_pruner',
                    'buildora_bootstrap', 'buildora_bootstrap_definer')
ORDER BY r.rolname;
-- expected: can_use_public = true and can_create_in_public = false for all four

-- Revision 10.10: enumerate ALL roles, not only the four named above. The
-- role-oid form is the effective-privilege check and includes inherited
-- membership according to provider-supported semantics.
SELECT r.oid, r.rolname, r.rolcanlogin,
       has_schema_privilege(r.oid, 'public', 'CREATE') AS can_create_in_public
FROM pg_roles AS r
ORDER BY r.rolname;
-- expected: only the documented trusted DDL principals have true: schema owner /
-- buildora_migrator where applicable, <dba_admin> or the provider-managed admin
-- where it legitimately requires schema DDL, and any explicitly reviewed DDL
-- principal. Every application, runtime, pruner, bootstrap, observer, and
-- unrelated role must be false. Adjust the reviewed principal list for the
-- provider mapping; do not infer trust from role existence or USAGE.

SELECT r.rolcanlogin,
       has_schema_privilege(r.oid, 'public', 'CREATE') AS can_create_in_public
FROM pg_roles r
WHERE r.rolname = 'buildora_bootstrap_definer';
-- expected: false, false

SELECT table_name, column_name, privilege_type
FROM information_schema.role_column_grants
WHERE grantee = 'buildora_bootstrap_definer'
  AND table_schema = 'public'
  AND table_name IN ('users', 'platform_roles', 'user_platform_roles')
ORDER BY table_name, column_name, privilege_type;
-- expected: exactly the twelve column grants listed above

SELECT 1
FROM pg_auth_members m
JOIN pg_roles target ON target.oid = m.roleid
JOIN pg_roles member  ON member.oid = m.member
WHERE target.rolname = 'buildora_bootstrap_definer'
   OR member.rolname = 'buildora_bootstrap_definer';
-- expected: no rows in either direction, including the non-superuser
-- CREATEROLE automatic
-- ADMIN TRUE, INHERIT FALSE, SET FALSE membership granted by the bootstrap
-- superuser

-- Revision 10.10: inspect direct and transitive membership/SET/ADMIN paths
-- into the reviewed trusted DDL principals. Replace the role list with the
-- reviewed provider mapping. A member of a trusted role may SET ROLE to it
-- where the provider supports SET; an ADMIN OPTION holder may grant itself a
-- usable membership even when INHERIT and SET are both false.
WITH RECURSIVE role_paths AS (
  SELECT m.roleid AS trusted_role,
         m.member AS member_oid,
         ARRAY[m.roleid, m.member] AS path,
         m.set_option AS last_set_option,
         m.admin_option AS last_admin_option
  FROM pg_auth_members AS m
  JOIN pg_roles AS t ON t.oid = m.roleid
  WHERE t.rolname IN ('buildora_migrator', '<dba_admin>')
  UNION ALL
  SELECT p.trusted_role,
         m.member,
         p.path || m.member,
         m.set_option,
         m.admin_option
  FROM role_paths AS p
  JOIN pg_auth_members AS m ON m.roleid = p.member_oid
  WHERE NOT m.member = ANY(p.path)
)
SELECT tr.rolname AS trusted_role,
       mr.rolname AS reachable_member,
       p.path,
       p.last_set_option,
       p.last_admin_option
FROM role_paths AS p
JOIN pg_roles AS tr ON tr.oid = p.trusted_role
JOIN pg_roles AS mr ON mr.oid = p.member_oid
ORDER BY 1, 2;
-- expected: only reviewed provisioning memberships; no untrusted role has a
-- SET-capable or ADMIN OPTION path to a trusted owner or another role with
-- CREATE on public. If the provider does not expose set_option/SET TRUE or
-- admin_option, record its membership semantics as external evidence; do not
-- assume the path is safe.

-- Effective ACL and all-role EXECUTE path verification. The authoritative
-- gate is the $fn_acl_assert$ DO block inside the provisioning transaction;
-- these queries display the same final state for review.
SELECT p.prokind,
       p.prosecdef,
       pg_get_userbyid(p.proowner) AS owner,
       p.proconfig = ARRAY['search_path=pg_catalog, public, pg_temp']::text[]
         AS pinned_search_path_ok,
       has_function_privilege('buildora_bootstrap', p.oid, 'EXECUTE')
         AS cli_can_execute,
       has_function_privilege('buildora_app', p.oid, 'EXECUTE')
         AS app_can_execute,
       has_function_privilege('buildora_pruner', p.oid, 'EXECUTE')
         AS pruner_can_execute,
       has_function_privilege('buildora_migrator', p.oid, 'EXECUTE')
         AS migrator_can_execute,
       EXISTS (
         SELECT 1
           FROM aclexplode(COALESCE(p.proacl,
                                   acldefault('f', p.proowner))) AS a
          WHERE a.privilege_type = 'EXECUTE'
            AND a.grantee = 0
       ) AS public_execute,
       COALESCE((
         SELECT array_agg(pg_get_userbyid(a.grantee)
                          ORDER BY pg_get_userbyid(a.grantee))
           FROM aclexplode(COALESCE(p.proacl,
                                   acldefault('f', p.proowner))) AS a
          WHERE a.privilege_type = 'EXECUTE'
            AND a.grantee <> 0
            AND a.grantee <> p.proowner
       ), ARRAY[]::text[]) AS direct_non_owner_execute_grantees,
       EXISTS (
         SELECT 1
           FROM aclexplode(COALESCE(p.proacl,
                                   acldefault('f', p.proowner))) AS a
          WHERE a.privilege_type = 'EXECUTE'
            AND a.grantee <> 0
            AND a.grantee <> p.proowner
            AND a.is_grantable
       ) AS non_owner_execute_grant_option
FROM pg_proc AS p
WHERE p.oid = 'public.grant_bootstrap_super_admin(text)'::regprocedure;
-- expected: prokind = 'f', true, buildora_bootstrap_definer, true, true,
--           false, false, false, false, {buildora_bootstrap}, false

WITH acl_exceptions AS (
  -- Replace only with concrete reviewed provider/admin OIDs; empty is
  -- fail-closed and a NULL placeholder must not be used.
  SELECT ARRAY[]::oid[] AS oids
), priv_roles AS (
  SELECT 'public.grant_bootstrap_super_admin(text)'::regprocedure::oid AS fn_oid,
         (SELECT r.oid FROM pg_roles AS r
           WHERE r.rolname = 'buildora_bootstrap') AS bootstrap_oid,
         (SELECT r.oid FROM pg_roles AS r
           WHERE r.rolname = 'buildora_bootstrap_definer') AS definer_oid
)
SELECT r.rolname,
       has_function_privilege(r.oid, v.fn_oid, 'EXECUTE')
         AS effective_execute_privilege,
       pg_has_role(r.oid, v.bootstrap_oid, 'USAGE') AS bootstrap_usage,
       pg_has_role(r.oid, v.bootstrap_oid, 'SET') AS bootstrap_set,
       pg_has_role(r.oid, v.bootstrap_oid, 'MEMBER WITH ADMIN OPTION')
         AS bootstrap_admin,
       pg_has_role(r.oid, v.definer_oid, 'USAGE') AS definer_usage,
       pg_has_role(r.oid, v.definer_oid, 'SET') AS definer_set,
       pg_has_role(r.oid, v.definer_oid, 'MEMBER WITH ADMIN OPTION')
         AS definer_admin
FROM pg_roles AS r
CROSS JOIN priv_roles AS v
CROSS JOIN acl_exceptions AS e
WHERE r.oid <> v.bootstrap_oid
  AND r.oid <> v.definer_oid
  AND (
       EXISTS (
         SELECT 1
           FROM pg_proc AS p
           CROSS JOIN LATERAL aclexplode(
                  COALESCE(p.proacl, acldefault('f', p.proowner))) AS a
          WHERE p.oid = v.fn_oid
            AND a.privilege_type = 'EXECUTE'
            AND a.grantee = r.oid
            AND a.grantee <> 0
            AND a.grantee <> p.proowner
       )
       OR (NOT (r.oid = ANY (e.oids))
           AND (pg_has_role(r.oid, v.bootstrap_oid, 'USAGE')
             OR pg_has_role(r.oid, v.bootstrap_oid, 'SET')
             OR pg_has_role(r.oid, v.bootstrap_oid, 'MEMBER WITH ADMIN OPTION')
             OR pg_has_role(r.oid, v.definer_oid, 'USAGE')
             OR pg_has_role(r.oid, v.definer_oid, 'SET')
             OR pg_has_role(r.oid, v.definer_oid, 'MEMBER WITH ADMIN OPTION')))
  );
-- expected: no rows. Exception OIDs suppress only effective membership/actor
--           rows, never a direct EXECUTE grant. Exception OIDs must be
--           independently documented and reviewed.

SELECT table_name, privilege_type
FROM information_schema.role_table_grants
WHERE grantee = 'buildora_bootstrap'
  AND table_schema = 'public';
-- Supplementary check only: direct grants visible for buildora_bootstrap in
-- information_schema, not a complete effective-privilege audit. Expected:
-- no rows. This does not prove the absence of privileges obtained through
-- PUBLIC or role memberships; the effective function ACL and all-role
-- membership checks above are the authoritative checks.
```

### 18.6 Last platform administrator and break-glass recovery (F2)

**Invariant.** At least one `users` row with `status = 'ACTIVE'` holds a platform
role whose permission set includes `platform.role.manage`. The invariant is
enforced in the same transactions that can remove a holder:

| Operation | Guard |
| --- | --- |
| `DELETE /users/me` (self-deactivation) | All `platform_roles` rows granting `platform.role.manage` are locked unconditionally `FOR UPDATE` after `users`/`vendors`, then the count of other active holders is re-read; zero → `409 LAST_PLATFORM_ADMIN` (§12.8). |
| `POST /platform/users/:id/suspend` | Same unconditional mutex and guard after the ownership guard; zero → `409 LAST_PLATFORM_ADMIN` (§12.9). This applies even when the target currently holds no administrator role. |
| Future platform-role **revocation**, CLI revoke, or permission removal from the administrator role | Must lock `FOR UPDATE` the union of roles granting `platform.role.manage` **before and after** the change, in ascending id order, after the affected `users` rows, and re-count **against the resulting grant set** (departing grant/permission excluded, as in H2 for owners); zero → abort. Deleting an administrator role or cascading its grants is covered by this rule: the mutex set may not shrink without a resulting-state re-count. The proposed CLI grants only (§19), so it cannot reduce the set. |
| Direct SQL or a future admin UI | Not exempt. A path that writes `user_platform_roles` or `platform_role_permissions` without the guard is a defect, and the review checklist rejects it. |

**Concurrency.** The `platform_roles` row lock is the mutex. Two administrators
deactivating or suspending each other serialize; the second transaction re-reads
the committed count after acquiring the lock and aborts if the first removed the
last holder. The lock order is `users → vendors → platform_roles`
(§4.1); no flow takes `platform_roles` earlier, and the count is never read
before the lock.

**Break-glass recovery (exceptional, auditable, not a silent bypass).** The
invariant can still be broken by a database restore, a manual DBA error, or a
provider incident. Recovery is a reviewed operational procedure, not an
application endpoint. Its distinct narrow operational role is held by the named
human operator pair under two-person approval; the database principal remains the
existing `buildora_bootstrap` login, which reaches `user_platform_roles` only
through the reviewed `SECURITY DEFINER` function. This is a reviewed amendment to
the migration-role separation rule: the migration role is not used, no DBA/operator
session writes `user_platform_roles` directly, and no extra `EXECUTE` grantee is
added:

1. **Detect and record.** An operator confirms zero active holders with a
   read-only query and opens an incident ticket with the observed state. The
   detection query and its output are attached to the ticket.
2. **Two-person approval.** A second operator (or the on-call lead) approves the
   exact CLI invocation and reviewed `public.grant_bootstrap_super_admin(text)`
   call before it runs; no direct DML statement is approved. The procedure is not
   available to a single administrator acting alone.
3. **Use an existing account; never create one.** The DBA grants an existing
   platform role to an existing `ACTIVE`, email-verified user whose identity has
   been verified out of band. The procedure does not create a user, does not set
   a password, and does not bypass authentication: the recovered administrator still logs in
   through the normal flow, with the normal rate limits and session rules.
4. **Execute the smallest grant — function-mediated DML, no DDL exception.**
   The only authorized operation is the reviewed first-admin CLI invocation
   under `buildora_bootstrap` (§19), which calls
   `public.grant_bootstrap_super_admin(<verified canonical email>)`:

   ```text
   npm run auth:grant-platform-role -- <verified canonical email> SUPER_ADMIN
   ```

   The function performs the single `INSERT ... ON CONFLICT (user_id,
   platform_role_id) DO NOTHING` after taking the canonical user-then-role locks,
   rechecking `ACTIVE` status and verified email, validating the seeded
   `SUPER_ADMIN` role, and applying its idempotency contract. A direct `INSERT`
   from a DBA, migration, or operator session is not authorized, even though the
   underlying write is DML.
   No `CREATE`, `ALTER`, `DROP`, `TRUNCATE`, `GRANT`, or ownership change is
   authorized by break-glass. If the table, role, CLI, or function is missing,
   the procedure stops and the missing object is handled by a separate reviewed
   migration or implementation change, never by a DDL exception. No other row or
   table is touched.
5. **Verify and close.** Re-run the invariant query, confirm exactly one active
   holder (or the intended number), record the before/after output, and close the
   ticket. The operator who executed the change is named in the record.
6. **Audit trail.** The ticket, the approval, the exact CLI invocation and function arguments, and the query
   output are retained with the incident. Stage 3 has no `PLATFORM_ROLE_CHANGED`
   security-event type, so this recovery is **not** written to
   `security_events`; that is a documented audit limitation. A later stage that
   adds platform-role management must add the event type and record recovery
   there. The absence of an application event must not be read as "nothing
   happened": the operational record is the audit trail for this procedure.

The procedure is deliberately manual, slow, and reviewed. It authorizes only the
reviewed function-mediated DML write to `user_platform_roles` and confers no DDL
exception (§18.7). It does not weaken the normal invariant, and it cannot be
triggered by an HTTP request. It is listed as an external operational action in
§24.

### 18.7 Migration guard for externally managed tables (F3)

The initial migration creates `rate_limit_counters` by raw SQL. Later
`prisma migrate dev` runs build a shadow database from the migration history and
compare it with `schema.prisma`; without an explicit external-table declaration,
Prisma sees a table in the shadow database that the schema does not describe and
proposes `DROP TABLE rate_limit_counters`. Revision 10.2 prevents that in three
independent layers; no single check is treated as sufficient.

1. **Schema representation (required implementation state, not current
   configuration).** `RateLimitCounter` must be declared as a Prisma 7
   externally managed table (§6.18) and the table must be listed in
   `prisma.config.ts` under `experimental.externalTables` / `tables.external`.
   The current `prisma.config.ts` declares neither setting (§1, §6.18). When the
   declaration is added, Migrate is told to skip the table, so the shadow diff
   does not propose DDL for it. The feature is a Prisma 7 preview; the implementation spike must verify with
   the pinned version that `migrate dev --create-only` and `migrate diff` emit no
   statement for `rate_limit_counters`. If the pinned version does not support
   it, the fallback **preserves the externally managed DDL semantics**: the
   table remains created and altered only by reviewed raw SQL, Migrate is
   configured by whatever mechanism the pinned version supports to emit no DDL
   for it, and layers 2 and 3 remain mandatory. A mapped model may serve only as
   a Client-facing declaration, never as the DDL owner; any fallback that lets
   Migrate `CREATE`, `ALTER`, or `DROP` the table is rejected. `@@ignore` alone
   is **not** a solution: it hides the model from the Client but does not tell
   Migrate that the table is externally owned.
2. **Create-only and review for every migration.** No migration is generated with
   an apply step against a shared database. Every migration is generated with
   `--create-only`, read end to end, and checked for statements touching
   `rate_limit_counters` or any table outside the intended scope. The reviewer
   signs off on the file that will run. This applies to all future migrations,
   not only the initial one.
3. **CI destructive-statement guard.** A repository script scans every
   `prisma/migrations/**/migration.sql` file (not just the newest one) and fails
   the build on `DROP TABLE`, `DROP INDEX` (including `DROP INDEX CONCURRENTLY`,
   `IF EXISTS`, and schema-qualified forms), `DROP COLUMN`, `ALTER ... DROP`,
   `TRUNCATE`, or a `DELETE` without a `WHERE`, unless the statement is listed in
   a reviewed allowlist file with a linked approval. `DROP INDEX` is a
   first-class violation because the three raw partial indexes in §18.1 step 5
   carry invariants that a silently recreated index would not preserve. The
   allowlist is empty at Stage 3. The guard runs on every pull request and before
   `migrate deploy`. It is a backstop, not a substitute for review: a statement
   can be destructive without matching a simple pattern, so human review remains
   mandatory.

   **Synthetic guard test (specification, not an executed result).** A fixture
   migration containing `DROP INDEX vendor_roles_one_owner_per_vendor;` is fed
   to the scanner, which must fail non-zero and name the file, statement, and
   rule; the same is asserted for `DROP INDEX CONCURRENTLY
   vendor_invitations_one_active_per_member;` and `DROP INDEX
   vendor_invitations_prune_revoked_idx;`. The test also asserts that
   `IF EXISTS` and `public.<index>` forms are rejected and that a violation in
   an older migration directory is detected, not only one in the newest file.
   A clean migration containing only the §18.1 create statements must pass.

**Drift detection.** After deploy, `prisma migrate diff
--from-config-datasource --to-schema prisma/schema.prisma --script`
must produce an **empty** diff for the managed schema. The external table must be
excluded from that comparison by the required declaration; the verification query
in §18.1 confirms the table and its index still exist. A non-empty diff is a review
failure, not a prompt to run the generated SQL blindly.

**Production deployment.** The deploy job runs `prisma migrate deploy` with the
migration role (§18.5), never `migrate dev`, and never `db push`. The completed
migration file is the artifact; a manual `DROP` or `ALTER` against production is
**forbidden without exception**. The §18.6 break-glass procedure authorizes only
the reviewed `buildora_bootstrap` invocation of
`public.grant_bootstrap_super_admin(text)`, whose single underlying DML write is
`INSERT INTO user_platform_roles (user_id, platform_role_id)`; it confers no DDL
privilege and is not an exception to this rule.

**Verification checklist for a future migration.**

- [ ] `--create-only` was used; the file is unapplied.
- [ ] The CI guard passed: no `DROP INDEX` (including `CONCURRENTLY`,
      `IF EXISTS`, and schema-qualified forms) and no other destructive
      statement, and the diff contains no `rate_limit_counters` statement.
- [ ] The three raw partial indexes from §18.1 step 5 are present with their
      exact `WHERE` predicates and are covered by the `DROP INDEX` guard.
- [ ] Runtime grants are explicit per table, exclude `_prisma_migrations`, and
      contain no `ON ALL TABLES` or DDL grant.
- [ ] The migration was reviewed end to end against this document.
- [ ] `prisma migrate diff` against a fresh shadow database is empty for managed
      objects.
- [ ] `migrate deploy` ran as the migration role, not the app role.
- [ ] §18.1 step 9 verification passed on the target database, including the
      table count and the external table's index.
- [ ] `rate_limit_counters` was verified from `information_schema.columns` to use
      `timestamptz(3) NOT NULL` for both timestamps and `integer NOT NULL DEFAULT
      0` for `counter`, with a database CHECK enforcing `counter >= 0` (§6.18,
      D4).
- [ ] No credential, password, or provider secret was written into the migration.

---

## 19. Seed and bootstrap

- `prisma/seed.ts` is idempotent and seeds only catalogs:
  `vendor_permissions`, `platform_permissions`, `platform_roles`, and
  `platform_role_permissions`.
  - `vendor_permissions`, `platform_permissions`, and `platform_roles` have a
    unique `key` and are seeded with an `upsert({ where: { key }, ... })` so a
    re-run updates rather than duplicates.
  - `platform_role_permissions` has **no `key`**: its identity is the composite
    ID `@@id([platformRoleId, platformPermissionId])`, mapped to
    `(platform_role_id, platform_permission_id)`. It must use an explicit
    composite-ID upsert, e.g.
    `upsert({ where: { platformRoleId_platformPermissionId: { platformRoleId, platformPermissionId } }, create: { ... }, update: {} })`,
    never a `key`-based `where`. Role and permission ids are resolved from
    their seeded `key`s first.
  - The seeded key inputs are **explicit**: the catalog keys and the bootstrap
    role key `SUPER_ADMIN` are reviewed constants of the seed/CLI contract. A
    key is never inferred from database contents and never silently defaulted
    when missing; an unknown key is an error (`exit 4` for the CLI, below), not
    a fallback to another role. No user, vendor, or membership is seeded.
- Vendor role templates are **not** seeded globally; they are copied per vendor
  inside `VendorProvisioningService` (OWNER/ADMIN/MEMBER + grants) in the same
  transaction that creates the vendor, the owner role, the owner membership, and
  the owner's role assignment.
- Stage 3 must add a reviewed first-admin bootstrap CLI. After it is implemented,
  the first `SUPER_ADMIN` is provisioned by invoking the proposed command
  `npm run auth:grant-platform-role -- user@example.com SUPER_ADMIN`
  (`scripts/grant-platform-role.mjs`). Neither the npm alias nor the script exists
  today; this is an implementation requirement, not a claim of current tooling.
  The CLI must be **idempotent (L5)**:
  - It must normalize the email with the same `normalizeEmail()` policy (§4.2)
    before lookup, so `User@Example.com` and `user@example.com` refer to one
    account. It passes that canonical value to the function, which compares it
    exactly with the stored canonical `users.email` and returns the stored
    value for output. Input that cannot be mapped to a canonical value is a
    usage error and maps to the existing exit code `2`; no canonical value is
    produced, no lookup is attempted, and no write occurs. A successfully
    canonicalized value that matches no eligible `ACTIVE`, email-verified user
    returns `user_not_found` and maps to exit code `3`.
  - It must connect only with `buildora_bootstrap` (never the runtime or
    migration credential) and call the reviewed `SECURITY DEFINER` function
    `public.grant_bootstrap_super_admin(canonical_email)` (§18.5). The CLI
    itself issues no row-locking `SELECT` and has no direct table DML.
    The function takes the two explicit locks in canonical order — user first
    (`FOR SHARE`), then the seeded `SUPER_ADMIN` role (`FOR UPDATE`) (§4.1) —
    reads the target's `ACTIVE` status and verified email under the user lock,
    and inserts the grant with
    `INSERT ... ON CONFLICT (user_id, platform_role_id) DO NOTHING`. Relying on
    the implicit FK locks alone can take the two levels in the opposite order
    to a suspension and deadlock (`40P01`); pre-locking both rows in order
    preserves the §4.1 guarantee. The function owner, not the CLI login role,
    holds the column-scoped `UPDATE (updated_at)` privilege PostgreSQL requires
    for those locking reads; the function itself issues no `UPDATE`.
  - A second run must be a success, not an error, and print `already granted`
    instead of `granted`.
  - Exit codes must be explicit and scriptable and remain unchanged: `0` success
    (including the already-granted case), `2` usage error (missing or extra
    argument, or email input that cannot be mapped to the canonical form), `3`
    user not found after successful canonicalization (including an existing user
    that is not `ACTIVE` or whose email is not verified, because it is not an
    eligible bootstrap target), `4` platform role not found (a role argument
    other than the reviewed `SUPER_ADMIN` key, or the seeded `SUPER_ADMIN` row is
    absent), `5` database/connection error. An unknown key is still an error, never a
    fallback to another role. Anything non-zero must leave the database
    unchanged. Invalid/unmappable email input is classified before the function
    call and uses `2`; it is never reported as `user_not_found`. The function
    result mapping applies only after a canonical value has been produced: the
    CLI maps `grant_result` values `granted`/`already granted` → `0`,
    `user_not_found` → `3`, and `platform_role_not_found` → `4`; a failed call,
    missing `EXECUTE`, unexpected result, or connection failure → `5`. No new
    exit code is added.
  - It must print no secrets, no tokens, and no password material; on success it
    may echo only the status token (`granted` or `already granted`), the
    canonical email returned by the function, and the platform role key
    `SUPER_ADMIN`. Error output must be fixed generic text with no SQL text,
    connection string, stack trace, or database diagnostic details.
  - It must never create a user. Provisioning an account is a separate, reviewed
    step, which prevents an operator typo from silently creating an
    administrator identity. The function's only write is the single idempotent
    `user_platform_roles` insert; it has no `INSERT` on `users`.
- The proposed `npm run auth:prune` command (`scripts/prune-auth-data.mjs`) must
  likewise be idempotent and exit `0` after printing per-table affected counts;
  it must be safe to schedule hourly or daily and safe to run concurrently with
  itself (§18.4.3). It must connect with the pruner role, not the runtime role
  (§18.5), and its grants must be limited to the retention targets. Neither the
  alias nor the script exists today.
- The bootstrap CLI **grants only** and cannot remove the last platform
  administrator (F2). Its function contains no `UPDATE` or `DELETE` statement on
  any domain table and has no revoke path; only the `NOLOGIN` definer identity
  holds the column-scoped `UPDATE (updated_at)` capability PostgreSQL requires
  for the locking reads. A future `revoke-platform-role` command is not part
  of Stage 3; if added, it must take the `platform_roles` lock and run the
  invariant count before deleting the grant (§4.1, §18.6). It must not be
  implemented as a bare `DELETE` and must use its own narrowly reviewed
  privilege boundary.
- Database role creation, function creation, function-ownership transfer, and
  grants (§18.5) are DBA/provider actions, not seed steps. Before the CLI is
  implemented or invoked, §18.5 must have produced the `NOLOGIN` definer owner
  in one atomic provisioning transaction, revoked `PUBLIC`'s privileges on
  schema `public` inside that transaction before function creation (with no
  post-`COMMIT` schema ACL hardening step), revoked the default `PUBLIC EXECUTE`
  immediately after function creation, revoked the temporary schema `CREATE`
  and role membership used for the ownership transfer, pinned
  `search_path = pg_catalog, public, pg_temp`, and left only the column-scoped
  definer grants, the explicit `USAGE` grants, and the restricted `EXECUTE` ACL
  for `buildora_bootstrap`. The trusted search-path contract applies at the
  atomic visibility boundary: the reviewed trusted DDL principals for `public`
  are the schema owner / `buildora_migrator` where applicable, the explicit
  `<dba_admin>` or provider-managed administrative identity where it
  legitimately requires schema DDL, and any other principal only if its DDL
  responsibility is explicitly documented and reviewed. Verification must
  enumerate every role with effective `CREATE` on `public` using
  `has_schema_privilege(role_oid, 'public', 'CREATE')` and inspect membership
  and `SET` paths; no application, runtime, pruner, bootstrap, observer, or
  unrelated role may have effective `CREATE`. The seed assumes the connection already has the
  migration role's privileges and creates no roles, functions, or grants. The
  first-admin CLI never uses the migration credential or the DBA/provisioning
  identity.
- Seed never creates users, vendors, or memberships with known credentials.

---

## 20. Testing plan

### Unit (`vitest`, no DB)

- `PasswordHasher`: Argon2id hashes, unique per call, correct/incorrect verify,
  no plaintext.
- `TokenService`: entropy/length, SHA-256 hashing, JWT `iss`/`aud`/`exp`
  validation, wrong-secret and wrong-audience rejection.
- `RefreshTokenService`: classification order — unknown → invalid, consumed →
  reuse, revoked-but-unconsumed → `SESSION_REVOKED`, expired → `SESSION_EXPIRED`;
  expiry math (`min(idle, absolute)`); chain traversal; reuse reporting.
- `AuthTokenService`: user-row-locked issuance; consumption locks the user before
  the token; conditional single-use claim; already consumed, revoked, expired,
  and pre-`passwordChangedAt` tokens rejected with the generic error; exactly one
  valid token per `(userId, type)`; no auth-token lock ever precedes a user lock.
- `ForgotPasswordService`: identical `202` path for both branches, floor + jitter
  applied to both (fake timers assert the wait is the floor plus bounded jitter),
  no email for unknown or suspended accounts, and no transaction or row lock held
  during the send.
- `SecurityEventRecorder`: never throws, writes in its own transaction, emits the
  structured fallback log on failure, never includes raw tokens or hashes.
- `JwtAuthGuard`: public bypass, malformed/missing header, revoked session
  (including one revoked by deactivation or admin suspension), expired session,
  throttled activity touch (no write inside the interval); it does not read
  `users.status`.
- `PermissionsGuard`: deny-by-default, platform-vs-vendor separation, owner
  bypass limited to vendor permissions, `INVITED`/`SUSPENDED` memberships get no
  access.
- `OwnershipService`: active-owner predicate joins user status; OWNER role
  rejected by role endpoints; transfer demotes the actor and grants the target;
  actor and target User rows are key-share locked ascending before the vendor
  lock; target status/verification are revalidated under the lock; self-target
  returns `OWNERSHIP_SELF_TARGET`; co-owner removal takes no User lock; event
  recording is invoked only after commit.
- `AuthService`: generic login failure, suspended rejection, inactive
  reactivation clears `deactivatedAt` and creates exactly one new session;
  session `expiresAt` and `absoluteExpiresAt` are set to 30/90 days; the user row
  is locked before the session is created.
- `VendorInvitationsService`: token hashing, 7-day expiry, role validation, OWNER
  exclusion; every mutation re-reads `vendors.status` under the vendor lock and
  maps `SUSPENDED` to `403 VENDOR_NOT_ACTIVE` and `INACTIVE` to
  `404 VENDOR_NOT_FOUND`; acceptance takes
  `users → vendors → vendor_members → vendor_invitations` and revalidates user
  status, email verification, invitation state, relationships, and roles;
  creation and resend revalidate the actor's status under `FOR KEY SHARE`; cancel
  takes no `users` lock and is documented as access-reducing; resend and cancel
  take vendor then membership before re-reading the invitation; resend replaces
  an expired live link; a consumed invitation cannot be resent or cancelled;
  P2002 conflict handling.
- `VendorMembersService`: suspend/remove take `vendors → vendor_members` without a
  `users` lock and only reduce access; reactivate and role assignment take the
  actor's `users FOR KEY SHARE` first and revalidate status; all four re-read the
  vendor status under the vendor lock and the actor membership under that lock;
  owner targets are rejected; role input is validated against the same vendor.
- `EmailService`: retry on 5xx/429/network, no retry on 4xx, timeout per attempt,
  total attempt count bounded by configuration, and token/link redaction in logs.
- **Credential-redaction serializers (10.3, D1).** A log-capture specification
  (not an executed result) for login, refresh, logout, password reset, and
  forgot-password requests asserts that no raw password, access token, refresh
  token, reset/verification token, CSRF token, `Cookie`, or `Set-Cookie` value
  appears in request or response logs. The test drives browser and non-browser
  transports and asserts the §12.5.2 redaction paths and safe serializers. It is
  an implementation audit requirement: this document does not claim that the
  current Pino configuration was inspected or that a runtime leak exists.
- `PasswordPolicy` (M6): 12 code points accepted, 11 rejected, 128 accepted, 129
  rejected; a 128-code-point password containing supplementary-plane characters
  (surrogate pairs in UTF-16) is accepted and reaches the service code-point
  count without a DTO code-unit rejection; NFC input produces the same hash
  input as its composed form; leading and trailing spaces are preserved when
  hashing and verifying; NUL and C0 controls rejected; the over-size check runs
  **before** `PasswordHasher` is called (spy assertion); login with a
  200-character password returns `PASSWORD_POLICY_VIOLATION`, not
  `INVALID_CREDENTIALS`, and the unknown-email path still verifies against the
  dummy hash.
- `RefreshTransport` (M3, F1): cookie and body credentials in one request →
  `VALIDATION_ERROR`; missing cookie on a cookie-mode deployment → no refresh;
  `Origin` mismatch and missing/mismatched `X-CSRF-Token` → `CSRF_VALIDATION_FAILED`
  with no repository call; the CSRF value is derived from the session/refresh
  token and is **not** read from a cookie; a successful rotation invalidates the
  previous value; `GET /auth/csrf` returns the current value without a state
  change; cookie attributes are exactly
  `HttpOnly; Secure; SameSite=<AUTH_REFRESH_COOKIE_SAME_SITE>; Path=/api/v1/auth`
  with no `Domain` — `Strict` for the default same-site mode and `None` (with
  `Secure`) for an explicitly selected split-origin mode (§12.1);
  logout/revocation responses set `Max-Age=0`.
- `RateLimitStore` (M2): the same `consume()` contract for the memory and
  PostgreSQL stores (allowed/denied, limit, remaining, reset); the SQL store
  increments atomically under concurrency (two parallel consumes on a fresh key →
  counts 1 and 2, never both 1); an expired window resets the counter; the key is
  `{scope}:{window}:{hash}` and never contains a raw email or user id; a store
  error surfaces as `503 SERVICE_UNAVAILABLE` on credential/invitation endpoints
  and fails open with a warning elsewhere.
- `VendorRoleService` (M4): system role update/delete and any grant change on
  `OWNER`, `ADMIN`, or `MEMBER` → `409 SYSTEM_ROLE_IMMUTABLE` with no write;
  `is_system`/`is_owner` in the request body are ignored/rejected, never trusted;
  custom role keys are validated against the catalog; an event is recorded only
  after commit.
- `MembershipStateMachine` (H3, H5): the transition table is the single source;
  resend eligibility returns exactly the documented code per
  (membership status × invitation state) cell; no path falls through to a state
  change.

### Integration (real PostgreSQL, skipped without `TEST_DATABASE_URL`)

#### Concurrency-test evidence protocol (revisions 8–9)

Every concurrency test in this plan uses **at least two independent real
PostgreSQL sessions** (separate connections/transactions, not two calls on one
pooled client) and deterministic coordination. The cross-level ordering
demonstration uses **three** sessions (A, B, and C), because one session cannot be
blocked at two levels at once, plus a separate observer connection for the
`pg_blocking_pids`/`pg_stat_activity` queries. The observer holds no lock and
never takes part in the race; the harness must provide at least **three concurrent
connections**, because at most A + B + observer (Phase 1) or B + C + observer
(Phase 2) are active at the same time. It cannot run on a pool capped at two.

**What each instrument may be used for:**

| Instrument | Proves | Does not prove |
| --- | --- | --- |
| `pg_blocking_pids(pid)` | That the given backend is currently blocked by one or more specific backend PIDs — i.e. a blocking relationship exists. | That a backend holds a particular row lock, or the complete lock set of either transaction. |
| `pg_stat_activity` (`state`, `wait_event_type`, `wait_event`, `query`) | That the backend is active/idle and, for `wait_event_type = 'Lock'`, that it is waiting on a heavyweight lock with the observable query text. | Which row lock is held, or the full lock set. |
| `pg_locks` | Supplementary diagnostic context, for example while a waiter is present. | That a row lock is currently held. Granted row-level locks live primarily in tuple headers and are not reliably enumerated here. |

`pg_locks` MUST NOT be the sole evidence that a row lock is held, that a specific
row is locked, or that a lock was acquired before another. `pg_blocking_pids()`
proves a blocking relationship, not a lock inventory. A test that asserts a lock
order only from `pg_locks` contents is invalid and must not be added.

**Observer permissions (L6).** The observer connection does **not** run as the
application role or as a superuser. It uses a dedicated `buildora_observer`
PostgreSQL role with exactly:

- `LOGIN`;
- `CONNECT` on the test database;
- `USAGE` on schema `public`;
- the predefined `pg_read_all_stats` role.

`pg_read_all_stats` is the intended and sufficient privilege: it allows the
observer to see `pg_stat_activity` rows and wait events for other sessions, which
is what `pg_blocking_pids()` corroboration needs. The role has no table
privileges, no `CREATEROLE`, no `CREATEDB`, and **no `SUPERUSER`**, and it is
**not** granted `pg_monitor`. Broader monitoring roles are not handed out as a
fallback: if a provider (for example a managed PostgreSQL service) cannot grant
`pg_read_all_stats`, that is an explicit deployment exception that must be
documented with the provider's documented limitation and approved in review
before the concurrency suite is run in that environment. The default instruction
stays the narrow grant above.

Verification before the suite runs:

```sql
SELECT rolsuper, rolcreaterole, rolcreatedb
  FROM pg_roles WHERE rolname = 'buildora_observer';   -- expect false, false, false
SELECT pg_has_role('buildora_observer', 'pg_read_all_stats', 'USAGE');  -- expect true
SELECT pg_has_role('buildora_observer', 'pg_monitor', 'USAGE');         -- expect false
```

and a query against a domain table on the observer connection must fail with
`42501`. Creating the role is an operational step documented in the test harness
README, not an application migration. It is listed as an external action in §24
and is not claimed as done.

**Standard two-session procedure.** For each race:

1. Open session A and begin a transaction.
2. Session A acquires the documented lock with the same SQL shape the application
   uses (for example `SELECT id FROM users WHERE id = $id FOR UPDATE`, or the
   ordered `SELECT ... WHERE id IN (...) ORDER BY id FOR KEY SHARE`). Do not use
   table locks, advisory locks, or any test-only lock.
3. Keep session A's transaction open at that step.
4. Start session B running the real competing operation (the application code
   path, not a hand-written imitation).
5. Assert that B is actually blocked: `SELECT pg_blocking_pids($bPid)` must
   return a set containing A's PID, and `pg_stat_activity` for B's PID must show
   `wait_event_type = 'Lock'` with the expected statement. Poll briefly under a
   short `lock_timeout` so a broken test fails instead of hanging.
6. Record the observed wait, then `COMMIT` or `ROLLBACK` session A.
7. Assert B's documented result: success or the exact domain error/code.
8. Assert the final persisted state (rows, owner set, counts, revocation flags)
   and that no partial write survived.
9. Assert both transactions ended without an unexpected `40P01`.

**Forcing either winner.** Run the pair twice: once with A holding the lock and B
starting second (A wins), and once with the roles reversed (B wins). A third run
may start both concurrently, in which case the test asserts that exactly one of
the two documented serialized outcomes occurred. Concurrency tests never assert a
particular winner for an unconstrained race — only that the winner's outcome is
one of the documented ones.

**Proving `users` before `vendors`.** Exact wall-clock acquisition order across
two concurrent transactions cannot be read out of `pg_locks`; that is a stated
limitation of the available instrumentation. Ordering is established by two
pieces of evidence that together are sufficient: statement order inside one
transaction, and a two-phase blocking demonstration over three sessions plus an
observer connection.

1. **Statement order inside one transaction.** Test instrumentation records the
   order of the locking statements the application issues in that transaction
   (for example the Prisma query event or a `$on('query')` hook that only
   observes). The recorded order must be `users` before `vendors` before
   `vendor_members`. The instrumentation must not alter the SQL, the
   transaction, or any lock.

2. **Phase 1 — prove the User-lock dependency (sessions A and B).**
   1. Session A begins a transaction and acquires the relevant User row in a mode
      that **conflicts** with B's User-lock statement. For an ownership operation
      (which takes `FOR KEY SHARE`), A must take `FOR UPDATE` — the documented
      deactivation/status-writer mode — because two `FOR KEY SHARE` holders do
      not conflict and would prove nothing. Where B itself takes `FOR UPDATE`
      (acceptance, deactivation), A also takes `FOR UPDATE`.
   2. Session B starts the real application operation under test (ownership
      transfer/addition, invitation acceptance, or a status writer).
   3. Assert that B is blocked at its User-lock statement:
      `pg_blocking_pids($bPid)` contains A's PID and `pg_stat_activity` shows
      B with `wait_event_type = 'Lock'` on that statement.
   4. Before releasing A, the harness arms a barrier immediately after B's
      User-lock statement and before B's Vendor statement. Arming is in-process
      only: it opens no transaction, takes no database lock, and changes no SQL,
      isolation level, or lock mode.
   5. `ROLLBACK` session A to release the row without changing account state, so
      B can proceed to the Vendor step. (Use `COMMIT` only when the test is
      specifically exercising the commit-wins race, in which case B's documented
      abort is the expected outcome and Phase 2 is not reached.)
   6. B's User-lock statement returns inside B's still-open transaction, so B
      holds that lock, and the harness parks B at the armed barrier before its
      Vendor statement.

3. **Phase 2 — prove the Vendor-lock dependency (sessions B and C).**
   1. While B is parked at the barrier and therefore holds its User lock, start
      independent session C.
   2. C begins a transaction and acquires the relevant Vendor row with the same
      lock mode the competing application operation takes
      (`SELECT ... FROM vendors WHERE id = $vendorId FOR UPDATE`). C does not
      touch the User rows, so it does not conflict with B's held User lock.
   3. Release B's barrier. B proceeds to its Vendor statement.
   4. Assert that B is now blocked by C at the Vendor statement:
      `pg_blocking_pids($bPid)` contains C's PID and `pg_stat_activity` shows a
      `Lock` wait whose query is the Vendor statement, not the User statement.
   5. `ROLLBACK` session C to release the Vendor row without changing vendor
      state, so B can complete normally. (Use `COMMIT` only when the scenario
      exercises a vendor-status change, in which case B's documented
      `403 VENDOR_NOT_ACTIVE` for `SUSPENDED` or `404 VENDOR_NOT_FOUND` for
      `INACTIVE` outcome is expected.)
   6. Assert that B proceeds and completes with its documented result.
   7. Assert the final persisted state, that no unexpected `40P01` occurred,
      and that B's recorded statement order is `users → vendors →
      vendor_members`, with the Phase 1 wait observed on the `users` statement
      and the Phase 2 wait observed on the `vendors` statement.

   The sequence is valid because each session is in exactly one state at a time:
   A blocks B at level 1 and is then gone; B demonstrably holds level 1 across
   the barrier; C blocks B at level 2 and is then gone. B is never expected to
   pass a lock that a live session still holds. Together with the recorded
   statement order, this proves `users → vendors` without `pg_locks`. When the
   flow also takes the F2 mutex, the same recorded statement list must place
   `platform_roles` after `vendors` and before `auth_tokens`/`sessions`; the
   two-phase blocking demonstration itself remains the `users → vendors`
   proof, and the `platform_roles` assertion is statement order plus the M7/F2
   end-state and no-`40P01` race cases.

   The `vendors → vendor_members` step is covered by the recorded statement
   order. If a blocking demonstration below the Vendor level is ever required,
   repeat Phase 2 with a second barrier after B's Vendor statement and a fourth
   session holding the target `vendor_members` row; the Stage 3 plan does not
   require that third level.

**Limitation.** The two-phase demonstration requires the harness to park the
application immediately after its User-lock statement without changing
production semantics. If the existing harness cannot do that, the test must fall
back to (a) statement-order instrumentation for the full transaction plus (b) the
separately demonstrated User-blocking and Vendor-blocking tests, and it must say
in the test name/comment that no single test directly proved the complete
cross-level sequence. It must not substitute `pg_locks` for that proof, and it
must not introduce a test-only lock to create the intermediate state.

**Non-goals.** No test-only database objects, no `pg_advisory_lock`, no `LOCK
TABLE`, no session-level `SET` that changes isolation or lock behavior, and no
production code path added or reordered for testability. Coordination uses the
test harness (barriers/latches) and read-only instrumentation only.

The scenarios below apply this protocol to every race. Where a scenario says
"assert the order", it means the statement-order plus two-phase-blocking evidence
above, not a `pg_locks` inspection.

- Unique constraints: duplicate membership, duplicate role key, duplicate slug,
  duplicate live invitation per member.
- Composite FKs reject a role/invitation from vendor B on a member of vendor A.
- Partial unique index rejects a second `is_owner` role per vendor.
- Token chain: rotate 5 times, then present token #1 → reuse detected, only that
  session revoked, all its unconsumed tokens revoked, `SecurityEvent` written.
- Reuse vs revocation classification: a token revoked without consumption returns
  `SESSION_REVOKED` and produces no reuse event; a consumed token returns
  `TOKEN_REUSE_DETECTED`; an expired session returns `SESSION_EXPIRED` and is not
  stamped as revoked.
- Concurrent refresh with the same token: exactly one success, one
  `TOKEN_REUSE_DETECTED`; no orphan `session_tokens` rows.
- Account-wide reuse: with `AUTH_REVOKE_ALL_SESSIONS_ON_REUSE=true`, a reused
  token revokes every session of the user; run it concurrently with a password
  change and assert both take `users` before `sessions`, produce a deterministic
  outcome, and never raise PostgreSQL `40P01`.
- Chain integrity: update `replaced_by_token_id` to a token from another session
  → composite FK rejects it; two tokens cannot reference the same replacement.
- AuthToken lock-order races:
  - concurrent reset issuance and reset consumption for one user → either the
    presented token is superseded (`400 INVALID_TOKEN`) or the new token
    survives; never two valid reset tokens and never a deadlock;
  - concurrent reset and verification issuance → one valid token per type;
  - concurrent deactivation and reset/verification consumption → deactivation
    and the token claim serialize on the user row, with no partial state and no
    deadlock; a deactivated user's token is unusable;
  - concurrent password change and reset consumption → exactly one valid
    credential change succeeds, and no session survives on an old password. If
    reset commits first, the password change loses with `401 INVALID_CREDENTIALS`
    because its `currentPassword` no longer verifies. If password change commits
    first, the reset loses with `400 INVALID_TOKEN` because that token was
    revoked/superseded by `passwordChangedAt`.
- Concurrent first-invitation creation for the same vendor and normalized email:
  exactly one `VendorMember`, one live invitation, and no orphan rows; the losing
  request takes the existing-membership branch. Inject a P2002 on the membership
  insert to confirm the single retry and `409` mapping.
- Invitation creation concurrent with deactivation of the actor or invitee:
  creation takes `users` `FOR KEY SHARE` before the vendor/membership locks, so
  the two operations serialize without a `40P01` deadlock and without an orphan
  membership or invitation.
- **Invitation acceptance vs account deactivation (revision 5, correction 4):**
  run the race with two real PostgreSQL sessions and, where ordering is asserted,
  the §20 two-phase test (three sessions plus an observer). Prove every wait with
  `pg_blocking_pids`/`pg_stat_activity`, then release the holder and assert the
  result and final state.
  - Acceptance starts first and acquires the invitee `users` lock first:
    acceptance commits, the membership is `ACTIVE`, and deactivation then
    commits and applies the §12.8 rules (sessions revoked, status `INACTIVE`).
    Use a non-owner invitee so deactivation is not blocked by
    `LAST_VENDOR_OWNER`.
  - Deactivation starts first and commits first: acceptance observes `INACTIVE`,
    returns `401 SESSION_REVOKED`, leaves the invitation unconsumed, and leaves
    the membership `INVITED`.
  - Both start concurrently: exactly one of the two serialized outcomes above;
    the recorded statement order shows the invitee `users` lock statement before
    the `vendors` and `vendor_members` statements in the acceptance transaction,
    and the §20 two-phase test shows acceptance blocked on the held invitee User
    row in Phase 1 and on the held Vendor row in Phase 2; no `40P01`.
  - Final-state assertion in every case: a membership is never **activated after**
    the user becomes `INACTIVE`. If acceptance commits first, the membership is a
    normal `ACTIVE` membership that deactivation then leaves in place; if
    deactivation commits first, the membership stays `INVITED`. No invitation is
    consumed on a failed acceptance.
- **Invitation acceptance vs vendor suspension (revision 5, correction 2/4):**
  the suspension is simulated by a competing transaction that takes
  `SELECT ... FROM vendors WHERE id = ... FOR UPDATE` and sets `SUSPENDED` (the
  platform endpoint is out of Stage 3 scope, so the test uses the same row-lock
  primitive).
  - Acceptance acquires the vendor lock first and commits: the membership becomes
    `ACTIVE`, and the suspension then commits afterwards.
  - Suspension acquires the vendor lock first and commits: acceptance returns
    `403 VENDOR_NOT_ACTIVE`, consumes nothing, and the membership stays `INVITED`.
  - Both start concurrently: deterministic serialization, no `40P01`, and no
    suspended vendor ever ends with a newly activated membership.
- **Vendor lifecycle matrix (revision 5, correction 4):** for each of the four
  statuses (`PENDING`, `ACTIVE`, `SUSPENDED`, `INACTIVE`), exercise invitation
  creation, first invitation creation, resend, cancel, acceptance, and membership
  activation. `PENDING`/`ACTIVE` succeed; `SUSPENDED` returns
  `403 VENDOR_NOT_ACTIVE` and `INACTIVE` returns `404 VENDOR_NOT_FOUND`, and
  neither changes an invitation or membership row. Assert the matrix in §13 row
  by row, including that `PENDING` onboarding still works.
- **Acceptance revalidation (revision 5, correction 1):** force each condition to
  fail after the ID lookup but before commit — deleted/pruned invitation, consumed
  invitation, revoked invitation, expired invitation, mismatched membership/vendor,
  inactive user, suspended user, unverified email, active/suspended/removed
  membership, invalid role vendor, and an OWNER role row. Assert the documented
  code, that the invitation remains unconsumed for every failure except the
  expired-link case, and that the membership is never activated.
- **User deactivation × team mutations (revision 6; evidence protocol revised
  in revisions 8–9):** run the race with two real PostgreSQL sessions and prove
  the blocking relationship with `pg_blocking_pids`/`pg_stat_activity`, then
  assert the final state. Where the row asserts `users` before `vendors`, use the
  §20 two-phase test (three sessions plus an observer). `pg_locks` is not
  evidence of a held row lock. The first column names the shared lock, if any.

  | Race | Serialization | Mutation commits first | Deactivation commits first | Actor status rechecked |
  | --- | --- | --- | --- | --- |
  | deactivation × invitation creation | actor `users` (`FOR KEY SHARE` vs `FOR UPDATE`) | membership and invitation exist; account then becomes `INACTIVE` and sessions are revoked | creation returns `401 SESSION_REVOKED`; no membership, no invitation | yes |
  | deactivation × resend | actor `users` | new link issued; account then becomes `INACTIVE` | resend returns `401 SESSION_REVOKED`; old link unchanged | yes |
  | deactivation × cancellation | none | invitation revoked, membership `REMOVED`; deactivation leaves those rows | an already in-flight cancellation may still complete; a later request is rejected by the revoked session. It only removes access | no (accepted, access-reducing) |
  | deactivation × suspension | none | target member `SUSPENDED`; deactivation leaves it | an already in-flight suspension may still complete; a later request is rejected by the revoked session. Access only decreases | no (accepted) |
  | deactivation × removal | none | target member `REMOVED`, roles deleted; deactivation leaves it | an already in-flight removal may still complete; a later request is rejected by the revoked session. Access only decreases | no (accepted) |
  | deactivation × reactivation | actor `users` | member `ACTIVE`; deactivation afterwards leaves the membership `ACTIVE` and revokes sessions | reactivation returns `401 SESSION_REVOKED`; member stays `SUSPENDED` | yes |
  | deactivation × role assignment | actor `users` | grants written; deactivation afterwards leaves them and revokes sessions | assignment returns `401 SESSION_REVOKED`; grants unchanged | yes |
  | deactivation × acceptance | invitee `users` (`FOR UPDATE` both) | membership `ACTIVE`; deactivation then applies §12.8 | acceptance returns `401 SESSION_REVOKED`; invitation unconsumed, membership `INVITED` | yes |

  For every granting row, prove with the §20 evidence protocol that the
  mutation's User-lock statement precedes its Vendor-lock statement, that it
  blocks on the held User row in Phase 1, and that it blocks on the held Vendor
  row in Phase 2. Assert
  that no invitation or membership was written when deactivation won, and that
  no stale authorization decision can grant access after the account is
  `INACTIVE`. For the reducing rows, assert explicitly that the mutation is
  allowed to complete and that this is safe because it only removes access. Run
  each pair in both start orders and concurrently; assert no PostgreSQL `40P01`.
- **Vendor suspension × team mutations (revision 5 preserved, revisions 6–7
  extended):** the suspension is a competing `SELECT ... FROM vendors ... FOR
  UPDATE` + `status = 'SUSPENDED'` transaction. For creation, first creation,
  resend, cancellation, acceptance, suspension, reactivation, removal, role
  assignment, ownership transfer, co-owner addition, and co-owner removal: if
  suspension wins the vendor lock, the operation returns `403 VENDOR_NOT_ACTIVE`
  and changes nothing; if the operation wins, it commits first and suspension
  applies afterwards. Assert the §13 matrix row by row and no `40P01`.
- **Deadlock verification (revisions 6–9):** run the deactivation, vendor
  suspension, creation, acceptance, resend/cancel, membership-change, ownership
  transfer, co-owner addition/removal, and self-targeting pairs concurrently
  against real PostgreSQL, in both start orders. Assert no unexpected `40P01`,
  verify the final state after both transactions settle, and assert the lock
  order with the §20 statement-order plus two-phase-blocking evidence. A
  `pg_locks` dump alone is not accepted as proof of order. These scenarios are
  not satisfied by mocked Prisma clients alone.
- Invitation races: accept × accept → `200` plus
  `409 INVITATION_ALREADY_ACCEPTED`; accept × resend → accept wins: resend `409 ALREADY_MEMBER`, resend wins: accept `404 INVITATION_INVALID` (§9);
  accept × cancel → `409` or `404`; resend × resend → only the newest link
  works; cancel × cancel → idempotent `200`. An invitation pruned between the
  unlocked hash lookup and the locked re-read returns `404 INVITATION_INVALID`.
- No email is sent while a transaction is open: assert that the business
  transaction commits before the provider spy is called (unit and integration).
- Retention/pruning: the script deletes only eligible sessions,
  `auth_tokens`, revoked-unconsumed invitations, expired `rate_limit_counters`
  rows, and `SecurityEvent` rows older than `SECURITY_EVENT_RETENTION_DAYS`; it
  leaves users, vendors, memberships, role assignments, consumed invitations, and
  current-window events; it is idempotent, batched, and two concurrent runs do not
  double-delete (`SKIP LOCKED`). Seed events on both sides of the cutoff and assert
  exactly the older ones are removed; set `SECURITY_EVENT_RETENTION_DAYS=0` and
  assert nothing is removed.
- Recorder fault injection: make `security_events` insertion fail and confirm the
  session revocation or ownership change is still committed and a fallback log
  is emitted.
- **Ownership concurrency (revision 7; evidence protocol revised in revisions
  8–9):** all scenarios use two or more real PostgreSQL sessions (the two-phase
  ordering test uses three), prove the blocking relationship with
  `pg_blocking_pids`/`pg_stat_activity`, assert the final owner set, and assert
  the absence of unexpected `40P01`. Mocked Prisma clients are not sufficient, and
  `pg_locks` is never the sole evidence that a User or Vendor row lock is held.
  - **A. Deactivation × ownership transfer.** Run both start orders and a
    concurrent start:
    1. Transfer acquires the actor and target `users` locks first:
       transfer commits, the target holds OWNER, and the actor no longer does;
       the later deactivation applies §12.8. If the target is now the sole active
       owner, deactivation returns `409 LAST_VENDOR_OWNER`.
    2. Target deactivation acquires the target `users` lock first: transfer
       waits, re-reads `INACTIVE`/`SUSPENDED`, returns
       `409 OWNERSHIP_TARGET_NOT_ELIGIBLE`, writes no OWNER row, and leaves the
       actor's OWNER grant intact.
    3. Actor deactivation acquires the actor `users` lock first: transfer
       returns `401 SESSION_REVOKED` (or `403 ACCOUNT_SUSPENDED`), writes nothing,
       and no transfer partial state exists.
    4. Both start concurrently: deterministic serialization, exactly one of the
       above outcomes, correct final OWNER assignment, last-active-owner
       invariant intact, no `40P01`.

    Assert in every case that the transfer's User-lock statement (actor and
    target, ascending User ID) precedes its Vendor-lock statement, that the §20
    two-phase test shows it blocked on the held User rows in Phase 1 and on the
    held Vendor row in Phase 2, and that no `vendor_member_roles` row was inserted
    for an `INACTIVE`/`SUSPENDED` target.
  - **B. Deactivation × co-owner addition.** Same start orders and concurrent
    run as A. Assert no OWNER grant exists after target deactivation commits, no
    partial role assignment, the correct final owner count, and no `40P01`. When
    addition wins, the target is an active owner and the later deactivation either
    succeeds (another owner remains) or returns `409 LAST_VENDOR_OWNER`.
  - **C. Deactivation × co-owner removal.** Removal takes the vendor lock and no
    `users` lock; deactivation takes `users FOR UPDATE` before locking `vendors`
    ascending and re-running the remaining-owner guard. With two active owners A
    and B on one vendor, let the deactivation target A and the co-owner removal
    delete B's OWNER grant. Run both lock-acquisition orders with two independent
    real PostgreSQL sessions and prove the wait with `pg_blocking_pids` /
    `pg_stat_activity`; do not use `pg_locks` as the sole evidence.
    - Removal acquires `vendors FOR UPDATE` first: the removal commits, the
      deactivation then re-runs the guard against the reduced owner set and
      returns `409 LAST_VENDOR_OWNER`; A remains the sole `ACTIVE` owner and the
      active-owner count is 1.
    - Deactivation acquires the `users FOR UPDATE` row first and then
      `vendors FOR UPDATE`: the deactivation commits, the removal's post-delete
      guard excludes now-`INACTIVE` A and returns `409 LAST_VENDOR_OWNER`; B remains
      the sole `ACTIVE` owner and the active-owner count is 1.
    For both orders assert exactly one operation succeeds and the other returns
    `409 LAST_VENDOR_OWNER`, that the failed transaction rolls back with no
    partial status, grant, timestamp, token, or session-revocation change, that
    the final state matches the single successful operation with exactly one
    active owner, that no `40P01` occurs, and that the remaining-owner invariant
    holds afterward.
    - Removal vs this deactivation: the two order-specific bullets above are the
      only accepted outcomes; the failed transaction leaves no status or grant
      change, and the final owner count is 1 in both lock-acquisition orders.
    - Removal vs another ownership change: both serialize on the vendor lock.
    - Foreign-tenant target id: co-owner removal with a `memberId` that belongs
      to another vendor must return `404 (foreign-tenant resource)` without
      acquiring that foreign `vendor_members` row lock. Assert the recorded
      statement uses `WHERE id = $memberId AND vendor_id = $vendorId` for the
      locked re-read, so the tenant check precedes the row lock and the global
      lock order is unchanged.
    In every scenario assert the last active owner can never be removed, the
    guard cannot be bypassed by a stale plain `users.status` read, no `40P01`
    occurs, and the remaining-owner invariant holds.
  - **D. Ownership transfer × ownership transfer.** Run concurrent transfers on
    the same vendor with overlapping users (same actor/different targets,
    different actors/same target, and crossing pairs). Assert that the recorded
    statement order locks the User rows in ascending User ID order before the
    vendor row, and that the §20 two-phase blocking demonstration is performed for
    the pair. Assert the
    final OWNER set is deterministic, no duplicate OWNER row exists, no vendor is
    left without an active owner, and no `40P01` occurs.
  - **E. Self-targeting.** Transfer and co-owner addition where the target
    resolves to the actor's own User return `409 OWNERSHIP_SELF_TARGET` before
    any lock or write. Assert no `vendor_member_roles` row changed, no
    `SecurityEvent` was recorded, no duplicate/ambiguous User-lock sequence was
    executed, and `pg_stat_activity` shows no wait on a User or Vendor row for
    that request (no wait, no `40P01`).
- `DELETE /users/me` with two owners in one vendor and sole ownership of
  another → full rollback and `409` with vendor ids.
- Invitation flow: no access before acceptance; wrong user gets 404; unverified
  user gets 403; an `INACTIVE` user gets `401 SESSION_REVOKED`; expired/consumed
  token rejected with the right code; a `SUSPENDED` vendor blocks every invitation
  operation with `403 VENDOR_NOT_ACTIVE`, and an `INACTIVE` vendor is
  tenant-invisible with `404 VENDOR_NOT_FOUND`; acceptance activates and applies
  roles; cancel marks `REMOVED`.
- Deactivation: `INACTIVE` + revoked sessions in one transaction; old refresh
  token fails; login reactivates with a new session id and a fresh absolute
  deadline.
- Cross-tenant reads/writes return `404` and leak nothing.
- CHECK constraints reject non-namespaced permission keys, invalid emails, and
  inconsistent `session_tokens` consumption/replacement pairs.

#### Revision 10 regression tests (H1–H5, M1–M8, L1–L6)

Each test states its expected outcome. None of these results is claimed as
executed; they are the acceptance criteria for the implementation.

**H1 — migration artifact.** Apply the migration to a database via
`migrate deploy` on a fresh branch: expect `migrate status` up to date, 18
application/infrastructure tables (excluding `_prisma_migrations`), all partial
indexes with their predicates, all CHECK constraints, the eight enum values, and a
`_prisma_migrations.checksum` equal to the SHA-256 of the committed
`migration.sql`. Then confirm that a schema-only generate (`migrate diff`) of the
same commit produces an empty **managed-schema** diff — proving the file and
`schema.prisma` describe the same database. The required externally managed
`rate_limit_counters` declaration must be excluded from that comparison (§18.7),
and §18.1 step 9 verifies the table and its index directly. Negative test:
appending a statement to an **applied**
migration must be rejected because the recorded checksum no longer matches the
SHA-256 of the committed file. An `mtime` older than `finished_at` may be
recorded as supplementary diagnostic evidence (§24 CL-33) but must not by itself
fail the test.
Expected: no scenario in which the database contains an object the repository file
does not.

**H2 — remaining-owner arithmetic.** Six integration cases: cases 1–5 are
common to deactivation and platform suspension, and case 6 is deactivation-only;
platform suspension of an already-`INACTIVE` target follows its §12.9 state
mapping instead.

1. Sole owner of one vendor → `409 LAST_VENDOR_OWNER`, `users.status` unchanged,
   zero revoked sessions/tokens, `meta.vendorIds` contains that vendor.
2. Owner of vendor A (sole) and member of vendor B → same `409`, and **nothing**
   in B changed either (whole transaction rolled back).
3. Owner of vendor A with a co-owner → succeeds; afterwards the remaining owner
   count for A is exactly 1 and the departing user is not counted.
4. Owner of A and B, sole in B → `409`; A's owner set unchanged.
5. A plain active member (no OWNER role) of a vendor → the operation succeeds;
   the guard reports `departing_is_owner = 0` for that vendor and does not block.
6. Already-`INACTIVE` user → `401 SESSION_REVOKED`; no guard evaluation, no writes.

For every case assert that the guard ran **after** the `users FOR UPDATE` and
**after** the ordered `vendors FOR UPDATE`, using the §20 statement-order
recording; and that the conditional `UPDATE ... WHERE status = 'ACTIVE'` affected
exactly one row on the success path and zero on every abort path.

**H3 — reactivation source state.** With the membership row locked and the actor
authorized:

| Current membership status | Expected |
| --- | --- |
| `SUSPENDED` | `200`, `status = 'ACTIVE'`, `suspendedAt = NULL` |
| `ACTIVE` | `409 ALREADY_MEMBER`, no write |
| `INVITED` | `409 MEMBERSHIP_STATE_INVALID`, no write |
| `REMOVED` | `409 MEMBERSHIP_STATE_INVALID`, no write |

Race: two concurrent reactivations of one `SUSPENDED` membership → exactly one
`200` and one `409 ALREADY_MEMBER`, one affected row total, no `40P01`. Assert the
`UPDATE` statement carried `AND status = 'SUSPENDED'` (query log) and that the
handler checked `rowCount`, not merely that the statement resolved.

**H4 — role/grant write lock sequence.** For role create, role update, role
delete, and grant replacement:

- Statement order is `users FOR KEY SHARE` → `vendors FOR UPDATE` → role/grant.
- A concurrent deactivation of the actor either commits first (the write returns
  `401 SESSION_REVOKED`) or waits until the write commits; the write never
  completes after the actor is `INACTIVE`. Prove with the §20 two-phase protocol
  and `pg_blocking_pids`, not `pg_locks`.
- A `SUSPENDED` vendor → `403 VENDOR_NOT_ACTIVE`, no role or grant row changed.
- `is_owner` or `is_system` role target → `409 SYSTEM_ROLE_IMMUTABLE`, no write,
  including a grant-only payload.
- A custom role whose grants reference another vendor's catalog row is impossible
  by composite FK; assert the rejection rather than a silent cross-tenant write.
- No `auth_tokens`/`sessions`/`session_tokens` lock appears in the recorded
  statement list, and no `40P01` occurs in any concurrent pair.

**H5 — resend eligibility.** For each row of the §9 eligibility table, call resend
and assert the exact code and that **no** `vendor_invitations` insert, no token
row, and no email spy call happened on the rejection paths. Specifically:
`ACTIVE` → `409 ALREADY_MEMBER`; `SUSPENDED`/`REMOVED` → `409
MEMBERSHIP_STATE_INVALID`; revoked → `404 INVITATION_INVALID`; consumed → `409
INVITATION_ALREADY_ACCEPTED`; `INVITED` + expired live link → `200` and exactly one
new row with the old one revoked. Assert that a rejected resend leaves
`revoked_at`, `consumed_at`, and membership status unchanged from before.

**M1 — logout idempotency.** Call `/auth/logout` twice with the same unexpired
access token: expect `200` then `200`, exactly one `revoked_at` write (the second
call's conditional update affects zero rows), and **no** `SecurityEvent` (logout
is not an event type in §6.17). Then:

- the same call with a malformed signature → `401 INVALID_ACCESS_TOKEN`, no write;
- an expired access token → `401 ACCESS_TOKEN_EXPIRED`;
- `/auth/logout-all` twice → `200` then `401 SESSION_REVOKED`, proving the marker
  is not route-global;
- any other authenticated route with a revoked session → `401 SESSION_REVOKED`;
- a unit test asserts the guard reads `@AllowRevokedSession()` from the handler
  metadata only, and that removing the decorator restores the strict behaviour.

**M2 — layered rate limiting.**

- With `AUTH_RATE_LIMIT_STORE=postgres`, two application instances (two processes
  against one database) share counters: N requests above the limit return `429`
  with `Retry-After` on both, and the total allowed count equals the configured
  limit, not 2×.
- The actor dimension is exercised on an authenticated invitation route: while
  the independent IP cap stays below its limit, exhausting one actor's
  invitation-creation/resend budget does not exhaust a different actor's budget.
- The target dimension is exercised on login/forgot-password by exhausting one
  canonical email's budget while staying below the IP cap; a different canonical
  email from the same IP remains within its own target budget and is not blocked
  by the exhausted email.
- The distinct-target counter blocks the 21st distinct email in an hour for one
  actor even though each individual request is within the per-request limit.
- A store outage returns `503 SERVICE_UNAVAILABLE` on login/forgot/invitation and
  fails open on a read route.
- WAF behaviour is **not** covered by an automated test in this repository; it is
  the external evidence in §12.10. The test suite must not claim to prove it.

**M3 — cookie and CSRF (F1, F10).** E2E with a cookie jar:

- login sets `buildora_refresh` with `HttpOnly`, `Secure`, `SameSite=Strict`
  (the default same-site mode; in the split-origin mode the test asserts
  `SameSite=None` with `Secure` instead), `Path=/api/v1/auth`, and no `Domain`;
  the body contains `csrfToken` and no refresh token for a browser client;
- refresh with the cookie and a matching CSRF header returns `200`, rotates the
  refresh cookie, and returns a **new** `csrfToken`; the old token then fails;
- refresh with the cookie and a missing header → `403 CSRF_VALIDATION_FAILED` and
  no rotation (the presented token is **not** consumed);
- refresh with an `Origin` from another site → same rejection;
- `GET /auth/csrf` with the cookie returns `{ csrfToken }`, changes no state, and
  works after a simulated reload with no client-held token;
- refresh presenting both cookie and body token → `400 VALIDATION_ERROR`;
- a non-browser body-transport client works with
  `AUTH_REFRESH_COOKIE_ENABLED=false`, receives the token in the body, and
  receives no `csrfToken`;
- logout with the Bearer access token clears the refresh cookie with `Max-Age=0`
  and the same `Path` (there is no CSRF cookie to clear; logout does not accept
  the cookie as its credential).

**M4 — system-role immutability.** Table-driven: every combination of
(`OWNER`,`ADMIN`,`MEMBER`) × (`rename`, `delete`, `add grant`, `remove grant`) →
`409 SYSTEM_ROLE_IMMUTABLE` and zero rows changed in `vendor_roles` /
`vendor_role_permissions`. Custom role equivalents succeed when the caller has
`vendor.role.manage`. Assert a `VENDOR_ROLE_PERMISSIONS_CHANGED` event is written
for a successful custom-grant change and **not** for a rejected system-role
attempt.

**M5 — vendor write gate.** For `PATCH /vendors/:vendorId`, contractor profile
create/update, and each role/grant route, run the §13 matrix: `PENDING` and
`ACTIVE` succeed, `SUSPENDED` returns `403 VENDOR_NOT_ACTIVE`, and `INACTIVE`
returns `404 VENDOR_NOT_FOUND`. For each blocked case assert no row changed
(compare full row snapshots), and that the gate was evaluated under `vendors FOR
UPDATE` (statement order). Race: vendor suspension concurrent with a profile
write — either the write commits first or it returns `403`/`404`; never a
committed write after suspension.

**M6 — password policy.** The unit tests above plus E2E: register with 11 and 129
code points → `400 PASSWORD_POLICY_VIOLATION`; 12 and 128 → success; a 128-code-point
password containing supplementary-plane characters also registers successfully,
proving no earlier UTF-16 code-unit bound rejected it; a password with
leading/trailing spaces logs in only with the spaces; an NFD and an NFC form of
the same string both verify against one stored hash; a 10 MB body is rejected by
the body-size limit before Argon2 runs (assert no hashing call and a bounded
response time).

**M7 — administrative suspension.**

- Suspending a non-owner: `200`; sessions and all unconsumed `auth_tokens`
  revoked in one transaction; the access token stops working on the next request
  (guard rejects the revoked session); refresh → `401 SESSION_REVOKED`; login →
  `403 ACCOUNT_SUSPENDED`.
- Suspending the last active owner → `409 LAST_VENDOR_OWNER`, no status change,
  no revocation.
- Suspending an already-`SUSPENDED` user → `200`, sweep re-runs, no duplicate
  `USER_SUSPENDED` event.
- Suspending the last `ACTIVE` holder of `platform.role.manage` →
  `409 LAST_PLATFORM_ADMIN`, no status change, no revocation; the same guard
  applies to `DELETE /users/me` for that holder (F2). A holder who is not the
  last one is suspendable.
- Reactivating → `200`, `suspendedAt = NULL` **and** `deactivatedAt = NULL`, no
  session or token restored; an `INACTIVE → SUSPENDED → ACTIVE` user therefore
  ends with no stale deactivation timestamp (F7); login creates a new session.
  The recorded statement order must lock actor + target `users FOR UPDATE` in
  ascending id order in one statement before the conditional status update, with
  the locked actor revalidated as `ACTIVE` + `platform.user.manage` and the
  locked target rechecked as `SUSPENDED` (§12.9, decision 58). A held `FOR KEY
  SHARE` on either locked user must block reactivation (D2), and a two-session
  test must show that concurrent reactivation attempts produce one `200` and one
  `409 USER_STATE_INVALID`.
- Reactivating an `ACTIVE` user → `409 USER_STATE_INVALID`; a `REMOVED`/`INVITED`
  membership state is irrelevant to this endpoint (it operates on `users`).
- Actor permission: without `platform.user.manage` → `403
  PLATFORM_PERMISSION_DENIED`; a vendor `OWNER` without the platform role → same.
- Suspension lock order is `users → vendors → platform_roles → auth_tokens →
  sessions → session_tokens`, with every `platform_roles` mutex row locked even
  when the target currently holds no administrator role (D3). Assert no `40P01`
  against a concurrent deactivation of the same target or against a second
  administrator suspension.
- Concurrency for D3: a role/grant change that adds or removes
  `platform.role.manage` must wait on the same `platform_roles` mutex, and the
  resulting active-holder count must be at least one; a race between a
  suspension of the last holder and a role change yields either the documented
  `409 LAST_PLATFORM_ADMIN` or a committed state with another active holder,
  never zero holders and never a bypass of the mutex.

**M8 — concurrent refresh policy.** Two parallel refreshes with the same token:
exactly one `200`, one `401 TOKEN_REUSE_DETECTED`, session revoked, all unconsumed
tokens revoked, one `REFRESH_TOKEN_REUSE` event with `consumedAgeMs` present and
no token material. Sequential retry of a consumed token: same outcome. A lost
response simulation (first request commits, client retries) is expected to end the
session — the test asserts that documented outcome rather than a graceful replay.
Cross-session isolation: the user's other sessions stay `ACTIVE` when
`AUTH_REVOKE_ALL_SESSIONS_ON_REUSE=false`. No configuration value can enable a
grace window (a test asserts the setting does not exist).

**L1 — absolute-expiry index.** A migration test authoritatively asserts that
`sessions_absolute_expires_at_idx` exists with the expected table and column.
For plan evidence, seed a representative session distribution and cutoff
selectivity, run `ANALYZE sessions`, and record `EXPLAIN (FORMAT JSON)` for
`DELETE FROM sessions WHERE absolute_expires_at <= $1` together with relevant
statistics and cost settings. A row count such as 10 000 alone does not guarantee
a particular plan: accept an index scan, bitmap plan, or other semantically
equivalent plan that the planner chooses under the recorded conditions; fail
only on a missing index, stale/missing statistics, or a full scan that the
recorded selectivity and costs cannot justify.

**L2 — single expiry code.** A unit test enumerates every code in the identity
list and asserts `TOKEN_EXPIRED` is absent and `ACCESS_TOKEN_EXPIRED` is present;
an E2E call with an expired access token returns `401 ACCESS_TOKEN_EXPIRED`; an
expired invitation/reset/verification token returns `400 INVALID_TOKEN` or
`400 INVITATION_EXPIRED`, never `ACCESS_TOKEN_EXPIRED`.

**L3 — email canonicalization (F6, D5).** `normalizeEmail` table test using the §4.2
parity vectors (mixed case, padded whitespace, embedded space, two `@`, empty
local/domain, 255/321 chars, non-ASCII local part, raw Unicode domain, A-label
domain, a 63-octet domain label, a 64-octet domain label, and IDNA A-labels at
and over the 63-octet boundary); assert that application `asciiLower()` and the
SQL `translate()` expression produce identical canonical results for every
accepted input, and that application acceptance is identical to acceptance by
the canonical, ASCII, and shape CHECKs on each email column.
Integration: inserting `User@Example.com` directly via SQL is rejected by
`users_email_canonical` (the CHECK requires canonical form, it does not
auto-lowercase); the same for `vendors.email` and
`vendor_invitations.invitee_email`. Inserting `İ`, `ß`, a Kelvin sign, a
full-width character, or `user@exämple.com` is rejected by the corresponding
`*_email_ascii` constraint with `23514`, while `user@xn--exmple-cua.com` is
accepted. Registering the same mailbox in different case returns
`409 EMAIL_ALREADY_REGISTERED`; login with different case succeeds; invitation lookup
uses the canonical form. Assert `attcollation = 'C'` on all three email columns
and on the `users.email` unique index. Run the suite against the production
configuration and at least one alternate database locale; do not rely solely on
the current development locale.

**L4 — event retention and PII.** The recorder drops a non-allow-listed metadata
key (development: throws; production: drops + warns). A seeded set of events on
both sides of the retention cutoff leaves only the newer rows after a prune. A
`SecurityEvent` row never contains a raw token, token hash, email, or free text
(assert against the allow-list schema). `session_id` becomes `NULL` after the
session is pruned and the event row survives until its own cutoff.

**L5 — CLI idempotency and function boundary.** Run `grant-platform-role.mjs`
twice as `buildora_bootstrap`: first exit `0` with `granted`, second exit `0`
with `already granted`, exactly one `user_platform_roles` row. Missing/extra
argument → exit `2`, no write. Email input that cannot be mapped to the
canonical form (for example a non-ASCII or malformed address) → exit `2`; assert
no canonical value is produced, no function call or user lookup occurs, and no
database row changes. A canonicalized email with no eligible `ACTIVE`,
email-verified user, an unknown user, a non-`ACTIVE` user, or an unverified user
→ exit `3`. Non-`SUPER_ADMIN` role argument or missing seeded `SUPER_ADMIN` role
→ exit `4`.
Point it at an unreachable database, or revoke/omit the function `EXECUTE`, →
exit `5`. Case-different email resolves to the same user. Output contains only
the documented status/canonical email/role key on success, no token or secret,
and no raw SQL or connection detail on failure. Assert that the
`buildora_bootstrap` login role cannot directly execute `SELECT`, `INSERT`,
`UPDATE`, or `DELETE` against `public.users`, `public.platform_roles`, or
`public.user_platform_roles` (`42501`). The bootstrap role must have no direct
table privileges; the same ordered locking operations and grant insertion must
succeed only through `public.grant_bootstrap_super_admin(text)`. Assert the function is `SECURITY DEFINER`, owned by a `NOLOGIN` definer with no
final schema `CREATE` or role membership of any kind (including no surviving
PostgreSQL 16 automatic `CREATEROLE` membership), and has exactly
`search_path = pg_catalog, public, pg_temp`. Assert through the effective ACL
`aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner)))` that `PUBLIC`
cannot execute the function and that the only non-owner direct `EXECUTE` grantee
is `buildora_bootstrap`; exceptions never authorize a direct grant. Assert
`buildora_bootstrap` can execute it. Enumerate all
roles and membership/`SET`/`ADMIN OPTION` paths so `buildora_app`, `buildora_pruner`,
`buildora_migrator`, and other unrelated roles have no inherited, `SET ROLE`, or
`ADMIN OPTION` path to `EXECUTE`; reviewed provider/admin exceptions may apply
only to those effective membership/actor checks and require documented
provider-mapping evidence. Assert the definer has
only the §18.5 column grants, including `UPDATE (updated_at)` on `users` and
`platform_roles` and no table-wide `UPDATE`; assert the temporary provisioning
`CREATE` and explicit temporary membership grants were revoked and the automatic
`CREATEROLE` membership was revoked by the bootstrap superuser or
provider-equivalent principal. Assert from `pg_namespace.nspacl` via
`aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner)))` that `PUBLIC` has
no privilege of any type on schema `public` (and inspect the other pinned
search-path schemas for untrusted `CREATE`). Enumerate **all** roles with
`has_schema_privilege(role_oid, 'public', 'CREATE')` and require that the only
effective `CREATE` holders are the explicitly documented trusted DDL principals:
the schema owner / `buildora_migrator` where applicable, `<dba_admin>` or the
provider-managed administrative identity where it legitimately requires schema
DDL, and any other principal whose DDL responsibility is explicitly documented
and reviewed. `buildora_app`, `buildora_pruner`, `buildora_bootstrap`,
`buildora_bootstrap_definer`, `buildora_observer`, and unrelated roles must not
appear, while the four documented roles retain explicit `USAGE`. Inspect direct
and transitive membership/`SET`/`ADMIN OPTION` paths so no untrusted role can
become a trusted DDL principal; record provider-specific `SET` and `ADMIN`
limitations as external evidence.
Assert
the provisioning evidence shows one transaction with the schema `PUBLIC` revoke
inside it before `CREATE FUNCTION`, no committed `PUBLIC EXECUTE` window, no
committed state exposing the function while `PUBLIC` can `CREATE` in a schema
on its search path, and no required post-`COMMIT` schema ACL step. A failure
before `COMMIT` must leave no partially provisioned function, owner, ACL,
membership (including a partially revoked automatic `CREATEROLE` membership), or
schema privilege and must restore the prior schema ACL. Assert the invariant that a concurrent
deactivation/suspension and the bootstrap function do not produce `40P01` under
the §4.1 statement order.

**L6 — observer least privilege.** `SELECT rolsuper, rolcreaterole, rolcreatedb
FROM pg_roles WHERE rolname = 'buildora_observer'` returns `false, false, false`;
`pg_has_role(... 'pg_read_all_stats' ...)` is `true` and
`pg_has_role(... 'pg_monitor' ...)` is `false`; the observer can read
`pg_stat_activity` for the other sessions and call `pg_blocking_pids()`; the
observer cannot `SELECT` from `users` (`42501`); the concurrency suite fails fast
with a clear message if the role or the narrow grant is missing, rather than
silently skipping the ordering evidence or widening the grant. The runtime and
pruner roles are checked separately (F9 below).

#### S20 PostgreSQL security test matrix (bootstrap `SUPER_ADMIN`)

These entries are **specifications**, not executed results. They are grouped by
the property they prove and are classified as:

- **ISOLATED** — runnable on a disposable PostgreSQL 16+ database provisioned
  with the §18.5 roles, grants, function, and seed data.
- **PROVIDER** — requires the hosting provider's role/privilege model.
- **TARGET** — can only be conclusively approved on the actual target database.

They do not change any approved design decision in §4.1, §18.5, §18.6, or §19.
They reuse the concurrency evidence rules in this section (independent sessions,
`pg_blocking_pids`/`pg_stat_activity`, no `pg_locks` as sole proof).

##### S20-A — PostgreSQL role membership and effective privileges

**S20-A1 — Direct definer membership (both directions).** `buildora_bootstrap_definer`
must have no row in `pg_auth_members` as granted role or member.

```sql
SELECT m.roleid, m.member, m.grantor, m.admin_option,
       m.inherit_option, m.set_option
FROM pg_auth_members AS m
WHERE (SELECT oid FROM pg_roles WHERE rolname = 'buildora_bootstrap_definer')
   IN (m.roleid, m.member);
-- expected: 0 rows
```

**S20-A2 — Transitive INHERIT and SET paths (separate proofs).** Direction is
protected role → members (`roleid → member`). A mixed INHERIT/SET path is not
proof of either capability; the two capabilities are tested independently.

INHERIT traversal (every edge, including the anchor edge, must have
`inherit_option = true`):

```sql
WITH RECURSIVE inherit_paths AS (
  SELECT m.roleid AS target_role,
         m.member AS current_member,
         ARRAY[m.roleid, m.member] AS path
  FROM pg_auth_members AS m
  JOIN pg_roles AS t ON t.oid = m.roleid
  WHERE t.rolname IN ('buildora_bootstrap', 'buildora_bootstrap_definer')
    AND m.inherit_option
  UNION ALL
  SELECT p.target_role,
         m.member,
         p.path || m.member
  FROM inherit_paths AS p
  JOIN pg_auth_members AS m ON m.roleid = p.current_member
  WHERE m.inherit_option
    AND NOT m.member = ANY(p.path)
)
SELECT tr.rolname AS target,
       mr.rolname AS reachable_member,
       (mr.rolname = ANY (ARRAY[]::name[])) AS is_trusted
FROM inherit_paths AS p
JOIN pg_roles AS tr ON tr.oid = p.target_role
JOIN pg_roles AS mr ON mr.oid = p.current_member;
-- expected: every row must have is_trusted = true; any row with
-- is_trusted = false is an untrusted reachable member (asserted below)
```

SET traversal (every edge, including the anchor edge, must have `set_option = true`):

```sql
WITH RECURSIVE set_paths AS (
  SELECT m.roleid AS target_role,
         m.member AS current_member,
         ARRAY[m.roleid, m.member] AS path
  FROM pg_auth_members AS m
  JOIN pg_roles AS t ON t.oid = m.roleid
  WHERE t.rolname IN ('buildora_bootstrap', 'buildora_bootstrap_definer')
    AND m.set_option
  UNION ALL
  SELECT p.target_role,
         m.member,
         p.path || m.member
  FROM set_paths AS p
  JOIN pg_auth_members AS m ON m.roleid = p.current_member
  WHERE m.set_option
    AND NOT m.member = ANY(p.path)
)
SELECT tr.rolname AS target,
       mr.rolname AS reachable_member,
       (mr.rolname = ANY (ARRAY[]::name[])) AS is_trusted
FROM set_paths AS p
JOIN pg_roles AS tr ON tr.oid = p.target_role
JOIN pg_roles AS mr ON mr.oid = p.current_member;
-- expected: every row must have is_trusted = true; any row with
-- is_trusted = false is an untrusted reachable member (asserted below)
```

Trusted membership set for S20-A2 (explicit and exhaustive): none. No role in
§18.5 is documented as a permitted member of `buildora_bootstrap` or
`buildora_bootstrap_definer` (S20-A1 forbids any membership row), so the trusted
set is the empty set and `is_trusted` above is always false for any reachable
member. The trusted DDL principals from §18.5/§18.6 (`buildora_migrator`, and
the unresolved `<dba_admin>` / provider-managed administrative identity) are NOT
membership-trusted for these protected roles; they are governed by S20-A8 and are
not exceptions here. If a future reviewed change documents a permitted member,
it must be added to the trusted array above with explicit justification; until
then the array stays empty.

Untrusted roles (explicit base set plus all others): `buildora_app`,
`buildora_pruner`, `buildora_bootstrap`, `buildora_bootstrap_definer`,
`buildora_observer`, and every other role, including unrelated and
provider-managed roles. Superuser callers are recorded separately and do not
invalidate ordinary membership assertions.

Final assertion (INHERIT): untrusted reachable members must be 0 rows:

```sql
WITH RECURSIVE inherit_paths AS (
  SELECT m.roleid AS target_role,
         m.member AS current_member,
         ARRAY[m.roleid, m.member] AS path
  FROM pg_auth_members AS m
  JOIN pg_roles AS t ON t.oid = m.roleid
  WHERE t.rolname IN ('buildora_bootstrap', 'buildora_bootstrap_definer')
    AND m.inherit_option
  UNION ALL
  SELECT p.target_role,
         m.member,
         p.path || m.member
  FROM inherit_paths AS p
  JOIN pg_auth_members AS m ON m.roleid = p.current_member
  WHERE m.inherit_option
    AND NOT m.member = ANY(p.path)
)
SELECT tr.rolname AS target,
       mr.rolname AS reachable_member
FROM inherit_paths AS p
JOIN pg_roles AS tr ON tr.oid = p.target_role
JOIN pg_roles AS mr ON mr.oid = p.current_member
WHERE mr.rolname <> ALL (ARRAY[]::name[]);
-- expected: 0 rows
```

Final assertion (SET): untrusted reachable members must be 0 rows:

```sql
WITH RECURSIVE set_paths AS (
  SELECT m.roleid AS target_role,
         m.member AS current_member,
         ARRAY[m.roleid, m.member] AS path
  FROM pg_auth_members AS m
  JOIN pg_roles AS t ON t.oid = m.roleid
  WHERE t.rolname IN ('buildora_bootstrap', 'buildora_bootstrap_definer')
    AND m.set_option
  UNION ALL
  SELECT p.target_role,
         m.member,
         p.path || m.member
  FROM set_paths AS p
  JOIN pg_auth_members AS m ON m.roleid = p.current_member
  WHERE m.set_option
    AND NOT m.member = ANY(p.path)
)
SELECT tr.rolname AS target,
       mr.rolname AS reachable_member
FROM set_paths AS p
JOIN pg_roles AS tr ON tr.oid = p.target_role
JOIN pg_roles AS mr ON mr.oid = p.current_member
WHERE mr.rolname <> ALL (ARRAY[]::name[]);
-- expected: 0 rows
```

`pg_has_role(..., 'USAGE'/'SET'/'MEMBER WITH ADMIN OPTION')` is used only as a
supplementary check (S20-A4), never as the sole proof.

**S20-A3 — ADMIN OPTION isolated adversarial test.** This test proves that
ADMIN OPTION is a distinct escalation capability from INHERIT and SET, that an
ADMIN-only path is not ordinary access, and that an ADMIN holder can self-grant
usable membership under PostgreSQL 16+. Use isolated test roles `a`, `b`, `c`,
and protected role `t` (no production roles are involved):

```sql
-- Setup (isolated test database; run as a superuser/provisioning identity).
CREATE ROLE t NOLOGIN;
CREATE ROLE a LOGIN;
CREATE ROLE b LOGIN;
CREATE ROLE c LOGIN;

-- 1. A receives membership in T with ADMIN TRUE, INHERIT FALSE, SET FALSE.
GRANT t TO a WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;

-- 2. A grants the same membership/options to B (ADMIN passed along).
SET ROLE a;
GRANT t TO b WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;
RESET ROLE;

-- 3. B grants the same membership/options to C (ADMIN passed along).
SET ROLE b;
GRANT t TO c WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;
RESET ROLE;
```

Capability assertions (run as a reviewed non-superuser identity where possible;
superuser callers short-circuit and are recorded separately). ADMIN, INHERIT,
and SET remain distinct for every holder:

```sql
SELECT pg_has_role('a', 't', 'MEMBER WITH ADMIN OPTION') AS a_admin,  -- true
       pg_has_role('a', 't', 'USAGE')                      AS a_usage,   -- false
       pg_has_role('a', 't', 'SET')                        AS a_set;     -- false
SELECT pg_has_role('b', 't', 'MEMBER WITH ADMIN OPTION') AS b_admin,  -- true
       pg_has_role('b', 't', 'USAGE')                      AS b_usage,   -- false
       pg_has_role('b', 't', 'SET')                        AS b_set;     -- false
SELECT pg_has_role('c', 't', 'MEMBER WITH ADMIN OPTION') AS c_admin,  -- true
       pg_has_role('c', 't', 'USAGE')                      AS c_usage,   -- false
       pg_has_role('c', 't', 'SET')                        AS c_set;     -- false
```

Catalog inspection of the membership edges (ADMIN/INHERIT/SET kept distinct;
multiple grantor rows are possible):

```sql
SELECT (SELECT rolname FROM pg_roles WHERE oid = m.roleid) AS target_role,
       (SELECT rolname FROM pg_roles WHERE oid = m.member)  AS member_role,
       m.grantor, m.admin_option, m.inherit_option, m.set_option
FROM pg_auth_members AS m
WHERE m.roleid = (SELECT oid FROM pg_roles WHERE rolname = 't')
ORDER BY member_role, m.grantor;
-- expected: one row per (member, grantor); each with
-- admin_option=true, inherit_option=false, set_option=false
```

Self-grant / escalation step (explicit). An ADMIN holder can grant itself usable
(INHERIT/SET) membership on the granted role; this is the escalation that makes
ADMIN OPTION dangerous. Run as role `a` (PostgreSQL 16+ permits this for an
ADMIN holder):

```sql
SET ROLE a;
GRANT t TO a WITH INHERIT TRUE, SET TRUE;
RESET ROLE;
```

Verification after the self-grant (valid SQL + catalog inspection):

```sql
-- Effective capabilities after self-grant:
SELECT pg_has_role('a', 't', 'USAGE') AS a_usage_after,  -- true
       pg_has_role('a', 't', 'SET')   AS a_set_after;     -- true

-- Expected number of membership rows for (roleid = t, member = a) in this
-- isolated setup: 2 (one original ADMIN-only row granted by the superuser,
-- plus one self-granted usable row granted by role a).
SELECT count(*) AS a_membership_rows
FROM pg_auth_members
WHERE roleid = (SELECT oid FROM pg_roles WHERE rolname = 't')
  AND member = (SELECT oid FROM pg_roles WHERE rolname = 'a');
-- expected: 2

-- Explicitly identify the self-grant row (grantor = role a) and verify its
-- per-row capability values. Do not rely on bool_or alone, because bool_or
-- can combine values from multiple grantor rows.
SELECT m.grantor,
       g.rolname AS grantor_name,
       m.admin_option,
       m.inherit_option,
       m.set_option
FROM pg_auth_members AS m
JOIN pg_roles AS g ON g.oid = m.grantor
WHERE m.roleid = (SELECT oid FROM pg_roles WHERE rolname = 't')
  AND m.member = (SELECT oid FROM pg_roles WHERE rolname = 'a')
  AND m.grantor = (SELECT oid FROM pg_roles WHERE rolname = 'a');
-- expected: 1 row; grantor_name = 'a';
--            admin_option = false, inherit_option = true, set_option = true

-- For contrast, the original ADMIN-only row (grantor = superuser) retains:
-- admin_option = true, inherit_option = false, set_option = false.
```

The distinction: the original membership row (grantor = superuser) carries
ADMIN OPTION with INHERIT FALSE / SET FALSE, so it confers no ordinary usable
access by itself. The additional self-granted row (grantor = role a) carries
INHERIT TRUE / SET TRUE with ADMIN OPTION FALSE, so it confers ordinary usable
membership. Together they make `a` both an administrator and a usable member;
the self-grant is the escalation that makes ADMIN OPTION dangerous.

The same self-grant procedure applies to `b` and `c`: each ADMIN holder can
perform the identical escalation on its own membership in `t`. Therefore `a`,
`b`, and `c` are all escalation-capable and must not be treated as harmless.

Security-policy rejection. In the escalation closure over
`admin_option OR inherit_option OR set_option` edges, roles `a`, `b`, and `c`
are all rejected because each can self-grant usable membership and reach `t`.
They are rejected even though their initial edges have INHERIT FALSE and
SET FALSE, because ADMIN OPTION alone is an escalation capability. Only roles
explicitly listed in the trusted allowlist (S20-A8) may remain; `a`/`b`/`c`
are not in it.

In the protected-schema scenario (§18.6), the roles are named `A`/`B`/`C` with
`A` holding `INHERIT TRUE` on `T` (ordinary inherited access, not escalation),
`B` holding `ADMIN TRUE, INHERIT FALSE, SET FALSE` on `A`, and `C` holding
`ADMIN TRUE, INHERIT FALSE, SET FALSE` on `B`. There `A` is ordinary access;
`B` and `C` are escalation-capable and must be rejected. The isolated test
above keeps ADMIN/INHERIT/SET distinct and does not conflate ADMIN with ordinary
access; `A` is only harmless in that scenario because its edge is INHERIT TRUE
with no ADMIN OPTION.

Verification that the protected role cannot be reached through an unintended
usable membership path: run the separate INHERIT and SET traversals from
S20-A2 with anchors `t`; expected 0 rows for untrusted roles. ADMIN OPTION
itself does not grant ordinary object privileges; it only permits the holder to
grant itself INHERIT/SET-capable membership, after which ordinary access follows.

Cleanup (isolated test database; memberships are removed automatically when the
roles are dropped):

```sql
DROP ROLE c;
DROP ROLE b;
DROP ROLE a;
DROP ROLE t;
```

Note: PostgreSQL 16+ supports capability-level `REVOKE { ADMIN | INHERIT | SET }
OPTION FOR` for partial cleanup without dropping a role; if a provider does not
expose it, drop the role instead. Record any such provider limitation as
external evidence; a missing capability is not an assumed-safe condition.

**S20-A4 — `pg_has_role` capability matrix (supplementary only).** `pg_has_role`
does not distinguish direct from inherited membership and short-circuits for
superusers. Separate superuser results from ordinary role results; do not let
superuser short-circuit behavior invalidate ordinary-role assertions.

```sql
SELECT r.rolname,
       pg_has_role(r.oid, b.oid, 'USAGE')  AS bootstrap_usage,
       pg_has_role(r.oid, b.oid, 'SET')    AS bootstrap_set,
       pg_has_role(r.oid, b.oid, 'MEMBER WITH ADMIN OPTION') AS bootstrap_admin,
       pg_has_role(r.oid, d.oid, 'USAGE')  AS definer_usage,
       pg_has_role(r.oid, d.oid, 'SET')    AS definer_set,
       pg_has_role(r.oid, d.oid, 'MEMBER WITH ADMIN OPTION') AS definer_admin
FROM pg_roles AS r
CROSS JOIN (SELECT oid FROM pg_roles WHERE rolname = 'buildora_bootstrap') AS b
CROSS JOIN (SELECT oid FROM pg_roles WHERE rolname = 'buildora_bootstrap_definer') AS d
WHERE r.rolname NOT IN ('buildora_bootstrap', 'buildora_bootstrap_definer')
  AND (
       pg_has_role(r.oid, b.oid, 'USAGE')
    OR pg_has_role(r.oid, b.oid, 'SET')
    OR pg_has_role(r.oid, b.oid, 'MEMBER WITH ADMIN OPTION')
    OR pg_has_role(r.oid, d.oid, 'USAGE')
    OR pg_has_role(r.oid, d.oid, 'SET')
    OR pg_has_role(r.oid, d.oid, 'MEMBER WITH ADMIN OPTION')
  );
-- expected: 0 rows; run as a reviewed non-superuser identity
-- (superuser callers may see true due to short-circuit; record separately)
```

**S20-A5 — Role attributes.**

```sql
SELECT rolname, rolsuper, rolcreaterole, rolcreatedb,
       rolinherit, rolcanlogin, rolbypassrls
FROM pg_roles
WHERE rolname IN ('buildora_bootstrap', 'buildora_bootstrap_definer',
                  'buildora_app', 'buildora_pruner', 'buildora_migrator',
                  'buildora_observer');
-- expected: definer rolcanlogin=false; no protected role is superuser/createrole/createdb/bypassrls
```

**S20-A6 — CREATEROLE automatic membership.** Covered by S20-A1; additionally
inspect grantor. Expected 0 rows.

**S20-A7 — Effective function EXECUTE (all roles).**

```sql
SELECT r.rolname,
       has_function_privilege(r.oid,
         'public.grant_bootstrap_super_admin(text)'::regprocedure, 'EXECUTE') AS can_execute
FROM pg_roles AS r
ORDER BY r.rolname;
-- expected: true only for owner and buildora_bootstrap;
-- superusers may report true due to superuser bypass (record as exception, not a pass)
```

**S20-A8 — Effective schema CREATE (all roles).** Trusted DDL principals are the
concrete allowlist derivable from §18.5/§18.6:

- `buildora_migrator` — the documented schema owner, where applicable.
- `<dba_admin>` / provider-managed administrative identity — NOT a concrete role
  name in §18.5; it is a placeholder for the DBA/provider session that executes
  the provisioning block. No exact provider administrative principal is
  identified by the current architecture, so A8 cannot receive a final expected
  allowlist until target-provider mapping is completed. Until then, treat any
  additional trusted principal as unresolved (PROVIDER/TARGET), not as approved.
- No other role is trusted merely because it is named, granted USAGE, granted
  function EXECUTE, or used by a reviewed workflow. `buildora_app`,
  `buildora_pruner`, `buildora_bootstrap`, `buildora_bootstrap_definer`,
  `buildora_observer`, and unrelated roles must be false.

Superuser bypass is recorded separately and does not convert a false ordinary
result into a pass.

```sql
SELECT r.oid, r.rolname,
       has_schema_privilege(r.oid, 'public', 'CREATE') AS can_create_in_public
FROM pg_roles AS r
ORDER BY r.rolname;
-- expected: true only for buildora_migrator (where it is the schema owner);
--           all other documented roles false; any provider-managed principal
--           remains unresolved until target-provider mapping (record as
--           PROVIDER/TARGET, not as a pass)
-- (superuser bypass recorded separately)
```

**Class:** S20-A1–A6 ISOLATED; S20-A7–A8 ISOLATED + TARGET/PROVIDER.

##### S20-B — Direct table privilege denial

`buildora_bootstrap` must have no direct `SELECT/INSERT/UPDATE/DELETE` on
`public.users`, `public.platform_roles`, or `public.user_platform_roles`.
Each operation must be tested independently so one `42501` does not abort the
rest; use separate transactions (or savepoint rollback).

| ID | Table | Operation | SQL (as `buildora_bootstrap`) | Expected |
|---|---|---|---|---|
| S20-B1 | users | SELECT | `BEGIN; SELECT id FROM public.users LIMIT 1; ROLLBACK;` | `42501` |
| S20-B2 | users | INSERT | `BEGIN; INSERT INTO public.users (id, email) VALUES (gen_random_uuid(), 'x@x.com'); ROLLBACK;` | `42501` |
| S20-B3 | users | UPDATE | `BEGIN; UPDATE public.users SET updated_at = now(); ROLLBACK;` | `42501` |
| S20-B4 | users | DELETE | `BEGIN; DELETE FROM public.users; ROLLBACK;` | `42501` |
| S20-B5 | platform_roles | SELECT | `BEGIN; SELECT id FROM public.platform_roles LIMIT 1; ROLLBACK;` | `42501` |
| S20-B6 | platform_roles | INSERT | `BEGIN; INSERT INTO public.platform_roles (id, key) VALUES (gen_random_uuid(), 'X'); ROLLBACK;` | `42501` |
| S20-B7 | platform_roles | UPDATE | `BEGIN; UPDATE public.platform_roles SET updated_at = now(); ROLLBACK;` | `42501` |
| S20-B8 | platform_roles | DELETE | `BEGIN; DELETE FROM public.platform_roles; ROLLBACK;` | `42501` |
| S20-B9 | user_platform_roles | SELECT | `BEGIN; SELECT user_id FROM public.user_platform_roles LIMIT 1; ROLLBACK;` | `42501` |
| S20-B10 | user_platform_roles | INSERT | `BEGIN; INSERT INTO public.user_platform_roles (user_id, platform_role_id) VALUES (gen_random_uuid(), gen_random_uuid()); ROLLBACK;` | `42501` |
| S20-B11 | user_platform_roles | UPDATE | `BEGIN; UPDATE public.user_platform_roles SET user_id = user_id; ROLLBACK;` | `42501` |
| S20-B12 | user_platform_roles | DELETE | `BEGIN; DELETE FROM public.user_platform_roles; ROLLBACK;` | `42501` |

B2 omits the `status` column so the INSERT denial does not depend on
`public.user_status` USAGE; the privilege check is the property under test.

**S20-B13 — Effective privilege inspection** (distinct from execution denial).

```sql
SELECT has_table_privilege('buildora_bootstrap','public.users','SELECT') AS users_select,
       has_table_privilege('buildora_bootstrap','public.users','INSERT') AS users_insert,
       has_table_privilege('buildora_bootstrap','public.users','UPDATE') AS users_update,
       has_table_privilege('buildora_bootstrap','public.users','DELETE') AS users_delete,
       has_table_privilege('buildora_bootstrap','public.platform_roles','SELECT') AS roles_select,
       has_table_privilege('buildora_bootstrap','public.platform_roles','INSERT') AS roles_insert,
       has_table_privilege('buildora_bootstrap','public.platform_roles','UPDATE') AS roles_update,
       has_table_privilege('buildora_bootstrap','public.platform_roles','DELETE') AS roles_delete,
       has_table_privilege('buildora_bootstrap','public.user_platform_roles','SELECT') AS grants_select,
       has_table_privilege('buildora_bootstrap','public.user_platform_roles','INSERT') AS grants_insert,
       has_table_privilege('buildora_bootstrap','public.user_platform_roles','UPDATE') AS grants_update,
       has_table_privilege('buildora_bootstrap','public.user_platform_roles','DELETE') AS grants_delete;
-- expected: all false
```

**Class:** ISOLATED.

##### S20-C — Exact column-level grants (definer)

Approved set:
- `users`: SELECT (`id`, `email`, `status`, `email_verified_at`), UPDATE (`updated_at`)
- `platform_roles`: SELECT (`id`, `key`), UPDATE (`updated_at`)
- `user_platform_roles`: SELECT (`user_id`, `platform_role_id`), INSERT (`user_id`, `platform_role_id`)

**S20-C1 — Exact tuple equality (catalog/ACL based, not information_schema).**
`information_schema.role_column_grants` and `role_table_grants` visibility depends
on the current user's enabled roles; assertions about another role must use the
catalogs and ACL expansion.

```sql
WITH target AS (
  SELECT r.oid AS role_oid
  FROM pg_roles AS r
  WHERE r.rolname = 'buildora_bootstrap_definer'
),
table_acl AS (
  -- table-level ACL entries on the protected tables (relacl)
  SELECT n.nspname AS table_schema,
         c.relname AS table_name,
         a.grantor,
         a.grantee,
         a.privilege_type,
         a.is_grantable
  FROM pg_class AS c
  JOIN pg_namespace AS n ON n.oid = c.relnamespace
  CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) AS a
  WHERE n.nspname = 'public'
    AND c.relname IN ('users', 'platform_roles', 'user_platform_roles')
    AND a.grantee = (SELECT role_oid FROM target)
),
column_acl AS (
  -- column-level ACL entries (attacl)
  SELECT n.nspname AS table_schema,
         c.relname AS table_name,
         a.attname AS column_name,
         acl.grantor,
         acl.grantee,
         acl.privilege_type,
         acl.is_grantable
  FROM pg_class AS c
  JOIN pg_namespace AS n ON n.oid = c.relnamespace
  JOIN pg_attribute AS a ON a.attrelid = c.oid
  CROSS JOIN LATERAL aclexplode(COALESCE(a.attacl, acldefault('c', c.relowner))) AS acl
  WHERE n.nspname = 'public'
    AND c.relname IN ('users', 'platform_roles', 'user_platform_roles')
    AND a.attnum > 0
    AND NOT a.attisdropped
    AND acl.grantee = (SELECT role_oid FROM target)
),
actual AS (
  -- Complete ACL tuple for duplicate detection: includes grantor and grantee.
  -- grantee is filtered to exactly one target role (target CTE invariant), so
  -- it is constant across actual rows; grantor is retained because aclexplode
  -- emits one row per grantor/grantee/privilege combination.
  SELECT table_name, column_name, grantor, grantee, privilege_type, is_grantable
  FROM column_acl
),
actual_privileges AS (
  -- Projected intended privilege tuple for expected-versus-actual comparison.
  -- Grantor identity is not part of the expected security policy, so it is
  -- deliberately excluded here; duplicate detection (below) retains the full
  -- actual tuple including grantor and grantee.
  SELECT table_name, column_name, privilege_type, is_grantable
  FROM actual
),
expected(table_name, column_name, privilege_type) AS (
  VALUES
    ('users'::name,'id'::name,'SELECT'),
    ('users'::name,'email'::name,'SELECT'),
    ('users'::name,'status'::name,'SELECT'),
    ('users'::name,'email_verified_at'::name,'SELECT'),
    ('users'::name,'updated_at'::name,'UPDATE'),
    ('platform_roles'::name,'id'::name,'SELECT'),
    ('platform_roles'::name,'key'::name,'SELECT'),
    ('platform_roles'::name,'updated_at'::name,'UPDATE'),
    ('user_platform_roles'::name,'user_id'::name,'SELECT'),
    ('user_platform_roles'::name,'platform_role_id'::name,'SELECT'),
    ('user_platform_roles'::name,'user_id'::name,'INSERT'),
    ('user_platform_roles'::name,'platform_role_id'::name,'INSERT')
),
missing AS (
  SELECT e.* FROM expected e
  LEFT JOIN actual_privileges a
    ON a.table_name = e.table_name
   AND a.column_name = e.column_name
   AND a.privilege_type = e.privilege_type
  WHERE a.table_name IS NULL
),
unexpected AS (
  SELECT a.table_name, a.column_name, a.privilege_type, a.is_grantable
  FROM actual_privileges a
  LEFT JOIN expected e
    ON a.table_name = e.table_name
   AND a.column_name = e.column_name
   AND a.privilege_type = e.privilege_type
  WHERE e.table_name IS NULL
),
grant_options AS (
  SELECT * FROM actual_privileges WHERE is_grantable = 'YES'
),
duplicates AS (
  -- duplicate ACL tuples: only rows sharing the complete ACL tuple are flagged.
  -- grantor is part of the grouping key so legitimate grants from different
  -- grantors are not treated as duplicates. grantee is filtered to exactly one
  -- target role (target CTE invariant),
  -- but is explicitly retained in the grouping key so duplicate detection
  -- uses the complete ACL tuple.
  SELECT table_name, column_name, privilege_type, is_grantable, grantor, grantee
  FROM actual
  GROUP BY table_name, column_name, privilege_type, is_grantable, grantor, grantee
  HAVING count(*) > 1
),
unexpected_table_level AS (
  SELECT table_name, privilege_type
  FROM table_acl
)
SELECT 'missing' AS issue, table_name, column_name, privilege_type FROM missing
UNION ALL
SELECT 'unexpected', table_name, column_name, privilege_type FROM unexpected
UNION ALL
SELECT 'grant_option', table_name, column_name, privilege_type FROM grant_options
UNION ALL
SELECT 'duplicate_acl_tuple', table_name, column_name, privilege_type FROM duplicates
UNION ALL
SELECT 'table_level_grant', table_name, NULL::name, privilege_type FROM unexpected_table_level;
-- expected: 0 rows
-- Exact multiset equality is enforced by the combination of missing/unexpected
-- (set equality) plus duplicate_acl_tuple (multiplicity). Duplicate detection
-- groups by the complete ACL tuple: table_name, column_name, privilege_type,
-- is_grantable, grantor (and grantee, which is constant because actual is
-- filtered to the single target role via the target CTE). Table-level grants
-- are kept distinct via table_acl / unexpected_table_level. Owner privileges
-- are excluded by the grantee = target filter.
```

Owner privileges are not counted as explicit grants to the target role (filter by
`grantee = target role oid`). Table-level grants are inspected separately in C2.

**S20-C2 — No unexpected table-level grants (catalog/ACL based).**

```sql
SELECT c.relname AS table_name, a.privilege_type
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) AS a
WHERE n.nspname = 'public'
  AND c.relname IN ('users', 'platform_roles', 'user_platform_roles')
  AND a.grantee = (SELECT oid FROM pg_roles WHERE rolname = 'buildora_bootstrap_definer');
-- expected: 0 rows
```

**S20-C3 — No PUBLIC grants on protected tables (table-level and column-level).**

```sql
-- table-level PUBLIC ACL entries
SELECT c.relname AS table_name, a.privilege_type, 'table' AS acl_level
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) AS a
WHERE n.nspname = 'public'
  AND c.relname IN ('users', 'platform_roles', 'user_platform_roles')
  AND a.grantee = 0
UNION ALL
-- column-level PUBLIC ACL entries
SELECT c.relname AS table_name, acl.privilege_type, 'column' AS acl_level
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
JOIN pg_attribute AS a ON a.attrelid = c.oid
CROSS JOIN LATERAL aclexplode(COALESCE(a.attacl, acldefault('c', c.relowner))) AS acl
WHERE n.nspname = 'public'
  AND c.relname IN ('users', 'platform_roles', 'user_platform_roles')
  AND a.attnum > 0
  AND NOT a.attisdropped
  AND acl.grantee = 0;
-- expected: 0 rows
```

**S20-C4 — No grants through memberships.** The definer must have no members
(S20-A1); additionally, no member path may reach it (S20-A2/S20-A3). Effective
privilege inspection (C5) is separate from direct grants (C1/C2).

**S20-C5 — Effective privilege inspection.**

```sql
SELECT has_table_privilege('buildora_bootstrap_definer','public.users','INSERT') AS users_insert_table,
       has_table_privilege('buildora_bootstrap_definer','public.users','DELETE') AS users_delete_table,
       has_table_privilege('buildora_bootstrap_definer','public.platform_roles','INSERT') AS roles_insert_table,
       has_table_privilege('buildora_bootstrap_definer','public.platform_roles','DELETE') AS roles_delete_table,
       has_table_privilege('buildora_bootstrap_definer','public.user_platform_roles','UPDATE') AS grants_update_table,
       has_table_privilege('buildora_bootstrap_definer','public.user_platform_roles','DELETE') AS grants_delete_table;
-- expected: all false
```

**S20-C6 — Other unexpected definer privileges.**

```sql
SELECT has_schema_privilege('buildora_bootstrap_definer','public','CREATE') AS can_create,
       has_schema_privilege('buildora_bootstrap_definer','public','USAGE') AS can_use;
-- expected: false, true
SELECT rolcanlogin FROM pg_roles WHERE rolname = 'buildora_bootstrap_definer';
-- expected: false
```

**Class:** ISOLATED + TARGET.

##### S20-D — Function ACL and definer security

**S20-D1 — Signature, owner, SECURITY DEFINER, search_path.**

```sql
SELECT p.prokind,
       pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef,
       p.proconfig
FROM pg_proc AS p
WHERE p.oid = 'public.grant_bootstrap_super_admin(text)'::regprocedure;
-- expected: prokind='f', owner='buildora_bootstrap_definer',
--           prosecdef=true, proconfig=ARRAY['search_path=pg_catalog, public, pg_temp']
```

**S20-D2 — PUBLIC EXECUTE revoked.**

```sql
SELECT EXISTS (
  SELECT 1
  FROM pg_proc AS p
  CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS a
  WHERE p.oid = 'public.grant_bootstrap_super_admin(text)'::regprocedure
    AND a.privilege_type = 'EXECUTE'
    AND a.grantee = 0
) AS public_execute;
-- expected: false
```

**S20-D3 — Direct non-owner EXECUTE grantees (DISTINCT to avoid duplicate
grantee names from multiple grantors).**

```sql
SELECT COALESCE(array_agg(DISTINCT pg_get_userbyid(a.grantee)
                          ORDER BY pg_get_userbyid(a.grantee)), ARRAY[]::text[]) AS grantees
FROM pg_proc AS p
CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS a
WHERE p.oid = 'public.grant_bootstrap_super_admin(text)'::regprocedure
  AND a.privilege_type = 'EXECUTE'
  AND a.grantee <> 0
  AND a.grantee <> p.proowner;
-- expected: {buildora_bootstrap}
```

**S20-D4 — Grant option (non-owner grantees).**

```sql
SELECT EXISTS (
  SELECT 1
  FROM pg_proc AS p
  CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS a
  WHERE p.oid = 'public.grant_bootstrap_super_admin(text)'::regprocedure
    AND a.privilege_type = 'EXECUTE'
    AND a.grantee <> 0
    AND a.grantee <> p.proowner
    AND a.is_grantable
) AS non_owner_execute_grant_option;
-- expected: false
```

**S20-D5 — Bootstrap can execute.**

```sql
SELECT has_function_privilege('buildora_bootstrap',
       'public.grant_bootstrap_super_admin(text)'::regprocedure, 'EXECUTE');
-- expected: true
```

**Class:** ISOLATED + TARGET.

##### S20-E — Enum type `USAGE` (`public.user_status`)

Unresolved until live ACL inspection. Distinguish direct USAGE ACL, PUBLIC USAGE,
membership-derived USAGE, effective USAGE, and default ACL implications. A
default ACL does not retroactively change an existing enum's ACL.

**S20-E1 — Effective USAGE and direct ACL.**

```sql
SELECT has_type_privilege('buildora_bootstrap_definer','public.user_status','USAGE') AS definer_usage,
       has_type_privilege('buildora_bootstrap','public.user_status','USAGE') AS bootstrap_usage;

SELECT t.typname, a.grantee, a.privilege_type, a.is_grantable
FROM pg_type AS t
JOIN pg_namespace AS n ON n.oid = t.typnamespace
CROSS JOIN LATERAL aclexplode(COALESCE(t.typacl, acldefault('T', t.typowner))) AS a
WHERE n.nspname = 'public'
  AND t.typname = 'user_status';

SELECT EXISTS (
  SELECT 1
  FROM pg_type AS t
  JOIN pg_namespace AS n ON n.oid = t.typnamespace
  CROSS JOIN LATERAL aclexplode(COALESCE(t.typacl, acldefault('T', t.typowner))) AS a
  WHERE n.nspname = 'public'
    AND t.typname = 'user_status'
    AND a.grantee = 0
) AS public_type_usage;
-- expected: no PUBLIC row; only required roles (if any) appear
```

**S20-E2 — Default ACL implications.**

```sql
SELECT d.defaclrole, d.defaclnamespace, d.defaclobjtype, d.defaclacl
FROM pg_default_acl AS d
JOIN pg_namespace AS n ON n.oid = d.defaclnamespace
WHERE n.nspname = 'public'
  AND d.defaclobjtype = 'T';
-- inspect for default USAGE grants to PUBLIC or unrelated roles
```

**S20-E3 — Missing vs alternate path.** If `has_type_privilege` is false but a
membership path exists to a role with USAGE, report an unexpected alternate
path, not a safe state. If false with no path, the privilege is genuinely
missing and definer execution will fail at runtime with `42501` when the enum
is used. Check both direct ACL (S20-E1) and transitive membership
(S20-A2/S20-A3).

**Class:** ISOLATED for structure; **TARGET** required to approve final ACL state.
**Unresolved until live check.**

##### S20-F — Email canonicalization parity

**S20-F1 — Differential test strategy.** Compare application `normalizeEmail()`
output against SQL `translate(email, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
'abcdefghijklmnopqrstuvwxyz')` plus the CHECK constraints for every input class.

**S20-F2 — Input classes and expected results.**

| Input | Application | Database |
|---|---|---|
| `User@Example.com` | canonicalizes to `user@example.com` | direct insert of `User@Example.com` fails `users_email_canonical` (`23514`) |
| `user@example.com` | unchanged | accepted |
| ASCII uppercase `I` | maps to `i` | accepted only if lowercase |
| Non-ASCII (`İ`, `ß`, full-width, `user@exämple.com`) | `400 VALIDATION_ERROR` | `*_email_ascii` fails (`23514`) |
| Valid A-label (`user@xn--exmple-cua.com`) | accepted | accepted |
| 63-octet domain label | accepted | accepted |
| 64-octet domain label | rejected | `*_email_shape` fails (`23514`) |
| Overlong A-label (64 octets) | rejected | shape CHECK fails |
| Raw Unicode domain | rejected | ASCII CHECK fails |

**S20-F3 — Collision cases.** Register `User@Example.com`, then attempt
`user@example.com`: second must fail unique constraint (`23505`) or resolve to
the same identity. Login with `USER@EXAMPLE.COM` must resolve to the stored
canonical user. Do not assume an exact SQLSTATE beyond the constraint path
guaranteed by §4.2.

**S20-F4 — Differential SQL.**

```sql
SELECT translate('User@Example.com', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
                'abcdefghijklmnopqrstuvwxyz');
-- expected: user@example.com

INSERT INTO public.users (id, email, status)
VALUES (gen_random_uuid(), 'User@Example.com', 'ACTIVE');
-- expected SQLSTATE 23514
```

**S20-F5 — Missing specification.** The exact Unicode whitespace set used by the
application trim is not enumerated in §4.2. Differential tests should use the
application's actual trim implementation and note this as implementation-defined.

**Class:** ISOLATED (requires schema with CHECK constraints).

##### S20-G — Lock-order proof (bootstrap function)

**S20-G1 — Deterministic multi-session blocking test (no production
instrumentation, no unspecified barrier).** Prove the function acquires
`users FOR SHARE` first, then `platform_roles FOR UPDATE`, then reaches
`user_platform_roles`. Setup: isolated DB with an eligible `ACTIVE`,
email-verified user and seeded `SUPER_ADMIN` role. Observer connection as
`buildora_observer`.

1. Session C: `BEGIN; SELECT id FROM public.platform_roles WHERE key = 'SUPER_ADMIN' FOR UPDATE;` (hold).
2. Session A: `BEGIN; SELECT id FROM public.users WHERE id = $userId FOR UPDATE;` (hold).
3. Session B (as `buildora_bootstrap`): `BEGIN; SELECT * FROM public.grant_bootstrap_super_admin($canonicalEmail);` (blocks on A).
4. Observer: `SELECT pg_blocking_pids($bPid);` must contain A's PID; this is
   the primary evidence that B waits on A. `pg_stat_activity` may show B with
   `wait_event_type = 'Lock'`; it is not required to expose the function's inner
   SQL as the active query (the function is a single SQL statement from the
   caller's view).
5. `ROLLBACK` Session A.
6. B acquires `users FOR SHARE` and proceeds to the role lock, where it blocks
   on C.
7. Observer: `pg_blocking_pids($bPid)` contains C's PID; this is the primary
   evidence that B now waits on C. Do not require `pg_stat_activity.query` to
   name the platform_roles statement.
8. `ROLLBACK` Session C.
9. B completes the insert and commits.

Corroborate the blocking relationships with the function's SQL source order
(users SELECT ... FOR SHARE before platform_roles SELECT ... FOR UPDATE). `pg_locks` alone is not proof of row-lock ownership or acquisition order. Observer
visibility/permissions (e.g. `pg_read_all_stats`) are a separately verified
prerequisite (S20 provider checks). This procedure proves the intended sequence
under PostgreSQL 16+ and READ COMMITTED without modifying the production
function or adding production code paths.

**Class:** ISOLATED (multi-session).

##### S20-H — Concurrency scenarios

**S20-H1 — Two simultaneous grants to the same eligible user.**
- Sessions A/B both call `grant_bootstrap_super_admin($email)` concurrently.
- Expected: exactly one returns `granted`, the other `already granted`; final state
  has exactly one `user_platform_roles` row; no `40P01` (or retryable
  `409`/`503` per §4.1 rules).
- Cleanup: delete the grant row in the isolated DB.

**S20-H2 — Different eligible users competing for the first grant.**
- Sessions A/B use two distinct eligible users.
- Expected: both can succeed; two distinct grant rows; no deadlock.
- Cleanup: remove both grants.

**S20-H3 — Concurrent user status change during eligibility evaluation.**
Two independent orderings:
1. Bootstrap obtains the user lock first (`FOR SHARE`): bootstrap commits first;
   the status write commits afterward and the grant remains.
2. Status/verification update obtains its conflicting lock first (`FOR UPDATE` or
   `FOR NO KEY UPDATE`): bootstrap waits, then evaluates the committed state and
   returns `user_not_found`; no grant row is created.
Expected: no `40P01`, no partial state. The `FOR SHARE` user lock conflicts with
the status writer's `FOR NO KEY UPDATE`/`FOR UPDATE`, so the two serialize on
the user row.

**S20-H4 — Concurrent `email_verified_at` change.**
Same two orderings as S20-H3 with `email_verified_at = NULL`:
1. Bootstrap obtains the user lock first: granted.
2. Verification removal commits first: bootstrap returns `user_not_found`; no
   partial state.

**S20-H5 — Failure and rollback after locks acquired.**
Deterministic rollback test without production instrumentation: call the function
within an outer test transaction and roll back the outer transaction after a
successful function result. Verify that the grant row is absent afterward and
locks are released. Valid because the function participates in the caller's
transaction and issues no independent commit.

**S20-H6 — Idempotency repeat.** Run the CLI twice; first `granted` (exit 0),
second `already granted` (exit 0); exactly one row.

**S20-H7 — Ineligible targets.** Suspended, unverified, or nonexistent user
returns `user_not_found` (exit 3); no grant.

**S20-H8 — Missing seeded `SUPER_ADMIN` role.** If the seeded `SUPER_ADMIN`
row is absent, the function returns `platform_role_not_found` (exit 4). A
non-`SUPER_ADMIN` key is a CLI argument-validation case (exit 4) and is not a
function result; it is not tested here.

**Class:** S20-H1–H5 ISOLATED (multi-session); S20-H6–H8 ISOLATED (single-session).

##### S20 provider-specific and target-only checks

- Map provider-managed roles to documented responsibilities; record mapping.
- Verify atomic revocation of the PostgreSQL 16 automatic `CREATEROLE`
  membership.
- Verify `pg_read_all_stats` availability for the observer.
- Verify a reviewed non-superuser provisioning identity can run ACL assertions.
- Verify `public.user_status` USAGE ACL in the target (S20-E1–S20-E3).
- Verify the concrete trusted DDL principal allowlist (S20-A8, S20-D/S20-C
  effective checks) on the target.

##### S20 prioritized execution order

1. Static ACL/function checks (S20-D1–D5, S20-A1, S20-A5, S20-C1–C6).
2. Direct denial (S20-B1–B13).
3. Enum USAGE (S20-E1–E3) on isolated, then target.
4. Email parity (S20-F1–S20-F5) on isolated with an alternate locale.
5. Lock-order proof (S20-G1) on isolated.
6. Concurrency (S20-H1–S20-H5) on isolated.
7. Idempotency/ineligible (S20-H6–H8).
8. Provider-specific checks.
9. Target-database final approval checks.
10. Record unresolved items before implementation authorization.

##### S20 unresolved items

1. `USAGE` on `public.user_status` for the definer — unresolved until live ACL
   check (S20-E1–S20-E3).
2. Provider role mapping and atomic `CREATEROLE` automatic membership revocation
   — unverified externally.
3. Exact Unicode whitespace set for application trim — not enumerated;
   implementation-defined.
4. Availability of a reviewed non-superuser provisioning identity in target.
5. Trusted DDL principal allowlist population for the target provider
   (superuser bypass handling).

These are specifications, not executed tests, and do not authorize
implementation.

#### Revision 10.2 regression tests (F1–F11)

These are acceptance criteria, not executed results.

- **F1 — CSRF recovery without a circular dependency.** From a cookie jar: login
  returns `csrfToken` and no refresh token; simulate a reload (drop all
  client-held state except the cookie) and call `GET /auth/csrf` → `{ csrfToken }`
  with no state change. Refresh with the cookie alone and no header → `403
  CSRF_VALIDATION_FAILED` (the endpoint is intentionally not CSRF-exempt, and the
  presented token is not consumed); refresh with the token recovered from
  `/auth/csrf` → `200` with a new `{ accessToken, csrfToken }` and a rotated
  cookie. Use that returned access token on `POST /auth/logout` → `200`; there is
  no cookie-only logout path. A token from before the rotation → `403`. With no
  cookie, or with a cookie whose token is already consumed, `GET /auth/csrf` →
  `401 INVALID_REFRESH_TOKEN` and re-login is required. The response body never
  contains the refresh token.
- **F2 — last platform administrator.** Three integration cases: suspend the only
  holder → `409 LAST_PLATFORM_ADMIN`; self-deactivate the only holder → same;
  suspend one of two holders → `200`, then the remaining holder can still
  administer. Concurrency: two administrators suspend each other simultaneously
  under two sessions; exactly one succeeds and the other returns `409`; no
  `40P01`; the final count is one. Statement order is `users → vendors →
  platform_roles`, with the mutex rows locked unconditionally even for a
  non-administrator target (D3), and is verified by the §20 protocol and the M7
  race case above.
- **F3 — external table is never dropped.** (a) The CI guard rejects a synthetic
  migration containing `DROP TABLE rate_limit_counters`, `DROP COLUMN`, and
  `TRUNCATE`, and accepts a clean migration; (b) `prisma migrate dev --create-only`
  on the pinned version emits no statement for `rate_limit_counters`; (c) the
  managed-schema `migrate diff` is empty after deploy; (d) the table and its index
  still exist after the migration. The test does not claim the preview flag works
  until the implementation spike runs.
- **F4 — vendor suspension is deferred and distinct.** There is no
  `/platform/vendors/:id/suspend` route (a request returns `404`, not `200`); a
  `users` suspension leaves `vendors.status` unchanged; a vendor row set to
  `SUSPENDED` by the runbook rejects every tenant write with `403
  VENDOR_NOT_ACTIVE` and still allows the documented reads. The distinction is
  asserted, not just documented.
- **F5 — `inet` consistency.** Both `sessions.ip_address` and
  `security_events.ip_address` have `udt_name = 'inet'`; inserting `10.0.0.0/8`
  is rejected by the host-only CHECK; inserting `2001:db8::1` is accepted and
  round-trips canonically; an invalid string is rejected by PostgreSQL. The
  application path passes `null` for an unparseable client address rather than
  failing login.
- **F6 — deterministic canonicalization parity.** The §4.2 vectors assert
  application `asciiLower()` and SQL `translate()` are identical for every
  accepted input, run under the production configuration and at least one
  alternate locale. A direct SQL insert of `USER@EXAMPLE.COM` → `23514` from
  `*_email_canonical` (not silently lowercased by a trigger or locale); a
  non-ASCII insert → `23514` from `*_email_ascii`; email-column and unique-index
  collation assertions; and a normal register/login round trip for an A-label
  domain.
- **F7 — timestamp consistency.** `INACTIVE → SUSPENDED → ACTIVE` ends with
  `deactivated_at IS NULL` and `suspended_at IS NULL`; a direct SQL attempt to set
  `status = 'ACTIVE'` while leaving `deactivated_at` non-null is rejected by
  `users_status_timestamps`; `INACTIVE` and `SUSPENDED` rows satisfy their
  respective branches. Suspending an `INACTIVE` user retains its
  `deactivated_at` until reactivation clears both.
- **F8 — retention plans.** The migration assertion in §18.1 authoritatively
  confirms that `security_events_created_at_idx`,
  `vendor_invitations_prune_revoked_idx`, and
  `sessions_absolute_expires_at_idx` exist. For plan evidence, seed
  representative distributions and cutoff selectivity (not merely 10 000+
  rows), run `ANALYZE` on those tables, and record `EXPLAIN (FORMAT JSON)` with
  the statistics and cost settings used. Accept any semantically equivalent plan
  the planner selects for the `security_events` age predicate, the invitation
  revoked branch, and the session age predicate, including bitmap or sequential
  plans justified by selectivity and costs; do not require one fixed node shape.
  No index is added for `sessions.revoked_at`.
- **F9 — role separation.** `pg_has_role('buildora_app', 'buildora_migrator',
  'MEMBER')` is false; `buildora_app` is not the owner of `users` or any domain
  table and cannot `CREATE` in `public`; `buildora_app` cannot `UPDATE` or
  `DELETE` from `security_events`; `buildora_pruner` can delete from the retention targets but
  cannot select `users`; the runtime role still has `SELECT` only (no DML) on
  `user_platform_roles`; `buildora_bootstrap` has no direct table grant at all and
  only `EXECUTE` on the bootstrap function; `buildora_bootstrap_definer` is
  `NOLOGIN` with no `DELETE`/DDL, no final schema `CREATE`, no role membership of
  any kind (including no surviving PostgreSQL 16 automatic `CREATEROLE`
  membership), and only the exact column grants named in §18.5; the temporary
  ownership-transfer privileges, the explicit temporary membership, and the
  automatic `CREATEROLE` membership are revoked. The function has `prosecdef = true`, final owner
  `buildora_bootstrap_definer`, and exactly
  `search_path = pg_catalog, public, pg_temp`; through the effective ACL
  `aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner)))`, where NULL
  `proacl` uses the owner default ACL, `PUBLIC` has no `EXECUTE`, the only
  non-owner direct `EXECUTE` grantee is `buildora_bootstrap`, and that role can
  execute it; exceptions never authorize a direct grant. Enumerate every role in
  `pg_roles` for `has_function_privilege(..., 'EXECUTE')` and for
  inherited-`USAGE`, `SET ROLE`, `ADMIN OPTION`, and mixed SET-then-INHERIT
  paths to `buildora_bootstrap` or `buildora_bootstrap_definer`; the only direct
  grantees are the owner and `buildora_bootstrap`, and documented
  provider/admin exceptions may apply only to the effective membership/actor
  checks, never to the direct ACL grantee check. Assert from `pg_namespace.nspacl`
  via `aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner)))` that `PUBLIC`
  has no privilege of any type on schema `public`. Enumerate every database role
  with `has_schema_privilege(role_oid, 'public', 'CREATE')`; the expected set is
  limited to the documented trusted DDL principals (schema owner /
  `buildora_migrator` where applicable, `<dba_admin>` or the provider-managed
  administrative identity where it legitimately requires schema DDL, and any
  explicitly documented and reviewed DDL principal). `buildora_app`,
  `buildora_pruner`, `buildora_bootstrap`, `buildora_bootstrap_definer`,
  `buildora_observer`, and unrelated roles must not have effective `CREATE`;
  the four documented roles retain explicit `USAGE`. Inspect membership and
  `SET ROLE` paths, including provider-supported `SET` capability, mixed
  SET-then-INHERIT paths, and `ADMIN OPTION` escalation paths, so no untrusted
  principal can reach a trusted DDL principal; record provider limitations as
  external evidence. Provisioning evidence must show no committed `PUBLIC EXECUTE` window, no
  committed function visibility while `PUBLIC` can `CREATE` in a search-path
  schema, no required post-`COMMIT` schema ACL hardening step, no surviving
  automatic `CREATEROLE` membership, and complete
  rollback including the schema ACL on failure. The
  observer remains as specified in L6. If the provider cannot express the
  separation or atomic ACL transition, the test records the documented exception
  rather than silently passing.
- **F10 — contract consistency.** A contract test (or schema snapshot) asserts
  the login/refresh bodies match §14 for both transports, `/auth/csrf` exists and
  returns only `{ csrfToken }`, `DELETE /users/me` and the platform routes can
  return `LAST_PLATFORM_ADMIN`, and no browser response contains
  `refreshToken`. Error envelopes are uniform.
- **F11 — MFA is absent, not implied.** A route inventory asserts there is no
  MFA enrolment, challenge, or step-up endpoint and no `MFA_REQUIRED` code in
  Stage 3; a documentation check asserts §12.11 and §24 state the deferral. If a
  later stage adds MFA, this test is replaced, not silently deleted.

### E2E (`supertest`, mocked Prisma like `test/health.e2e-spec.ts`)

- Register → verify → login → me → refresh → logout.
- Refresh returns distinct codes for reuse, revoked session, and expired session.
- Invite → accept → vendor access; replaying a consumed invitation → `409`.
- Forgot-password: existing and unknown emails return identical `202`
  bodies; the provider is called only for the eligible account; both branches
  respect the configured response floor (loose lower bound; exact timing is
  covered by the fake-timer unit test).
- First-invitation concurrency through the API: two simultaneous invitations for
  the same vendor/email leave one membership and one live invitation.
- Accept × resend and accept × cancel return the documented `409`/`404` codes.
- Vendor status gate: `SUSPENDED` returns `403 VENDOR_NOT_ACTIVE` and `INACTIVE`
  returns `404 VENDOR_NOT_FOUND` for invitation create, resend, cancel, and
  accept; a `PENDING` vendor can still invite and accept.
- Email provider failure: register/resend/invitation still return their normal
  success status and the business rows are committed.
- Envelope shape and stable error codes for 401/403/404/409/429.
- Cookie transport (M3, F1): login sets the refresh cookie with the exact
  attributes for the selected deployment mode (`SameSite=Strict` by default,
  `SameSite=None; Secure` only for an explicitly chosen split-origin mode),
  returns `csrfToken`, and contains no refresh token in the body;
  refresh with cookie + CSRF succeeds and returns a new `csrfToken`;
  missing/mismatched/stale CSRF or a foreign `Origin` → `403
  CSRF_VALIDATION_FAILED` with no rotation; `GET /auth/csrf` recovers the token
  after a simulated reload and returns `401 INVALID_REFRESH_TOKEN` when the
  cookie is missing or consumed.
- Logout idempotency (M1): two calls with one access token → `200`, `200`;
  `logout-all` repeated → `200`, `401`.
- Password policy (M6): 11/129 code points → `400 PASSWORD_POLICY_VIOLATION` on
  register, password change, and reset.
- Resend eligibility (H5): `ACTIVE` → `409 ALREADY_MEMBER`; `SUSPENDED`/`REMOVED`
  → `409 MEMBERSHIP_STATE_INVALID`; expired `INVITED` link → `200` with a new
  link.
- Reactivation (H3): `SUSPENDED → ACTIVE` succeeds; `INVITED`/`REMOVED` →
  `409 MEMBERSHIP_STATE_INVALID`.
- Administrative suspension (M7, F2): suspend → login `403`, refresh
  `SESSION_REVOKED`; reactivate → login succeeds with a new session and no stale
  `deactivatedAt`; last-owner suspension → `409 LAST_VENDOR_OWNER`; last
  platform administrator → `409 LAST_PLATFORM_ADMIN` on suspend and on
  `DELETE /users/me`.
- Vendor scope (F4): no vendor suspend/reactivate route exists; user suspension
  does not change `vendors.status`; a seeded `SUSPENDED` vendor rejects writes
  with `403 VENDOR_NOT_ACTIVE`.
- MFA scope (F11): no MFA enrolment/challenge/step-up route exists; the response
  contract contains no MFA code.
- Vendor write gate (M5): a suspended vendor rejects profile, contractor, and role
  writes with `403 VENDOR_NOT_ACTIVE`; reads still succeed.
- System-role immutability (M4): rename/delete/grant-change on `ADMIN` →
  `409 SYSTEM_ROLE_IMMUTABLE`.
- Error codes (L2): no response in the whole suite returns `TOKEN_EXPIRED`; an
  expired access token returns `ACCESS_TOKEN_EXPIRED`.

The §20 two-phase blocking test (Phase 1 A/B, Phase 2 B/C, observer connection,
`pg_blocking_pids` evidence) is retained unchanged and must keep passing: none of
the revision 10 changes alters the `users → vendors` order it proves, and the new
access-granting role/grant writes (§11.4) are added to its scenario list rather
than replacing it.
- No response (including errors) contains `passwordHash`, `tokenHash`, or a raw
  token outside the intended success payloads.
- Rate limits return `429` with `Retry-After` on login/forgot-password/accept.
- `DELETE /users/me` then login reactivates; old tokens rejected.

Coverage target: 100% of auth/session/RBAC branches; concurrency, composite FKs,
and token-chain history covered by real-DB integration tests.

### Revision 10.4 acceptance criteria for RV-01–RV-26

The following are **specifications for a future independent review**, not
executed tests and not evidence that any defect was observed. Each row states the
observable acceptance criterion that the implementation must satisfy when the
suite is eventually run.

| ID | Acceptance criterion (specification only) |
| --- | --- |
| RV-01 | Reset/verification issuance and consumption lock the owning `users` row `FOR UPDATE`, re-read `users.status`, revoke a live token on login reactivation, and require `rowCount = 1` on the token claim; a concurrent reissue leaves exactly one live token per type. |
| RV-02 | Administrative reactivation locks actor + target `FOR UPDATE` in ascending id order, revalidates actor `ACTIVE` + `platform.user.manage`, rechecks target `SUSPENDED`, and requires `rowCount = 1`; two concurrent reactivations yield one success and one `409 USER_STATE_INVALID` without `40P01`. |
| RV-03 | Status transition tests prove `INACTIVE → ACTIVE` occurs only on credential login, administrative restoration uses `INACTIVE → SUSPENDED → ACTIVE`, and no administrative write produces a direct `INACTIVE → ACTIVE` row. |
| RV-04 | `INVITED → REMOVED` appears in §6.6 and §10 and is observable on invitation cancellation; the membership row becomes `REMOVED` with `removedAt` set and role assignments deleted. |
| RV-05 | Every membership lifecycle write uses an exact allowed source-state-set predicate and `rowCount = 1`; a stale source state returns `409 MEMBERSHIP_STATE_INVALID` and leaves the row untouched, except the documented idempotent cancellation case where an already-`REMOVED` membership returns `200 { cancelled: true }` without a membership write. |
| RV-06 | Role assignment requires a locked `ACTIVE` target membership, uses a conditional claim with `rowCount = 1`, and writes no grant when the target is `INVITED`, `SUSPENDED`, or `REMOVED`. |
| RV-07 | A `SUSPENDED` vendor is readable through tenant read routes; an `INACTIVE` vendor returns `404 VENDOR_NOT_FOUND`; `POST /vendors` remains the sole creation exception. |
| RV-08 | The authoritative §12.10 table includes IP, actor, target, and resource dimensions for every endpoint in its application-limit table and in the §12.10 fail-closed set, and §6.18/§18.4.4 use `window_expires_at <= $1` for logical expiry and physical pruning. |
| RV-09 | Inducing a rate-limit store failure on every listed credential/invitation endpoint yields `503 SERVICE_UNAVAILABLE` with no request processed; non-credential reads remain fail-open with a warning metric. |
| RV-10 | The §12.5.2 and §16 redaction matrices cover the listed endpoints, headers, aliases, and response aliases; a future log-capture audit must show no raw credential representation. |
| RV-11 | `ConsoleEmailProvider` logs recipient/subject/template metadata only and never an action link, verification/reset URL, raw token, or token hash. |
| RV-12 | Invitation acceptance follows the operation-specific §9/§14 map: unknown/non-current/revoked/replaced/pruned/foreign → `404 INVITATION_INVALID`; expired current → `400 INVITATION_EXPIRED`; consumed → `409 INVITATION_ALREADY_ACCEPTED`; `ACTIVE`/`SUSPENDED` membership → `409 ALREADY_MEMBER`; `REMOVED` membership → `404 INVITATION_INVALID`; invalid roles → `409 ROLE_NOT_ASSIGNABLE` or `409 OWNER_ROLE_RESERVED`; user/vendor states use their §9 codes. |
| RV-13 | The prune script's `DELETE ... WHERE id IN (SELECT ... ORDER BY id LIMIT $batch FOR UPDATE SKIP LOCKED) AND <eligibility>` statements parse and prune only eligible rows; this document standardizes on `LIMIT` before `FOR UPDATE SKIP LOCKED` although PostgreSQL 16 also parses the reverse order. |
| RV-14 | Break-glass authorizes only the reviewed function-mediated DML `INSERT INTO user_platform_roles ... ON CONFLICT DO NOTHING` under `buildora_bootstrap`; no direct DBA insert and no `CREATE`, `ALTER`, `DROP`, `TRUNCATE`, `GRANT`, or ownership change is permitted under that procedure. |
| RV-15 | `prisma/seed.ts` uses composite-ID `upsert` for `platform_role_permissions` and `key`-based `upsert` for keyed catalogs; a second seed run creates no duplicate rows. |
| RV-16 | The external-table fallback preserves externally managed DDL semantics; no fallback path lets Prisma `CREATE`, `ALTER`, or `DROP` `rate_limit_counters`. |
| RV-17 | Suspending an already-`INACTIVE` user is idempotent, sweeps artifacts, and never writes `INACTIVE → ACTIVE`; the two-step administrative path is required. |
| RV-18 | With active owners A and B, where deactivation targets A and removal deletes B's OWNER grant, both lock-acquisition orders are specified: removal acquires `vendors FOR UPDATE` first → removal succeeds, deactivation returns `409 LAST_VENDOR_OWNER`, and A remains the sole active owner; deactivation acquires `users FOR UPDATE` first → deactivation succeeds, removal returns `409 LAST_VENDOR_OWNER`, and B remains the sole active owner. In each order exactly one operation succeeds, exactly one active owner remains, the failed transaction has no partial changes, no `40P01` occurs, and the remaining-owner invariant holds. |
| RV-19 | Concurrent password change/reset and token consumption produce exactly one valid credential change: reset-first makes the password change lose with `401 INVALID_CREDENTIALS`, and password-change-first makes the reset lose with `400 INVALID_TOKEN`; stale reset/refresh tokens are revoked and no old password authenticates afterward. |
| RV-20 | §24 class 1 is `OPEN PENDING FRESH REVIEW`; no earlier "no blocker" statement is treated as closing it. |
| RV-21 | Removal-vs-transfer tests show removal taking `vendors` first and never level 1, transfer taking `users → vendors → vendor_members → vendor_roles`, and no deadlock between them. |
| RV-22 | Multi-vendor deactivation locks the full guarded set of vendors where the user holds an `ACTIVE` membership in ascending id order and rolls back all vendors if any one would lose its last active owner. |
| RV-23 | `buildora_migrator` and its explicit grants exist before step 1; the initial migration is applied only by that role and `_prisma_migrations` is never granted to a runtime role. |
| RV-24 | `buildora_observer` is created before the two-phase lock-order suite; no suite result is accepted from a superuser observer. |
| RV-25 | All three raw partial indexes are represented in §18.1, verified by predicate, and guarded against `DROP INDEX`, including `CONCURRENTLY`, `IF EXISTS`, and schema-qualified forms. |
| RV-26 | Runtime grants are explicit per table, exclude `_prisma_migrations`, contain no `ON ALL TABLES` or DDL grant, and no role holds a `GRANT OPTION` on a domain table. |

---

## 21. Decisions summary

Decisions 1–18 from revision 1 were accepted in principle. Decisions 19–40 were
introduced by revisions 2–7 and are listed in §1; decisions 41–52 were introduced
by revision 10 (migration workflow, last-owner arithmetic, reactivation, role
mutability, resend eligibility, logout idempotency, distributed rate limiting,
cookie transport, vendor write gate, password policy, administrative suspension,
concurrent refresh). **Revision 10.2 adds decisions 53–57**: body-delivered,
session-bound CSRF tokens with a recovery endpoint; the last-active-platform-
administrator invariant and `platform_roles` mutex; externally managed
`rate_limit_counters` and the CI migration guard; ASCII-only email acceptance;
and the explicit MFA/step-up deferral. **Revision 10.3 adds no new business
rule:** it makes the existing status-writer and platform-mutex rules explicit,
aligns the external-table DDL contract, extends email validation documentation
with the DNS label limit, and tightens credential-redaction requirements.
**Revision 10.4 adds decisions 58–65** (administrative reactivation locking and
revalidation, the two-step restoration path, VendorMember lifecycle completeness,
the vendor read gate, auth-token account-state recheck, the LRU tie-break,
expiry/retention predicates, and deactivation lock explicitness); see §1.
**Revision 10.5 adds no decision**: it corrects the original NEW-01–NEW-23
documentation findings and their traceability only. **Revision 10.6 also adds no
decision**: it corrects the NEW-09 bootstrap privilege contradiction and its
traceability without changing the lock order, RBAC model, or approval status.
**Revision 10.7 adds no decision**: it corrects the ownership-transfer
prerequisites and narrows the definer's `UPDATE` grants to one column per locked
table without changing the lock order, RBAC model, or approval status.
**Revision 10.8 adds no decision**: it makes the function/ACL provisioning
atomic and pins `pg_temp` last in the `SECURITY DEFINER` search_path without
changing the lock order, RBAC model, function behavior, or approval status.
**Revision 10.9 adds no decision**: it places the `public` schema `PUBLIC`-ACL
hardening inside that transaction before `COMMIT` so the search path is trusted
at the visibility boundary, without changing the approved search_path, lock
order, RBAC model, function behavior, or approval status. **Revision 10.10 adds
no decision**: it names the reviewed trusted DDL principals and extends verification
to every role's effective `CREATE`, membership/`SET` paths, and the full `PUBLIC`
schema ACL, without changing the approved search_path, 10.9 ACL placement,
grants, lock order, RBAC model, function behavior, or approval status.

Revision 6 replaced the universal rule 10 with the operation-specific account-state
contract and made the cancellation and membership-mutation security contracts
explicit. Revision 7 corrected the ownership lock sequence so transfer and
co-owner addition lock the actor and target Users before the Vendor, rejected
self-targeting, and confirmed the co-owner-removal invariant. Revisions 8 and 9
add no decision: revision 8 corrected how concurrency tests prove blocking and
statement order, and revision 9 corrected the two-level blocking sequence used for
that proof. Revision 10 changes no tenancy, ownership, RBAC, session, or lock-order
decision; it makes the existing rules enforceable and closes H1–H5, M1–M8, and
L1–L6 (§23, §24). Revision 10.1 is errata only (three documentation corrections,
no decision). Revision 10.2 resolves or explicitly defers F1–F11; it adds the
`platform_roles` lock level and the body-delivered CSRF token, but changes no
tenancy, ownership, RBAC, session-family, or refresh-rotation decision. None of
these revisions changes a previously accepted business rule; all remain
**pending separate review and are not approved**.

**Points closed by revision 10** (kept here so the earlier review questions are
visibly answered rather than silently dropped):

| Previous open point | Resolution |
| --- | --- |
| Operational email latency budget (35 s worst case) | **Resolved as an accepted trade-off.** The bound is enforced by configuration validation (§15) and the function `maxDuration` must exceed it; the numbers are unchanged from revision 9. No new decision is requested. |
| First-invitation creation serializes on the vendor row | **Resolved: retained.** The vendor row remains the only guaranteed parent for the lock, the operation is low-volume, and no alternative serialization point exists that also protects the §13 gate. |
| Forgot-password timing mitigation is partial | **Resolved: accepted residual risk.** The floor + jitter is the Stage 3 mitigation; an outbox is out of scope. §12.6 states the residual signal rather than claiming it is eliminated. |
| Target email verification for ownership promotion | **Resolved: retained.** §8 requires a verified target; product confirmation for existing unverified owners is no longer needed because no such data exists before Stage 3. |
| `SecurityEvent` retention "keep indefinitely" | **Resolved by L4:** 365-day default with a documented prune (§18.4.5). |
| Role/grant writes outside the vendor gate | **Resolved by M5:** §13 now gates every tenant write. |
| System-role grants unspecified | **Resolved by M4:** immutable, including grants (§11.3). |
| Logout idempotency vs the revoked-session guard | **Resolved by M1:** route-scoped marker (§12.5.1). |
| Refresh transport and CSRF undefined | **Resolved by M3** (cookie default + CSRF checks) and refined by 10.2/F1 (body-delivered, server-derived token; §12.1). |
| Vendor suspension had no endpoint | **Reclassified and deferred in 10.2 (F4).** M7 suspends **users**, not vendors. No vendor suspend/reactivate endpoint is in Stage 3; vendor containment is a reviewed DBA runbook and the §13 gate is enforced for any `SUSPENDED` vendor row (§13, §24). |
| CSRF cookie could not be read by a split-origin SPA | **Resolved in 10.2 (F1):** the token is derived server-side and returned in the login/refresh body, recoverable from `GET /auth/csrf`; no CSRF cookie exists (§12.1, §14). |
| Last platform administrator could be removed | **Resolved in 10.2 (F2):** `platform_roles` mutex, `409 LAST_PLATFORM_ADMIN`, reviewed break-glass (§4.1, §12.8, §12.9, §18.6). |
| Future migrations could drop `rate_limit_counters` | **Resolved in 10.2 (F3):** external-table declaration + create-only review + CI destructive guard (§6.18, §18.7). |

**Revision 10.2 finding dispositions (summary; details in §23 and §24):**

| Finding | Disposition | Primary sections |
| --- | --- | --- |
| F1 CSRF split-origin flow | Resolved — body token + `GET /auth/csrf`, session-bound and rotating | §12.1, §12.2, §12.4, §14 |
| F2 Last platform administrator | Resolved — invariant, lock, error, break-glass | §4.1, §12.8, §12.9, §18.6 |
| F3 `rate_limit_counters` migrations | Resolved — external table + permanent guard | §6.18, §18.1, §18.7 |
| F4 Vendor suspension scope | Deferred — no endpoint; runbook; false M7 claim removed | §13, §14, §21, §24 |
| F5 `ipAddress` type | Resolved — `inet` in both columns, host-only CHECK | §6.2, §6.17, §18.1 |
| F6 Email normalization | Resolved — ASCII-only, deterministic `asciiLower()`/`translate()` parity, C-collated email columns, DB CHECKs | §4.2, §6.1, §6.5, §6.7, §18.1, §20 |
| F7 Reactivation timestamps | Resolved — both timestamps cleared; CHECK | §6.1, §12.8, §12.9, §18.1 |
| F8 Retention indexes | Resolved — justified indexes only; plan verification | §6.2, §6.7, §6.17, §18.1, §20 |
| F9 Database roles | Resolved in design — roles/grants/rotation; provisioning external | §18.5, §24 |
| F10 HTTP contract consistency | Resolved — one browser/non-browser contract | §12.1, §12.2, §12.4, §14 |
| F11 MFA / step-up | **Deferred** — explicit scope and risk; production gate | §12.11, §24 |

"Resolved" here means the architecture decision is recorded; it does not claim
implementation, migration, or verification. Blocker classes and their
conditions are defined in §24, and the per-finding classes are in §23.

**Residual points for the independent review:**

- Whether `AUTH_REVOKE_ALL_SESSIONS_ON_REUSE` should ever be enabled in
  production (default: off). If enabled, it must be identical on every
  instance, because it changes refresh locking from `sessions → session_tokens`
  to `users → sessions → session_tokens`; a mixed fleet could acquire the two
  levels in opposite orders.
- Whether equal idle/absolute TTLs should be rejected outright; this proposal
  allows them but documents that sliding has no effect when they are equal.
- The strict-refresh decision (M8) is a deliberate availability trade-off: a lost
  rotation response ends the session. The review should confirm that re-login is
  acceptable for the product's clients.
- `INVITATION_CONFLICT` is a defensive code: with the documented locks it should
  be unreachable, but it prevents a raw `P2002` from leaking through if a path
  bypasses the membership lock.
- The WAF rules in §12.10 are **not present in the repository** and must be
  provisioned and evidenced before launch; production readiness is blocked on that
  external action, not on a code change.
- The `platform.user.manage` permission and the `platform` route group are new
  surface in Stage 3. The review should confirm that adding two administrative
  endpoints is in scope, or defer them while keeping the invariant (a `SUSPENDED`
  user who is the last active owner is unrepresentable either way). This is a
  **scope** question, not an unresolved F2 defect: self-deactivation alone can no
  longer remove the last platform administrator, because §12.8 carries the same
  guard.
- **Open decisions introduced by 10.2 (F1–F11):**
  - Split-origin browser support depends on third-party cookies being accepted;
    the product must confirm that its browser population supports it, or commit to
    the same-site deployment. The architecture recommends same-site and states
    the failure mode; it does not claim universal support.
  - ASCII-only email acceptance (F6) rejects internationalized addresses. The
    product must confirm that no target market requires EAI in Stage 3; enabling
    it later is a separate policy and schema change.
  - The Prisma 7 external-table feature is a preview. The implementation spike
    must confirm the pinned version skips the table; otherwise the documented
    fallback (fully mapped model + CI guard) is used. This is an implementation
    risk, not an architecture ambiguity.
  - Database role separation (F9) may have to be mapped onto provider-supported
    roles. The DBA must record the mapping or a reviewed exception; the literal
    role names are illustrative.
  - MFA/step-up is deferred (F11). Enabling production platform administration
    requires either a later MFA stage or a written risk acceptance with an owner.
    No MFA control is claimed.
  - Vendor suspend/reactivate is deferred (F4). The manual runbook is an external
    action; if the product needs self-service containment in Stage 3, the scope
    must be reopened explicitly.
- Invitation creation takes `FOR KEY SHARE` on the actor and invitee, which
  briefly blocks their login, password change, or deactivation (`FOR UPDATE`).
  For the invitee it is required to keep the FK checks in canonical order; for
  the actor it additionally serializes the account-state check. It is short and
  limited to a low-volume operation.
- A deactivation that touches many owned vendors may need an explicit Prisma
  interactive-transaction timeout. It cannot be split into smaller transactions
  without losing the all-or-nothing ownership guard.
- Invitation acceptance holds the invitee `users` row for its whole transaction,
  so it briefly serializes that account's login, password change, and
  deactivation. This is the intended cost of the deactivation race fix and is
  limited to one low-volume operation.
- Acceptance also holds the `vendors` row exclusively, so it serializes with
  invitation and membership operations on that vendor. This is what makes the
  §13 gate reliable; per-vendor throughput is the trade-off.
- The `401 SESSION_REVOKED` outcome for an `INACTIVE` invitee depends on
  deactivation always revoking every session in the same transaction that sets
  `INACTIVE`. If a future path can set `INACTIVE` without that revocation, the
  acceptance mapping must be revisited.
- Cancellation deliberately takes no `users` lock because it only revokes a
  pending invitation and reduces access. If a future change makes it insert a
  user-referencing row or grant anything, both the `FOR KEY SHARE` pre-lock and
  the account-status revalidation must be added.
- Membership suspension and removal follow the same access-reducing contract as
  cancellation. An already in-flight request may complete after the actor's
  account becomes `INACTIVE`; this is bounded to one request and cannot escalate
  access. If a future endpoint makes either operation grant something, it must
  move to the access-granting class.
- `FOR KEY SHARE` blocks `FOR UPDATE` but **not** `FOR NO KEY UPDATE` (the lock
  a plain `UPDATE` takes). The account-state contract therefore depends on every
  writer of `users.status` taking `SELECT ... FOR UPDATE` first, as deactivation,
  suspension, and administrative reactivation (§12.9) do. A future path that
  updates status with a bare `UPDATE` would bypass the serialization; the
  integration test asserts the explicit statement order and the observable
  blocking relationship for each status writer under the §20 protocol, not a
  `pg_locks` snapshot.
- `pg_locks` cannot enumerate granted row-level locks, so the plan's lock-order
  evidence is statement-order instrumentation plus the §20 two-phase blocking
  test over three sessions and an observer connection. If the harness cannot park
  the operation between its User-lock and Vendor-lock statements without changing
  production semantics, that run verifies only statement order and the end state;
  the limitation must be stated in the test rather than compensated for with
  `pg_locks` or a test-only lock.
- Reactivation takes a `users FOR KEY SHARE` even though it changes no User
  foreign key. That is deliberate (it is access-granting), but it means the
  operation briefly serializes with the actor's login/password change; the
  throughput cost is accepted for the security invariant.
- Ownership transfer and co-owner addition lock two User rows instead of one.
  The second lock (the target) is required for the grant decision and briefly
  serializes both accounts' login/password-change/deactivation paths. The pair is
  acquired in one ascending-ID statement, so the operation is deterministic and
  low-volume; the extra lock cost is accepted for the target-deactivation race.
- Co-owner removal intentionally takes no User lock. If a future change makes it
  grant anything, create or modify an OWNER grant other than deleting the
  target's, or transfer ownership, it must move to the access-granting class and
  adopt the actor/target User locks.
- The system-role template is versioned in code, not data. Changing it requires a
  reviewed migration that updates existing vendors; there is no admin path. The
  review should confirm that a per-vendor template divergence is never needed.
- Rate-limit numbers in §12.10 are initial values. They are configuration-backed
  where the code supports it; changing them is an operational decision, not an
  architectural one.

---

## 22. Implementation order after approval

The order is a prerequisite graph. A step may not start until every earlier
prerequisite exists; the list is a specification and does not assert that any
step has been performed.

1. **Migration role and least-privilege grant specification (must precede step
   2).** Provision `buildora_migrator` and define the explicit per-table grants
   from §18.5. No runtime role receives `ON ALL TABLES`, DDL, `GRANT OPTION`, or
   access to `_prisma_migrations`. The migrator is the only role used by
   `prisma migrate deploy`.
2. Schema + raw SQL constraints + `rate_limit_counters` (external-table
   declaration) + the three raw partial indexes (§18.1 step 5), the
   `absolute_expires_at`, `security_events(created_at)`, and invitation-prune
   indexes; migration generated with `--create-only`, reviewed, applied with
   `migrate deploy` as `buildora_migrator`, and verified on Neon (18
   application/infrastructure tables, excluding `_prisma_migrations`, §18.1).
   The CI destructive-statement guard from §18.7, including `DROP INDEX`, is part
   of this step.
3. Crypto/config/email infrastructure and providers, including the password
   policy bounds, cookie/CSRF settings, runtime key authority, and the
   rate-limit store selection (§12.1, §12.5.2, §15, §16).
4. `buildora_app` and `buildora_pruner` roles with the §18.5 grants (must precede
   runtime implementation and pruning): the app role receives explicit DML-only
   grants, the pruner receives `SELECT`/`DELETE` only on retention targets, and
   neither owns tables or can perform DDL. In the same prerequisite step, the DBA
   provisions `buildora_bootstrap`, the `NOLOGIN` definer role, and the narrow
   §18.5/§19 `SECURITY DEFINER` function **before** `grant-platform-role.mjs` is
   implemented or invoked. The CLI credential is only `buildora_bootstrap`; the
   runtime, migration, and DBA/provisioning credentials are never used by the CLI. The §18.5 ownership sequence runs under an explicit DBA/provider identity with no unstated superuser for the ownership transfer itself, except for the explicitly required bootstrap-superuser or provider-equivalent revocation of the PostgreSQL 16 automatic `CREATEROLE` membership, as one transaction that revokes `PUBLIC`'s schema `public` privileges before function creation, revokes `PUBLIC EXECUTE` immediately after function creation, revokes the explicit temporary `SET`-capable membership and schema `CREATE` and that automatic membership before `COMMIT`, and requires no post-`COMMIT` schema ACL hardening step. The function is pinned to `search_path = pg_catalog, public, pg_temp`, with every schema on that path trusted at the atomic visibility boundary. Verification must enumerate all roles with effective `CREATE` on `public` via `has_schema_privilege(role_oid, 'public', 'CREATE')`, allow only the documented schema owner / `buildora_migrator`, the explicit `<dba_admin>` or provider-managed administrative identity where DDL is legitimately required, and any explicitly reviewed DDL principal, and inspect membership/`SET`/`ADMIN OPTION` paths so no untrusted role can reach one of them.
5. Auth module (register, login with `INACTIVE → ACTIVE` token revocation,
   refresh with token chain and strict reuse detection, logout with the
   route-scoped idempotency marker, password reset, verification), the
   body-delivered CSRF token and `GET /auth/csrf` (F1), and the cookie/CSRF
   middleware.
6. Global `JwtAuthGuard` + `@Public()` + `@AllowRevokedSession()` wiring and
   `GET/PATCH/DELETE /users/me` including the ownership-guarded deactivation with
   the remaining-owner arithmetic and the last-platform-administrator guard
   (§8, §12.8, §18.6).
7. Vendor provisioning, invitations (creation, resend with the §9 eligibility
   table, cancel with `INVITED → REMOVED`, acceptance with `users → vendors →
   vendor_members → vendor_invitations`), the §13 read/write gates for **all**
   tenant routes, ownership workflow (transfer and co-owner addition lock actor
   + target Users ascending before the Vendor; self-target rejected; removal
   takes no level 1), RBAC guards with immutable system roles and the
   access-granting role/grant sequence, minimal `/vendors` API, and the platform
   suspend/reactivate endpoints with actor + target revalidation and the
   last-administrator guard (§11.1, §11.5, §12.9, §18.6). No vendor
   suspend/reactivate endpoint is built (F4).
8. Distributed rate limiting: `RateLimitStore` abstraction, PostgreSQL
   implementation over `rate_limit_counters`, per-actor/per-target limits from
   §12.10, and fail-closed behaviour on every listed credential/invitation
   endpoint using `window_expires_at <= $1`.
9. **`buildora_observer` role (must precede step 10).** Create it with
   `pg_read_all_stats` only, no superuser, no table privileges, and no
   `pg_monitor` (§20, L6).
10. Unit tests, real-DB integration tests (including H2 sole/co-owner matrices,
    H3 source-state table, RV-01–RV-26 acceptance criteria from §20, H4 role/grant
    lock sequence, H5 resend table, M1 logout repetitions, M8 refresh races, the
    migration/verification test, the F1–F11 regressions, and the L1–L6
    regressions), all using the §20 two-session blocking protocol and the
    three-session two-phase ordering test rather than `pg_locks`; E2E; leakage
    and concurrency checks.
11. `typecheck`, `lint`, `test`, `test:e2e`, `build`, Vercel bundle smoke test
    (native Argon2 + Swagger assets + `/api/v1/health`).
12. Documentation: `README`, `.env.example` (new variables from §15), and a Stage 3
    implementation note covering endpoints, permission catalog,
    invitation/ownership flows, and operational commands (`grant-platform-role`,
    `prune-auth-data`).
13. Operational actions outside the codebase: provision the §12.10 WAF rules and
    record the evidence; schedule `auth:prune` with `buildora_pruner`; record the
    F4 vendor-containment runbook and the F11 MFA risk acceptance. These are
    listed as external actions in §24 and are not satisfied by a passing test
    suite.

Stage 3 is not complete until the migration is verified on Neon, the suites pass,
the deployed bundle is smoke-tested, and the external actions above have evidence.

---

## 23. Revision change log

**Audit source.** No separate audit report file exists in this repository. The
findings H1–H5, M1–M8, and L1–L6 were supplied in the revision 10 task brief, with
section references that match revision 9 exactly. That enumeration is therefore
treated as the audit report of record for this revision, and the table below is
the response to it. If a separate written report exists outside the repository,
this change log must be reconciled against it before approval; the findings
addressed here would not change, but the wording of each finding should be checked
against the original.

Column meanings: **Previous** is revision 9's documented behaviour; **Corrected**
is revision 10's; **Verification** is the test or check that would demonstrate the
correction (all are specifications in §20, none is an executed result).

| Finding | Previous behaviour | Corrected behaviour | Section | Reason | Verification |
| --- | --- | --- | --- | --- | --- |
| **H1** | §18.1 ran `migrate dev` (which applies immediately) and then appended raw-SQL constraints to the already-applied file, so environments diverged and the constraints were not part of what was reviewed. | Generate with `--create-only` (or `migrate diff`), append every raw-SQL object, review the complete file, then `migrate deploy`; verify 18 application/infrastructure tables (excluding `_prisma_migrations`), constraints, indexes, and enum by query, and compare the `_prisma_migrations` checksum with the committed file. Applied migrations are never edited. | §18.1, §1 row 14-16, §6.18 | A migration is the reviewed artifact; editing after apply records a checksum for content that no longer exists. | Migration test: fresh branch → deploy → status up to date, 18 application/infrastructure tables, predicates present, enum 8 values, checksum match, empty managed-schema `migrate diff` (the external table is excluded, §18.7). |
| **H2** | §12.8 ran the ownership guard **before** writing `users.status`, so the departing owner counted as an active owner; a sole owner could deactivate and leave the vendor with zero owners. | Count the **remaining** owners with the departing user excluded (`user_id <> $userId`), for every affected vendor, under the vendor lock, before the conditional status write; abort atomically with `409 LAST_VENDOR_OWNER`. | §8 (new subsection), §12.8, §12.9, §4.1 rule 10 | The invariant is about the resulting state, not the current one. | Six H2 integration cases (sole owner, owner + non-owner vendor, co-owner, multi-vendor, plain member, already-INACTIVE) asserting rollback and rowCount. |
| **H3** | §10 reactivation was `UPDATE vendor_members SET status = 'ACTIVE'` with no source-state predicate; an `ACTIVE`, `INVITED`, or `REMOVED` row could be written to `ACTIVE`. | Conditional `UPDATE ... WHERE status = 'SUSPENDED' RETURNING id`, exactly one row required; `ACTIVE` → `409 ALREADY_MEMBER`, `INVITED`/`REMOVED` → `409 MEMBERSHIP_STATE_INVALID`. | §10, §14 | A state machine needs an enforced source state, not a comment. | H3 table test per source status + two concurrent reactivations (one 200, one 409). |
| **H4** | §4.1/§11 treated vendor role and grant CRUD as ordinary tenant writes: no actor `users` lock and no in-transaction permission re-resolution. | All role/grant create, update, delete are access-granting: actor `users FOR KEY SHARE` → `vendors FOR UPDATE` → role/grants, permission re-resolved under the lock. | §4.1, §11.4, §14 | Granting a permission is a privilege change; a pre-transaction permission check can be stale. | H4 statement-order test, two-phase blocking with deactivation, `SYSTEM_ROLE_IMMUTABLE` cases, no `40P01`. |
| **H5** | §9 resend re-read the invitation but not the membership state; `ACTIVE`, `SUSPENDED`, and `REMOVED` memberships could receive a new link. | Resend only for `INVITED` with an unconsumed, unrevoked invitation (expired link allowed); other states rejected before any token or email, with an eligibility table and conditional revoke. | §9, §14 | Issuing a link for an accepted or suspended membership can revive access and bypass creation-time validation. | H5 table test per cell; assert zero inserts/emails on rejection and unchanged rows. |
| **M1** | §12.5 promised idempotent logout while §12.1 rejected revoked sessions, so a repeat logout returned `401`. | Route-scoped `@AllowRevokedSession()` on `POST /auth/logout` only; idempotency bounded by access-token lifetime; `logout-all` stays strict. | §12.1, §12.5.1, §14 | Admission and session state are different questions; the relaxation must not be global. | Two logout calls → 200/200; `logout-all` twice → 200/401; other routes strict; metadata unit test. |
| **M2** | §12.6/§15 relied on the in-process limiter and mentioned a WAF without specifying it or admitting it was unconfigured. | Three layers: edge WAF (required, currently **not configured**, with owner/evidence table), PostgreSQL `RateLimitStore` over `rate_limit_counters`, and database invariants; explicit per-actor/target limits and fail-closed credential paths. | §12.10, §6.18, §15, §18.4.4 | Per-instance counters do not limit a serverless fleet. | Two-instance shared-counter test, dimension-independence test, fail-closed 503 test; WAF proven only by external evidence. |
| **M3** | §12.1 said "refresh token" without transport, storage, or CSRF rules; cookie settings were optional and unspecified. | HttpOnly + Secure + `SameSite=Strict` cookie on `Path=/api/v1/auth`, no `Domain`; Origin + header CSRF; CORS allowlist; body transport for non-browser clients only; both-at-once rejected. (The token-delivery half is superseded by 10.2/F1: the token is now body-delivered and derived, not a cookie.) | §12.1, §14, §15 | Browser refresh tokens in JS storage are XSS-exfiltratable; cookies without CSRF are forgeable. | Exact `Set-Cookie` attribute test, CSRF rejection test, mixed-credential 400, non-browser body flow. |
| **M4** | §6.9 said system roles cannot be deleted or renamed, leaving their permission grants editable and the OWNER role grantable. | System roles and **their grants** are immutable; OWNER grants are not exposed at all; custom roles are mutable; changes audited with two new event types. | §6.9, §11.3, §5, §6.17 | A tenant admin could widen `ADMIN` into a shadow owner role. | Table-driven test: 3 system roles × 4 operations → 409, zero rows; custom role succeeds and emits the event. |
| **M5** | §13 said role/grant CRUD and contractor-profile writes "keep the existing read-only treatment ... otherwise unchanged", i.e. an unspecified gate. | Every tenant write — vendor profile, contractor profile, role/grant CRUD — requires `PENDING`/`ACTIVE` under `vendors FOR UPDATE`; `SUSPENDED` → `403 VENDOR_NOT_ACTIVE` and `INACTIVE` → `404 VENDOR_NOT_FOUND`. Tenant-content writes skip the `users` lock. | §13, §4.1, §14 | A suspended vendor must be read-only, or suspension does not contain. | M5 matrix test per status and operation with row snapshots; suspension × write race. |
| **M6** | No password policy beyond "min length" in DTOs; Argon2 parameters and acceptance policy were conflated; no upper bound before hashing. | 12–128 code points, NFC, never trimmed, no composition rules, rejected before hashing; `400 PASSWORD_POLICY_VIOLATION`; separate from Argon2 parameters. | §12.5.2, §15, §14 | Length is the only useful lever; an unbounded input is a CPU/memory DoS. | Boundary tests 11/12/128/129, NFC/NFD equality, whitespace significance, 10 MB body, "no hashing call on rejection". |
| **M7** | §6.1 described `SUSPENDED` as administrative but no writer existed; the ownership invariant had no suspension path. | `POST /platform/users/:userId/suspend` and `/reactivate` with `platform.user.manage`; same lock order as deactivation; ownership guard first; revokes `auth_tokens`, sessions, `session_tokens`; conditional reactivation. | §12.9, §6.1, §14 | An unowned state with no writer cannot be tested or reasoned about. | M7 cases: non-owner, last owner, repeat, reactivation, permission denial, lock order, no `40P01`. |
| **M8** | §12.4 said strict reuse detection but did not state the benign-retry consequence or evaluate alternatives, leaving clients to invent a replay. | Strict detection retained; options table documents why no grace/replay cache is possible or acceptable; client single-flight mandatory; `consumedAgeMs` telemetry only. | §12.4, §6.17 | Hash-only storage makes "return the same token" impossible; forking the chain weakens detection. | Two-parallel-refresh test, sequential retry, lost-response simulation, cross-session isolation, "no grace setting exists". |
| **L1** | Pruning filtered on `absolute_expires_at` with no index. | `@@index([absoluteExpiresAt])` on `Session`, with the query it serves. | §6.2, §18.1, §18.4.3, §20 | Every prune batch could scan the table. | Migration asserts the index; representative-data `EXPLAIN` after `ANALYZE` records planner choice and accepts equivalent plans rather than requiring a fixed node shape. |
| **L2** | §14 listed `TOKEN_EXPIRED` (400) although no path emitted it, and access-token expiry had no code. | Remove `TOKEN_EXPIRED`; define `ACCESS_TOKEN_EXPIRED` (401); opaque-token expiry stays `INVALID_TOKEN`/`INVITATION_EXPIRED`. | §14 | Clients must not key on codes no server path emits, and a distinct expiry code is genuinely needed. | Code-list unit test asserts absence/presence; E2E expired JWT → `ACCESS_TOKEN_EXPIRED`. |
| **L3** | Email normalization was a one-line "trimmed + lowercased" note, enforced only for `users.email`. | One canonicalization algorithm (§4.2) with explicit rejections, applied before validation/lookup/persistence, plus `translate()` canonical and ASCII CHECKs on `users`, `vendors`, and `vendor_invitations` and deterministic `C` collation on all three email columns (refined by 10.2.1). | §4.2, §6.1, §6.5, §6.7, §18.1, §20 | Code-only normalization drifts; two spellings must not create two identities, and locale-dependent folding must not redefine them. | `normalizeEmail` parity table; direct SQL insert of mixed case rejected by each canonical CHECK; duplicate registration by case → 409; collation assertions. |
| **L4** | `SecurityEvent` was "retained indefinitely"; metadata was "non-secret context only" with no allow-list. | 365-day default (`SECURITY_EVENT_RETENTION_DAYS`), batched prune, per-type metadata allow-list, PII limited to IP + truncated UA, no app-role DELETE grant. | §6.17, §18.4.1, §18.4.5, §15, decision 24 | Indefinite PII retention without purpose is a liability, and an open metadata field becomes an ad-hoc audit log. | Retention test on both sides of the cutoff; allow-list drop/throw test; `session_id` SetNull test. |
| **L5** | `grant-platform-role.mjs` required an existing user but was not idempotent and had no exit-code contract. | `ON CONFLICT DO NOTHING`, canonical email resolution, defined exit codes 0/2/3/4/5, invalid/unmappable email classified as usage error `2`, no secrets in output, never creates a user. | §19 | Operators re-run bootstrap commands; a second run must not fail or duplicate. | Run twice → 0/0 with one row; bad args or unmappable email/user/role/DB → 2/3/4/5. |
| **L6** | §20 used an "observer connection" with no permission model; a superuser observer was implicitly acceptable. | `buildora_observer` role with `pg_read_all_stats` only, no table privileges, no superuser, and explicitly **no** `pg_monitor`; a provider that cannot grant `pg_read_all_stats` is a documented, reviewed exception rather than a reason to widen the grant. | §20 (evidence protocol) | Lock evidence needs cross-session stats, not superuser access to tenant data, and not a broad monitoring role as a fallback. | `rolsuper = false`, `pg_read_all_stats` held, `pg_monitor` not held, `pg_stat_activity` readable, `SELECT users` → 42501, suite fails fast if the narrow grant is missing. |

No other behaviour changed. In particular: no tenancy change, no ownership model
change, no RBAC separation change, no session/refresh design change, and no
change to the §4.1 lock order. The only new lock participant is the actor
`users FOR KEY SHARE` on role/grant writes (H4), which uses an existing level and
an existing mode.

### Revision 10.1 — targeted errata

Revision 10.1 is a correction patch on top of revision 10, not a new revision of
the architecture. It changes no decision, no lock, no test protocol, and no
schema object. It fixes three places where the revision 10 text was imprecise or
incomplete:

| Erratum | Previous (revision 10) | Corrected (revision 10.1) | Section | Verification |
| --- | --- | --- | --- | --- |
| **A — migration table count (H1)** | The verification query selected every table in `public` and expected 18, but `_prisma_migrations` is also a `public` table, so the statement would either return 19 rows or be read as an 18-row result that silently included Prisma metadata. | The query counts/filters `table_name <> '_prisma_migrations'` and the text distinguishes 18 **application/infrastructure** tables from Prisma's migration metadata. | §18.1 step 9 and the verification SQL | Read the query and confirm the exclusion; the assertion is 18 application/infrastructure tables, not 18 rows from an unfiltered `information_schema` select. No command was run. |
| **B — observer privilege (L6)** | `buildora_observer` was described with `pg_read_all_stats` "plus `pg_monitor` where the provider exposes it", which turns a narrow grant into an open-ended broader one. | `pg_read_all_stats` only. `pg_monitor` is explicitly not granted; broader monitoring roles are not a fallback, and a provider that cannot grant `pg_read_all_stats` is a documented, reviewed deployment exception. | §20 (observer permissions and L6 regression test), §23 L6 row, §24 matrix and external actions | Role-state queries (`rolsuper`, `pg_has_role` for `pg_read_all_stats` and `pg_monitor`) are specified; no suite was executed. |
| **C — production cookie setting (M3)** | §12.1 and §15 defined `AUTH_REFRESH_COOKIE_ENABLED` but the §24 production checklist omitted it, so the deployment requirements were incomplete. | The checklist now requires the explicit production value `AUTH_REFRESH_COOKIE_ENABLED=true` for the browser-first deployment, together with `AUTH_CSRF_SECRET`, `AUTH_TRUSTED_ORIGINS`, and `AUTH_REFRESH_COOKIE_SECURE=true`. | §12.1, §15 (production guard), §24 external actions | Checklist review: the variable is present and paired with its CSRF dependencies; §12.1 and §15 state the same value and the same constraints. No environment was inspected. |

Errata A and B correct documentation only; neither changes the migration
workflow, the two-phase blocking test, or any lock order. Erratum C records a
deployment requirement; it does not assert that any environment is configured.

### Revision 10.2 — independent review corrections

Revision 10.2 responds to the independent review of revision 10.1 (findings
F1–F11). It is documentation-only: it adds no implementation, runs no migration,
and claims no test result. Blocker classes are defined in §24; the column here
lists **every class that applies** to the finding, with the condition that makes
each one applicable. A finding may span several classes when distinct aspects
have distinct timing (§24 "Blocker classification").

| Finding | Previous behaviour (10.1) | Corrected behaviour (10.2) | Section | Blocker class | Verification |
| --- | --- | --- | --- | --- | --- |
| **F1** CSRF split-origin flow | CSRF token lived in a non-HttpOnly `buildora_csrf` cookie scoped to the API host, so a SPA on another origin could not read it; refresh therefore had no usable token in a split-origin deployment. | Token is derived from session id + current refresh-token id under `AUTH_CSRF_SECRET`, returned as `csrfToken` in login/refresh bodies, recoverable from `GET /auth/csrf` (cookie-authenticated, no state change). It rotates on refresh, is never in a cookie, and the raw refresh token never enters JS. Split-origin requires `SameSite=None; Secure` and an accepting browser; same-site is recommended. | §12.1, §12.2, §12.4, §12.5, §14 | 2 (browser auth); 4 if split-origin is the chosen deployment | M3 + F1 tests: reload recovery, stale-token rejection, no refresh token in body, `/auth/csrf` no state change. |
| **F2** Last platform administrator | Deactivation and suspension checked the last **vendor owner** only; the last platform administrator could be suspended or self-deactivate, leaving nobody able to administer the platform. | Invariant: at least one `ACTIVE` user holds `platform.role.manage`. Deactivation, suspension, and future role/grant changes lock the relevant `platform_roles` rows after `users`/`vendors`, re-count, and return `409 LAST_PLATFORM_ADMIN`. Reviewed, two-person break-glass recovery is documented and audited by ticket, not by a hidden endpoint. | §4.1, §12.8, §12.9, §14, §18.6 | 2 (platform admin feature); 4 (production platform admin) | F2 tests: sole holder suspend/deactivate → 409; two admins race → one wins, count 1, no `40P01`; statement order. |
| **F3** `rate_limit_counters` migrations | The table was raw SQL and not represented in Prisma; a later shadow-database diff could propose dropping it. The only check was a manual read of the initial file. | Table must be declared as a Prisma 7 externally managed table (Migrate skips it once declared); every migration create-only and reviewed; CI scans **all** migration files for destructive statements; `migrate diff` drift check; fallback to a fully mapped model if the preview is unsupported. `@@ignore` alone is explicitly rejected as insufficient. | §6.18, §18.1, §18.7 | 3 (before next migration); 4 (production) | F3 tests: synthetic `DROP`/`TRUNCATE` rejected; create-only emits no table DDL; empty managed diff; table/index still exist. |
| **F4** Vendor suspension scope | §21 claimed vendor suspension was "resolved by M7", but M7 suspends users; §13 said vendor activation was out of scope; tests simulated suspension with raw SQL. | Explicit deferral: no vendor suspend/reactivate endpoint in Stage 3; user suspension is not vendor suspension; the §13 gate still blocks any `SUSPENDED` vendor row; containment is a reviewed DBA runbook recorded as an external action. The false M7 claim is removed. | §13, §14, §20, §21, §24 | 2 only if self-service containment is added to scope; 4 only if containment is required for launch; 5 (current deferral) | F4 tests: no vendor route; user suspension leaves `vendors.status`; seeded `SUSPENDED` vendor rejects writes. |
| **F5** `ipAddress` type | `SecurityEvent.ipAddress` was `VarChar(45)` while §18.4.5 described PostgreSQL `inet`; `Session.ipAddress` was also `VarChar(45)`. | Both columns are `@db.Inet`; application validates with `net.isIP()` and stores host addresses only; a CHECK rejects network/prefix values; queries use `inet` containment. No contradictory declaration remains. | §6.2, §6.17, §18.1, §18.4.5 | 3 (schema/migration) | F5 tests: both columns `udt_name = 'inet'`; `/24` rejected; IPv6 round-trips. |
| **F6** Email normalization | JavaScript used Unicode `toLowerCase()` while PostgreSQL used `lower()`, with no explicit internationalization decision; revision 10.2 overstated ASCII-only equivalence to locale-dependent `lower()`. | ASCII-only acceptance (`U+0021`–`U+007E`), explicit `asciiLower()` mirrored by database `translate()` ASCII mapping, no Unicode normalization, 254-octet path/64-octet local limits, A-label domains only, shared `normalizeEmail()` for registration/login/lookup, canonical and ASCII CHECKs on `users.email`, `vendors.email`, and `vendor_invitations.invitee_email`, and deterministic `C` collation so uniqueness is byte-exact (revision 10.2.1). | §4.2, §6.1, §6.5, §6.7, §18.1, §20 | 2 (registration/login implementation); 3 (canonical/ASCII CHECKs and collation before the next migration); 5 (product confirmation that ASCII markets are sufficient) | L3 + F6 parity vectors: application and SQL canonicalization identical for every accepted input; non-ASCII rejected by API and SQL `23514`; case duplicates → 409; A-label accepted; collation asserted. |
| **F7** Reactivation timestamps | `SUSPENDED → ACTIVE` cleared `suspended_at` but not `deactivated_at`, so an `ACTIVE` row could retain a stale deactivation timestamp after `INACTIVE → SUSPENDED → ACTIVE`. | Reactivation clears **both** `suspendedAt` and `deactivatedAt`; `ACTIVE`/`INACTIVE`/`SUSPENDED` timestamp combinations are enforced by `users_status_timestamps`; the audit-event limitation is stated. | §6.1, §12.8, §12.9, §18.1 | 2 (suspension/reactivation); 3 (CHECK) | F7 tests: transition ends with both null; direct SQL inconsistent row → `23514`. |
| **F8** Retention indexes | `security_events` had no index leading with `created_at`; the invitation revoked-branch prune had no usable index. The document did not distinguish revocation-based pruning from age-based pruning. | Added `security_events(createdAt)` and a partial `vendor_invitations(revoked_at) WHERE consumed_at IS NULL AND revoked_at IS NOT NULL`. Explicitly **no** `sessions(revoked_at)` index because the prune predicate does not use it. Migration assertions and representative-data `EXPLAIN` after `ANALYZE` are specified, with selectivity and costs recorded instead of a fixed node-shape requirement. | §6.2, §6.7, §6.17, §18.1, §20 | 3 (the two indexes must be in the next migration); 5 (query-plan verification once representative data exists); 4 only if plans regress | F8 tests: migration asserts indexes; `EXPLAIN` accepts semantically equivalent plans justified by the recorded data distribution and costs. |
| **F9** Database role provisioning | The runtime role was described as insert+select on events with a "separate prune role", but no provisioning, grants, ownership, or rotation were documented. | Four roles in the original F9 record (`buildora_migrator`, `buildora_app`, `buildora_pruner`, test-only `buildora_observer`), plus the `buildora_bootstrap` login role and its `NOLOGIN` definer required by the reviewed first-admin CLI; ownership separation, least-privilege grants, no DDL for runtime, no `UPDATE` for pruner, a narrow `SECURITY DEFINER` function as the only bootstrap write path, rotation/revocation, verification, and an explicit note that SQL is illustrative and provider mapping may be required. Revision 10.6 corrected the NEW-09 lock privilege contradiction; revision 10.7 corrected the §18.5 ownership-transfer privileges and narrowed the definer's `UPDATE` grants to column level; revision 10.8 adds atomic function/ACL provisioning and the pinned `pg_temp`-last search_path, and revision 10.9 adds in-transaction `public` schema `PUBLIC`-ACL hardening before function creation so the pinned search path is trusted at commit; revision 10.10 adds explicit trusted DDL principals, all-role effective-`CREATE` enumeration, membership/`SET` path inspection, and the null-ACL fallback with every `PUBLIC` ACL privilege type checked, without changing this finding's identity or blocker classes. | §18.5, §19, §20 L5/F9, §22, §23, §24, §25 | 2 (pruner deployment); 4 (role provisioning before production launch) | F9 tests: app is not owner and cannot `CREATE`/delete events; pruner cannot read `users`; runtime has `SELECT` only on `user_platform_roles`; bootstrap has no direct table DML and only function `EXECUTE`; definer is `NOLOGIN` with no `DELETE`/DDL, no final schema `CREATE`, no role membership, and only the exact column grants in §18.5; temporary provisioning privileges are revoked; no committed `PUBLIC EXECUTE` window; `prosecdef = true`; exact `search_path = pg_catalog, public, pg_temp`; `PUBLIC`/unrelated roles cannot execute and `buildora_bootstrap` can; failed provisioning rolls back completely including the schema ACL; `PUBLIC` has no ACL privilege of any type on `public` via the null-ACL-fallback query, enumerated effective `CREATE` is limited to the documented trusted DDL principals, the four named roles cannot `CREATE` while their explicit `USAGE` remains, and membership/`SET` paths expose no untrusted route; no committed function visibility while `PUBLIC` or an untrusted role can modify a search-path schema; provider `SET` limitation documented as external evidence. |
| **F10** HTTP contract drift | Login returned `refreshToken?` with no CSRF field; refresh returned no CSRF field; no `/auth/csrf`; cookie clearing mentioned a CSRF cookie. | One contract: browser login → `{ user, accessToken, csrfToken, expiresIn }`; browser refresh → `{ accessToken, csrfToken, expiresIn }`; non-browser → refresh token, no CSRF; `GET /auth/csrf`; logout clears the refresh cookie only; uniform errors including `LAST_PLATFORM_ADMIN`. | §12.1, §12.2, §12.4, §14 | 2 (client implementation) | F10 contract snapshot: both transports; no refresh token in browser body; `/auth/csrf` shape; error codes. |
| **F11** MFA / step-up | No decision; password-only authentication was implicit. | Explicit deferral for Stage 3, with the risk stated, the compensating controls listed, the later-stage requirements enumerated, and a production condition (later MFA stage or written risk acceptance). No MFA is claimed. | §12.11, §21, §24 | 5 (Stage 3 deferral / architecture debt); 4 (production platform administration) | F11 tests: no MFA route/code; documentation asserts deferral. |

**No finding remains an architecture-approval blocker after 10.2 as written.**
F1, F2, F4, and F10 were approval-delaying because the document was internally
inconsistent or claimed a flow that could not work; each now has one stated
decision. F3, F5, F6, F7, and F8 are implementation/migration conditions, not
open architectural questions; F8's query-plan check remains a follow-up after
representative data exists. F2, F3, F9, and F11 carry production conditions for
their operational scopes, and F4 and F11 include explicit deferrals. The
independent reviewer may still reject a chosen resolution; that is a review
outcome, not an unclassified finding.

No other behaviour changed. In particular, no tenancy, ownership, RBAC
separation, refresh-rotation, or session-family decision changed. The only new
lock participant is `platform_roles`, taken after `users` and `vendors`; the only
new schema-level enforcement is the timestamp/ASCII/inet CHECK set and the two
justified indexes.

### Revision 10.3 — independent reviewer corrections

Revision 10.3 is a documentation-only correction pass on 10.2.2. It does not
approve the architecture or claim that any implementation, migration, test, or
logger configuration was verified. The §23 "No finding remains an
architecture-approval blocker" statement above describes the 10.2 review
outcome; it was superseded by the 10.2.2 independent review, which identified
the specification defects below. Those defects are corrected here, but final
approval still requires a fresh independent review.

| Correction | Previous text (10.2.2) | Corrected text (10.3) | Section | Verification / remaining condition |
| --- | --- | --- | --- | --- |
| **D1** | Pino redaction listed password and generic `token` paths only. | All credential-bearing request/response paths are explicitly denied, with safe serializers; actual logger behavior is an external implementation audit. | §12.5.2, §20, §24 | Log-capture specification and implementation audit; no runtime leak is claimed or ruled out. |
| **D2** | Administrative reactivation used a bare conditional `UPDATE`. | Reactivation rechecks status under a locked target row, then conditionally updates; flow/matrix/writer/test lists include it. Revision 10.4 refines the mutex to actor + target `users FOR UPDATE` in one statement (§12.9). | §4.1, §6.1, §12.9, §20, §21 | Two-session blocking test plus one-success/one-`409` concurrent reactivation. |
| **D3** | `platform_roles` mutex was described as unconditional in pseudocode but conditional in prose. | One canonical policy: deactivation and administrative suspension lock all `platform.role.manage` roles unconditionally after `users`/`vendors`; future holder-changing role/grant changes lock the before-and-after union. | §4.1, §12.8, §12.9, §18.6, §20 | Statement order for level 2b plus M7/F2 concurrency and end-state assertions. |
| **D4** | Prisma `Timestamptz(3)` / `@default(0)` conflicted with default-precision raw DDL and no DB default. | Raw DDL uses `timestamptz(3) NOT NULL`, `integer NOT NULL DEFAULT 0`, and a database-only `counter >= 0` CHECK; Prisma declaration matches the column contract. | §6.18, §18.1, §18.7 | `information_schema` precision/nullability/default query and `pg_constraint` CHECK check. |
| **D5** | Domain label syntax had no explicit 63-octet maximum. | Application validation and three `*_email_shape` CHECKs enforce 63-octet labels, including A-labels, with positive/negative parity vectors. | §4.2, §18.1, §20 | L3/F6 vectors for 63/64-octet labels and IDNA A-label boundaries on all three email columns. |
| **D6** | §25 claimed all canonical CHECKs were introduced in revision 10 and also said the `users` one already existed. | Chronology distinguishes pre-10 `users_email_canonical`, revision 10 vendor/invitation canonical CHECKs, revision 10.2 ASCII CHECKs, 10.2.1 `translate()`/`C` clarification, and 10.3 shape CHECKs. | §25 | History review against §1, §4.2, and §18.1; no F6 design change. |

### Revision 10.4 — documentation-only independent-review resolution

Revision 10.4 is a documentation-only correction pass on 10.3. It preserves the
complete historical revision text above and changes only active specification
prose so that locks, account states, membership lifecycle predicates, invitation
errors, vendor read/write gates, rate-limit predicates, grants, bootstrap order,
and status are internally consistent. It resolves RV-01–RV-26 as documentation
defects, records CL-01–CL-40 and PR-01–PR-17 dispositions in §24, and reopens
class 1 as `OPEN PENDING FRESH REVIEW`. It does **not** approve the
architecture and claims no implementation, migration, test execution, runtime
check, logger inspection, database query, role grant, environment change, or
deployment verification.

| Area | Previous 10.3 text | Corrected 10.4 text | Section | Disposition / verification |
| --- | --- | --- | --- | --- |
| RV-01, RV-02, RV-03, RV-17, RV-18, RV-19, RV-21, RV-22 | Auth-token state recheck, actor+target reactivation locks, direct `INACTIVE → ACTIVE`, removal/transfer lock order, and multi-vendor guarded set were incomplete or contradictory. | One canonical lock/recheck contract; two-step administrative restoration; login-only direct reactivation with live-token revocation; deterministic LRU; explicit guarded sets; serialized last-owner outcomes (one success and one `409 LAST_VENDOR_OWNER`). | §4.1, §6.1, §6.2, §6.4, §8, §12.2, §12.3, §12.9, §20 | `resolved by documentation clarification`; behavioral criteria are §20 specifications, not executed results. |
| RV-04, RV-05, RV-06, RV-12 | `INVITED → REMOVED` was missing from §6.6, lifecycle writes did not consistently name source states, role assignment did not require an `ACTIVE` target, and invitation errors were spread across sections. | `INVITED → REMOVED` added; every lifecycle write uses a source-state predicate and `rowCount = 1` except the documented cancellation idempotency case; role assignment claims an `ACTIVE` target; one authoritative §9 contract with operation-specific invitation error maps. | §6.6, §9, §10, §14, §20 | `resolved by documentation clarification`; no runtime result claimed. |
| RV-07, RV-20 | Vendor read containment and class 1 were stale. | `SUSPENDED` readable, `INACTIVE` tenant-invisible with `404 VENDOR_NOT_FOUND`, `POST /vendors` sole creation exception; class 1 reopened as `OPEN PENDING FRESH REVIEW`. | §6.5, §8, §13, §14, §24 | `resolved by documentation clarification`; fresh review still required. |
| RV-08, RV-09, RV-13, RV-16 | Rate-limit dimensions/fail-closed endpoints, prune SQL clause order, and external-table fallback were under-specified or wrong. | Authoritative dimension table; fail-closed endpoint list; `LIMIT` before `FOR UPDATE SKIP LOCKED`; `window_expires_at <= $1`; externally managed DDL fallback preserved. | §6.18, §12.10, §18.4.3, §18.4.4, §18.7, §20, §22 | `resolved by documentation clarification`; implementation verification remains external. |
| RV-10, RV-11, RV-14, RV-15, RV-23–RV-26 | Redaction matrix, console provider logging, break-glass DDL boundary, composite-ID seed, provisioning order, observer timing, partial indexes, and broad grants required precision. | Deny-by-default endpoint/header/alias matrix; function-mediated DML-only break-glass; composite-ID upsert; migrator/app/pruner before use, observer before tests; `DROP INDEX` guard and explicit per-table grants. | §12.5.2, §16, §18.1, §18.5, §18.6, §18.7, §19, §20, §22, §24 | `resolved by documentation clarification`; all runtime evidence remains unverified. |

**Focused RV-18 correction (revision 10.4).** The authoritative §8 rule is that
co-owner removal starts at `vendors FOR UPDATE` and never takes a level-1
`users` lock, while deactivation takes `users FOR UPDATE` and then locks vendors
before re-running the remaining-owner guard. This correction aligns §20-C, the
§20 RV-18 acceptance criterion, the §23 grouped row, and the §24 RV-18 row with
that rule: with active owners A and B, where deactivation targets A and the
removal deletes B's OWNER grant, removal-first leaves A as the sole active owner
after deactivation returns `409 LAST_VENDOR_OWNER`; deactivation-first leaves B
as the sole active owner after removal returns `409 LAST_VENDOR_OWNER`. Exactly
one operation succeeds, one `409` is returned, no `40P01` or partial change
occurs, and the invariant holds. This is a documentation-only correction within
revision 10.4; that correction introduced no new revision number and changed no
RV/CL/PR disposition or approval status, and revision 10.5 leaves these outcomes
unchanged. No test is claimed as executed.

No prior "no blocker" statement closes class 1. The §23 10.2 outcome and the
10.3 corrections are historical records; revision 10.4 required a fresh
independent review before any approval claim, and revision 10.5 retains that
condition.

### Revision 10.5 — documentation-only NEW-01–NEW-23 correction pass

Revision 10.5 is a documentation-only correction pass on 10.4. The
NEW-01–NEW-23 identifiers below retain the original independent-review
identities; the table records only the documentation correction for each finding.
Historical 10.2/F, 10.3/D, and 10.4 RV/CL/PR records are preserved. No row is an
implementation claim, test result, architecture approval, or runtime verification.

| Finding | Corrected documentation contract | Section | Disposition / verification |
| --- | --- | --- | --- |
| **NEW-01** | Acceptance, resend, and cancellation use operation-specific error maps in the authoritative §9 contract; acceptance no longer collapses every membership state into one `409 MEMBERSHIP_STATE_INVALID`. | §9, §14, §20 RV-12 | `documentation correction only`; no runtime result claimed. |
| **NEW-02** | Cancellation treats the invitation row as optional after pruning: an already-`REMOVED` membership gives `200 { cancelled: true }`, a still-live link is revoked, and the transaction commits once. | §6.6, §9, §14 | `documentation correction only`; behavior remains a §20 specification. |
| **NEW-03** | Re-invitation uses the exact allowed source-state set `IN ('INVITED','REMOVED')`; `INVITED → INVITED` is an explicit link replacement under a source-state predicate and row-count check. | §6.6, §9, §10 | `documentation correction only`. |
| **NEW-04** | The authoritative envelope is `{ success: true, data }` or `{ success: false, error: { code, message }, meta }`; machine-readable context belongs in top-level `meta`, not `error.details`, and `409 LAST_VENDOR_OWNER` carries `meta.vendorIds`. | §8, §12.8, §12.9, §14 | `documentation correction only`; implementation response shape remains external verification. |
| **NEW-05** | §12.10 is the authoritative route table and now includes reset-password, verify-email, resend-verification, and invitation cancellation with IP/actor/target/resource dimensions; edge provisioning remains external evidence. | §12.10, §14, §22 | `documentation correction only`; WAF provisioning remains external. |
| **NEW-06** | The account suspension source state is explicit: `ACTIVE`/`INACTIVE` may be written to `SUSPENDED`, a repeat on `SUSPENDED` is a no-op sweep, other states return `409 USER_STATE_INVALID`, and no administrative write makes `INACTIVE → ACTIVE`; deactivation remains an `ACTIVE`-only conditional write. | §6.1, §12.8, §12.9 | `documentation correction only`; behavioral criteria remain §20 specifications. |
| **NEW-07** | Raw DDL still creates `rate_limit_counters`, while the Prisma external-table model and configuration are explicitly proposed requirements; the empty managed-schema diff excludes that table and §18.1 verifies it directly. | §1 decision 55, §6.18, §18.1, §18.7, §20 H1 | `documentation correction only`; pinned-version, CI, and database evidence remains external. |
| **NEW-08** | Production requires `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, and `EMAIL_FROM_ADDRESS`; the console provider is dev/test only with no production override. | §15, §16, §24 | `documentation correction only`; environment state remains unverified. |
| **NEW-09** | The reviewed first-admin bootstrap CLI is a required addition, not an existing script; provisioning uses an existing `ACTIVE` user and the seeded `SUPER_ADMIN` role without creating a user. Revision 10.6 resolves the 10.5 privilege contradiction by moving the ordered `users FOR KEY SHARE` → `platform_roles FOR KEY SHARE` → idempotent `user_platform_roles` insert into a narrow `SECURITY DEFINER` function owned by a dedicated `NOLOGIN` definer. `buildora_bootstrap` has no direct table DML and only `EXECUTE` on that function; the runtime role retains `SELECT` only on `user_platform_roles`. Revision 10.7 further specifies an executable, non-superuser ownership-transfer sequence with temporary privileges revoked and narrows the definer's locking privilege to `UPDATE (updated_at)` on each locked table. Revision 10.8 makes function/ACL provisioning atomic with immediate `PUBLIC EXECUTE` revocation and pins `pg_temp` last; revision 10.9 places the `public` schema `PUBLIC`-ACL hardening inside that transaction before function creation so the search path is trusted at the atomic visibility boundary. The original NEW-09 identity is unchanged; `prune-auth-data.mjs` remains a separate future requirement. | §4.1, §17, §18.5, §19, §20 L5/F9, §22, §23, §24, §25 | `documentation correction only`; implementation, function/grant, and role evidence remains external. |
| **NEW-10** | Generic constants currently in `src/common/constants/error-codes.ts` are separated from domain codes required by the API contract; the domain codes are implementation requirements, not current constants. | §14 | `documentation correction only`. |
| **NEW-11** | Raw SQL uses the mapped plural `vendor_invitations` table and complete `INSERT INTO ... (...) VALUES (...)` column lists; singular `vendor_invitation` references are absent. | §6.4, §9, §10 | `documentation correction only`. |
| **NEW-12** | The ERD labels the `vendor_members → vendor_invitations` relation `targets`, distinct from the `users → vendor_invitations : sends` (`invited_by`) relation. | §7 | `documentation correction only`. |
| **NEW-13** | `/auth/me` is documented as a named superset of `/users/me`, adding `platformRoles` and `vendorMemberships`, rather than an identical alias. | §14 | `documentation correction only`; runtime response verification remains external. |
| **NEW-14** | “Byte-identical” is removed from the `409 ALREADY_MEMBER` versus `404 USER_NOT_FOUND` wording; the stable envelope differs only in documented `code`/`message`, and the residual invitation enumeration oracle is an explicit accepted trade-off. | §12.10, §14, §21, §20 H5 | `documentation correction only`; response evidence remains external. |
| **NEW-15** | The decision chronology is reconciled: §1 lists decisions 58–65 as introduced by revision 10.4, and the §24 decision history no longer leaves an unqualified “no new decision” statement covering 10.4. | §1, §23, §24, §25 | `documentation correction only`; no RV/CL/PR row was renumbered. |
| **NEW-16** | CL-13 and CL-18 traceability now cites §18.4.1 for the OWNER-history qualification, with §18.4.5 retention; the wrong §18.3 references are removed from those rows. | §18.4.1, §18.4.5, §24 CL-13/CL-18 | `documentation correction only`; retention verification remains external. |
| **NEW-17** | H2 explicitly states six last-owner integration cases and identifies which are common and which are deactivation-only; CL-29 is aligned and the RV-18 outcome text is unchanged. | §20 H2, §24 CL-29 | `documentation correction only`; concurrency results remain external. |
| **NEW-18** | The checksum is authoritative for applied-migration identity; `mtime` is supplementary and cannot independently trigger a failure. | §20 H1, §24 CL-33 | `documentation correction only`; migration result remains external. |
| **NEW-19** | Access-reducing vendor mutations re-resolve their named permission under the already-held vendor lock before the write; the accepted race trade-off and absence of a new `users` lock/deadlock cycle are documented. | §4.1, §8, §9, §10, §21 | `documentation correction only`; behavior remains a §20 specification. |
| **NEW-20** | CL-35 and PR-07 are recorded as decisions already present in the active specification: `@AllowRevokedSession()` applies only to `POST /auth/logout`, and the LRU tie-break is `lastActiveAt` → `createdAt` → session id. Fresh-review acceptance remains required. | §6.2, §12.3, §12.5.1, §14, §21, §24 CL-35/PR-07 | `documentation correction only`; fresh-review acceptance required. |
| **NEW-21** | The guarded set is exactly the vendors where the target has an `ACTIVE` membership in §8, decision 65, and §12.8; plain members pass with `departing_is_owner = 0`. | §1 decision 65, §4.1, §8, §12.8 | `documentation correction only`; behavior remains a §20 specification. |
| **NEW-22** | Password bounds and tests use 12–128 Unicode code points, not characters, UTF-16 units, or bytes, in decision 50, §12.5.2, §15, and §20 M6. | §1 decision 50, §12.5.2, §15, §20 M6 | `documentation correction only`; validation library behavior remains external verification. |
| **NEW-23** | CL-28 traceability and §20 M2 now align: the actor dimension is exercised on an authenticated invitation route, the target dimension on login/forgot-password canonical email, and the independent IP cap is respected. | §12.10, §20 M2, §24 CL-28 | `documentation correction only`; rate-limit test execution remains external. |

Ancillary Revision 10.5 corrections are retained in the active specification but
are not assigned a NEW identifier: `ACTIVE`-only forgot-password issuance,
`TOKEN_EXPIRED` as the superseded revision 9 list entry versus current
`ACCESS_TOKEN_EXPIRED`, §11 subsection numbering and cross-references,
edge-limit evidence wording, and the §23/§24/§25 10.5 traceability records.
The required `prune-auth-data.mjs` prune job remains a separate future
implementation addition under §17/§19; it is not part of original NEW-09.
These ancillary items do not change any RV/CL/PR disposition.

**Source-review classification note (NEW-08, historical).** The original source
review is internally inconsistent: the NEW-08 finding detail states
`Approval blocked: Yes`, while its final blocker recommendation omits NEW-08
from the blocker list. Revision 10.5 corrects the production email-provider
contract but does not adjudicate that source-review classification. The
classification remains for the fresh independent reviewer to reconcile. This
note does not change NEW-08's identity, any RV/CL/PR disposition, Class 1
(`OPEN PENDING FRESH REVIEW`), or implementation approval status.

No RV/CL/PR row was duplicated, renumbered, or self-approved. The rows above
correct documentation identity and wording only; implementation, runtime,
migration, database, environment, role, logger/provider, and deployment evidence
remain external requirements. PR-11 remains `accepted limitation`, PR-17 remains
`deferred to later stage`, CL-35 and PR-07 remain `decision recorded; fresh review
acceptance required`, and class 1 remains `OPEN PENDING FRESH REVIEW`.

### Revision 10.6 — documentation-only NEW-09 locking-privilege correction

Revision 10.6 is a documentation-only correction pass on 10.5. It preserves all
earlier revision records, the original NEW-08 classification ambiguity, the
`prune-auth-data.mjs` future requirement, and every RV/CL/PR identifier and
disposition. It claims no implementation, migration, function creation, grant,
role provisioning, script, test, runtime observation, or deployment change.

| Finding | Previous 10.5 contradiction | Corrected 10.6 contract | Section | Disposition / verification |
| --- | --- | --- | --- | --- |
| **NEW-09** (identity preserved) | §4.1 and §19 had the bootstrap CLI itself execute `users FOR KEY SHARE` and `platform_roles FOR KEY SHARE`, but §18.5 granted `buildora_bootstrap` only `SELECT` on those tables and `INSERT` on `user_platform_roles`. PostgreSQL requires `UPDATE` privilege on at least one column in addition to `SELECT` for every `FOR KEY SHARE` locking read, so the documented CLI could not acquire its documented locks. | The same ordered locks and idempotent insert are executed inside one narrow `SECURITY DEFINER` function owned by a dedicated `NOLOGIN` definer role with only the minimum locking/insert privileges. The bootstrap login role connects with `buildora_bootstrap` and has only `EXECUTE` on the function; no direct `UPDATE`/`DELETE` (indeed no direct table DML) is granted to it. The fixed `search_path`, schema-qualified objects, revoked `PUBLIC` execution, deterministic user → role → insert order, canonical email, `ACTIVE`-user check, seeded `SUPER_ADMIN` check, `ON CONFLICT ... DO NOTHING`, and all exit codes are specified. The runtime role keeps `SELECT` only on `user_platform_roles`. | §4.1, §18.5, §19, §20 L5/F9, §22, §24 | `documentation correction only`; function, grants, role provisioning, CLI behavior, and concurrency evidence remain external. No architecture approval is claimed. |

No NEW identifier was added or repurposed. NEW-09 remains the single record for
this finding; the separate `prune-auth-data.mjs` addition is still outside it.
No RV/CL/PR row was renumbered or given a new disposition, and the historical
NEW-08 source-review classification note above is left exactly as recorded.
Class 1 remains `OPEN PENDING FRESH REVIEW`; implementation remains **NOT
APPROVED**.

### Revision 10.7 — documentation-only NEW-09 ownership and privilege correction

Revision 10.7 is a documentation-only correction pass on 10.6. It preserves all
earlier revision records, the original NEW-08 classification ambiguity, the
`prune-auth-data.mjs` future requirement, every RV/CL/PR identifier and
disposition, and the entire NEW-09 lock/CLI design. It claims no implementation,
migration, function creation, grant, role provisioning, script, test, runtime
observation, database change, or deployment change.

| Finding | Previous 10.6 contradiction | Corrected 10.7 contract | Section | Disposition / verification |
| --- | --- | --- | --- | --- |
| **NEW-09** (identity preserved) | §18.5 created `public.grant_bootstrap_super_admin(text)` under one role, revoked `CREATE` from the intended `NOLOGIN` owner, then executed `ALTER FUNCTION ... OWNER TO buildora_bootstrap_definer`. An ordinary non-superuser provisioning role cannot do that: it needs ownership of the function, `SET ROLE` ability to the new owner, and `CREATE` on the schema for the new owner. The same section also granted table-wide `UPDATE` on `users` and `platform_roles`, broader than PostgreSQL's `FOR KEY SHARE` privilege rule requires. | An explicit `<dba_admin>` DBA/provider identity creates the function and executes the transfer; temporary `GRANT ... WITH SET TRUE, INHERIT FALSE` and temporary `GRANT CREATE ON SCHEMA public` make the transfer valid without a superuser, and both are revoked immediately afterward. The final owner is `NOLOGIN` with `USAGE` on `public`, column-scoped `SELECT` on read columns, `UPDATE (updated_at)` on each locked table, and column-scoped `INSERT` on `user_platform_roles`; it has no permanent `CREATE`/DDL, no `DELETE`, no unrelated tables, no role membership, and no login. `PUBLIC EXECUTE` remains revoked and only `buildora_bootstrap` has `EXECUTE`. All lock ordering, function behavior, idempotency, exit codes, output rules, and the runtime `SELECT`-only grant are unchanged. | §4.1, §18.5, §19, §20 L5/F9, §22, §24 | `documentation correction only`; function creation, ownership transfer, grants, CLI behavior, and concurrency evidence remain external. No architecture approval is claimed. |

No NEW identifier was added or repurposed. NEW-09 remains the single record for
this finding; the separate `prune-auth-data.mjs` addition is still outside it.
No RV/CL/PR row was renumbered or given a new disposition, and the historical
NEW-08 source-review classification note above is left exactly as recorded.
Class 1 remains `OPEN PENDING FRESH REVIEW`; implementation remains **NOT
APPROVED**.

### Revision 10.8 — documentation-only NEW-09 atomic ACL and search-path correction

Revision 10.8 is a documentation-only correction pass on 10.7. It preserves all
earlier revision records, the original NEW-08 classification ambiguity, the
`prune-auth-data.mjs` future requirement, every RV/CL/PR identifier and
disposition, and the entire NEW-09 lock, CLI, ownership, and column-grant
design. It claims no implementation, migration, function creation, grant, role
provisioning, transaction execution, script, test, runtime observation, database
change, or deployment change.

| Finding | Previous 10.7 contradiction | Corrected 10.8 contract | Section | Disposition / verification |
| --- | --- | --- | --- | --- |
| **NEW-09** (identity preserved) | §18.5 created the privileged `SECURITY DEFINER` function and revoked the default `PUBLIC EXECUTE` only after ownership transfer and temporary-privilege cleanup. In autocommit execution that could leave a committed function executable by `PUBLIC`. The pinned search_path was `pg_catalog, public`, which did not explicitly place `pg_temp` last. | One explicit transaction covers the complete bootstrap-definer provisioning sequence: role creation, column/role grants, function creation, immediate `PUBLIC EXECUTE` revocation, ownership transfer, the definer-context `EXECUTE` grant to `buildora_bootstrap`, temporary schema/membership revocation, and only then `COMMIT`. Any failure rolls back completely. The function's `search_path` is exactly `pg_catalog, public, pg_temp`; application objects remain schema-qualified. Final owner, definer column grants, lock order, function behavior, idempotency, exit codes, output rules, and runtime `SELECT`-only grant are unchanged. | §18.5, §19, §20 L5/F9, §22, §23, §24 | `documentation correction only`; function creation, transaction execution, ownership transfer, grants, CLI behavior, and concurrency evidence remain external. No architecture approval is claimed. |

No NEW identifier was added or repurposed. NEW-09 remains the single record for
this finding; the separate `prune-auth-data.mjs` addition is still outside it.
No RV/CL/PR row was renumbered or given a new disposition, and the historical
NEW-08 source-review classification note above is left exactly as recorded.
Class 1 remains `OPEN PENDING FRESH REVIEW`; implementation remains **NOT
APPROVED**.

### Revision 10.9 — documentation-only NEW-09 atomic public-schema ACL correction

Revision 10.9 is a documentation-only correction pass on 10.8. It preserves all
earlier revision records, the original NEW-08 classification ambiguity, the
`prune-auth-data.mjs` future requirement, every RV/CL/PR identifier and
disposition, and the entire NEW-09 lock, CLI, ownership, column-grant,
atomic-provisioning, and search-path design. It claims no implementation,
migration, function creation, grant, role provisioning, transaction execution,
schema ACL change, script, test, runtime observation, database change, or
deployment change.

| Finding | Previous 10.8 contradiction | Corrected 10.9 contract | Section | Disposition / verification |
| --- | --- | --- | --- | --- |
| **NEW-09** (identity preserved) | The 10.8 transaction made the `SECURITY DEFINER` function visible at `COMMIT`, but `REVOKE ALL ON SCHEMA public FROM PUBLIC` remained a separate step **after** `COMMIT`. A committed function could therefore be visible before the `public` schema ACL required by its pinned `search_path` was hardened. | `REVOKE ALL ON SCHEMA public FROM PUBLIC` is a mandatory statement **inside** the same provisioning transaction, before `CREATE FUNCTION` and before `COMMIT`. No required post-`COMMIT` schema ACL step remains; the transaction cannot commit while `PUBLIC` retains `CREATE` on `public`. Explicit `USAGE` grants for `buildora_app`, `buildora_pruner`, `buildora_bootstrap`, and `buildora_bootstrap_definer`, the schema owner's privileges, and the 10.7 ownership transfer are preserved. Every schema on the approved `SET search_path = pg_catalog, public, pg_temp` is trusted and cannot be modified by untrusted roles at commit; `public` is not removed from the path. A failure before `COMMIT` rolls back the schema ACL with the function, ownership, ACLs, membership, and temporary privileges. Lock order, function body, CLI exit codes, and output rules are unchanged. | §18.5, §19, §20 L5/F9, §22, §23, §24, §25 | `documentation correction only`; schema ACL, transaction, function, grant, CLI, and concurrency evidence remains external. No architecture approval is claimed. |

Cumulative NEW-09 corrections recorded for this identity: **10.6** moved the
ordered `users FOR KEY SHARE` → `platform_roles FOR KEY SHARE` → idempotent
insert into the narrow SECURITY DEFINER function; **10.7** added valid
non-superuser ownership transfer and column-level `UPDATE (updated_at)`
privileges; **10.8** made function/ACL provisioning atomic with immediate
`PUBLIC EXECUTE` revocation and a pinned `pg_temp`-last search_path; **10.9**
includes the `public` schema `PUBLIC`-ACL hardening before `COMMIT`, so the
search path is trusted at the atomic visibility boundary. No NEW identifier was
added or repurposed, no RV/CL/PR row changed disposition, and the NEW-08 note
above is left exactly as recorded. Class 1 remains `OPEN PENDING FRESH REVIEW`;
implementation remains **NOT APPROVED**.

### Revision 10.10 — documentation-only NEW-09 public-schema trust-boundary verification correction

Revision 10.10 is a documentation-only correction pass on 10.9. It preserves all
earlier revision records, the original NEW-08 classification ambiguity, the
separate `prune-auth-data.mjs` requirement, every RV/CL/PR identifier and
disposition, and the entire NEW-09 lock, CLI, ownership, column-grant,
transaction, ACL-placement, and search-path design. It claims no implementation,
migration, function creation, grant, role provisioning, transaction execution,
schema ACL change, script, test, runtime observation, database query, database
change, or deployment change.

| Finding | Previous 10.9 verification gap | Corrected 10.10 contract | Section | Disposition / verification |
| --- | --- | --- | --- | --- |
| **NEW-09** (identity preserved) | 10.9 moved `REVOKE ALL ON SCHEMA public FROM PUBLIC` inside the provisioning transaction, but its verification checked the `PUBLIC` ACL for `CREATE` only, used `aclexplode(n.nspacl)` without a null-ACL fallback, and checked effective `CREATE` for only four named roles. Revoking from `PUBLIC` does not revoke direct grants to named roles, and inherited membership or `SET ROLE` paths were not fully enumerated, so the broader "no untrusted role can modify a search-path schema" contract was not established. | The trusted DDL principals are explicit: the documented schema owner / `buildora_migrator` where applicable, the explicitly identified `<dba_admin>` or provider-managed administrative identity where it legitimately requires schema DDL, and any other principal only if its DDL responsibility is explicitly documented and reviewed. The `PUBLIC` ACL check uses `aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner)))`, checks every privilege type, and expects no `PUBLIC` privilege rows. All database roles are enumerated with `has_schema_privilege(role_oid, 'public', 'CREATE')`, including inherited membership; the expected set is restricted to the reviewed trusted DDL principals. Direct and transitive membership/`SET` paths are inspected using provider-supported semantics, with limitations recorded as external evidence. The 10.9 transaction placement, immediate function `PUBLIC EXECUTE` revoke, non-superuser ownership transfer, temporary privilege revocations, explicit `USAGE` grants, final definer privileges, exact search path, function body, lock order, CLI behavior, exit codes, and output rules are unchanged. No new grant or revoke is introduced to solve the finding. | §18.5, §19, §20 L5/F9, §22, §23, §24, §25 | `documentation correction only`; catalog ACL, role-membership, transaction, function, grant, CLI, and concurrency evidence remains external. No architecture approval is claimed. |

Cumulative NEW-09 corrections recorded for this identity: **10.6** moved the
ordered `users FOR KEY SHARE` → `platform_roles FOR KEY SHARE` → idempotent
insert into the narrow SECURITY DEFINER function; **10.7** added valid
non-superuser ownership transfer and column-level `UPDATE (updated_at)`
privileges; **10.8** made function/ACL provisioning atomic with immediate
`PUBLIC EXECUTE` revocation and a pinned `pg_temp`-last search_path; **10.9**
included the `public` schema `PUBLIC`-ACL hardening before `COMMIT`; **10.10**
identifies the reviewed trusted DDL principals and verifies all effective
`CREATE` holders, `PUBLIC` ACL privileges with a null-ACL fallback, and
membership/`SET` paths. No NEW identifier was added or repurposed, no RV/CL/PR
row changed disposition, and the NEW-08 note above is left exactly as recorded.
Class 1 remains `OPEN PENDING FRESH REVIEW`; implementation remains **NOT
APPROVED**.

---

## 24. Traceability matrix

| Finding | Severity | Revision 9 Location | Revision 10 Location | Resolution | Verification |
| --- | --- | --- | --- | --- | --- |
| H1 | High | §18.1 (steps 4-7) | §18.1 (rewritten), §1 rows 14-16, §6.18 | `--create-only` → append → review → `migrate deploy` → verify; applied migrations immutable; count excludes `_prisma_migrations` | Migration test: 18 application/infrastructure tables, predicates, enum, checksum, empty managed-schema diff (§18.7) |
| H2 | High | §8, §12.8 | §8 (new subsection), §12.8, §12.9, §4.1 rule 10 | Remaining-owner guard with the departing user excluded, atomic abort | 6 integration cases + rowCount assertions |
| H3 | High | §10 (reactivation step) | §10, §14 | Conditional `UPDATE ... WHERE status = 'SUSPENDED'`, rowCount = 1 | Source-state table + concurrent reactivation test |
| H4 | High | §4.1, §11 | §11.4, §11.5, §4.1 flow/matrix tables, §14 | Access-granting lock sequence for all role/grant writes | Statement order + two-phase blocking + immutability cases |
| H5 | High | §9 (resend) | §9 (eligibility table + pseudocode), §14 | `INVITED`-only resend with unconsumed/unrevoked link; no token/email on rejection | Per-cell table test + unchanged-row assertions |
| M1 | Medium | §12.5, §12.1 | §12.5.1, §12.1, §14 | Route-scoped `@AllowRevokedSession()`; bounded idempotency | 200/200, `logout-all` 200/401, strict other routes |
| M2 | Medium | §12.6, §15 | §12.10, §6.18, §18.4.4 | Edge WAF (external) + PostgreSQL store + DB invariants | Two-instance shared counters, dimension tests, fail-closed 503 |
| M3 | Medium | §12.1 | §12.1 (transport/CSRF table), §14, §15, §24 external actions | HttpOnly/Secure/Strict cookie, no Domain, Origin + CSRF, CORS allowlist; explicit `AUTH_REFRESH_COOKIE_ENABLED=true` in production with its CSRF dependencies. The CSRF token delivery is superseded by F1/10.2: the token is body-delivered and server-derived, not a cookie. | Cookie attribute, CSRF, mixed-credential, non-browser tests; deployment evidence for the production values |
| M4 | Medium | §6.9, §11 | §6.9, §11.3, §5, §6.17 | System roles and grants immutable; OWNER grants not exposed | 3×4 table test → 409 + zero rows; audit event |
| M5 | Medium | §13 | §13 (matrix + gate bullet), §4.1, §14 | All tenant writes gated on `PENDING`/`ACTIVE` under the vendor lock | Status × operation matrix + suspension race |
| M6 | Medium | §12 (DTO bounds only) | §12.5.2, §15, §14 | 12–128 code points, NFC, no trim, no composition, pre-hash cap | 11/12/128/129, NFC/NFD, 10 MB body, no hash on reject |
| M7 | Medium | §6.1 ("future admin") | §12.9, §6.1, §14, §20 | Platform suspend with unconditional mutex; reactivation rechecks the target and conditionally updates it (refined in 10.4 to actor + target `users FOR UPDATE`) | M7 case set + lock-order/blocking/concurrency tests |
| M8 | Medium | §12.4 | §12.4 (options table + client contract), §6.17 | Strict reuse detection, no grace window, mandatory single-flight | Parallel refresh, retry, lost response, isolation |
| L1 | Low | §6.2, §18.4.3 | §6.2, §18.1, §18.4.3, §20 | `@@index([absoluteExpiresAt])` | Migration assertion + representative-data `EXPLAIN` after `ANALYZE`; equivalent plans accepted |
| L2 | Low | §14 (error list/mapping) | §14 | Remove `TOKEN_EXPIRED`, add `ACCESS_TOKEN_EXPIRED` (401) | Code list test + expired-JWT E2E |
| L3 | Low | §4 (email row), §6.5 | §4.2, §6.5, §6.7, §18.1 | One canonicalization policy + CHECK on three tables | Unit table + SQL CHECK rejection + case-duplicate 409 |
| L4 | Low | §6.17, §18.4.1, decision 24 | §6.17, §18.4.1, §18.4.5, §15 | 365-day retention, allow-listed metadata, minimal PII | Cutoff prune test + allow-list test + SetNull test |
| L5 | Low | §19 | §19 | Idempotent CLI with explicit exit codes | Double-run + 2/3/4/5 exit tests |
| L6 | Low | §20 (observer, unspecified) | §20 (evidence protocol) | `buildora_observer` with `pg_read_all_stats` only, no `pg_monitor`, no superuser | `rolsuper=false`, `pg_read_all_stats` held, `pg_monitor` absent, stats readable, domain read 42501 |

### Revision 10.2 findings (F1–F11)

| Finding | Severity in review | Location in 10.2 | Resolution / explicit deferral | Verification |
| --- | --- | --- | --- | --- |
| F1 CSRF split-origin token flow | Medium | §12.1, §12.2, §12.4, §12.5, §14 | Token derived server-side from session + refresh-token id, returned in login/refresh body, recoverable via `GET /auth/csrf`; no CSRF cookie; refresh never depends on an unrecoverable token; refresh token never exposed to JS. Split-origin caveat and same-site recommendation stated. | M3 + F1 regression: reload recovery, stale token → 403, no refresh token in body. |
| F2 Last active platform administrator | Medium | §4.1, §12.8, §12.9, §14, §18.6 | Invariant, unconditional `platform_roles` mutex after `users`/`vendors`, `409 LAST_PLATFORM_ADMIN`, break-glass procedure with two-person approval, existing account, no auth bypass, operational audit. | F2 regression: suspend/deactivate sole holder → 409; concurrent administrators → one wins; statement order for level 2b and M7 race cases. |
| F3 `rate_limit_counters` migration safety | Medium | §6.18, §18.1, §18.7 | Externally managed Prisma 7 table; `@@ignore` rejected as insufficient; create-only review for every migration; CI destructive guard over all migration files; drift diff; fallback documented. | F3 regression: synthetic drop rejected; create-only no table DDL; empty managed diff; column precision/default and `counter >= 0` CHECK verified from the database. |
| F4 Vendor suspension scope mismatch | Medium | §13, §14, §20, §21, §24 | Vendor suspend/reactivate **deferred**; false M7 claim removed; user suspension ≠ vendor suspension; §13 gate still applies to any `SUSPENDED` row; reviewed DBA runbook as external action. | F4 regression: no vendor route; user suspension leaves vendor status; seeded suspension blocks writes. |
| F5 `ipAddress` type consistency | Low | §6.2, §6.17, §18.1, §18.4.5 | Both `sessions.ip_address` and `security_events.ip_address` are `inet`; `net.isIP()` validation; host-only CHECK; no contradictory `varchar(45)` claim. | F5 regression: `udt_name = 'inet'`; prefix rejected; IPv6 round-trip. |
| F6 Email normalization parity | Low | §4.2, §6.1, §6.5, §6.7, §18.1, §20 | ASCII-only acceptance, explicit `asciiLower()` mirrored by SQL `translate()`, no Unicode normalization, 254/64-octet limits, A-label domains, 63-octet per-label limit, shared function, deterministic `C` collation on all three email columns, canonical/ASCII/shape CHECKs. | L3 + F6 parity vectors under production and an alternate locale: application/SQL outputs identical; non-ASCII and overlong labels rejected by API and SQL; case duplicate → 409; A-label accepted; unique-index collation asserted. |
| F7 Reactivation timestamp consistency | Low | §6.1, §12.8, §12.9, §18.1 | `SUSPENDED → ACTIVE` rechecks the locked target status, then clears both `suspendedAt` and `deactivatedAt`; 10.4 refines the mutex to actor + target `users FOR UPDATE`; `users_status_timestamps` CHECK makes an inconsistent `ACTIVE` row unrepresentable; audit limitation stated. | F7 regression: both null after transition; blocking/concurrent reactivation; direct SQL inconsistent row → 23514. |
| F8 Retention query indexes | Low | §6.2, §6.7, §6.17, §18.1, §20 | Added `security_events(created_at)` and partial `vendor_invitations(revoked_at)`; explicitly no `sessions(revoked_at)`; `EXPLAIN` verification with representative data, selectivity, `ANALYZE`, and cost settings. | F8 regression: migration assertion plus semantically equivalent plans; no fixed node-shape requirement. |
| F9 Database role provisioning | Low | §18.5, §19, §20 L5/F9, §22, §23, §24, §25 | Four roles in the original F9 record with owner/runtime/pruner/observer separation, plus the `buildora_bootstrap` login role and `NOLOGIN` definer requirement; least-privilege column grants, narrow `SECURITY DEFINER` function, atomic non-superuser provisioning transaction with immediate `PUBLIC EXECUTE` revocation, pinned `pg_temp`-last search_path, temporary privileges revoked, in-transaction `public` schema `PUBLIC`-ACL hardening before function creation so the pinned search path is trusted at commit, no post-`COMMIT` ACL step, explicit trusted DDL principals, all-role effective-`CREATE` and membership/`SET`-path verification with a null-ACL fallback for every `PUBLIC` privilege type, rotation and revocation, illustrative SQL, provider-mapping caveat. Provisioning remains external. | F9 regression: runtime not owner/cannot DDL; pruner cannot read users; runtime has `SELECT` only on `user_platform_roles`; bootstrap has no direct table DML and only function `EXECUTE`; definer is `NOLOGIN` with no `DELETE`/DDL, no final schema `CREATE`, no role membership, and only the §18.5 column grants; temporary provisioning privileges are revoked; no committed `PUBLIC EXECUTE` window; failed provisioning rolls back completely including the schema ACL; the null-ACL-fallback `PUBLIC` ACL query returns no privilege rows; enumerated effective `CREATE` on `public` is restricted to the documented trusted DDL principals while `buildora_app`/`buildora_pruner`/`buildora_bootstrap`/`buildora_bootstrap_definer` retain explicit `USAGE`; membership/`SET` paths show no untrusted route to `CREATE`; no committed function visibility while `PUBLIC` or an untrusted role can modify a search-path schema; `prosecdef = true`; exact `search_path = pg_catalog, public, pg_temp`; provider `SET` limitation recorded as external evidence. |
| F10 HTTP response contract consistency | Low | §12.1, §12.2, §12.4, §14 | One contract for browser and non-browser login/refresh/logout/CSRF/error; browser body never contains refresh token; non-browser body never contains CSRF token. | F10 regression: body-schema snapshot for both transports; error codes. |
| F11 MFA / step-up scope | Low | §12.11, §21, §24 | **Deferred** with explicit risk, compensating controls, later-stage requirements, and a production gate (MFA stage or written risk acceptance). No MFA claimed. | F11 regression: no MFA route/code; documentation check. |

### Revision 10.3 corrections (D1–D6)

| Correction | Severity in review | Location in 10.3 | Documentation status | Verification / residual condition |
| --- | --- | --- | --- | --- |
| D1 credential redaction | High | §12.5.2, §20, §24 | Redaction requirement expanded; no runtime exposure claim. | Implementation-level Pino/serializer audit and log-capture evidence remain external before production. |
| D2 `users.status` writer locking | Medium | §4.1, §6.1, §12.9, §20, §21 | Reactivation now rechecks the locked target status and uses a conditional update; 10.4 refines the mutex to actor + target `users FOR UPDATE` in one statement. | M7 blocking/concurrency specification; not executed. |
| D3 platform-administrator mutex | Medium | §4.1, §12.8, §12.9, §18.6, §20 | One unconditional mutex policy for deactivation/suspension; future role changes lock the before-and-after grant set. | F2/M7 statement-order and race cases; not executed. |
| D4 Prisma/DDL mismatch | Medium | §6.18, §18.1, §18.7 | `RateLimitCounter` and raw DDL now share the same precision, default, nullability, and database-only CHECK contract. | Information-schema verification specified for the first migration; not executed. |
| D5 DNS label limit | Low | §4.2, §18.1, §20 | 63-octet per-label rule and three shape CHECKs specified with application/database parity vectors. | L3/F6 vectors to be executed against a real database after the migration exists. |
| D6 revision-history contradiction | Medium | §25 | Chronology corrected; no F6 design change. | Document review only; no runtime verification applicable. |

### Revision 10.4 traceability (RV-01–RV-26, CL-01–CL-40, PR-01–PR-17)

This subsection is added without deleting or rewriting the H/M/L, F, or D tables
above. **RV-01–RV-26 are the blocking findings from the independent review of
revision 10.3. CL-01–CL-40 and PR-01–PR-17 are newly assigned 10.4 traceability
keys for consolidated clarifications and potential risks; they are not claimed to
be verbatim reviewer identifiers.** Every row records a documentation disposition
only. No row is evidence of implementation, migration, test passage, logger
inspection, provider configuration, role provisioning, environment verification,
or architecture approval. Class 1 remains `OPEN PENDING FRESH REVIEW`.

#### RV-01–RV-26 blocking findings

| ID | Blocking finding (authoritative map) | 10.4 documentation resolution | Location | Status |
| --- | --- | --- | --- | --- |
| RV-01 | Reset/verification token race | Issuance and consumption lock the owning `users` row, re-read `users.status`, reject blocked states, revoke live tokens on login reactivation, and require `rowCount = 1`. | §6.4, §12.6, §12.7, §12.8, §20 | `resolved by documentation clarification`; acceptance criteria are specifications only. |
| RV-02 | Administrative reactivation actor race | Reactivation locks actor + target `FOR UPDATE` in ascending id order, revalidates actor `ACTIVE` and `platform.user.manage` under the locks, rechecks target `SUSPENDED`, and requires `rowCount = 1`. | §4.1, §12.9, §20 | `resolved by documentation clarification`; no race test was executed. |
| RV-03 | Status transition contradiction | Direct `INACTIVE → ACTIVE` is credential login only; administrative restoration is `INACTIVE → SUSPENDED → ACTIVE`; administrative reactivation is `SUSPENDED → ACTIVE` only. | §6.1, §12.8, §12.9, §20 | `resolved by documentation clarification`. |
| RV-04 | Missing `INVITED → REMOVED` | §6.6 is complete and cancellation writes `INVITED → REMOVED` under a source-state predicate, with the documented `200 { cancelled: true }` idempotent exception for an already-`REMOVED` membership after invitation pruning; expiry alone does not remove a membership. | §6.6, §9, §14, §20 | `resolved by documentation clarification`. |
| RV-05 | Source-state predicate vs pseudocode | Every membership lifecycle write names its exact source state and requires exactly one affected row except the documented cancellation idempotency case; stale source states otherwise return `409 MEMBERSHIP_STATE_INVALID`. | §4.1, §6.6, §9, §10 | `resolved by documentation clarification`. |
| RV-06 | Role assignment target state | Role/grant writes require a locked `ACTIVE` target membership and a conditional claim; no grant is written for `INVITED`, `SUSPENDED`, or `REMOVED`. | §6.6, §10, §11 | `resolved by documentation clarification`. |
| RV-07 | Vendor read containment | Authoritative gate: `SUSPENDED` vendors are readable; `INACTIVE` vendors are tenant-invisible with `404 VENDOR_NOT_FOUND`; `POST /vendors` is the sole creation exception. | §8, §13, §14, §20 | `resolved by documentation clarification`; the recovered proposal that blocked `SUSPENDED` reads was rejected. |
| RV-08 | Rate-limit table omissions/mislabeled dimensions | §12.10 includes IP, actor, target, and resource dimensions for every listed endpoint; §6.18 uses `window_expires_at <= $1` for logical rate-limit window expiry and §18.4.4 uses `window_expires_at <= $1` for physical counter pruning; §18.4.4 separately notes that other temporary artifacts use logical `expires_at <= $1` and security events use `created_at < $1`. | §6.18, §12.10, §18.4.4, §18.4.5 | `resolved by documentation clarification`. |
| RV-09 | Fail-closed credential endpoints | Every credential and invitation endpoint is explicitly listed as fail-closed with `503 SERVICE_UNAVAILABLE` on limiter store failure. | §12.10, §22 | `resolved by documentation clarification`; no limiter failure was induced. |
| RV-10 | D1 redaction gaps | Deny-by-default matrix covers endpoints, headers/aliases, body aliases, and response aliases; no runtime logger audit is claimed. | §12.5.2, §16, §20 | `resolved by documentation clarification`; implementation audit remains external. |
| RV-11 | `ConsoleEmailProvider` action-link logging | Console provider output is limited to safe metadata; action links, URLs, raw tokens, and hashes are never logged. | §16 | `resolved by documentation clarification`. |
| RV-12 | Stale invitation error code | The authoritative §9 contract uses operation-specific maps: invalid/non-current/revoked/pruned → `404 INVITATION_INVALID`; expired current → `400 INVITATION_EXPIRED`; consumed → `409 INVITATION_ALREADY_ACCEPTED`; acceptance with `ACTIVE`/`SUSPENDED` → `409 ALREADY_MEMBER` and `REMOVED` → `404 INVITATION_INVALID`; resend and other stale source states → `409 MEMBERSHIP_STATE_INVALID`. | §9, §14 | `resolved by documentation clarification`. |
| RV-13 | Invalid prune SQL ordering | Parameterized batch statements use `ORDER BY id LIMIT $batch FOR UPDATE SKIP LOCKED` with the eligibility predicate outside the subquery; expired counters use `window_expires_at <= $1`. | §18.4.3, §18.4.4, §20 | `resolved by documentation clarification`; SQL was not executed. |
| RV-14 | Undefined DDL break-glass | Break-glass authorizes only the reviewed `buildora_bootstrap` function call whose DML is `INSERT ... ON CONFLICT DO NOTHING`; runtime roles have no DDL and no migration role is used as a bypass. | §18.5, §18.6, §19 | `resolved by documentation clarification`. |
| RV-15 | Composite-ID seed upsert | `platform_role_permissions` uses composite-identity `upsert`; keyed catalogs use key-based `upsert`; second seed runs add no rows. | §19 | `resolved by documentation clarification`. |
| RV-16 | External-table fallback conflict | The external DDL contract is preserved; any mapped-model fallback is a reviewed joint amendment and never permits Prisma DDL on `rate_limit_counters`. | §6.18, §18.1, §18.7 | `resolved by documentation clarification`. |
| RV-17 | Already-`INACTIVE` platform suspension | Suspension of an `INACTIVE` user is idempotent, sweeps artifacts, never writes `INACTIVE → ACTIVE`, and keeps the two-step administrative path. | §6.1, §12.9, §20 | `resolved by documentation clarification`. |
| RV-18 | Last-owner concurrency test | Both lock-acquisition orders are specified in §20: removal-first (`vendors FOR UPDATE` first) → removal succeeds, deactivation returns `409 LAST_VENDOR_OWNER`, and A remains the sole active owner; deactivation-first (`users FOR UPDATE` first) → deactivation succeeds, removal returns `409 LAST_VENDOR_OWNER`, and B remains the sole active owner. Exactly one operation succeeds, one active owner remains, and no `40P01` or partial changes occur. | §20 | `resolved by documentation clarification`; specification only. |
| RV-19 | Reset/password-change race test | Exactly one operation succeeds; reset-first → loser `401 INVALID_CREDENTIALS`, password-change-first → loser `400 INVALID_TOKEN`; stale reset/refresh/access artifacts are revoked and no old password authenticates afterwards. | §20 | `resolved by documentation clarification`; specification only. |
| RV-20 | Stale §24 classification | Class 1 is `OPEN PENDING FRESH REVIEW`; no earlier “no blocker” statement closes it. | §23, §24, §25 | `resolved by documentation clarification`; fresh review required. |
| RV-21 | Removal-vs-transfer lock order | Removal takes `vendors` first and never level 1; transfer/addition take actor + target `users` ascending before `vendors` then `vendor_members`. | §8, §20 | `resolved by documentation clarification`. |
| RV-22 | Multi-vendor deactivation guarded set | The guarded set is all vendors where the user holds an `ACTIVE` membership, locked in ascending id order; any last-owner violation rolls back all vendors. | §8, §12.8, §20 | `resolved by documentation clarification`. |
| RV-23 | Migration before migration role | `buildora_migrator` and its explicit grants precede step 1; `migrate deploy` runs only as that role; `_prisma_migrations` is never granted to runtime roles. | §18.5, §22 | `resolved by documentation clarification`; provisioning remains external. |
| RV-24 | Observer created too late | `buildora_observer` is a prerequisite to the real-DB concurrency suite and is created as a harness role, not a migration. | §20, §22 | `resolved by documentation clarification`; provisioning remains external. |
| RV-25 | Raw partial indexes unrepresented/unguarded | All three raw partial indexes are named, represented in §18.1, verified by predicate, and guarded against `DROP INDEX`, including `CONCURRENTLY`, `IF EXISTS`, and schema-qualified forms. | §18.1, §18.7, §20 | `resolved by documentation clarification`; CI evidence remains external. |
| RV-26 | Broad `ON ALL TABLES` grants | Runtime grants are explicit per table, exclude `_prisma_migrations`, contain no DDL, and grant no `GRANT OPTION` on domain tables. | §18.5, §22 | `resolved by documentation clarification`; grant evidence remains external. |

#### CL-01–CL-40 clarification dispositions

| ID | Clarification item | 10.4 treatment | Location | Disposition |
| --- | --- | --- | --- | --- |
| CL-01 | Email-provider production configuration | Credentials, sender, timeouts, retry policy, and redacted fallback evidence are external production requirements. | §15, §16, §22, §24 | `runtime or implementation verification` |
| CL-02 | Provider failure logging | Providers log safe metadata only; no action link, raw token, token hash, or response body. | §16 | `runtime or implementation verification` |
| CL-03 | Vendor/actor precedence | Vendor state is re-read under the vendor lock; blocked vendor state wins over actor state. | §8, §13 | `resolved by documentation clarification` |
| CL-04 | `POST /vendors` creation exception | Documented as the sole exception to the `INACTIVE` tenant-read gate. | §13, §14 | `resolved by documentation clarification` |
| CL-05 | Invitation cancellation idempotency | Idempotent only when membership is already `REMOVED`; an unrevoked expired invitation still performs `INVITED → REMOVED`. | §9, §14 | `resolved by documentation clarification` |
| CL-06 | Acceptance source-state predicate | Conditional `UPDATE ... WHERE status = 'INVITED'` with `rowCount = 1`. | §9, §10 | `resolved by documentation clarification` |
| CL-07 | Invitation error codes | Unknown/non-current/revoked/pruned is `404 INVITATION_INVALID`; expired current is `400 INVITATION_EXPIRED`. | §14 | `resolved by documentation clarification` |
| CL-08 | Verified actor email and enumeration exception | Scope of non-leakage is tenant/invitation IDs; the invitation-creation email oracle remains an accepted exception. | §8, §9, §12.10 | `resolved by documentation clarification` |
| CL-09 | Actor/target rate-limit dimensions | Tests must exercise actor and target dimensions without exceeding the independent IP cap. | §12.10, §20 | `runtime or implementation verification` |
| CL-10 | Self-target ownership wording | Transfer/co-owner self-target is rejected; self-removal remains legal only with another active owner. | §8, §12.8 | `resolved by documentation clarification` |
| CL-11 | Active-owner eligibility | Owner guards count `ACTIVE` users with `ACTIVE` memberships and owner roles. | §8, §12.8 | `runtime or implementation verification` |
| CL-12 | `SecurityEvent` retention | Conditional min-age verification when retention is enabled; `0` disables pruning. | §15, §18.4.5 | `runtime or implementation verification` |
| CL-13 | Durable OWNER history claim | `SecurityEvent` is bounded and not durable ownership history; qualified in §18.4.1. | §18.4.1, §18.4.5 | `runtime or implementation verification` |
| CL-14 | Fail-closed endpoint enumeration | Explicit endpoint list added to §12.10; no limiter failure was induced. | §12.10 | `resolved by documentation clarification` |
| CL-15 | Password code points | Validation and tests use Unicode code points, not UTF-16 length or bytes; library behavior still requires verification. | §12.5.2, §20 | `resolved by documentation clarification` |
| CL-16 | ERD invitation target label | `vendor_members ||--o{ vendor_invitations` is the invitation target relation, not `invited_by`. | §7 | `resolved by documentation clarification` |
| CL-17 | HMAC vs salted hash wording | Rate-limit keys use keyed HMAC-SHA256 with a managed secret. | §6.18 | `resolved by documentation clarification` |
| CL-18 | OWNER history preservation | Durable-history claim qualified; retention behavior still requires verification. | §18.4.1, §18.4.5 | `runtime or implementation verification` |
| CL-19 | Retention `0` verification | Conditional verification added for disabled pruning. | §15, §18.4.5 | `resolved by documentation clarification` |
| CL-20 | Invitation enumeration exception | Scope of §9 non-leakage narrowed and cross-referenced to the accepted exception. | §9, §12.10 | `resolved by documentation clarification` |
| CL-21 | “Byte-identical” response wording | Replaced with a stable error-envelope shape that differs only in documented `code`/`message` for `409 ALREADY_MEMBER` versus `404 USER_NOT_FOUND`; forgot-password `202` bodies remain identical. | §12.10, §12.6, §14, §20 H5 | `runtime or implementation verification` |
| CL-22 | Singular table name | Corrected to `INSERT INTO vendor_invitations (...) VALUES (...)`. | §9 | `resolved by documentation clarification` |
| CL-23 | `/auth/me` alias body | Documented as a named superset rather than an identical alias. | §14 | `runtime or implementation verification` |
| CL-24 | Undefined `error.details` | Response uses the existing envelope's `meta` object. | §14 | `resolved by documentation clarification` |
| CL-25 | `_prisma_migrations` verification scope | Statement narrowed to count/name queries; direct metadata reads remain explicit. | §18.1 | `runtime or implementation verification` |
| CL-26 | Platform endpoint idempotency wording | Only suspension is idempotent; reactivation of a non-`SUSPENDED` user returns `409 USER_STATE_INVALID`. | §14, §12.9 | `runtime or implementation verification` |
| CL-27 | Refresh error classification | Order is `INVALID_REFRESH_TOKEN` → `TOKEN_REUSE_DETECTED` → `SESSION_REVOKED` → `SESSION_EXPIRED`. | §12.4, §14 | `runtime or implementation verification` |
| CL-28 | Rate-limit test dimension correction | Actor dimension tested on authenticated invitation routes; target dimension tested on login/forgot-password canonical email; the independent IP cap remains below its limit. | §12.10, §20 | `runtime or implementation verification` |
| CL-29 | H2 case count ambiguity | Count stated explicitly; split deactivation and suspension outcomes. | §20, §23 | `runtime or implementation verification` |
| CL-30 | Unconditional mutex qualification | The mutex applies to status-changing suspensions; no-op sweeps are qualified. | §12.9, §20 | `resolved by documentation clarification` |
| CL-31 | Reactivation lock terminology | Membership actor `FOR KEY SHARE` distinguished from administrative target `FOR UPDATE`. | §4.1, §12.9, §21 | `runtime or implementation verification` |
| CL-32 | `security_event_type` enum naming | Test wording names the enum explicitly. | §18.1, §20 | `resolved by documentation clarification` |
| CL-33 | `mtime` as migration evidence | `mtime` is supplementary; checksum is authoritative. | §20 | `resolved by documentation clarification` |
| CL-34 | Email CHECK counts | Per-column canonical, ASCII, and shape CHECK names and counts are explicit. | §1, §4.2, §18.1, §25 | `resolved by documentation clarification` |
| CL-35 | `@AllowRevokedSession()` bypass scope | Recorded in the active specification: only `POST /auth/logout` bypasses the revoked-session check, and all other routes stay strict. Fresh review must accept the recorded decision; it is not an unresolved implementation choice. | §12.5.1, §14, §21 | `decision recorded; fresh review acceptance required` |
| CL-36 | Removal-vs-transfer lock order | Documented as non-cyclic: removal uses level 2 only; transfer uses levels 1 → 2 → 3. | §8, §20 | `resolved by documentation clarification` |
| CL-37 | Multi-vendor guarded set | Full set locked ascending; any last-owner violation aborts all vendors. | §8, §12.8, §20 | `resolved by documentation clarification` |
| CL-38 | Migrator role ordering | `buildora_migrator` precedes migration; explicit grants exclude metadata. | §18.5, §22 | `runtime or implementation verification` |
| CL-39 | Observer role ordering | Observer precedes concurrency suite; no superuser and no `pg_monitor`. | §20, §22 | `runtime or implementation verification` |
| CL-40 | Partial-index and grant guards | `DROP INDEX` guard and per-table grants specified; CI/grant evidence remains external. | §18.1, §18.5, §18.7, §22 | `runtime or implementation verification` |

#### PR-01–PR-17 dispositions

| ID | PR item | Required handling | Location in 10.4 | Disposition |
| --- | --- | --- | --- | --- |
| PR-01 | Code-point validation | Test Unicode code points, not UTF-16 units or bytes; 12/128 boundaries and emoji count. | §20 M6 | `runtime or implementation verification` |
| PR-02 | Per-email brute-force counter storage | HMAC-derived per-email key in `rate_limit_counters`; raw email never stored. | §20 `RateLimitStore`, M2 | `runtime or implementation verification` |
| PR-03 | Runtime role privileges | Explicit per-table grants only; no `ON ALL TABLES`; no runtime DDL. | §18.5, §20 F9/L6, §22 | `runtime or implementation verification` |
| PR-04 | Pruner `DELETE` / consumed invitations | Pruner has `DELETE` on retention targets only; consumed invitations are never deleted. | §18.5, §18.4.3, §20 | `runtime or implementation verification` |
| PR-05 | Rate-limit cleanup predicates | Assert exact `DELETE ... WHERE window_expires_at <= $1` predicate. | §18.4.4, §20 M2 | `runtime or implementation verification` |
| PR-06 | Exact retention SQL / parameterization | State all deletes with `$1` cutoffs and parameterized batches; no string interpolation. | §18.4.3, §18.4.5, §20 | `runtime or implementation verification` |
| PR-07 | Max-session LRU tie-breaking | Deterministic tie-break by `lastActiveAt`, `createdAt`, then session id is recorded in the active specification (decision 63). Fresh review must accept the recorded decision; it is not an unresolved implementation choice. | §6.2, §12.3, §20, §21 | `decision recorded; fresh review acceptance required` |
| PR-08 | Prisma/Neon collation/regex | Verify `COLLATE "C"`, ASCII bracket regex, Neon behavior, and alternate locale parity. | §20 L3/F6 | `runtime or implementation verification` |
| PR-09 | Partial-index drift | Guard raw partial indexes against `DROP INDEX`; verify predicates after deploy. | §18.1, §18.7, §20, §24 | `runtime or implementation verification` |
| PR-10 | Browser cross-tab refresh | Client single-flight per refresh token; no server grace window. | §12.4, §20 M3/M8/F1 | `runtime or implementation verification` |
| PR-11 | Accepted lost-refresh-response behavior | Lost rotation response ends the session; re-login is the documented outcome, not replay. | §12.4, §20 M8, §21 | `accepted limitation` |
| PR-12 | Email provider production config/fallback | External credentials, sender, timeouts, retry, and redacted fallback log evidence. | §15, §16, §22, §24 | `runtime or implementation verification` |
| PR-13 | Vendor read gate / `POST /vendors` exception | Authoritative tenant read gate documented; creation is the sole exception. | §8, §13, §14, §20 | `resolved by documentation clarification` |
| PR-14 | Response aliases / error envelope | Response aliases are banned; one error envelope is required. | §14, §20 F10 | `resolved by documentation clarification` |
| PR-15 | Refresh-token error classification | Single documented classification order for refresh failures. | §12.4, §14, §20 | `resolved by documentation clarification` |
| PR-16 | Migration/observer role ordering | Migrator before migration; observer before concurrency suite; app/pruner before runtime/pruning. | §18.5, §22, §24 | `runtime or implementation verification` |
| PR-17 | MFA/step-up and split-origin confirmations | Remain deferred; later stage or written risk acceptance/product decision. | §12.11, §21, §24, §25 | `deferred to later stage` |

None of these entries is evidence of implementation, migration, test passage,
role provisioning, provider configuration, logger inspection, environment state,
or architecture approval. They are traceability and disposition records only.

### Revision 10.5 traceability (NEW-01–NEW-23)

The NEW-01–NEW-23 keys retain the original independent-review identities.
§23's "Revision 10.5 — documentation-only NEW-01–NEW-23 correction pass" table
is the **single documentation-disposition record** for each key. This crosswalk
links each key to the active section and existing RV/CL/PR finding that still
carries any external verification requirement; it does not duplicate an
RV/CL/PR row or convert a documentation clarification into test evidence.

| NEW ID | Corrected area / active section | Existing §23/§24 record / residual evidence |
| --- | --- | --- |
| NEW-01 | Operation-specific invitation acceptance/resend/cancel error maps (§9, §14, §20 RV-12) | RV-12, CL-05, CL-07; runtime responses remain external evidence. |
| NEW-02 | Cancellation idempotency after invitation pruning (§6.6, §9, §14) | RV-04, RV-05, CL-05; §20 behavioral criteria remain specifications. |
| NEW-03 | Re-invitation source-state predicate (§6.6, §9, §10) | RV-04, RV-05; source-state behavior remains a §20 specification. |
| NEW-04 | Authoritative `meta` envelope and no `error.details` dependency (§8, §12.8, §12.9, §14) | CL-24, PR-14; implementation response shape remains external verification. |
| NEW-05 | Rate-limit route coverage for credential endpoints and invitation cancellation (§12.10, §14, §22) | RV-08, RV-09, CL-14, CL-28; WAF provisioning and limiter-failure evidence remain external. |
| NEW-06 | Suspension source-state contract (§6.1, §12.8, §12.9) | RV-03, RV-17, CL-26; behavioral criteria remain §20 specifications. |
| NEW-07 | Prisma external-table declaration and empty managed-schema diff gate (§1 decision 55, §6.18, §18.1, §18.7, §20 H1) | RV-16, F3; pinned-version spike, CI guard, and database verification remain external. |
| NEW-08 | Production email-provider guard (§15, §16, §24 external actions) | CL-01, PR-12; environment state remains unverified. |
| NEW-09 | Bootstrap CLI privilege boundary, `SECURITY DEFINER` locking function, and §18.5 ownership/privilege provisioning, including the 10.9 public-schema ACL correction and 10.10 trust-boundary verification correction (§4.1, §17, §18.5, §19, §20 L5/F9, §22, §23, §24, §25) | Cumulative corrections for the unchanged NEW-09 identity: **10.6** moved the ordered `users FOR KEY SHARE` → `platform_roles FOR KEY SHARE` → idempotent insert into the narrow function; **10.7** added valid non-superuser ownership transfer and column-level `UPDATE (updated_at)` privileges; **10.8** made function/ACL provisioning atomic with immediate `PUBLIC EXECUTE` revocation and pinned `pg_temp`-last `search_path`; **10.9** includes `REVOKE ALL ON SCHEMA public FROM PUBLIC` before `COMMIT`, so the `public` schema is trusted at the atomic visibility boundary; **10.10** identifies the only trusted DDL principals, enumerates every role's effective `CREATE` with `has_schema_privilege(role_oid, 'public', 'CREATE')`, checks all `PUBLIC` ACL privileges using `aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner)))`, and inspects membership/`SET` paths with provider limitations recorded as external evidence. F9, L5, RV-23, RV-26, CL-38, PR-03 are retained unchanged: F9 covers role/function/schema-ACL provisioning and verification, L5 the idempotent CLI and function boundary, and RV-23/RV-26/CL-38/PR-03 the separate migrator/runtime grant and ordering evidence. The original NEW-09 identity is preserved and `prune-auth-data.mjs` remains separate; disposition is `documentation correction only`, with implementation, function/grant, transaction, schema-ACL, role-membership, ownership-transfer, role, and database evidence external. |
| NEW-10 | Error-code catalog attribution (§14) | PR-14; domain-code implementation remains external verification. |
| NEW-11 | Plural mapped raw-SQL table names (§6.4, §9, §10) | CL-22; documentation-only correction; SQL execution is not claimed. |
| NEW-12 | ERD invitation target label (§7) | CL-16; documentation-only correction. |
| NEW-13 | `/auth/me` response shape as a named superset (§14) | CL-23; runtime response verification remains external. |
| NEW-14 | “Byte-identical” wording and accepted invitation enumeration trade-off (§12.10, §14, §21, §20 H5) | CL-08, CL-20, CL-21, H5; response evidence remains external. |
| NEW-15 | Revision 10.4 decision chronology, decisions 58–65 (§1, §23, §24, §25) | CL-35, PR-07, and PR-17 are separate decision/disposition records; no RV/CL/PR row was renumbered. |
| NEW-16 | CL-13/CL-18 §18.4.1 cross-references (§18.4.1, §18.4.5, §24) | CL-13, CL-18; retention verification remains external. |
| NEW-17 | H2 six-case count (§20 H2) | CL-29, RV-18; RV-18 outcomes are unchanged and concurrency execution remains external. |
| NEW-18 | Applied-migration checksum authority (§20 H1, §24 CL-33) | CL-33; migration execution remains external. |
| NEW-19 | Permission re-resolution under the vendor lock for access-reducing flows (§4.1, §8, §9, §10, §21) | CL-03, CL-36, RV-21, H4; behavioral criteria remain §20 specifications. |
| NEW-20 | `@AllowRevokedSession()` scope and LRU tie-break decisions recorded (§6.2, §12.3, §12.5.1, §14, §21) | CL-35, PR-07, M1; fresh-review acceptance remains required. |
| NEW-21 | Full deactivation guarded set (§1 decision 65, §4.1, §8, §12.8) | RV-22, CL-37; RV-18 outcomes are unchanged and behavior remains a §20 specification. |
| NEW-22 | Unicode code-point password bounds (§1 decision 50, §12.5.2, §15, §20 M6) | CL-15, PR-01; validation library behavior remains external verification. |
| NEW-23 | CL-28 actor/target test alignment with §20 M2 (§12.10, §20 M2, §24 CL-28) | CL-28, RV-08, RV-09; rate-limit test execution remains external. |

Each NEW identifier appears once in this crosswalk and once in §23's disposition
table. No NEW key is marked implemented, verified, architecture-approved, or
test-evidenced. “Documentation correction only” applies to the documentation
defect itself; RV/CL/PR items with runtime or implementation evidence remain
unverified. PR-11 remains `accepted limitation`, PR-17 remains `deferred to later
stage`, CL-35/PR-07 remain recorded decisions requiring fresh-review acceptance,
and class 1 remains `OPEN PENDING FRESH REVIEW`.

### Blocker classification (revision 10.2)

The independent review's descriptions were inconsistent about what blocks what.
Revision 10.2 therefore states a class for each **aspect** of a finding; the §23
table, the dispositions in §21, and the action lists below use the same classes
and conditions. A finding can appear in more than one class when its architecture
decision, its implementation/migration detail, and its operational evidence have
different timing.

| Class | Meaning | Findings in this class |
| --- | --- | --- |
| **1 — Architecture approval** | The document is internally inconsistent or a required decision is missing, so Stage 3 architecture cannot be approved. | **OPEN PENDING FRESH REVIEW.** D1–D6 were approval-delaying specification defects found in the 10.2.2 independent review, and RV-01–RV-26 were blocking findings in the 10.3 independent review. §23/§24 record the 10.4 corrections and §23/§24/§25 record the 10.5, 10.6, 10.7, 10.8, 10.9, and 10.10 documentation-only corrections, but no correction is an approval. Class 1 remains open until a fresh independent review of revision 10.10 is completed and explicitly closes it. CL-35 and PR-07 are recorded decisions that fresh review must accept, not missing decisions. D1's implementation audit remains a production condition, not a claim that runtime behavior is correct. |
| **2 — Implementation of the affected feature** | The architecture is decided; the feature cannot be built correctly until the cited section is followed. | F1 (browser auth), F2 (platform administration), F6 (registration/login), F7 (suspension/reactivation), F9 (pruner deployment), F10 (client contract). RV-04/RV-05/RV-06 (membership/role lifecycle), RV-07 (vendor read gate), RV-10/RV-11 (redaction/provider logging), RV-12 (invitation errors), and RV-13 (prune SQL) add implementation specifications. F4 only if vendor self-service containment is added to scope. |
| **3 — Before the next Prisma migration** | The schema/DDL detail must be correct before a migration is authored or applied. | F3 (external table, DDL contract, and guard), F5 (`inet`), F6 (canonical/ASCII/shape CHECKs using `translate()`, `C` collation, and the 63-octet label limit), F7 (`users_status_timestamps` and the D2 reactivation lock), F8 (the two retention indexes). RV-15 (seed identity), RV-25 (raw partial indexes and `DROP INDEX` guard), and RV-26 (explicit per-table grants excluding `_prisma_migrations`) add migration/role conditions. All are specified through 10.10 (which adds no DDL change); the condition is that implementation follows them. |
| **4 — Production launch** | The architecture is acceptable, but launch is blocked until operational evidence exists. | F1 split-origin support if that deployment is chosen; F2 (last-administrator invariant enforced wherever platform administration is available; break-glass evidence mandatory if the procedure is used); F3 (production migrations verified with the guard, including `DROP INDEX`, and an empty managed diff); F4 (vendor containment runbook, if containment is required for launch); F9 (database roles provisioned in dependency order with explicit per-table grants); F11 (MFA or a written risk acceptance for platform administration); D1 (logger/serializer audit and log-capture evidence); CL-01/PR-12 (email-provider production configuration and redacted fallback evidence); plus the existing WAF/retention/alert actions. |
| **5 — Non-blocking follow-up / technical debt** | Recorded, owned, and not a gate for approval or launch of the Stage 3 identity features. | F4 deferral, F6 ASCII-market product confirmation, F8 query-plan verification after representative data exists, F11 MFA as a later stage, break-glass audit-event gap (`PLATFORM_ROLE_CHANGED` absent), provider role-mapping exception. |

A finding may appear in more than one class only when the specific aspect and
condition are named; the §23 "Blocker class" column lists every applicable class
and the classes above name the residual aspect that remains after the
architecture decision. For example:

- F4 is class 5 for the identity release and class 4 only if self-service vendor
  containment is a launch requirement;
- F6 is class 2 for registration/login implementation, class 3 for the
  canonical/ASCII CHECKs and `C` collation in the next migration, and class 5 for
  product confirmation that ASCII markets are sufficient;
- F8 is class 3 for the two indexes in the next migration, class 5 for query-plan
  verification after representative data exists, and class 4 only if the plans
  regress;
- F11 is class 5 as deferred Stage 3 debt and class 4 for production platform
  administration.

### Open-decision classifications

| Open decision | Classification (revision 10.2) | Location |
| --- | --- | --- |
| `SecurityEvent` retention | **Resolved** — 365-day default, documented prune | §18.4.5, decision 24 |
| Email delivery latency budget | **Resolved as accepted trade-off** — bound enforced by validation; `maxDuration` requirement stated | §15, §16, §21 |
| Resend / reactivation state ambiguity | **Resolved** — eligibility tables and conditional updates | §9, §10 |
| Forgot-password residual timing signal | **Resolved as accepted residual risk** — floor + jitter, outbox out of scope | §12.6, §21 |
| Target email-verification requirement | **Resolved — retained** | §8, §21 |
| First-invitation serialization on the vendor row | **Resolved — retained** as the only guaranteed parent lock | §9, §21 |
| WAF / distributed rate limiting | **Resolved in design; external provisioning outstanding** | §12.10, §24 external actions below |
| Concurrent refresh replay | **Resolved — strict detection retained, no grace window** | §12.4 |
| Cookie transport / CSRF | **Resolved in 10.2 (F1)** — body-delivered, session-bound token + `GET /auth/csrf`; no CSRF cookie | §12.1, §14 |
| Administrative suspension scope | **Resolved in design; scope confirmation requested** — two user endpoints; vendor suspension explicitly deferred (F4) | §12.9, §13, §21 |
| Split-origin browser support (10.2) | **Conditional** — requires `SameSite=None; Secure` and a browser that accepts the third-party cookie; same-site is recommended | §12.1, §14 |
| ASCII-only email (10.2 F6) | **Decided for Stage 3** — product confirmation that EAI is not required | §4.2, §21 |
| External-table preview (10.2 F3) | **Decided with a fallback** — verify the pinned Prisma version in the implementation spike; fallback is a fully mapped model + CI guard | §6.18, §18.7 |
| Database role names/mapping (10.2 F9) | **Separation decided; provider mapping open** — DBA records the mapping or a reviewed exception | §18.5, §24 |
| MFA / step-up (10.2 F11) | **Deferred** — later stage or written risk acceptance before production platform administration | §12.11, §24 |
| Vendor suspend/reactivate (10.2 F4) | **Deferred** — manual runbook until a later stage; scope must be reopened explicitly if needed | §13, §24 |

### External actions required before production (not satisfied by this document)

| Action | Owner | Evidence | Blocking? |
| --- | --- | --- | --- |
| Provision the three WAF rate-limit rules and bot protection in the Vercel project | Platform owner (DevOps) | Rule export + timestamped dashboard capture | **Yes (launch)** |
| Set `AUTH_JWT_SECRET` (required in production; ≥32 chars; configured from the secret store and not committed to source control), `AUTH_REFRESH_COOKIE_ENABLED=true` (browser-first), `AUTH_CSRF_SECRET`, `AUTH_TRUSTED_ORIGINS`, `AUTH_REFRESH_COOKIE_SECURE=true`, an explicit `AUTH_REFRESH_COOKIE_SAME_SITE=strict` or `=lax` for same-site (or `=none` only with reviewed split-origin evidence and `Secure=true`), `AUTH_RATE_LIMIT_STORE=postgres`, `AUTH_RATE_LIMIT_HASH_SECRET`, `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, and `EMAIL_FROM_ADDRESS` in production | Backend owner | Redacted variable listing (values redacted, names visible) + successful login/refresh/logout smoke call showing the configured `SameSite` attribute, `Secure`, Origin/CSRF rejection, and a `GET /auth/csrf` recovery; split-origin evidence must include `SameSite=None; Secure` and the reviewed third-party-cookie decision; console email must be absent | **Yes (launch)** |
| Create and separate `buildora_migrator`, `buildora_app`, `buildora_pruner`, `buildora_bootstrap`, and the `NOLOGIN` `buildora_bootstrap_definer` with the §18.5 column grants; create the narrow `SECURITY DEFINER` function in one explicit transaction with `search_path = pg_catalog, public, pg_temp`; revoke `PUBLIC`'s schema `public` privileges inside that transaction before function creation with no post-`COMMIT` ACL step; revoke `PUBLIC` `EXECUTE` immediately after creation, perform the ownership transfer under the explicit DBA/provider identity, grant `EXECUTE` only to `buildora_bootstrap` in the definer's context as the only non-owner direct grantee, revoke the explicit temporary `SET` membership and schema `CREATE` and the PostgreSQL 16 automatic `CREATEROLE` membership by a bootstrap superuser or provider-equivalent principal before `COMMIT`, retain the explicit `USAGE` grants, verify the only effective `CREATE` holders on `public` are the documented trusted DDL principals and that no untrusted membership/`SET`/`ADMIN OPTION` path reaches them, and record the provider mapping if the role names differ | DBA / Platform owner | Role/ownership query output (`rolcanlogin`, `pg_has_role`, `pg_auth_members`, `has_schema_privilege`), `pg_namespace.nspacl`/`aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner)))` output showing no `PUBLIC` privilege of any type on `public`, all-role `has_schema_privilege(role_oid, 'public', 'CREATE')` output restricted to the reviewed trusted DDL principals, membership/`SET`/`ADMIN OPTION`-path output with provider limitations recorded as external evidence, explicit `USAGE` for the four named roles, `pg_proc` ownership/`prosecdef`/exact `proconfig`/ACL output, `information_schema.role_column_grants` listing, direct-DML denial for `buildora_bootstrap`, provisioning-procedure evidence of one transaction with no committed `PUBLIC EXECUTE` window, no committed `PUBLIC` or untrusted-role `CREATE` in a search-path schema, and no surviving automatic `CREATEROLE` membership, failed-transaction rollback evidence including the schema ACL, and a documented mapping or reviewed effective-membership exception that never adds a direct `EXECUTE` grantee | **Yes (launch)** |
| Provision the first administrator through the reviewed bootstrap CLI (§19), using an existing `ACTIVE` user and the seeded `SUPER_ADMIN` role, with all writes performed through the narrow function | Backend owner + Security owner | Double-run evidence (one grant row, exit `0`/`0`), canonical email output, no secrets in logs, and proof that the CLI used only `buildora_bootstrap` | **Yes if platform administration is in launch scope** |
| Create `buildora_observer` (no superuser, `pg_read_all_stats` only, no `pg_monitor`) in the test database | QA/Platform | `pg_roles` query + `pg_has_role` checks + `42501` proof | No (test-only) |
| Schedule `npm run auth:prune` hourly/daily with the pruner role and alert on failure | Platform owner (Ops) | Scheduler export + one successful run log | **Yes (launch)** |
| Log-drain alerts on `429`, `TOKEN_REUSE_DETECTED`, limiter `503`, and prune failure | Platform owner (Ops) | Alert export + test notification | **Yes (launch)** |
| Record the vendor containment runbook (F4) and confirm whether self-service suspension is required for launch | Product owner + DBA | Runbook with reviewer approval; explicit scope decision | **Yes only if vendor containment is in launch scope** |
| Record the MFA/step-up risk acceptance or schedule the MFA stage (F11) | Security owner + Product owner | Signed risk acceptance referencing §12.11, or a later-stage plan | **Yes for production platform administration** |
| Retain the reviewed break-glass recovery procedure and its evidence (F2, §18.6) | DBA / Security owner | Incident ticket with the detection query output, a named second approver, the exact CLI invocation and function arguments, and the before/after invariant query | **No for launch; mandatory whenever the procedure is used** |
| Confirm the browser population accepts a third-party cookie **or** commit to same-site deployment (F1) | Product owner | Written deployment decision and a tested browser matrix | **Yes if split-origin is chosen** |
| Confirm that ASCII-only email is acceptable for Stage 3 markets (F6) | Product owner | Written confirmation or a reopened scope decision | No (product decision, not a technical risk) |
| Add the CI destructive-migration guard (§18.7) to the pipeline | Backend owner | Pipeline configuration and one failing/passing demonstration | **Yes before the next migration** |
| Reconcile this change log with any out-of-repository audit report | Reviewer | Signed-off mapping | No (review step) |
| Audit logger configuration and serializers against §12.5.2 (D1) | Backend owner + Security owner | Pino config review plus log-capture evidence for browser/non-browser login, refresh, logout, reset, and forgot-password paths showing no raw credentials | **Yes (implementation audit before production)** |

The browser-first production configuration must set
`AUTH_REFRESH_COOKIE_ENABLED=true` explicitly; it is not inferred from
`NODE_ENV`. It is valid only together with `AUTH_CSRF_SECRET`,
`AUTH_TRUSTED_ORIGINS`, `AUTH_REFRESH_COOKIE_SECURE=true`, and an explicit
`AUTH_REFRESH_COOKIE_SAME_SITE` value, because the cookie transport's security
model depends on the CSRF controls in §12.1. A same-site deployment records
`strict` (default) or `lax` and shows that value in the issued cookie. A
split-origin deployment records `none` with `Secure=true`, the exact trusted
origins, the Origin/CSRF controls, and the separately tested browser decision
that third-party cookies are accepted. None of these values is claimed as
present or tested in any environment by this document.

---

## 25. Revision history and status

| Revision | Scope | Schema objects |
| --- | --- | --- |
| 1 | Initial identity, access, and multi-tenancy proposal | 17 models |
| 2 | Session/refresh hardening, reuse detection | none |
| 3 | Invitation lifecycle and vendor membership | +`auth_tokens.revoked_at`, composite constraint |
| 4 | Lock-order standardization, first-invitation concurrency, forgot-password floor, retention split | none |
| 5 | Invitation acceptance revalidation, §13 matrix applied to every invitation/membership mutation | none |
| 6 | Operation-specific account-state contracts, cancellation/membership security contracts | none |
| 7 | Ownership lock sequence (actor + target Users before Vendor), self-target rejection | none |
| 8 | Concurrency-test evidence rules (no `pg_locks`-only proof) | none |
| 9 | Two-level blocking test sequence corrected | none |
| 10 | Audit remediation H1–H5, M1–M8, L1–L6; no architectural redesign | +`sessions(absolute_expires_at)` index, +`rate_limit_counters` table, +2 canonical email CHECKs for `vendors.email` and `vendor_invitations.invitee_email` (the `users_email_canonical` CHECK predates revision 10 and is not reattributed here), +4 enum values |
| 10.1 | Targeted errata on revision 10: H1 verification query excludes `_prisma_migrations`; L6 observer uses `pg_read_all_stats` only (no `pg_monitor`); M3 adds `AUTH_REFRESH_COOKIE_ENABLED=true` to the production checklist. No decision, lock, schema, or test change. | none |
| 10.2 | Independent-review corrections F1–F11: body-delivered CSRF token + `GET /auth/csrf`; last-platform-administrator invariant and `platform_roles` lock; externally managed `rate_limit_counters` + CI migration guard; vendor suspension explicitly deferred; `inet` alignment; ASCII email policy; reactivation timestamp CHECK; justified retention indexes; database role provisioning; HTTP contract harmonization; MFA/step-up deferral; Prisma 7 `migrate diff` flag alignment; explicit blocker-class conditions. Documentation-only, no new table. | +`security_events(created_at)` index, +partial `vendor_invitations(revoked_at)` index, +`users_status_timestamps` CHECK, +3 ASCII email CHECKs (one per email column), +2 `inet` host CHECKs, +`platform_roles` lock level; no new canonical CHECK was introduced in 10.2 (`users_email_canonical` predates revision 10; the vendor and invitation canonical CHECKs were added in revision 10); no new managed model or table (the only new declaration is the externally managed `RateLimitCounter`) |
| 10.2.1 | Targeted F6 correction: canonical email CHECKs use deterministic ASCII `translate()` instead of locale-dependent `lower()`; `users.email`, `vendors.email`, and `vendor_invitations.invitee_email` are documented as `varchar(320) COLLATE "C"` with byte-exact unique semantics for `users.email`; application/database parity vectors and locale-independent test requirements added. No policy, schema object, or blocker-class change. | none |
| 10.2.2 | Documentation-only clarification: application-side email canonicalization occurs before persistence; the database CHECK rejects noncanonical values instead of rewriting them; direct SQL mixed-case inserts fail with SQLSTATE `23514`. | none |
| 10.3 | Documentation-only correction pass based on the independent review of 10.2.2: D2 adds the target `users FOR UPDATE` recheck to administrative reactivation; D3 makes the deactivation/suspension `platform_roles` mutex unconditional and harmonizes its tests; D4 aligns the Prisma `RateLimitCounter` declaration with the raw DDL; D5 adds the 63-octet DNS label limit and application/database parity vectors; D6 corrects the email-CHECK chronology; D1 expands credential-redaction requirements without claiming runtime verification. No implementation, migration, test, or environment change. | No applied schema object was created or changed. The proposed initial migration specification now includes three `*_email_shape` CHECKs and the aligned `rate_limit_counters` DDL; no migration exists or was applied. |
| 10.4 | Documentation-only independent-review correction pass: preserves all prior history; resolves RV-01–RV-26; records newly assigned CL-01–CL-40 and PR-01–PR-17 dispositions; corrects states, locks, source-state predicates, invitation errors, vendor read/write gates, rate limits, prune SQL, grants, break-glass DDL, seed upserts, provider logging, redaction, partial-index guards, and prerequisite ordering; reopens class 1 as `OPEN PENDING FRESH REVIEW`. A focused in-revision RV-18 correction aligns the serialized last-owner outcomes with §8 without changing any disposition or status. No implementation, migration, test, environment, role, logger, provider, or deployment verification is claimed. | No applied schema object was created or changed. Revision 10.4 adds only documentation traceability and verification requirements; no migration exists or was applied. |
| 10.5 | Documentation-only correction of the original NEW-01–NEW-23 independent-review findings with restored finding identities: operation-specific invitation error maps; cancellation idempotency after pruning; re-invitation source states; authoritative `meta` envelope; rate-limit route coverage; proposed Prisma external-table requirement; Brevo-only production email guard; bootstrap CLI/provisioning privileges; error-code attribution; mapped plural table names; ERD target label; `/auth/me` superset; explicit enumeration trade-off; 10.4 decision chronology; CL-13/CL-18 cross-references; six H2 cases; checksum authority; in-lock permission re-resolution; recorded logout-bypass/LRU decisions; full deactivation guarded set; Unicode code-point password bounds; and CL-28 test alignment. Ancillary corrections, including the separate prune-job requirement, are listed in §23. Class 1 remains `OPEN PENDING FRESH REVIEW` and implementation remains `NOT APPROVED`. No implementation, migration, test, runtime, logger, provider, database, role, environment, or deployment verification is claimed. | No applied schema object was created or changed. Revision 10.5 adds only documentation traceability and verification requirements; no migration exists or was applied. |
| 10.6 | Documentation-only correction of the NEW-09 bootstrap privilege contradiction: the `users` → `platform_roles` → `user_platform_roles` ordered locks and idempotent grant move into a narrow `SECURITY DEFINER` function owned by a `NOLOGIN` definer; `buildora_bootstrap` has no direct table DML and only `EXECUTE` on the function; the runtime role keeps `SELECT` only on `user_platform_roles`; §4.1, §18.5, §19, §20, §22, §23, §24, and §25 are reconciled. The original NEW-09 identity, the separate prune-job requirement, the NEW-08 classification ambiguity, all RV/CL/PR identifiers/dispositions, Class 1 `OPEN PENDING FRESH REVIEW`, and status `READY FOR INDEPENDENT REVIEW — NOT APPROVED` are preserved. No implementation, function, grant, role, migration, script, test, runtime, environment, or deployment verification is claimed. | No schema object was created, changed, or applied. The function and its grants are an illustrative specification only; no migration exists or was applied. |
| 10.7 | Documentation-only correction of the NEW-09 §18.5 provisioning details: an explicit DBA/provider identity creates the function and executes `ALTER FUNCTION ... OWNER TO`; temporary `SET`-capable membership and schema `CREATE` make that transfer valid for a non-superuser and are revoked immediately afterward; the final definer is `NOLOGIN` with no permanent `CREATE`/DDL, no `DELETE`, no unrelated tables, and no role membership; table-wide `UPDATE` is replaced by `SELECT` on only the read columns plus `UPDATE (updated_at)` on `users` and `platform_roles` and column-scoped `INSERT` on `user_platform_roles`. The lock order, function body, CLI privilege boundary, canonical email/`ACTIVE`/seeded-role checks, idempotency, exit codes, output rules, runtime `SELECT`-only grant, NEW-08 note, prune requirement, all RV/CL/PR identifiers/dispositions, Class 1 `OPEN PENDING FRESH REVIEW`, and status `READY FOR INDEPENDENT REVIEW — NOT APPROVED` are preserved. No implementation, function creation, grant, ownership transfer, role provisioning, migration, script, test, runtime, environment, database, or deployment verification is claimed. | No schema object was created, changed, or applied. The ownership sequence and grants are an illustrative specification only; no migration exists or was applied. |
| 10.8 | Documentation-only correction of the NEW-09 §18.5 function/ACL transition: the complete bootstrap-definer provisioning sequence is explicitly transactional (`BEGIN`/`COMMIT`); the default `PUBLIC EXECUTE` is revoked immediately after function creation and before later provisioning statements; ownership transfer, the definer-context `EXECUTE` grant to `buildora_bootstrap`, and temporary schema/membership revocation occur before `COMMIT`, with complete rollback on failure; the pinned `SECURITY DEFINER` setting is `search_path = pg_catalog, public, pg_temp`. All application objects remain schema-qualified. The lock order, function behavior, canonical email/`ACTIVE`/seeded-role checks, idempotency, exit codes including unknown key `4`, output rules, final column grants, runtime `SELECT`-only grant, NEW-08 note, prune requirement, every RV/CL/PR identifier/disposition, Class 1 `OPEN PENDING FRESH REVIEW`, and status `READY FOR INDEPENDENT REVIEW — NOT APPROVED` are preserved. No implementation, transaction execution, function creation, grant, ownership transfer, role provisioning, migration, script, test, runtime, environment, database, or deployment verification is claimed. | No schema object was created, changed, or applied. The transaction, search_path, and ACL sequence are an illustrative specification only; no migration exists or was applied. |
| 10.9 | Documentation-only correction of the NEW-09 §18.5 public-schema ACL ordering: `REVOKE ALL ON SCHEMA public FROM PUBLIC` is inside the same provisioning transaction, before `CREATE FUNCTION` and before `COMMIT`, with no required post-`COMMIT` schema ACL hardening step; the transaction cannot commit while `PUBLIC` retains `CREATE` on `public`. Explicit `USAGE` grants for `buildora_app`, `buildora_pruner`, `buildora_bootstrap`, and `buildora_bootstrap_definer`, the schema owner's privileges, the non-superuser ownership transfer, the exact `search_path = pg_catalog, public, pg_temp`, the function body, CLI exit codes including unknown key `4`, output rules, final column grants, runtime `SELECT`-only grant, NEW-08 note, prune requirement, every RV/CL/PR identifier/disposition, Class 1 `OPEN PENDING FRESH REVIEW`, and status `READY FOR INDEPENDENT REVIEW — NOT APPROVED` are preserved. No implementation, transaction execution, schema ACL change, function creation, grant, ownership transfer, role provisioning, migration, script, test, runtime, environment, database, or deployment verification is claimed. | No schema object was created, changed, or applied. The transaction, schema ACL, and function specification are illustrative only; no migration exists or was applied. |
| 10.10 | Documentation-only correction of the NEW-09 §18.5 public-schema trust-boundary verification: the only trusted DDL principals are named (schema owner / `buildora_migrator` where applicable, explicit `<dba_admin>` or provider-managed administrative identity where DDL is legitimately required, and any other principal only when explicitly documented and reviewed); verification enumerates every role's effective `CREATE` on `public` with `has_schema_privilege(role_oid, 'public', 'CREATE')`, checks all `PUBLIC` ACL privilege types through `aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner)))`, and inspects direct/transitive membership and `SET ROLE` paths using provider-supported semantics with limitations recorded as external evidence. No grant, revoke, ACL change, transaction change, function-body change, lock-order change, CLI behavior change, exit-code change, or output-rule change is introduced. The 10.9 in-transaction schema revoke, immediate function `PUBLIC EXECUTE` revoke, non-superuser ownership transfer, temporary privilege revocations, explicit `USAGE` grants, final definer privileges, exact `search_path = pg_catalog, public, pg_temp`, NEW-08 note, prune requirement, every RV/CL/PR identifier/disposition, Class 1 `OPEN PENDING FRESH REVIEW`, and status `READY FOR INDEPENDENT REVIEW — NOT APPROVED` are preserved. No implementation, transaction execution, schema ACL change, function creation, grant, role provisioning, migration, script, test, database query, runtime, environment, or deployment verification is claimed. | No schema object was created, changed, or applied. The role, ACL, and membership verification specifications are illustrative only; no catalog query was executed and no migration exists or was applied. |

**Email-CHECK chronology (corrected in 10.3; not rewritten as one revision).**
`users_email_canonical` existed before revision 10; the preserved history does
not identify an earlier sub-revision and does not reattribute it here. Revision
10 introduced the vendor and invitation canonical CHECKs. Revision 10.2 added
the three ASCII CHECKs. Revision 10.2.1 changed the canonical CHECK expression
from locale-dependent `lower()` to deterministic ASCII `translate()` and
documented `COLLATE "C"`; it did not introduce a new canonical CHECK. Revision
10.2.2 clarified rejection semantics. Revision 10.3 adds the separate shape
CHECKs to the unapplied initial-migration specification and corrects this
chronology without changing the F6 technical design. Revision 10.4 adds only
traceability and verification requirements; it does not change the CHECK
chronology or introduce a schema object. Revision 10.5 likewise changes no CHECK
chronology and introduces no schema object; its corrections are documentation
clarifications and disposition-text updates only.

Class 1: OPEN PENDING FRESH REVIEW

READY FOR INDEPENDENT REVIEW — NOT APPROVED

This document is a proposal, not an approval. Nothing in it is implemented or
verified: `prisma/schema.prisma` is unchanged, no package was installed, no
migration exists, and no application code, DTO, controller, service, guard,
module, test, environment file, deployment, database state, role grant, logger
configuration, or provider setting was modified or verified by revisions 10,
10.1, 10.2, 10.2.1, 10.2.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, or 10.10. Every test in §20, including the
Revision 10.4 acceptance criteria for RV-01–RV-26, is a specification with a
stated expected outcome; no pass result is claimed.

**Unresolved items**

1. No WAF configuration exists in the repository, and the Vercel project state has
   not been verified by this document. The rules must be provisioned (or their
   existing equivalents evidenced) before launch; until the §24 table is complete,
   production launch is blocked. This is an external action, not a documentation
   gap.
2. The production environment variables listed in §24 must be confirmed in the
   deployment environment, including the explicit browser-first value
   `AUTH_REFRESH_COOKIE_ENABLED=true` and its CSRF dependencies, plus
   `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, and `EMAIL_FROM_ADDRESS`. Console email
   is not a production fallback. The architecture requires these values; this
   document cannot verify their current state.
3. The `buildora_observer` role must exist before the §20 concurrency suite can
   run against a real database; its creation is a harness setup step, not a
   migration. The runtime, migration, and pruner roles (§18.5) must be provisioned
   separately before deployment.
4. The `platform.user.manage` permission and the two platform endpoints (§12.9)
   expand Stage 3's surface. The reviewer should confirm that scope, or defer the
   endpoints while keeping the last-owner and last-administrator invariants; the
   deactivation guard in §12.8 does not depend on the endpoints existing.
5. The finding identities of record for revisions 10.5, 10.6, 10.7, 10.8,
   10.9, and 10.10 are the original NEW-01–NEW-23 independent-review identities
   preserved in §23 and §24; ancillary corrections are not assigned NEW
   identifiers, and NEW-09 retains its original identity through the 10.6
   locking-privilege correction, the 10.7 ownership/privilege correction, the
   10.8 atomic ACL and search-path correction, the 10.9 in-transaction
   public-schema ACL correction, and the 10.10 trust-boundary verification
   correction.
6. Rate-limit numbers, retention windows, and password bounds are initial values;
   they are configuration-backed but not yet validated against production traffic.
7. **F1:** split-origin browser support depends on third-party cookie acceptance.
   Same-site deployment is recommended; a split-origin decision must be tested
   across the supported browser matrix.
8. **F3:** Prisma 7 external tables are a preview feature. The implementation spike
   must verify the pinned version, or use the documented fully-mapped fallback
   plus the CI guard.
9. **F4:** vendor suspend/reactivate is deferred. The manual runbook must be
   approved if containment is required before the endpoint exists.
10. **F9:** the role names are illustrative; the DBA must map them to provider
    capabilities and record any exception. The trusted DDL principals and all
    effective `CREATE` holders on `public` must be identified from the reviewed
    provider mapping, and any provider limitation on membership `SET` semantics
    is external evidence, not an assumed-safe condition.
11. **F11:** MFA is not implemented. Production platform administration requires a
    later MFA stage or a written risk acceptance.
12. **D1:** the credential-redaction requirement is now explicit, but the actual
    Pino configuration, serializer behavior, and log output have not been
    inspected by this document. An implementation-level logger audit remains
    required; no runtime credential exposure is claimed or ruled out here.
13. **RV-04/RV-05/RV-06:** `INVITED → REMOVED`, source-state predicates with
    `rowCount` checks, and the `ACTIVE`-target role-assignment rule are specified,
    but their implementation and real-DB behavior remain to be verified.
14. **RV-07/CL-04:** the tenant read gate and `POST /vendors` exception are
    documented; `SUSPENDED` reads and `INACTIVE` `404` behavior still require
    implementation and E2E verification.
15. **RV-08/RV-09/RV-13:** rate-limit dimensions, fail-closed endpoints, and
    exact parameterized prune SQL are specified; no store failure, limiter
    behavior, or prune statement was executed or observed.
16. **RV-23/RV-24/RV-25/RV-26:** migrator-before-migration, observer-before-suite,
    partial-index drift guard, and explicit per-table grants remain external
    provisioning/CI evidence requirements.
17. **RV-19/PR-07/CL-35:** the reset/password-change race outcome is
    non-contradictory; the session LRU tie-break and `@AllowRevokedSession()`
    bypass scope are recorded decisions in the active specification that fresh
    review must accept, not unresolved implementation choices.
18. **RV-20:** §24 class 1 is `OPEN PENDING FRESH REVIEW`; no prior "no blocker"
    statement closes it, and none of revisions 10.8, 10.9, or 10.10 is
    self-approved.
19. **NEW-09 trust boundary:** the trusted DDL principal list, all-role effective
    `CREATE` enumeration, null-ACL-fallback `PUBLIC` ACL output, and
    membership/`SET` path evidence are external provisioning/catalog evidence;
    the document specifies the checks and does not claim they were executed.
20. **CREATEROLE cleanup:** revocation of the PostgreSQL 16 automatic definer
    membership is an external bootstrap/provider prerequisite. No executable
    identity-switch syntax, provider API, or atomic guarantee is supplied or
    assumed, the hard definer-membership assertion remains fail-closed, and
    provisioning stays blocked until that mechanism and its evidence are
    reviewed.

**Required external actions** are the rows in §24 ("External actions required
before production"). The launch-blocking and conditional rows are marked there;
the observer role and the audit reconciliation are not launch blockers.

**No implementation files were modified.** The only file changed by revisions 10,
10.1, 10.2, 10.2.1, 10.2.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, and 10.10 is
`docs/architecture/identity-access-schema.md`. No test, migration, DTO,
controller, service, guard, module, schema, package, runtime configuration,
logger configuration, or database state was changed or verified.
