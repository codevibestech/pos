# POS Web

Browser back-office for the POS monorepo. Web supports offline reading only;
offline-first billing belongs to desktop and mobile. Root [AGENTS.md](../../AGENTS.md),
[CLAUDE.md](../../CLAUDE.md) and [shared-code policy](../../docs/shared-code.md)
govern development wherever older planning documents disagree.

## Setup

Use Node.js >=22.18 and pnpm 11.0.0 as declared in the root package.json.
Run from the repository root:

```bash
pnpm install
pnpm --filter web dev
```

Open the local URL printed by Vite. After pulling dependency/workspace changes,
run `pnpm install` again and restart Vite. This refreshes workspace dependency
links. Shared packages ship source and need no separate build.

## Current screens and status

Web uses backend authentication and protected routes through its platform
adapter and `@pos/api-client`. Business/profile and Parties integration, inventory
and other adapter capabilities are documented in their module guides. Shared
presentation comes from `@pos/ui`; an existing screen does not establish that
all of its actions have live backend support. Inspect its adapter and the
[single backlog](../../docs/project-backlog.md) before describing its status.

`apps/api` is owned by the backend developer and is read-only for web work. Its
contract is the development Swagger UI (`http://localhost:3000/docs`, raw spec
at `/openapi.json`, generated from `apps/api/src/http/openapi.ts`). Check it
before wiring or assuming an endpoint, field or error code. Report missing or
wrong contracts instead of working around them in the browser.

Mock roles are not API permissions. Restricted preview saves do not establish
durable persistence; deferred deletion, export, printing and provider features
must not report fake success. See [current web decisions](docs/decision.md) and
[shared UI architecture](../../docs/desktop-shared-ui.md).

## Architecture

### Parties routes and table loading

Web Parties now uses the existing API through shared contracts/client and the
coordinated browser session. Canonical routes are `/app/home/parties`, `/new`
and `/:partyId`; old `/app/parties` links still redirect. Search, category/type
filters, name sorting, page navigation and include-archived control real server
queries. Page size is 25. All Parties counts active parties; the table footer
shows the filtered count. Details load directly by ID and default to Profile.

Owner profile/category/custom-field/shipping/credit/bank edits and party
archive/restore are connected. Member reads exclude owner-only bank requests.
Party page-row balances and dated opening-entry APIs are available. Financial
history/statements/outstanding/ageing APIs are documented in the Transactions
guide; check each screen adapter before assuming those views are integrated.
Item reports, messaging, provider lookup and import/export retain the backlog
scope. UI month/week display conversion is separate from the backend day count.

See [the Parties guide](../../docs/parties.md#web-integration-2026-11-06) for
supported behavior, retry/partial-save limitations and verification, and
[the shared backlog](../../docs/project-backlog.md) for deferred work. Shared
views use the platform-supplied adapter; web and desktop integration must each
be verified independently. Browser tests always use the unchanged API and disposable database.

### Application structure

React + strict TypeScript, Vite, React Router browser data routing and Tailwind v4.
TanStack Query owns server state. Legacy stores may still serve preview UI
state; real authentication uses the shared session adapter. `package.json` is
the source of installed versions.

```text
apps/web/src/
  main.tsx                       Browser router and Query provider
  App.tsx                        Route URLs, redirects, and lazy entry points
  app/workspace/                 Layout, sidebar, and workspace adapter
  features/auth/                  Auth routes, session storage, and browser locks
  features/sales/                 Invoices, credit notes, stock reads, and recovery
  features/inventory/             Items, godowns, and browser barcode printing
  features/sales-vouchers/        Sales voucher and settled invoice preview routes
  features/quotations/            Quotation preview route
  features/parties/               Party routes and data adapter
  features/online-orders/         Merchant routes and public storefront runtime
  features/accounting/           Cash, bank, and Expenses routes
  features/reports/               Report routes and query-string dispatch
  features/settings/              Settings route wrappers
  features/staff/                 Staff attendance route
  config.ts                      Brand and web-specific route constants
  index.css                      Tailwind and shared theme/source scanning
```

| Shared package    | Responsibility                                                     |
| ----------------- | ------------------------------------------------------------------ |
| `@pos/ui`         | Common screens, styles, forms, dialogs and reusable React behavior |
| `@pos/contracts`  | Portable validation, catalogs, API schemas and inferred types      |
| `@pos/domain`     | Integer money/tax logic, exact input scaling and formatting        |
| `@pos/api-client` | Typed portable transport used by web API adapters                  |

Search shared packages before implementing reusable behavior. Keep routes,
browser storage and platform configuration in the app. Supply data/actions through
the web adapter; do not import desktop or API internals. See
[shared UI architecture](../../docs/desktop-shared-ui.md).

Keep route components focused on composing shared views and route state.
Put browser persistence and API wiring next to the feature that owns them.
In sales, the invoice list uses server-side paging, search, filtering, and sorting.
Keep result rows and totals on the same query. The workspace shell and route
wrappers load lazily, with separate entry points for credit notes, barcode
printing, and live order conversion.

All money is integer paise, quantities are scaled by 1000 and rates are basis
points. Do not calculate financial values locally or duplicate shared schemas.
Never bundle secrets; any `VITE_` configuration must be public.

Dirty Cancel/Close/Escape flows use the shared Don't Save / Save Changes dialog.
Escape keeps the draft. Account/business navigation also guards unsaved changes;
refresh/tab close uses the browser's native warning.

## Legacy code boundaries

`src/utils/taxCalculator.ts` uses decimal arithmetic and does not meet root money
policy. Do not extend or connect it to new screens. Replacement requires a scoped
migration to `@pos/domain` with meaningful tests.

`src/db/index.ts` and `src/hooks/useSyncEngine.ts` contain an old Dexie invoice
queue/upload scaffold. They are not an approved browser offline-write workflow
or proof of an implemented API sync contract. Do not wire them into new screens.
Preserve local data; Dexie schema changes require versioned migrations. Future
offline reading must use an approved tenant-scoped cache.

`src/services/api.ts` is a legacy Axios scaffold. New real API integration uses
`@pos/api-client` with app-owned adapters. Local mock types are not API contracts.

None of these legacy files, or `src/types/index.ts`, is imported by the running
app today; only the legacy files import one another.

## Checks and build

From the repository root:

```bash
pnpm check:shared
pnpm turbo run typecheck test
pnpm --filter web lint
pnpm --filter web test
pnpm --filter web test:browser
pnpm --filter web build
pnpm --filter web preview
```

Build runs TypeScript checks and outputs browser assets to `apps/web/dist`.
Preview serves that build locally. `test` runs the Node tests in
`tests/*.test.mjs`. `test:browser` builds the frontend, starts the unmodified API
against a disposable PostgreSQL database (Docker) and runs the Playwright specs
in `tests/browser/`. Never point browser fixtures at shared Neon.

Vite dev and preview proxy `/api` to `API_PROXY_TARGET` (default
`http://localhost:3000`) and strip the `/api` prefix. The web session adapter
configures `@pos/api-client` with `VITE_API_URL` when set and `/api` otherwise. Production hosting must serve the
app entry for client-side routes because this app uses browser history routing,
and must either provide the same `/api` routing or set `VITE_API_URL`.

Read [web agent guidance](CLAUDE.md) before changes. Do not commit or push unless requested.
