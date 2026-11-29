# Current web decisions

Updated 2026-11-29. Root [AGENTS.md](../../../AGENTS.md),
[CLAUDE.md](../../../CLAUDE.md) and [shared-code policy](../../../docs/shared-code.md)
govern this app. This guide keeps current decisions and their reasons. Remaining
implementation belongs in the [single backlog](../../../docs/project-backlog.md).

## Platform and shared boundaries

Web is the browser back-office with offline reading only. Mobile and desktop own
offline-first billing. Existing Dexie invoice queues and the decimal
`taxCalculator.ts` are legacy scaffold; do not extend/connect them as approved
billing paths. Preserve local data and use versioned storage migrations.

Use `@pos/domain` for integer money/tax/input scaling, `@pos/contracts` for schemas
and inferred types, `@pos/api-client` for transport, and `@pos/ui` for shared
web/desktop presentation. App-owned adapters supply routes, browser storage and
configuration. This prevents copied calculations and sibling-app dependencies.
React Native uses native controls rather than importing React DOM screens.

## Authentication and state

The real web auth adapter uses shared session UI/client behavior, coordinated
browser refresh and tenant query cleanup. Login defaults to the backend's
configured method; development password enrollment uses the existing mock
challenge and is not production phone verification. The old browser password
store and OTP-only preview flow are not authentication architecture.

TanStack Query owns server state. App-specific UI state is separate; no browser
cache or mock role establishes backend access. Read [authentication](../../../docs/auth-development.md)
for the current flow. Do not invent password recovery or permissions from a
preview screen. Full granular permissions remain deferred by the user.

## Rendering and UI conventions

- Tailwind v4 uses `@tailwindcss/vite` and CSS theme tokens; do not add a parallel
  legacy PostCSS/config pipeline solely to match a reference template.
- TypeScript strict checks remain enabled. Use current package manifests for
  versions; no copied stack/version inventory is maintained here.
- Use the installed `lucide-react` icon family consistently. Match reference
  size/weight without introducing a second family for visual similarity.
- Keep the display brand configurable. The legacy Dexie database name is a
  storage identity; renaming it needs a migration, not a cosmetic replacement.
- Shared routes/views receive injected platform behavior; web's data router and
  desktop's hash router remain platform responsibilities. See
  [shared UI architecture](../../../docs/desktop-shared-ui.md).
- Keyboard/focus, loading/error behavior and responsive craft ship with the
  feature. Use [design](design.md) and [interaction rules](rules.md); ordinary
  layout choices do not need a new product approval.

## Preview and integration evidence

A deterministic fixture proves UI behavior only. Real integration additionally
requires authorization, persistence, retries and financial correctness. Distinguish
payment initiated/pending/verified/unknown, invoice settlement, server acceptance
and print status. A success toast, QR or browser print dialog is not payment or
physical-print confirmation.

Use shared fields and operation identities in adapters. Preserve a draft and its
mutation identity after an uncertain save; do not create a second financial
operation to recover a lost response. UI-only role gating never substitutes for
backend permission checks. Mock/scenario adapters must not impersonate real data.

## Superseded planning guidance

The former October blueprint and early decisions about browser offline writes,
app-local tax arithmetic, no router, mock-only auth and undecided desktop renderer
are superseded by the current sources above. Useful UI acceptance details are
in `design.md`; future counter, alias, offline/recovery and release requirements
are retained in the single backlog. The Invoice Settings designer reference is
in [its module guide](../../../docs/invoice-settings.md#frontend-designer-integration).
