# Buildora API

Production-minded backend for **Buildora**, a multi-vendor marketplace for construction
materials, building supplies, and finishing products.

The project is a **modular monolith** built with NestJS, Prisma, and PostgreSQL. It is
designed to run as a Vercel serverless HTTP API while keeping domain logic, data access,
and external integrations independently replaceable.

> **Status:** Backend feature-complete for the approved portfolio scope. All backend
> modules are implemented and unit-tested. Live PostgreSQL integration testing and
> external-provider runtime checks are still open; see [Roadmap](#roadmap) and
> `docs/feature-checklist.md` for the exact state.

---

## Table of contents

- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Folder structure](#folder-structure)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Database workflow](#database-workflow)
- [API conventions](#api-conventions)
- [Security](#security)
- [Testing](#testing)
- [Deployment (Vercel + Neon + Supabase)](#deployment-vercel--neon--supabase)
- [Architectural decisions](#architectural-decisions)
- [Roadmap](#roadmap)

---

## Architecture

Buildora uses a **modular monolith**: one deployable application composed of independent
NestJS modules with explicit boundaries. There are no microservices.

```
HTTP request
    │
    ▼
Middleware (request id) ──► Guards (rate limit, auth, RBAC)
    │
    ▼
Controller (transport only) ──► Application service (use cases)
    │
    ▼
Domain rules / state transitions ──► Prisma data access
    │
    ▼
PostgreSQL (Neon)          External adapters (Brevo, Stripe, Supabase)
```

Key principles:

- Controllers validate input through DTOs and delegate to services.
- Business rules live in services/domain code, never in controllers.
- PostgreSQL is the source of truth; Supabase Realtime is a delivery mechanism only.
- External providers are behind adapters so they can be replaced or mocked.
- Multi-step operations use database transactions.
- Financial values use `Decimal`, never floating point.
- Authorization is deny-by-default and enforced server-side, including tenant isolation.

### Why a modular monolith?

The marketplace has strong transactional requirements (checkout, inventory reservation,
payments, refunds, payouts). A single database and a single deployable unit keep those
operations consistent while the codebase is still small enough to move quickly. Modules
have clear seams so a future extraction (for example, a dedicated search service) does not
require a rewrite.

---

## Technology stack

| Concern | Choice |
| --- | --- |
| Runtime | Node.js 22+, TypeScript 6 (strict) |
| Framework | NestJS 12 (Express adapter) |
| ORM | Prisma ORM 7 with the `prisma-client` generator and `@prisma/adapter-pg` |
| Database | PostgreSQL on Neon (pooled runtime connection) |
| Auth | Custom NestJS authentication: Argon2id, JWT access tokens, rotating refresh tokens |
| Email | Brevo (API/SMTP) with **Pug** templates and a mock provider for local development |
| Payments | Stripe official SDK (test mode, signed webhooks, idempotent processing) |
| Realtime | Supabase Realtime channels (no persistent NestJS WebSocket gateway) |
| Storage | Supabase Storage (private buckets, signed URLs) |
| Documentation | Swagger / OpenAPI via `@nestjs/swagger` |
| Logging | `nestjs-pino` structured JSON logs with request correlation ids |
| Testing | Vitest + Supertest (unit, integration, e2e) |
| Deployment | Vercel Serverless Functions + Neon + Supabase |

> **Testing note:** the NestJS 12 starter uses Vitest. It provides the same NestJS
> `Test.createTestingModule` utilities and runs TypeScript natively, so the project keeps
> Vitest instead of adding a second test runner.

---

## Folder structure

```
.
├── prisma/
│   ├── schema.prisma             # Prisma schema (models added per approved ERD)
│   └── migrations/               # Versioned SQL migrations
├── src/
│   ├── bootstrap/
│   │   ├── configure-application.ts  # Shared HTTP setup for local + serverless
│   │   └── swagger.ts                # OpenAPI document and Swagger UI
│   ├── common/
│   │   ├── constants/            # App constants, error codes
│   │   ├── decorators/           # @Public(), future @CurrentUser(), @RequirePermissions()
│   │   ├── filters/              # Global exception filter
│   │   ├── interceptors/         # Response envelope
│   │   ├── interfaces/           # Shared API contracts
│   │   ├── middleware/           # Request correlation id
│   │   └── types/                # Express request augmentation
│   ├── config/
│   │   ├── configuration.ts      # Typed, namespaced configuration
│   │   └── environment.validation.ts
│   ├── infrastructure/
│   │   ├── database/             # PrismaService, PrismaErrorMapper, PrismaModule
│   │   └── logging/              # Pino configuration and redaction
│   ├── modules/
│   │   └── health/               # Liveness + readiness probes
│   ├── generated/                # Prisma Client (git-ignored, generated at install/build)
│   ├── app.module.ts
│   └── main.ts                   # Server entry point (local + Vercel)
├── test/                         # E2E tests
├── prisma.config.ts              # Prisma CLI configuration (Prisma 7)
└── vercel.json
```

Future business modules live under `src/modules/<domain>/` and follow the same shape:

```
modules/orders/
├── dto/
├── orders.controller.ts
├── orders.service.ts
├── orders.module.ts
├── orders.repository.ts        # when Prisma queries become non-trivial
└── orders.service.spec.ts
```

---

## Getting started

### Prerequisites

- Node.js 22.17+ (Node 24 LTS recommended)
- A PostgreSQL database. [Neon](https://neon.tech) free tier is sufficient.
- npm 11+

### 1. Install dependencies

```bash
npm install
```

`postinstall` and `prebuild` run `prisma generate`. If your npm version blocks lifecycle
scripts (npm 11+ can require explicit approval), run `npm run prisma:generate` once before
starting the API. The generated client is written to `src/generated/prisma` and is not
committed.

### 2. Configure the environment

```bash
cp .env.example .env
```

Fill in the Neon pooled and direct connection strings. See
[Environment variables](#environment-variables).

### 3. Prepare the database

```bash
npm run prisma:validate
npm run prisma:migrate:deploy   # apply committed migrations
```

During schema development use:

```bash
npm run prisma:migrate:dev -- --name <migration_name>
```

Never use `prisma db push` in this project; every schema change must be a reviewed,
versioned migration.

### 4. Run the API

```bash
npm run start:dev
```

- API: `http://localhost:3000/api/v1`
- Swagger UI: `http://localhost:3000/docs`
- Liveness: `GET /api/v1/health`
- Readiness: `GET /api/v1/health/ready`

### 5. Verify a production build locally

Run the compiled output exactly as production does (`NODE_ENV=production`):

```bash
npm run start:prod          # requires an existing dist/
npm run start:prod:build    # build first, then start
```

`start:prod` uses `cross-env`, so the same command works in PowerShell, cmd, and bash.
In production mode Swagger is disabled unless `SWAGGER_ENABLED=true`, and `CORS_ORIGINS`
must list the allowed origins explicitly.

### 6. Quality gates

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:e2e
npm run build
```

---

## Environment variables

All variables are validated at startup. The application refuses to boot with an invalid configuration.

### Required (minimum)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` |
| `PORT` | No | `3000` | Local HTTP port (ignored by Vercel) |
| `API_PREFIX` | No | `api/v1` | Global route prefix |
| `BODY_LIMIT` | No | `1mb` | Maximum JSON/urlencoded request body |
| `DATABASE_URL` | **Yes** | — | PostgreSQL pooled connection string (Neon or compatible) |
| `AUTH_JWT_SECRET` | **Yes** | — | JWT signing secret, at least 32 characters |

### Application, HTTP, database, rate limiting

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `DIRECT_URL` | No | `DATABASE_URL` | Direct connection used by Prisma Migrate |
| `DATABASE_POOL_MAX` | No | `10` | Max pg pool connections per process; use `1` on Vercel |
| `CORS_ORIGINS` | No | dev origins | Comma-separated allowed browser origins |
| `SWAGGER_ENABLED` | No | `true` outside production | Serves Swagger UI/OpenAPI |
| `LOG_LEVEL` | No | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent` |
| `RATE_LIMIT_WINDOW_MS` | No | `60000` | Rate-limit window in ms |
| `RATE_LIMIT_MAX` | No | `100` | Max requests per client per window per route |

### Authentication

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `AUTH_EMAIL_VERIFICATION_TTL_HOURS` | No | `24` | Email verification token lifetime |
| `AUTH_PASSWORD_RESET_TTL_MINUTES` | No | `30` | Password reset link lifetime |
| `AUTH_FORGOT_PASSWORD_FLOOR_MS` | No | `750` | Forgot-password minimum delay |
| `AUTH_FORGOT_PASSWORD_JITTER_MS` | No | `250` | Forgot-password jitter |
| `ARGON2_MEMORY_KIB` | No | `19456` | Argon2id memory cost |
| `ARGON2_TIME_COST` | No | `2` | Argon2id pass count |
| `ARGON2_PARALLELISM` | No | `1` | Argon2id parallelism |
| `AUTH_LOGIN_DUMMY_HASH` | No | built-in | Override dummy hash; must match Argon2 costs |
| `AUTH_JWT_ISSUER` | No | `buildora` | JWT issuer |
| `AUTH_JWT_AUDIENCE` | No | `buildora-api` | JWT audience |
| `AUTH_ACCESS_TOKEN_TTL_SECONDS` | No | `900` | Access token TTL |
| `AUTH_REFRESH_IDLE_TTL_DAYS` | No | `30` | Refresh idle TTL |
| `AUTH_SESSION_ABSOLUTE_TTL_DAYS` | No | `90` | Session absolute TTL |
| `AUTH_SESSION_TOUCH_INTERVAL_SECONDS` | No | `300` | Session touch interval |
| `AUTH_MAX_SESSIONS_PER_USER` | No | `10` | Max concurrent sessions |
| `AUTH_REVOKE_ALL_SESSIONS_ON_REUSE` | No | `false` | Revoke all sessions on token reuse |
| `AUTH_REFRESH_COOKIE_ENABLED` | No | `true` outside prod | Enable refresh cookie |
| `AUTH_REFRESH_COOKIE_NAME` | No | `buildora_refresh` | Refresh cookie name |
| `AUTH_REFRESH_COOKIE_PATH` | No | `/api/v1/auth` | Refresh cookie path |
| `AUTH_REFRESH_COOKIE_SAME_SITE` | No | `strict` | Cookie SameSite |
| `AUTH_REFRESH_COOKIE_SECURE` | No | `true` | Cookie Secure flag |
| `AUTH_CSRF_SECRET` | Conditional | — | Required in cookie mode; at least 32 chars |
| `AUTH_TRUSTED_ORIGINS` | No | `http://localhost:5173` | Trusted origins |
| `AUTH_RATE_LIMIT_STORE` | No | `memory` | `memory` or `postgres`; production requires `postgres` |
| `AUTH_RATE_LIMIT_HASH_SECRET` | Conditional | — | Required for postgres store / production |

### Web app, email, Supabase, Stripe, webhooks

| Variable | Required | Default | Secret | Description |
| --- | --- | --- | --- | --- |
| `WEB_APP_URL` | No | `http://localhost:5173` | No | Web app origin for links |
| `EMAIL_PROVIDER` | No | `console` | No | `console` (dev/test) or `brevo` |
| `BREVO_API_KEY` | Conditional | — | Yes | Required when `EMAIL_PROVIDER=brevo` |
| `EMAIL_FROM_ADDRESS` | Conditional | — | No | Required with Brevo |
| `EMAIL_FROM_NAME` | No | `Buildora` | No | Sender display name |
| `EMAIL_TIMEOUT_MS` | No | `5000` | No | Email request timeout |
| `EMAIL_RETRY_ATTEMPTS` | No | `2` | No | Email retry attempts |
| `EMAIL_RETRY_BASE_DELAY_MS` | No | `500` | No | Email retry base delay |
| `SUPABASE_URL` | For storage/realtime | — | No | Supabase project URL (server-side) |
| `SUPABASE_SERVICE_ROLE_KEY` | For storage/realtime | — | Yes | Server-only service role key; never expose to browser |
| `SUPABASE_STORAGE_BUCKET` | For storage | `private` | No | Storage bucket name |
| `PAYMENT_PROVIDER` | No | `mock` | No | `mock` or `stripe`; Stripe requires test credentials |
| `STRIPE_SECRET_KEY` | Optional | — | Yes | Stripe Test Mode secret key (`sk_test_...`); live keys unsupported |
| `STRIPE_PUBLISHABLE_KEY` | Optional | — | No | Stripe Test Mode publishable key (`pk_test_...`) |
| `STRIPE_WEBHOOK_SECRET` | Optional | — | Yes | Stripe webhook signing secret |
| `MOCK_WEBHOOK_SECRET` | Optional | — | Yes | Generic/mock webhook secret |
| `BUILDORA_PROVISION_USER_ID` | Optional (script) | — | No | Existing ACTIVE verified user UUID for provisioning script |

> Supabase remains a configuration-ready placeholder. Stripe Test Mode can be enabled with PAYMENT_PROVIDER=stripe and test credentials; the default remains mock. Do not use live Stripe credentials.

---

## Database workflow

The approved Buildora ERD is the source of truth for the data model. Models are added
incrementally per module, together with migrations and constraint tests.

### Local development

```bash
# after editing prisma/schema.prisma
npm run prisma:migrate:dev -- --name add_identity_models
npm run prisma:generate
```

Prisma Migrate uses `DIRECT_URL` when present, which avoids running DDL through Neon's
PgBouncer pooler. The application itself uses the pooled `DATABASE_URL`.

### Production

```bash
npm run prisma:migrate:deploy
```

Run this as an explicit deployment step (CI job or local command against Neon), **not**
from a Vercel request handler. Serverless instances must not race to migrate.

### Demo data

`prisma/seed.ts` seeds platform RBAC and then calls `seedDemo` (`prisma/seed-demo.ts`),
an idempotent dataset with deterministic UUIDv7-shaped ids: 10 root / 24 child categories,
6 attributes with 40 options, 4 verified ACTIVE vendors with shipping rates, 26 published
products (34 variants, 40 vendor listings), two coupons (`WELCOME10`, `SAVE15`), two orders
(one CONFIRMED with vendor orders, paid mock payment, shipments and reviews; one PENDING),
notifications, a conversation with messages, and an RFQ with a quote.

```bash
npm run prisma:seed
```

Demo accounts (password `BuildoraDemo!2026`): `admin@buildora.demo` (SUPER_ADMIN),
`customer@buildora.demo`, `vendor@buildora.demo`, `vendor2@buildora.demo`,
`vendor3@buildora.demo`, `vendor4@buildora.demo`.

### Conventions

- UUID primary keys.
- `Decimal(19,4)` for monetary values.
- Explicit enums for controlled states.
- Unique and composite constraints for tenant isolation.
- Indexes added for real query patterns, reviewed with `EXPLAIN` when data grows.
- Historical prices and addresses stored as immutable snapshots.
- Soft deactivation instead of deleting users with business history.

---

## API conventions

### Success envelope

```json
{
  "success": true,
  "data": {}
}
```

### Error envelope

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed.",
    "details": ["email must be an email"]
  },
  "meta": {
    "requestId": "5f0c...",
    "timestamp": "2026-01-01T00:00:00.000Z",
    "path": "/api/v1/auth/register",
    "method": "POST"
  }
}
```

Error codes are stable machine-readable values (`VALIDATION_ERROR`, `UNAUTHORIZED`,
`FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `TOO_MANY_REQUESTS`, `INTERNAL_ERROR`,
`SERVICE_UNAVAILABLE`, …).

### Request correlation

Every request receives an `x-request-id` response header. A valid client-supplied
`x-request-id` is preserved; otherwise a UUID is generated. The same id appears in
structured logs and error responses.

### Validation

- Global `ValidationPipe` with `whitelist` and `forbidNonWhitelisted`.
- Unknown properties are rejected instead of silently ignored (mass-assignment defense).
- DTOs document request schemas in Swagger.

### Pagination

List endpoints will use `page`/`limit` with a documented maximum (`MAX_PAGE_SIZE = 100`).
Cursor pagination is preferred for high-volume feeds such as notifications and messages.

---

## Security

Implemented across the codebase:

- **Headers:** Helmet with a tuned CSP (Swagger UI compatible), `X-Frame-Options: DENY`
  and `frame-ancestors 'none'`, HSTS with `includeSubDomains; preload` (2 years),
  `Cross-Origin-Opener-Policy`/`Cross-Origin-Resource-Policy: same-origin`,
  `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Powered-By`
  disabled.
- **Caching:** authenticated and credential-bearing responses (`Authorization` header,
  `/auth/*`, `/contact`) send `Cache-Control: no-store` and `Pragma: no-cache`.
- **CORS:** explicit origin allow-list with credentials only for known origins.
- **Authorization:** deny-by-default JWT guard with `@Public()` opt-out, platform RBAC
  and vendor-scoped membership checks (tenant isolation) enforced server-side.
- **Input validation:** global `ValidationPipe` with `whitelist` and
  `forbidNonWhitelisted`; body size limits; DTOs documented in Swagger.
- **Authentication:** Argon2id password hashing, short-lived JWT access tokens, rotating
  refresh tokens stored only as SHA-256 hashes with reuse detection, HttpOnly/Secure/
  SameSite=Strict refresh cookie scoped to `/api/v1/auth`, CSRF double-submit bound to
  the session with trusted Origin/Referer checks, session revocation, email verification
  and password reset tokens hashed at rest.
- **Storage uploads:** private Supabase bucket, per-user path prefix with traversal
  protection, short-lived signed URLs (60–3600s), MIME allow-list, 10 MB limit enforced
  by Multer before buffering, and magic-byte signature checks so HTML/SVG payloads
  cannot masquerade as images or PDFs. Replaced avatars are deleted automatically and
  `GET /storage/files` lets clients list their persisted objects.
- **Messaging:** contacts directory (`GET /conversations/contacts`) exposes only names
  and stable `vendor:`/`user:` keys; raw participant IDs are never surfaced to clients.
  `POST /conversations` accepts `vendorId` or `userId`, resolves the vendor to its active
  owner/earliest active member server-side, reuses an existing direct thread, and returns
  the counterpart name in the conversation response.
  and idempotent event persistence; mock provider for local development.
- **Logging/errors:** structured logs with redaction of authorization headers, cookies,
  passwords, and tokens; safe error envelope with request ids, no stack traces.
- **Data:** Prisma parameterized queries only (no `$queryRawUnsafe`/`$executeRawUnsafe`);
  secrets validated at boot (min 32 chars for JWT/CSRF/rate-limit secrets).
- **Rate limiting:** in-house fixed-window guard with `RateLimit-*` headers, `429` +
  `Retry-After`, per-route overrides (`@RateLimit()`), fail-closed option, and a
  PostgreSQL-backed store for distributed deployments.
- **Dependencies:** `npm audit --omit=dev` is clean for runtime packages; remaining
  advisories are dev/CLI-only (`prisma` config, `mysql2` unused, `minimatch`) and require
  a Prisma 8 major upgrade.

> **Rate limiting on Vercel:** the default store keeps counters in process memory, so
> limits are per function instance. Set `AUTH_RATE_LIMIT_STORE=postgres` (with
> `AUTH_RATE_LIMIT_HASH_SECRET`) for a shared, distributed limiter.

---

## Testing

```bash
npm test          # unit tests
npm run test:e2e  # HTTP e2e tests
npm run test:cov  # coverage
```

Current coverage focuses on the foundation:

- Environment validation (defaults, coercion, required secrets, invalid values).
- Typed configuration mapping and production defaults.
- Global exception filter (validation errors, Prisma errors, hidden internals, sent headers).
- Rate-limit service (window reset, limit enforcement, remaining count).
- Health service (liveness, readiness success/failure).
- User avatar storage-path validation and replaced-avatar cleanup.
- Messaging: contacts, vendor-targeted participant resolution, direct-thread reuse, counterpart mapping.
- E2E: health endpoints, request-id propagation, rate-limit headers, standard error envelope.

Tests never call real Stripe, Brevo, or Supabase APIs. Provider adapters will be mocked.

---

## Deployment (Vercel + Neon + Supabase)

### Vercel

Vercel ships a zero-configuration **NestJS** preset. It detects `src/main.ts`, compiles the
application, deploys it as a single Fluid-compute function, and forwards every request to
NestJS's router, so the URL paths your controllers declare are the paths clients call.

1. Import the repository into Vercel.
2. Set the environment variables from the table above. Use the Neon **pooled** URL for
   `DATABASE_URL` and set `DATABASE_POOL_MAX=1`.
3. Leave **Framework Preset** on *NestJS* (or let Vercel detect it). `vercel.json` pins
   `"framework": "nestjs"` so an older project created as *Other* still uses the preset.
4. Set `NODE_ENV=production` in the Vercel project (or let Vercel provide it). That is the
   correct runtime value, but npm also reads it as "omit devDependencies", so the
   repository `.npmrc` contains `include=dev` and `vercel.json` runs
   `npm ci --include=dev`. Both keep the `nest`, `typescript`, and `prisma` CLIs available
   to the build. The build command first checks for `node_modules/.bin/nest` and only
   reinstalls if it is missing.
5. Because `NODE_ENV=production` disables Swagger by default and enables strict CORS, set
   `CORS_ORIGINS` to your real frontend origins (comma-separated).
6. Run migrations separately before deploying a schema change:

   ```bash
   npm run prisma:migrate:deploy
   ```

7. Verify `GET /api/v1/health` and `GET /api/v1/health/ready` after deployment.

Do not add a custom `outputDirectory` or a catch-all rewrite: the NestJS preset owns
routing. A hand-written `api/index.js` with a `/(.*)` rewrite sends every request to a
single function at the rewritten path, which makes NestJS return 404 for the real routes.

### Important serverless constraints

- Swagger UI serves its CSS and JavaScript from `swagger-ui-dist`. Vercel's file tracer only
  bundles the files it can see being `require`d, so `/docs` would return HTML with 404s for
  every asset and render a blank page. `npm run build` copies the required assets to
  `views/swagger-ui` (the NestJS preset always bundles `views/**/*`) and `SwaggerModule`
  serves them from there. Swagger stays disabled in production unless
  `SWAGGER_ENABLED=true` is set explicitly.
- No persistent WebSocket gateway. Realtime uses Supabase Realtime channels.
- No in-memory session storage. Refresh sessions live in PostgreSQL.
- No in-memory job queue as a production dependency. Background work must use a reliable
  external scheduler/worker (for example a cron-triggered endpoint with an idempotency
  table, or a dedicated worker service).
- Database connections are pooled per instance; Neon's pooler handles cross-instance
  multiplexing.
- Prisma Client is generated at install/build time into `src/generated` and bundled into
  the function output.
- Vercel's NestJS preset compiles `src/main.ts` and routes every request through your
  NestJS controllers. No WebSocket gateway, no custom `api/` entry, no catch-all rewrite.

### Pug email templates on Vercel

Email templates live in `src/infrastructure/email/templates/*.pug` (a shared
`layout.pug` plus `email-verification`, `password-reset`, `welcome`, `notification`, and
`contact`). `nest-cli.json` copies every `**/*.pug` asset into `dist` for local runs, and
`scripts/copy-email-templates.mjs` (run by `prebuild`) mirrors them into `views/email`,
which the Vercel NestJS preset always bundles — its file tracer cannot follow Pug's
runtime `fs` lookup. `template-loader.ts` resolves the first directory containing
`layout.pug` (`views/email` → module directory → repo `views/email`), compiles with
`pug.compileFile`, and caches templates in memory in production.

### Free-tier notes

- Neon free tier: suitable for a portfolio deployment; compute may suspend when idle.
- Vercel Hobby: serverless function duration and invocation limits apply.
- Supabase free tier: Realtime and Storage quotas apply; private buckets and RLS are
  mandatory for user documents.
- Brevo free tier: daily email limit; use the mock provider locally.
- Stripe: test mode only for the portfolio deployment. Stripe Connect/payouts are not
  assumed to be enabled; vendor payouts start on an internal ledger.

---

## Architectural decisions

| Decision | Rationale |
| --- | --- |
| Modular monolith | Strong transactional consistency for checkout/payments with simple operations |
| Product separate from VendorListing | Catalog data is shared; vendor offers, prices, and availability are per vendor |
| Parent `Order` + per-vendor `VendorOrder` | One checkout, independent fulfilment and settlement per vendor |
| Refresh token rotation with hashed storage | Limits damage from database leaks and detects token reuse |
| Soft deactivation | Preserves orders, payments, reviews, and audit history |
| Prisma driver adapter (`@prisma/adapter-pg`) | Required by Prisma 7; works with Neon pooled connections |
| Response envelope | Consistent client handling and request correlation |
| `nestjs-pino` | Structured JSON logs with redaction and request ids |
| Pug templates | Maintainable, designer-friendly transactional email markup |
| Supabase Realtime over Nest WebSockets | Compatible with serverless deployment |
| Vitest | Native TypeScript ESM testing with NestJS testing utilities |

### Deviations from the original brief

- **Vitest instead of Jest:** the NestJS 12 starter is configured for Vitest and the
  project is ESM-first. The same `@nestjs/testing` utilities are used.
- **ESLint + Prettier:** the starter's `oxlint` was replaced with a typed ESLint flat
  config for stricter TypeScript rules and broader ecosystem familiarity.

---

## Roadmap

| Stage | Scope | Status |
| --- | --- | --- |
| 1 | Repository inspection and implementation plan | Complete |
| 2 | Foundation: config, Prisma, logging, errors, Swagger, health, Vercel entry | Complete |
| 3 | Authentication: register, login, refresh rotation, verification, reset, sessions | Complete |
| 4 | RBAC and tenant isolation | Complete |
| 5 | Users, vendors, catalog, inventory, cart, orders, payments, shipping | Complete (payouts are simulated records only; no payout API) |
| 6 | Notifications, messaging, reviews, admin, analytics, RFQ, coupons, jobs | Complete |
| 7 | Full test suite, CI, deployment hardening | Unit suite complete (748 tests); PostgreSQL integration tests and CI still open |

Features are never marked complete until they are implemented and covered by tests.
Payment initiation and order cancellation are coordinated durably: a database row lock
is never held during a Stripe call, and a PaymentIntent created after an order became
ineligible is cancelled instead of being returned to the client.

---

## License

Proprietary portfolio project. All rights reserved.
