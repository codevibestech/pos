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

Parties → Reports → Receivable Ageing Report opens `/app/reports/ageing-report`.
It includes grouped Not yet due/Overdue columns, party-name search, a total row
and the shared report export controls. Only positive saved To Collect balances
are shown in Total Amount; search also limits that total. Due/overdue bucket
cells and totals remain unavailable (`—`) because the current preview has no
invoice due dates. Opening balances must not be assigned invented ageing buckets.
Email/download/print remain UI-only actions.

Parties → Reports → Item Report By Party opens
`/app/reports/show?report_type=item%20report%20by%20party&source=parties`.
Its category filter limits the available party list and clears an incompatible
party selection. Date range defaults to This Week. The six report columns and
empty state match the party-detail item report; item transactions are not yet
connected, so choosing a party/date does not manufacture sales or purchase rows.
Both report pages reuse the same header, favourite control and back-link handling.

Parties → Reports → Partywise Outstanding opens
`/app/reports/show?report_type=party%20wise%20outstanding&source=parties`.
The report uses the current session's saved preview party balances, category
filters and All/To Collect/To Pay views. Header/filters stay above the scrollable
table. Today is the only available report date; historical balances, email,
Excel/PDF exports and printing are not implemented. Favourite is a local toggle.
Directions are labelled explicitly rather than inferring the reference app's
positive/negative balance convention. The back link restores the source Parties
URL, including its query parameters.

Row actions provide Edit and Delete. Edit reuses the validated party form and
unsaved-changes confirmation; Delete requires confirmation. Preview edits and
deletions update the table and summary only for the mounted workspace session.
Party saves reject repeated submissions of the same draft revision, including
after a fast save completes; failed saves remain retryable and Save & New accepts
a fresh draft.
Deleted preview rows are retained internally and excluded from the active list;
no API, ledger records or persistent storage are changed.

Party forms and nested category, shipping and settings dialogs share one
navigation guard. Back/navigation prompts for unsaved drafts; Save Changes saves
nested drafts before validating/saving the party. Invalid drafts keep the user
on the form. The category selector offers No category, and a renamed/deleted
active category filter resets to all parties.

- `/app/home/parties` is the canonical web Parties URL.
- Clicking a party row opens `/app/home/parties/:partyId`. The searchable party
  list and Transactions/Profile/Ledger/Item Wise Report tabs share saved preview
  party details. `tab=profile`, `tab=ledger` and `tab=items` preserve the selected
  view on Back/Forward; changing tabs replaces history. Transactions and item
  history start empty. Ledger shows only the entered opening balance, not a
  calculated transaction statement. Export/print/share and invoice actions remain
  unavailable until their workflows are implemented. Missing preview IDs show a
  recovery link, including after refresh clears session-only parties.
- `/app/home/parties/new` opens Create New Party.
- Older `/app/parties` and `/app/parties/new` links redirect to the canonical
  routes, preserving their query string and fragment.
- Route composition belongs to the app. Web supplies `basePath` to the shared
  Parties view; desktop keeps its existing route through the default prop.

The current UI preview renders all matching in-memory parties in the scrollable
table. It does not yet implement server pagination, incremental loading or list
virtualization. The All Parties card shows the total count independently of
search/category/balance filters. Query parameters such as `page`, `per_page` and
`index_tab` are preserved on legacy redirects but do not currently control rows
or filters. Do not add misleading pagination parameters to generated links.

In a paginated implementation, `page=1&per_page=15` normally requests the first
15 rows, while a total count of 22 still describes the entire matching dataset.
A reference screenshot alone cannot establish whether that app appends later
pages through infinite scrolling or uses another loading strategy.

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
