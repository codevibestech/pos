# Backend implementation inventory

Updated 2026-10-29 after authentication and Business Profile work. Scope: source
under `apps/api` and shared calculations under `packages/domain`. This is not a
complete security audit or a myBillBook feature inventory.

## Implemented foundation

Express 5, TypeScript, Drizzle, PostgreSQL, validated environment, pooling,
graceful shutdown, health check, validation/errors, integer-money helpers,
generated migrations, tenant transactions, manual RLS/append-only policies, and
non-production OpenAPI/Swagger UI.

## Current module status

| Area | Present | Remaining |
| --- | --- | --- |
| Authentication | Development phone/password signup/login; explicitly selected OTP; verified JWTs; account-only onboarding sessions; serialized refresh/reuse/logout; persistent password budget; committed OTP-attempt and replay revocations | Production method decision, phone verification/enrollment/recovery, SMS provider, deployment abuse controls |
| Account/business | Create business with owner membership and initial profile event; token context; business switching; profile GET/PATCH and catalogs; owner writes, mutation replay and atomic sync | Document/financial settings, staff management and client profile adapters |
| Devices | Registration with business-row allocation lock; existing series format; counter code returned in session; corrected separate last-seen column | Full device management |
| Items | List/create/update/soft-delete, validation, version checks, transactional sync logging | Pagination/search, detailed permissions, import/categories/variants |
| Sync | Cursor-based pull, business sequence counters and same-transaction change-log helper | Push, general mutation processing, device snapshots (profile PATCH already deduplicates its mutations) |
| Parties | Schema | Customer/supplier workflows and endpoints |
| Invoices/lines | Schemas with snapshots and reversal link, append-only SQL | Complete create/read/cancel invoice workflows |
| Stock/ledger | Schemas and append-only SQL | Stock, payments and accounting workflow APIs |
| Shared calculations | Money/GST functions and tests | Full billing API and independent requirements/compliance validation |

A schema is a foundation, not a completed module. `requireRole` exists but item
routes do not yet apply role-based write restrictions.

## Routes

Authentication/account: `/auth/config`, `/auth/register`, `/auth/login`,
`/auth/otp/request`, `/auth/otp/verify`, `/auth/refresh`, `/auth/switch-business`,
`/auth/logout`, `/account/businesses`, `/account/me`.

Business data: GET/PATCH `/businesses/current`, GET `/businesses/catalogs`,
GET/POST `/items`, PATCH/DELETE `/items/:id`, GET `/sync/pull`.
Operations: GET `/health`, development `/docs` and `/openapi.json`.

See [the auth contract](auth-development.md) for methods, payloads and limitations.

## Repairs made after the initial inventory

- New users now receive verifiable account tokens and can create their first
  business; tenant data requires a subsequent business-scoped token.
- Wrong-OTP counts and reuse-triggered token-family revocations commit before
  errors are returned. Concurrent refreshes are serialized and re-read state.
- Membership lookup no longer assumes that `withSystem` bypasses business RLS.
- Session payloads include the device/counter information needed by mobile.
- Device last-seen has its own column; two fields no longer map to `created_at`.
- Development uses password registration/login as requested by the user. OTP is
  disabled unless explicitly selected. Existing accounts are not overwritten by
  development password signup.

## Business modules still to implement

Customer/supplier management and balances; sales/purchases; payments/receipts;
returns and credit/debit notes; inventory operations; ledger posting; expenses;
cash/bank; reports and dashboard aggregation; document generation; import/export;
e-invoicing/e-way-bill integrations; subscriptions; full settings and staff access;
sync push, general mutation deduplication and new-device snapshots. Profile-specific
mutation replay is implemented. See [the Business Profile contract](business-profile.md).

## Verification and deployment boundaries

- Password/hash/token/calculation unit tests passed on Node 22.23.4.
- Disposable PostgreSQL integration tests apply all generated and manual SQL and
  use an application role that is neither superuser nor bypass-RLS. Auth/onboarding,
  token replay/races, OTP failure persistence, business/device separation,
  tenant isolation, sync sequence allocation and append-only storage are tested.
  Profile tests also cover owner access, stale/concurrent edits, replay/cross-tenant
  collisions, rollback, backfill and versions above 32,767.
- API TypeScript build and Android mobile export pass. Type checks and unit tests
  pass through Turbo with a supported Node runtime on the command's PATH.
- An all-platform mobile export encountered an existing expo-sqlite web WASM asset
  resolution problem. Android export succeeds. No physical-device interaction or
  native iOS run was performed.
- Database tests do not initialize or migrate an existing development/production
  database. Pending migrations through 0004 still need to be applied to the intended DB;
  older businesses also need explicit profile publication/backfill.
- Login, first-business setup and token/counter persistence are adapted on mobile.
  Switching mobile businesses over the same local dataset is blocked pending
  isolated local databases. There are no native mobile UI tests yet.
- The shell/package-manager initially selected unsupported Node 22.14.0. Setting
  the per-command PATH to the installed Node 22.23.4 resolved the test runner issue
  without changing global runtime configuration.

No claim of production readiness or complete myBillBook parity is made here.

## Shared-code refactor

Portable auth/profile/item/sync schemas, API types, roles, catalogs, paths and
validation rules are now in `@pos/contracts`. API/OpenAPI and mobile import these
exports. Mobile uses `@pos/api-client` for typed transport with injected storage;
the API's integration suite verifies this client against real responses. Domain
input/financial-year/number formatting are shared as well. Every AI must follow
`docs/shared-code.md`; CI runs `pnpm check:shared` to catch structural duplication
and cross-app/platform leaks. No database migration or wire-shape change is needed
for this extraction.
