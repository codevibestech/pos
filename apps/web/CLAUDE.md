# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Two kinds of content below. **Current Reality** describes code that exists — trust it. **Conventions (target state)** describes the intended design — follow it when building, but do not assume those files, hooks, or folders exist yet.

## System Profile & Role

Build the browser back-office with offline reading only, under root AGENTS.md,
CLAUDE.md and docs/shared-code.md. Offline-first billing belongs to desktop/mobile.
The existing backend is apps/api; connect it through approved shared contracts.

## Commands

```bash
npm run dev      # Vite dev server
npm run build    # tsc -b (project refs) then vite build
npm run lint     # oxlint (not ESLint)
npm run preview  # serve dist/
```

There is no test runner installed. Don't reference `npm test`; if a change needs a check, propose adding one rather than assuming Vitest/Jest exists.

---

# Current Reality

Common workspace screens now live in @pos/ui with local route wrappers and
platform adapters. They use mock auth and preview data, not live API integration.
The Dexie database remains named myBillBook; renaming it requires a data migration.

**Installed versions** (package.json is the source of truth, not the stack list below): React **19.2**, Vite **8**, react-router-dom **v7** (not v6 — APIs differ), @tanstack/react-query v5, Dexie 4, Zustand 5, Tailwind v4.

## Architecture

**Legacy offline scaffold.** The files below are existing code, not approved
browser architecture. Do not extend or connect the invoice queue to new screens.
Web supports offline reading only; future caches must respect tenant boundaries.

- `src/db/index.ts` — Dexie schema (`products`, `parties`, `pendingInvoices`). Index strings here mirror fields in `src/types/index.ts`; changing indexes requires a `.version(n)` bump, not an edit to `version(1)`.
- `src/hooks/useSyncEngine.ts` — listens to `online`/`offline`, drains `pendingInvoices` where `syncStatus === 'PENDING_SYNC'` to `POST /api/invoices/sync`, flips rows to `SYNCED`. A ref guard prevents concurrent drains. Failures currently abort the loop and leave the rest pending (retried on the next online event).
- `src/services/api.ts` — legacy Axios instance with `baseURL: '/api'`. New real API integrations use @pos/api-client with app-owned configuration/storage adapters.
- There is no Vite dev proxy, so `/api` assumes a same-origin backend. Add `server.proxy` in `vite.config.ts` if pointing at a separate API.

**Money path.** @pos/domain is the only approved home for money/tax calculations:
integer paise, quantities scaled by 1000 and basis-point rates. The existing
src/utils/taxCalculator.ts uses decimal arithmetic and is legacy noncompliant
scaffold. Do not extend or connect it; replacement needs scoped integration and tests.

**Barcode input.** `src/hooks/useBarcodeScanner.ts` distinguishes a hardware scanner from human typing purely by inter-keystroke timing on a capture-phase document listener. The threshold is `MAX_KEY_INTERVAL_MS = 35` — that constant is the single source of truth and a calibration knob, not a magic number. A slow scanner or a fast typist changes behavior; tune it there.

**Styling.** Tailwind **v4** via the `@tailwindcss/vite` plugin in `vite.config.ts`. There is deliberately **no `tailwind.config.js`** — v4 is CSS-first: `src/index.css` is a single `@import 'tailwindcss'`, and theme tokens (colors, fonts, spacing, thermal print widths) go in a `@theme { }` block in that file, not in a JS config. `postcss` and `autoprefixer` were removed; v4 prefixes via Lightning CSS internally, so don't reintroduce a PostCSS chain.

**State.** Three layers, don't mix them: Zustand (`useAppStore`, from `@pos/ui`) for session/user, TanStack Query (provider in `main.tsx`) for server state, future approved browser caches for offline reads. The legacy Dexie invoice queue is not an approved write path.

src/types/index.ts contains legacy UI shapes, not canonical API contracts.
Infer portable transport types from @pos/contracts schemas. Mock roles must
never be silently mapped to server permissions.

**Auth (fully mocked).** Routes: `/` (landing), `/create-account` (register — phone → OTP → set password), `/app/dashboard` (no route guard yet, see `docs/decision.md` #11). Login is phone + password by default, from `LoginDrawer`; **Forgot password?** drops into phone(known) → OTP → set new password, then logs in.

**The whole auth flow now lives in `packages/ui`, shared with `apps/desktop`** (see `packages/ui/CLAUDE.md`) — `LoginDrawer`, `OtpFields`, `PasswordField`, `QrLoginPanel`, `Drawer`, `Toaster`, `useAppStore`, `useMockAuthStore`, `useToastStore`/`toast`, and the `usePhoneField`/`useOtpStep`/`usePasswordSetup` hooks are all imported from `@pos/ui`, not from local `src/store`/`src/components`/`src/hooks` files — those were deleted from this app. Import from `@pos/ui`; do not recreate a local copy.

- `useMockAuthStore` — the only fake "backend": a `phone → password` map, Zustand + `persist` (localStorage), so "already registered" / "wrong password" survive a reload. The backend already implements phone/password auth; connect it through an app-owned adapter and @pos/api-client in a scoped integration.
- `usePhoneField`, `useOtpStep`, `usePasswordSetup` — small single-purpose hooks composed per screen (2–3 each) instead of one fused "auth" hook. `useOtpStep`'s `DEMO_OTP` is `'123456'`.
- `OtpFields` is props-driven (not tied to one hook's shape) so it serves both "editable phone → OTP" (register) and "phone already known → OTP" (forgot password).
- `src/pages/Landing.tsx`, `CreateAccount.tsx`, `Dashboard.tsx` stay local — they're thin, app-specific compositions of the shared pieces, not shared themselves.

## TypeScript config gotchas

`strict: true` is enabled in both `tsconfig.app.json` and `tsconfig.node.json`. Also enabled:

- `verbatimModuleSyntax` — type-only imports must be `import type { X } from ...` or the build fails.
- `erasableSyntaxOnly` — no `enum`, `namespace`, or constructor parameter properties. Use union string literal types (as `types/index.ts` does).
- `noUnusedLocals` / `noUnusedParameters` — unused variables break `npm run build`, not just lint.

## Not yet wired up

- **Unused deps** — `react-hook-form`, `zod`, `@tanstack/react-virtual`, `clsx`, `tailwind-merge` are installed but unreferenced. (`lucide-react` is now used throughout auth/landing.)
- **Not built at all** — `usePermission()`, client-side UUID generation for invoices, print/thermal layouts, and a route guard on `/app/dashboard`. The Conventions below specify these; none exist yet.
- `README.md` is still the stock Vite template.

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
- Roles: `ADMIN`, `SALESMAN`, `STORE_MANAGER`, `ACCOUNTANT` (defined in `src/types/index.ts`).

## 4. Hardware Integration Rules

- Hardware scanners pipe keystrokes far faster than humans type. Always route barcode input through `useBarcodeScanner.ts` so the payload is captured before it reaches a focused input field. Do not hardcode a second timing threshold — use the constant in that hook.
- Print layouts must strictly isolate screen CSS from `@media print` rules. POS thermal prints require strict pixel-width styling (`58mm` / `80mm`).

## Directory Conventions

Routes and platform adapters stay in src/. Common screens, forms and reusable UI
behavior live in @pos/ui. Portable validation/types and money logic must not be
recreated under local types/ or utils/ folders.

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
normal shared-code team review still applies. The current web/desktop mock login
has not been connected to the new backend by this backend-focused PR.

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
`src/platform/workspaceAdapter.ts`; see root `docs/desktop-shared-ui.md`.

## Work ownership and alignment

Read apps/web/AGENTS.md for the standing input-validation and compact-modal policy.

Our current work scope is web. Desktop app code and documentation are owned by
another developer; do not edit apps/desktop unless explicitly requested. Preserve
the intended alignment of web/desktop UI and common behavior through shared
packages, allowing platform-specific features and the root offline-scope rules
to differ. Shared changes still require checking affected consumers; needing a
desktop-specific change should be reported for coordination with its owner.
