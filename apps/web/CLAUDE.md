# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Two kinds of content below. **Current Reality** describes code that exists — trust it. **Conventions (target state)** describes the intended design — follow it when building, but do not assume those files, hooks, or folders exist yet.

## System Profile & Role

Build the browser back-office with offline reading only, under root AGENTS.md,
CLAUDE.md and docs/shared-code.md. Offline-first billing belongs to desktop/mobile.
The existing backend is apps/api; connect it through approved shared contracts.

## Commands

Run from the repository root (pnpm workspace; the scripts load the root `.env`
through `scripts/with-env.mjs`):

```bash
pnpm --filter web dev           # Vite dev server
pnpm --filter web build         # tsc -b (project refs) then vite build
pnpm --filter web typecheck     # tsc -b
pnpm --filter web lint          # oxlint (not ESLint)
pnpm --filter web test          # Node tests in tests/*.test.mjs
pnpm --filter web test:browser  # Playwright acceptance, needs Docker
pnpm --filter web preview       # serve dist/
```

Browser tests build the frontend and run the existing unmodified API against a disposable Docker PostgreSQL database; never use shared Neon as fixtures.

## API contract

`apps/api` is owned by the backend developer and is still in progress. Treat it
as read-only. The contract is Swagger: `http://localhost:3000/docs` (raw spec
`/openapi.json`, generated from `apps/api/src/http/openapi.ts` and the
`@pos/contracts` schemas). Check it before wiring an endpoint or relying on a
field, status or error code. Report missing or incorrect contracts rather than
inventing browser-side workarounds.

---

# Current Reality

Common workspace screens now live in @pos/ui with local route wrappers and
platform adapters. Web auth, Manage Business and Parties master data are API-backed; unconnected modules are read-only layouts. See docs/parties.md for financial and recovery limits. See docs/auth-development.md. Desktop supplies its own adapters (see root docs/desktop-shared-ui.md).
The Dexie database remains named myBillBook; renaming it requires a data migration.

**Installed versions** (package.json is the source of truth, not the stack list below): React **19.2**, Vite **8**, react-router-dom **v7** (not v6 — APIs differ), @tanstack/react-query v5, Dexie 4, Tailwind v4. Zustand 5 is a dependency of `@pos/ui` (its shared stores), not of web.

## Architecture

**Legacy offline scaffold.** The files below are existing code, not approved
browser architecture. Do not extend or connect the invoice queue to new screens.
Web supports offline reading only; future caches must respect tenant boundaries.

- `src/db/index.ts` — Dexie schema (`products`, `parties`, `pendingInvoices`). Index strings here mirror fields in `src/types/index.ts`; changing indexes requires a `.version(n)` bump, not an edit to `version(1)`.
- `src/hooks/useSyncEngine.ts` — listens to `online`/`offline`, drains `pendingInvoices` where `syncStatus === 'PENDING_SYNC'` to `POST /api/invoices/sync`, flips rows to `SYNCED`. A ref guard prevents concurrent drains. Failures currently abort the loop and leave the rest pending (retried on the next online event).
- `src/services/api.ts` — legacy Axios instance with `baseURL: '/api'`. New real API integrations use @pos/api-client with app-owned configuration/storage adapters.
- None of the files above (nor `src/utils/taxCalculator.ts` or `src/types/index.ts`) is imported by the running app; only the legacy files import one another.
- Vite dev and preview both proxy `/api` to `API_PROXY_TARGET` (default `http://localhost:3000`), stripping the `/api` prefix. The web session adapter (`src/features/auth/session.ts`) gives `@pos/api-client` `VITE_API_URL` when set, otherwise `/api`. Public URLs come from the root environment projection.

**Money path.** @pos/domain is the only approved home for money/tax calculations:
integer paise, quantities scaled by 1000 and basis-point rates. The existing
src/utils/taxCalculator.ts uses decimal arithmetic and is legacy noncompliant
scaffold. Do not extend or connect it; replacement needs scoped integration and tests.

**Barcode input.** The shared `useBarcodeScanner` hook from `@pos/ui` owns scanner timing and capture-phase handling. Inventory and invoice item picking already use it.

**Styling.** Tailwind **v4** via the `@tailwindcss/vite` plugin in `vite.config.ts`. There is deliberately **no `tailwind.config.js`** — v4 is CSS-first: `src/index.css` is a single `@import 'tailwindcss'`, and theme tokens (colors, fonts, spacing, thermal print widths) go in a `@theme { }` block in that file, not in a JS config. `postcss` and `autoprefixer` were removed; v4 prefixes via Lightning CSS internally, so don't reintroduce a PostCSS chain.

**State.** Web AuthProvider owns validated session/context, persistent browser storage
and lifecycle status. TanStack Query owns server state; browser caches are future
read-only work. Legacy Zustand/mock stores are not proof of real web authentication.
The Dexie invoice upload queue remains outside the approved browser write scope.

**Auth.** Read docs/auth-development.md before integration. Landing and
/create-account use SessionForm and a web-owned actions adapter with the existing
password/OTP APIs. Protected routes validate stored credentials, require business
selection and clear tenant query data on session changes. The shared controller is
platform-neutral; Web Locks/storage and route navigation remain web adapters.
Credentials are submitted only by explicit login/signup/verify actions. Auth exit
uses the user-approved Stay / Discard and leave confirmation; no Save Changes
operation submits credentials. Signup is development-only when enabled by config.
Unknown account profile fields/permissions are not fabricated, and API role IDs
are not mapped to preview roles. Desktop runs its own backend auth in the Electron main process.

Common validation is in @pos/contracts, portable session transport/persistence in
@pos/api-client and common form presentation in @pos/ui. Unconnected mutation callbacks reject fake writes/exports; screens are not blanket-disabled.
Business switching uses the approved dropdown in the existing sidebar name block.
The original Create Business modal is API-integrated, with account-bound recovery
and original-business restoration. State is optional; no guessed state or setup
page is used. Manage Business uses real profile/catalogs and versioned owner saves;
GST Yes/No is explicit. See docs/business-profile.md.
API files, tests and test runners are read-only for this frontend task.

## TypeScript config gotchas

`strict: true` is enabled in both `tsconfig.app.json` and `tsconfig.node.json`. Also enabled:

- `verbatimModuleSyntax` — type-only imports must be `import type { X } from ...` or the build fails.
- `erasableSyntaxOnly` — no `enum`, `namespace`, or constructor parameter properties. Use union string literal types (as `types/index.ts` does).
- `noUnusedLocals` / `noUnusedParameters` — unused variables break `npm run build`, not just lint.

## Not yet wired up

- **Unused deps** — `react-hook-form`, `zod`, `@tanstack/react-virtual`, `clsx`, `tailwind-merge` are installed but unreferenced. (`lucide-react` is now used throughout auth/landing.)
- **Not built yet** — `usePermission()`, client-side UUID generation for invoices and 58mm/80mm thermal print layouts. Quotation and sales-voucher previews in `@pos/ui` already have `@media print` styles; the browser registers a UUIDv7 invoice device ID (`src/features/sales/invoiceDevice.ts`). The auth route guard already exists; the remaining conventions are target behavior.

---

# Conventions (target state)

Rules for new code. Where a rule names a file or hook that doesn't exist yet, build it at that path.

## Technical Stack

- **Framework:** React + Vite + TypeScript (strict mode — enabled)
- **Routing:** React Router (v7 installed)
- **Data & Server State:** `@tanstack/react-query`
- **Global / UI State:** Zustand
- **Form System:** `react-hook-form` + `zod`
- **Offline Engine:** Dexie.js (IndexedDB wrapper)
- **Virtualization:** `@tanstack/react-virtual`
- **Styling:** Tailwind CSS + `clsx` + `tailwind-merge`

## 1. Browser scope

- Web is back-office with offline reading only.
- Do not introduce offline checkout, financial writes or invoice upload queues.
- Desktop/mobile own offline-first billing. Browser cache integration is separate
  work and must preserve tenant isolation and use versioned storage migrations.

## 2. Tax & Financial Calculation Rules

- Use @pos/domain for all calculations and exact input scaling; no local copies.
- Preserve integer paise, scaled integer quantities and basis-point rates.
- Extend shared calculations with tests when a rule is missing.

## 3. Role-Based Security (RBAC)

- Never expose sensitive financial data (purchase prices, store margin stats) in the UI without wrapping the component or hook in a `usePermission()` check.
- Preview roles: `ADMIN`, `SALESMAN`, `STORE_MANAGER`, `ACCOUNTANT` (`UserRole` in `@pos/ui`, `packages/ui/src/types.ts`). These are UI preview roles, not the API's role catalog in `@pos/contracts`; never map one to the other without an approved decision.

## 4. Hardware Integration Rules

- Route hardware scanner input through the shared `useBarcodeScanner` hook so the payload is captured before it reaches a focused input field.
- Print layouts must strictly isolate screen CSS from `@media print` rules. POS thermal prints require strict pixel-width styling (`58mm` / `80mm`).

## Directory Conventions

Keep domain route wrappers, browser storage, and data adapters together under
`src/features/`. Keep the route table in `src/App.tsx` and cross-feature workspace
wiring in `src/app/workspace/`. Common screens, forms, and reusable UI behavior
live in @pos/ui. Portable validation, types, and money logic stay in their
shared packages.

## Integration boundary and shared-code responsibility

Read root AGENTS.md, root CLAUDE.md and docs/shared-code.md before changes.
The existing web scaffold above includes mock auth, a legacy decimal tax helper,
and an offline invoice queue that are not integrated with the real POS backend.
Treat those as current implementation facts, not as approval to override root
integer-money, shared-domain, or browser back-office scope. Do not expand those
legacy paths during unrelated work; coordinate their replacement separately.

Portable API validation/types/catalogs/paths now live in @pos/contracts; typed
transport is @pos/api-client; financial calculations are @pos/domain. Search
packages first, add missing reusable code there, and update consumers together.
Keep app-specific UI/storage adapters here. Do not create local copies or treat
mock UI roles as the server permission model. Routine extraction is authorized;
normal shared-code team review still applies.

## Unsaved changes UI policy

Unless the user explicitly requests another behavior, dirty Cancel/Close/Escape
flows must use `@pos/ui`'s `useUnsavedClose` and the existing
`UnsavedChangesDialog` (Don't Save / Save Changes). Escape keeps the draft;
Don't Save discards it; Save Changes validates and saves before continuing.
Clean forms close directly. Account and business page navigation use
`UnsavedNavigation` with the data router, including sidebar links and browser
Back. Refresh/tab close uses the browser's native unsaved-changes warning.

## Shared workspace views

All implemented workspace presentation now lives in `@pos/ui`, shared with desktop.
Route files remain local wrappers. Supply web behavior through
`src/app/workspace/useWorkspaceAdapter.ts`; see root `docs/desktop-shared-ui.md`.

## Work ownership and alignment

Read apps/web/AGENTS.md for the standing input-validation and compact-modal policy.

Our current work scope is web. Desktop app code and documentation are owned by
another developer; do not edit apps/desktop unless explicitly requested. Preserve
the intended alignment of web/desktop UI and common behavior through shared
packages, allowing platform-specific features and the root offline-scope rules
to differ. Shared changes still require checking affected consumers; needing a
desktop-specific change should be reported for coordination with its owner.
