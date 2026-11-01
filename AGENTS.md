# POS project context for coding agents

## Workspace and scope

- The user designated `/Users/subhamkumar/Downloads/myApps/pos` as the repository
  for this project. Use this directory explicitly for all project commands.
- Keep project code, documentation, investigation reports, and other authored
  project files inside this repository. Do not write project files into
  `/Users/subhamkumar/Documents/ChatGPT/POS` or change global configuration unless
  the user separately requests it. Normal tool-managed caches are not project files.
- The team has three members. The user owns the backend primarily and the mobile
  app; the other developers own Windows desktop and web.
- The user explicitly assigned Business Settings UI and integration to teammates.
  Keep this chat focused on backend/common contracts; do not edit their settings
  screens as part of the next module without a new request.
- Business Settings media assets are placeholders for now. AWS S3 implementation
  is deferred by the user: do not add storage credentials, upload endpoints,
  buckets, presigned URLs or pretend placeholder media was uploaded.
- Invoice Settings investigation and implementation are paused at the user's
  request on 2026-10-29 until they activate a paid myBillBook subscription and
  resume the task. Preserve `docs/investigations/invoice-settings/`; no Invoice
  Settings API has been implemented. On resumption, recheck the account's actual
  entitlements, capture the missing behavior, then build the module.
- Development authentication is phone + password, as explicitly chosen by the
  user on 2026-10-29. Production may later choose password or OTP; see
  `docs/auth-development.md` for the implemented contract and limitations.
- Extend the existing implementation module by module. Check what exists before
  scaffolding, replacing a stack, or describing a module as unimplemented.
- REA is for investigating supplied myBillBook artifacts and runtime evidence.
  Use ordinary source tools for this repository. Distinguish observed reference-app
  behavior from inferred behavior and our proposed implementation.

## Mandatory shared-first workflow for every AI agent

The user requires existing and new reusable logic to live in common packages.
Read `docs/shared-code.md` before implementation. Search `packages/` first; if the
rule/contract/helper is missing, add it there and import it into all relevant
consumers in the same change. Do not leave a copy inside an app or defer extraction
to another team member. Infer public types from shared schemas.

- `@pos/contracts`: portable validation, API request/response types, auth/profile/
  item/sync contracts, catalogs, roles and endpoint definitions.
- `@pos/domain`: integer calculations, exact input scaling and domain formatting.
- `@pos/api-client`: typed HTTP calls and refresh coordination; platform adapters
  inject public configuration and secure storage.
- App-specific database/security/native/UI implementations remain in apps. Never
  share secrets or server/native imports into browser/mobile code.
- Routine shared extraction/reuse within an authorized task is pre-authorized;
  do not ask again merely because it touches packages. Preserve behavior and
  respect team review; raise breaking public/financial/security changes beyond
  the authorized scope. Run `pnpm check:shared` and affected consumer checks.

## Existing repository instructions

Read root `CLAUDE.md` and the relevant app/package `CLAUDE.md` before changes.
Follow their conventions and shared-contract decision boundaries. In particular:

- Express 5, Drizzle, and PostgreSQL are the existing backend stack.
- Use `@pos/domain` for shared money/tax calculations; preserve integer paise,
  scaled integer quantities, and basis-point rates.
- Preserve tenant isolation, append-only transactions, and same-transaction sync
  logging. Treat invoice numbering, sync, ledger, shared packages, schemas, and API
  contracts as team decisions under the existing instructions; routine shared
  reuse/extraction follows the standing authorization above.
- Mobile billing is offline first, with SQLite serving the UI. Web's documented
  scope is back-office with offline reading only.
- Do not commit or push unless requested. Preserve other developers' work.

## Source review snapshot — 2026-10-29

This is an orientation snapshot, not a production-readiness assessment. Recheck
source as work changes; older README sections contradict newer code.

- `apps/api`: Express app, Drizzle/PostgreSQL schemas and migrations, tenant
  transaction wrapper, per-business sync counters, and manual RLS/append-only SQL.
- `apps/api/src/modules/auth`: phone/password development signup and sign-in,
  explicitly selected OTP, JWTs, committed security-failure handling, serialized
  refresh rotation/reuse/logout, business switching/creation, and device registration. HTTP middleware verifies JWTs; authentication is no longer merely
  the header-trusting stub described in some README sections. Production SMS
  delivery is still unimplemented.
- `apps/api/src/modules/items`: list/create/update/soft-delete routes and service,
  optimistic version checks on update, and sync-log writes.
- `apps/api/src/modules/businesses`: selected profile GET/PATCH, account-accessible
  catalogs, owner writes, actor-bound mutation replay, version checks and atomic
  business sync events. See `docs/business-profile.md` for the contract/backfill.
- `apps/api/src/modules/sync`: cursor-based pull exists; push is explicitly absent.
- `apps/api/src/http/openapi.ts`: generated OpenAPI and development Swagger UI.
- `apps/mobile`: Expo SDK 57 / React Native, SQLite migrations, SecureStore tokens,
  login screen, API refresh/retry client, and QuickBill calculation demo. Expo is
  already selected despite an older undecided note in `apps/mobile/CLAUDE.md`.
- Local mobile tables include items, parties, invoices/lines, stock movements,
  outbox, sync state, and invoice series. Table presence is not a completed module.
- QuickBill demonstrates shared calculations; it is not a complete invoice-saving,
  printing, or synchronization workflow. The mobile sync loop is still absent.
- `packages/domain`: shared money/GST calculations, exact decimal input scaling,
  financial-year tags and invoice formatting, with tests.
- `packages/contracts`: shared schemas/validators/types/catalogs/paths used directly
  by API and mobile. API OpenAPI imports these schemas.
- `packages/api-client`: typed portable client used by mobile; configured with
  platform storage/URL adapters and tested against the API.
- `apps/web`, `apps/desktop`, and `packages/ui` were added on main by teammates
  after the initial backend review and incorporated while preparing this PR.
  They have working UI scaffolds and shared mock auth; they are not yet connected
  to the new auth/profile API. Web's legacy decimal tax helper and offline invoice
  queue conflict with root target rules and need a separate integration decision.
  Preserve teammate work; do not silently map mock UI roles to API permissions.

## Verification

Local development orchestration lives in root `compose.yaml`,
`docker/Dockerfile.dev`, and `scripts/dev.mjs`; see `docs/docker-development.md`.
Use selectable root `dev:*` commands rather than starting every app. Native
mobile builds/emulators and Electron run on the host; Metro can optionally run
in Docker. Never mount/inject API secrets into client services or share host
`node_modules` with Linux containers. Root setup preserves data volumes and
applies generated/manual migrations using a non-superuser, non-bypass-RLS role.

Use the existing repository checks: `pnpm turbo run typecheck test`. For changes
in shared calculations, also follow `packages/domain/CLAUDE.md` test requirements.
Database integration tests require an explicitly configured test database and
manual SQL; skipped database tests do not verify deployed tenant isolation.

## Current verification

Auth now has a Docker-based disposable PostgreSQL integration suite using a
non-superuser, non-bypass-RLS role. `pnpm --filter api test:integration` applies
all generated migrations and both manual SQL files to an isolated database,
runs auth/onboarding/refresh/OTP and tenant tests, and removes its container.
Ordinary tests skip database cases unless explicitly configured. Existing
development databases still need pending migrations through 0004 applied. Profile
integration cases run in the same disposable database suite.
