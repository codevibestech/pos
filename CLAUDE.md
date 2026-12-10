# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# pos — GST billing and POS for Indian small businesses

One product, four apps, one repo. `README.md` has the layout and the reasoning.
This file is the rules that hold no matter which app you are working in.

Each app and each package has its own `CLAUDE.md` with rules specific to it.
Read that too. `AGENTS.md` holds the longer agent context (UI composition, API
documentation and PR description rules, dated implementation/verification notes).

## Repository map

```text
apps/api             Express 5 + Drizzle + PostgreSQL (Neon); the source of truth
apps/mobile          Expo / React Native; local SQLite for offline billing
apps/desktop         Electron (Windows); shared React UI + native/SQLite adapters
apps/web             React / Vite back-office; offline reading only
packages/contracts   Zod schemas, inferred types, catalogs, roles, API paths
packages/domain      Integer money/GST calculations, input scaling (no deps)
packages/api-client  Typed HTTP client, injected fetch/storage, coordinated refresh
packages/payments    Static UPI URI / QR generation (never executes payments)
packages/ui          Shared web/desktop design system, auth flow, workspace views
```

How the pieces fit: clients compute immediate previews with `@pos/domain`, but
the API validates (via `@pos/contracts` schemas) and recalculates before saving.
Swagger/OpenAPI is generated from the same Zod schemas. Desktop (and later
mobile) keep a local SQLite workspace that hydrates via `POST /sync/downloads`
and replays queued commands upward — see `docs/sync.md`. Per-module workflows
live in `docs/*.md` (auth, parties, inventory, transactions, …); open work lives
only in `docs/project-backlog.md`.

## Commands

Node ≥ 22.18, pnpm (version pinned in root `package.json`). Run everything from
the repo root. `pnpm install --frozen-lockfile` installs host deps and the Husky
pre-commit hook (`pnpm lint` + `pnpm check:shared`).

```bash
pnpm docker:setup              # create/migrate root .env, JWT secret
pnpm dev:backend               # migrations → Docker API on :3000 (Swagger at /docs)
pnpm dev:web                   # API + Vite on :5173
pnpm dev:desktop               # API + host Electron
pnpm dev:mobile                # API + host Metro (-- --device ios|phone --host <ip>)
pnpm docker:status | docker:logs api | docker:down

pnpm turbo run typecheck test  # what CI runs (plus build)
pnpm check:shared              # shared-boundary / duplicate-name checker
pnpm lint                      # oxlint, web only for now
pnpm --filter api test:integration   # Docker disposable Postgres, RLS-enforcing role
pnpm --filter desktop test:app       # built Electron app vs disposable API (Docker; reuses Web's Playwright)

pnpm --filter api db:generate  # drizzle-kit migration from schema changes
pnpm --filter api db:migrate   # applies generated + apps/api/drizzle/manual/*.sql
```

Tests use the built-in `node --test` runner directly on `.ts` files (no Jest/
Vitest). Run one file with, e.g.
`node --test packages/domain/src/money.test.ts`, or one test by name with
`--test-name-pattern "<name>"`. Ordinary API test runs skip database cases;
only `test:integration` exercises RLS. Never point destructive fixtures at the
shared Neon database.

Migrations come in two kinds: Drizzle-generated (`apps/api/drizzle/NNNN_*.sql`)
and hand-written SQL in `apps/api/drizzle/manual/` (RLS policies, triggers,
grants). A schema change usually needs both.

---

## Non-negotiables

Breaking any of these puts a wrong number on a legal document or leaks one
business's data to another. They are not style preferences.

### 1. Money is an integer number of paise

- No float arithmetic on money, ever. No `parseFloat`, no `toFixed()` for
  anything but display, no `numeric` round-tripping through JSON.
- Quantities are integers scaled by 1000 (`qtyMilli`). 1.5 kg is `1500`.
- Rates are basis points (`gstRateBp`). 18% is `1800`.
- Postgres columns are `bigint`. Not `numeric`, not `double precision`.
- Rupees appear only at the display edge, via `formatINR()`.

Floating point cannot represent 0.1 exactly. One float multiply is how the
counter PC prints ₹1,181.00 and the phone prints ₹1,180.99 for the same bill —
and that number goes into the customer's GSTR-1 filing.

### 2. Never calculate tax or money outside `@pos/domain`

```ts
import { calcInvoice, calcLine, mulDiv, formatINR } from "@pos/domain";
```

If you find yourself writing `qty * rate * 0.18`, stop. If `@pos/domain` is
missing something you need, **add it there, with a test**, and import it.
Do not compute it locally "just this once" — that is the exact failure this
repo is structured to prevent.

Changing `@pos/domain` changes every app. Run `pnpm --filter @pos/domain test`
before and after, and add a test for whatever you changed.

### 3. Derived values are computed, never stored and never synced

Stock on hand, party balances and invoice totals are derived from the
transaction log.

Syncing a derived value creates conflicts with no correct answer — if one
device says stock is 5 and another says 3, neither is right; the truth is the
sum of the movements. Sync the movements, compute the number.

### 4. Transactions are append-only

Invoices, payments, credit/debit notes and ledger entries are never updated or
deleted in place. Cancelling writes a reversal entry; the original row stays.

Deletes anywhere are soft (`deleted_at`). A hard delete has nothing left to
sync, and GST records cannot be destroyed anyway.

### 5. Every tenant table carries `business_id` and has RLS enabled

A query that forgets the tenant filter must return zero rows, not another
shop's data. See `apps/api/CLAUDE.md` for the exact pattern.

### 6. One root environment, explicit server/client boundaries

The user requires a single root `.env`, seeded from root `.env.example`, for all
apps. It is ignored by Git and Docker build context. Do not recreate per-app env
files or `.env.local`. `pnpm docker:setup` migrates legacy files, preserves values
and creates a missing JWT secret. Never commit the actual `.env`.

`scripts/environment.mjs` is the common tooling loader. API/provision commands
receive their explicit server keys; web/Windows receive only public `VITE_*`
values, mobile only public `EXPO_PUBLIC_*` values. `scripts/with-env.mjs` runs the
existing tools with this projection. Bundlers' local dotenv loading is disabled.
Do not import this Node tooling into a portable package or client bundle.

DATABASE_URL/DATABASE_URL_UNPOOLED/JWT_SECRET/provider credentials are server-only.
The optional NEON_ADMIN_DATABASE_URL is provisioning-only, never API/runtime/client
configuration. Neon CLI commands must use `--no-env-pull` so owner URLs cannot
overwrite restricted runtime URLs. `pnpm neon:configure` provisions restricted
pos_app URLs in the same root file. See docs/neon-development.md.

The `VITE_` and `EXPO_PUBLIC_` names mean publicly extractable client values;
never prefix secrets to make them available to an app. Docker explicitly selects
service environment values; never use an entire root `env_file` on a client.

---

## Conventions

- **TypeScript everywhere**, `strict` on. Extend `tsconfig.base.json`.
- **Packages ship source, not builds.** `"main": "./src/index.ts"`. No `dist/`,
  no build step. Node 22 strips types; Metro and Vite compile TS already.
- **Relative imports inside a package use explicit `.ts` extensions**
  (`./money.ts`), so Node can run the files directly.
- **Shared packages are named `@pos/*`** and are always `private: true`.
- **IDs are UUIDv7, generated on the client.** Never server-assigned — offline
  creation depends on it, and v7 sorts by time so Postgres indexes stay tidy.

## Naming and scripts when you set up an app or package

`--filter` matches the `name` field in `package.json`, not the folder name.
Getting this consistent once keeps everyone's commands short.

- **Apps** take their folder name, no prefix: `api`, `mobile`, `desktop`, `web`.
- **Shared packages** are `@pos/<name>`: `@pos/domain`, `@pos/ui`, `@pos/sync`.
  The prefix means "shared library, imported by apps" — that is its only job,
  so never put it on an app.
- Everything here is `"private": true`. Nothing in this repo is published.

Every app defines these four scripts, even if some start as placeholders:

| Script | Does |
|---|---|
| `dev` | run it locally |
| `build` | produce the shippable artifact |
| `test` | whatever tests exist |
| `typecheck` | `tsc --noEmit` |

CI runs `turbo run typecheck test build`. **An app with a script missing is
silently skipped** — CI goes green without ever building your app. If you are
not ready to write a real one, use `"test": "echo no tests yet"` so the gap is
a decision rather than an accident.

## Before you add a dependency

Check in this order, stop at the first that works: does this need to exist at
all → is it already in the repo → does the standard library do it → does a
platform feature cover it → does a dependency we already have solve it.

Reuse existing dependencies when moving their shared behavior. An unrelated new
dependency outside the authorized task remains a team decision; do not add one
merely to avoid using existing shared code.

## Shared-first implementation is mandatory

The user's standing requirement applies to all existing and new code. Read
`docs/shared-code.md`. Before writing app logic, search `packages/`. Reuse an
existing export; if missing, implement reusable cross-app behavior in the common
package first and update all existing consumers in the same change. Never ask
another developer/AI to remove duplicates later.

- `@pos/contracts` owns portable validation, inferred API types, catalogs, roles,
  endpoint definitions, and pure cross-field consistency checks.
- `@pos/domain` owns pure domain calculations, exact numeric input scaling and
  shared invoice/financial-year formatting; it stays dependency-free.
- `@pos/api-client` owns typed transport with injected URL/storage/fetch adapters.

Apps import package names using `workspace:*`. Do not import another app or copy
schemas/DTO interfaces locally. Keep server secrets, authorization, database/native
operations, and platform UI/storage adapters in their apps. Share the rules that
adapters call. Zod schemas are the source for transport types and OpenAPI.

Create a shared module/package when the current behavior is used or clearly
needed across backend/clients, even if another client is still being built. Avoid
forcing unrelated platform code into a generic utility. Routine shared extraction
and reuse under the task's authorization are approved by this standing instruction.

`@pos/ui` is another shared package, alongside the domain and API packages:
`apps/web` and `apps/desktop` render the identical design system and auth
flow (design tokens, `Drawer`/`Toaster`, `LoginDrawer` and its pieces), so
that code was extracted rather than copied. Common workspace presentation also lives in @pos/ui; route wrappers,
layouts and platform adapters stay per-app. See packages/ui/CLAUDE.md. Before building
a screen in one app, check `packages/ui` and check what the other app has
already shipped or is about to; a screen built twice drifts within a month.

## UI component composition

Follow the UI composition rule in `AGENTS.md`. Build screens from feature
components and shared primitives. Use `@pos/ui` for the web and desktop
pagination and loading components. Keep native rendering in mobile's reusable
components and keep data fetching in the caller.

## Mandatory API documentation

Every new or changed endpoint must ship with plain-language API documentation in
the same change. Follow the repository's [mandatory API documentation
requirements](AGENTS.md#mandatory-api-documentation) for endpoint descriptions,
every request and response field, workflow steps, examples, and errors. Verify
the docs against the implementation before marking the change complete.

## Verifying a change

```bash
pnpm check:shared                      # shared boundaries / duplicate canonical names
pnpm turbo run typecheck test          # what CI runs
pnpm --filter @pos/domain test         # if you touched shared money logic
```

Do not report work as done without running these.

## Git

- Branch off `main`, PR, squash merge. No gitflow.
- Keep branches short — merge within 2–3 days.
- `.github/CODEOWNERS` routes review by folder. Changes under `packages/` need
  all three developers, because they affect all four apps.
- Do not commit or push unless asked.
- Follow the [GitHub PR description rules](AGENTS.md#github-pull-request-descriptions) when creating a PR or pushing updates to its branch.

## When to stop and ask

Decide yourself: app-local work and routine shared extraction/reuse that preserve
the agreed behavior within the authorized task. Touching `packages/` alone is not
a reason to stop; keeping reusable code there is required.

Ask the human first:

- changing a database schema other apps read beyond the approved task
- breaking or changing an API request/response shape beyond the approved task
- adding unrelated new dependencies outside the approved task
- changing invoice-numbering, sync or ledger semantics beyond the approved task

These are cheap to discuss and expensive to get wrong after data exists.
