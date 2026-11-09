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

Implemented presentation includes landing/registration and mock login, a dashboard
shell, Parties, Account Settings, Manage Business, Manage Users, user activities,
Tally Export and audit voucher previews. Settings include business/user dialogs,
a reference roles table, keyboard shortcuts and unsaved-changes confirmations.

Web and desktop render common presentation from `@pos/ui`. The web adapter uses
mock/preview data. Backend authentication/profile integration, server permissions,
invitations, business deletion and Tally export are not implemented by these
previews. Mock roles are not API permissions. Preview saves do not establish
durable backend persistence. App routes are not yet auth-protected.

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
Financial balances, transaction/ledger/item/report views, messaging, lookup and
import/export remain unavailable. Existing standalone report layouts are still
previews; Parties does not route unsupported actions into fake financial results.
Opening entry dates and Months conversion await the user's backend decisions.

See [the Parties guide](../../docs/parties.md#web-integration-2026-11-06) for
supported behavior, retry/partial-save limitations and verification, and
[the shared backlog](../../docs/settings-backlog.md) for deferred work. Shared
views retain desktop preview behavior unless an app supplies the optional live
adapter. Browser tests always use the unchanged API and disposable database.

### Application structure

React + strict TypeScript, Vite, React Router browser data routing and Tailwind v4.
TanStack Query is provided for server state; shared Zustand stores currently serve
mock session/UI state. package.json is the source of installed versions.

```text
apps/web/src/
  main.tsx                       Browser router and Query provider
  App.tsx                        App routes
  components/layout/             Layout and shared sidebar wiring
  pages/                         Thin wrappers around shared views
  platform/workspaceAdapter.ts   Web-owned data/action integration point
  config.ts                      Placeholder brand
  index.css                      Tailwind and shared theme/source scanning
```

| Shared package | Responsibility |
| --- | --- |
| `@pos/ui` | Common screens, styles, forms, dialogs and reusable React behavior |
| `@pos/contracts` | Portable validation, catalogs, API schemas and inferred types |
| `@pos/domain` | Integer money/tax logic, exact input scaling and formatting |
| `@pos/api-client` | Typed portable transport for future web API integration |

Search shared packages before implementing reusable behavior. Keep routes,
browser storage and platform configuration in the app. Supply data/actions through
the web adapter; do not import desktop or API internals. See
[shared UI architecture](../../docs/desktop-shared-ui.md).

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

## Checks and build

From the repository root:

```bash
pnpm check:shared
pnpm turbo run typecheck test
pnpm --filter web lint
pnpm --filter web build
pnpm --filter web preview
```

Build runs TypeScript checks and outputs browser assets to `apps/web/dist`.
Preview serves that build locally. The web test script is currently a placeholder;
shared package tests do not constitute a complete browser test suite.

Production hosting must serve the app entry for client-side routes because this
app uses browser history routing. Vite currently has no API proxy configured.

Read [web agent guidance](CLAUDE.md) before changes. Do not commit or push unless requested.
