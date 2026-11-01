# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Two kinds of content below. **Current Reality** describes code that exists — trust it. **Conventions (target state)** describes the intended design — follow it when building, but do not assume those files, hooks, or folders exist yet.

## System Profile & Role

You are acting as a Principal Frontend Engineer building a production-grade, offline-first billing, POS, and GST inventory management system in React. The backend is an external Node.js microservice API.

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

Offline-first POS / billing frontend for Indian GST invoicing. The product has no final name yet — UI copy uses the placeholder `BRAND` constant in `src/pages/Landing.tsx`. (The Dexie database is still named `myBillBook` in `src/db/index.ts`; renaming it would orphan existing local data, so leave it until there is a real name and a migration.) Early scaffold: `App.tsx` is a stub and no routes or components exist — the domain core (types, IndexedDB, tax math, sync, scanner) is what's built.

**Installed versions** (package.json is the source of truth, not the stack list below): React **19.2**, Vite **8**, react-router-dom **v7** (not v6 — APIs differ), @tanstack/react-query v5, Dexie 4, Zustand 5, Tailwind v4.

## Architecture

**Local-first write path.** Invoices are written to IndexedDB via Dexie first, then pushed to the server in the background — the app must keep taking sales while offline.

- `src/db/index.ts` — Dexie schema (`products`, `parties`, `pendingInvoices`). Index strings here mirror fields in `src/types/index.ts`; changing indexes requires a `.version(n)` bump, not an edit to `version(1)`.
- `src/hooks/useSyncEngine.ts` — listens to `online`/`offline`, drains `pendingInvoices` where `syncStatus === 'PENDING_SYNC'` to `POST /api/invoices/sync`, flips rows to `SYNCED`. A ref guard prevents concurrent drains. Failures currently abort the loop and leave the rest pending (retried on the next online event).
- `src/services/api.ts` — shared axios instance with `baseURL: '/api'`. Note `useSyncEngine` calls bare `axios` with a full path instead; prefer `apiClient` for new calls.
- There is no Vite dev proxy, so `/api` assumes a same-origin backend. Add `server.proxy` in `vite.config.ts` if pointing at a separate API.

**Money path.** `src/utils/taxCalculator.ts` is the only place GST is computed and the one file where correctness matters most. It handles `INCLUSIVE`/`EXCLUSIVE` tax modes and `INTRA_STATE` (CGST+SGST split, remainder assigned to SGST so halves sum exactly) vs `INTER_STATE` (IGST). Every intermediate goes through `roundCurrency` (2dp, epsilon-corrected). Keep new pricing logic here rather than inline in components.

**Barcode input.** `src/hooks/useBarcodeScanner.ts` distinguishes a hardware scanner from human typing purely by inter-keystroke timing on a capture-phase document listener. The threshold is `MAX_KEY_INTERVAL_MS = 35` — that constant is the single source of truth and a calibration knob, not a magic number. A slow scanner or a fast typist changes behavior; tune it there.

**Styling.** Tailwind **v4** via the `@tailwindcss/vite` plugin in `vite.config.ts`. There is deliberately **no `tailwind.config.js`** — v4 is CSS-first: `src/index.css` is a single `@import 'tailwindcss'`, and theme tokens (colors, fonts, spacing, thermal print widths) go in a `@theme { }` block in that file, not in a JS config. `postcss` and `autoprefixer` were removed; v4 prefixes via Lightning CSS internally, so don't reintroduce a PostCSS chain.

**State.** Three layers, don't mix them: Zustand (`useAppStore`, from `@pos/ui`) for session/user, TanStack Query (provider in `main.tsx`) for server state, Dexie for persisted domain data.

`src/types/index.ts` is the single source of truth for domain shapes (`Product`, `Party`, `Invoice`, `LineItem`, roles, permissions, status unions). Extend it rather than declaring local variants.

**Auth (fully mocked).** Routes: `/` (landing), `/create-account` (register — phone → OTP → set password), `/app/dashboard` (no route guard yet, see `docs/decision.md` #11). Login is phone + password by default, from `LoginDrawer`; **Forgot password?** drops into phone(known) → OTP → set new password, then logs in.

**The whole auth flow now lives in `packages/ui`, shared with `apps/desktop`** (see `packages/ui/CLAUDE.md`) — `LoginDrawer`, `OtpFields`, `PasswordField`, `QrLoginPanel`, `Drawer`, `Toaster`, `useAppStore`, `useMockAuthStore`, `useToastStore`/`toast`, and the `usePhoneField`/`useOtpStep`/`usePasswordSetup` hooks are all imported from `@pos/ui`, not from local `src/store`/`src/components`/`src/hooks` files — those were deleted from this app. Import from `@pos/ui`; do not recreate a local copy.

- `useMockAuthStore` — the only fake "backend": a `phone → password` map, Zustand + `persist` (localStorage), so "already registered" / "wrong password" survive a reload. Replace its three methods with real API calls when the backend exists; every caller (in both apps) is untouched.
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

## 1. Offline-First Mandate

- Retail billing **must keep working even when offline**.
- All critical reads (Products, Customers) must fall back to local IndexedDB (`src/db/`).
- Offline invoice creation must save locally with `syncStatus: 'PENDING_SYNC'` using client-generated UUIDs (`crypto.randomUUID()`) and queue for auto-flush on network recovery (`useSyncEngine`).

## 2. Tax & Financial Calculation Rules

- **Never rely on async network requests to calculate item taxes on active bill entries.**
- Perform all calculations synchronously via `src/utils/taxCalculator.ts`.
- Maintain the exact distinction between **Inclusive** and **Exclusive** GST.
- Tax splitting: Intra-State (same state) → CGST (50%) + SGST (50%); Inter-State → IGST (100%).

## 3. Role-Based Security (RBAC)

- Never expose sensitive financial data (purchase prices, store margin stats) in the UI without wrapping the component or hook in a `usePermission()` check.
- Roles: `ADMIN`, `SALESMAN`, `STORE_MANAGER`, `ACCOUNTANT` (defined in `src/types/index.ts`).

## 4. Hardware Integration Rules

- Hardware scanners pipe keystrokes far faster than humans type. Always route barcode input through `useBarcodeScanner.ts` so the payload is captured before it reaches a focused input field. Do not hardcode a second timing threshold — use the constant in that hook.
- Print layouts must strictly isolate screen CSS from `@media print` rules. POS thermal prints require strict pixel-width styling (`58mm` / `80mm`).

## Directory Conventions

Target layout. `components/ui/` and `components/auth/` are **not** local
folders to build — that's `packages/ui` now (see above). `components/billing/`
(invoice table, line items, print modals) is the one still to be built locally
once there's a real billing screen; check there and in `@pos/ui` before
writing a new shared-looking component either place.

```text
src/
├── assets/          # Static assets & global styling
├── components/
│   └── billing/     # Invoice table, line items, print modals — not built yet
├── db/              # Dexie.js database schema & offline storage
├── hooks/           # App-specific hooks (sync, scanner, shortcuts) — auth hooks are in @pos/ui
├── pages/           # Route views (Billing POS, Inventory, Customers)
├── services/        # Axios API clients & backend endpoints
├── store/           # App-specific Zustand stores — session/toast/mock-auth are in @pos/ui
├── types/           # Domain shapes this app owns (Product, Party, Invoice, LineItem, …)
└── utils/           # Financial, tax, and math utility calculations
```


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
