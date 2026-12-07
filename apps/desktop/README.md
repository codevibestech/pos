# desktop — Windows (Electron)

**Owner:** Dev 2

## Decided: shares design system + auth flow with `apps/web` via `@pos/ui`

Electron is a shell around a React app. The screens `apps/web` had already
built — `Landing`, `CreateAccount`, `LoginDrawer` and its OTP/password/QR
pieces, `Drawer`, `Toaster`, design tokens — moved into `packages/ui` and both
apps render the same components. See `packages/ui/CLAUDE.md` for what belongs
there and what doesn't.

Pages (`Landing.tsx`, `CreateAccount.tsx`, `Dashboard.tsx`) stay per-app: each
is a thin composition of the shared pieces plus this app's own routing
(`HashRouter` here, since Electron loads the renderer from `file://` in
production — `BrowserRouter` assumes an http(s) origin).

Screens neither app has built yet (the actual billing/invoice UI) are still
an open question — raise it before building the same one twice.

## Desktop-only concerns

Keep these behind a small `platform` module so shared UI stays portable:

- local SQLite (`better-sqlite3`)
- USB / ESC-POS thermal printing
- auto-update

## Setup

Scaffolded with `electron-vite` (React + TypeScript). Main/preload/renderer
each get their own tsconfig; see `electron.vite.config.ts`.

```bash
pnpm install
pnpm --filter desktop dev     # launches the Electron app with HMR
```

| Script | Does |
|---|---|
| `dev` | `electron-vite dev` — run locally with HMR |
| `build` | typecheck, then `electron-vite build` |
| `build:win` | `build`, then package a Windows installer via electron-builder |
| `test` | SQLite persistence/recovery and signed offline access, expiry, clock and isolation tests |
| `test:native` | verify the installed SQLite binary loads in Electron |
| `typecheck` | `tsc --noEmit` for both the node (main/preload) and web (renderer) configs |

Import shared logic from `@pos/domain` (money/tax) and `@pos/ui` (design
system, auth flow) — never recompute tax locally, never fork a component
that already exists there.

Fonts (Inter, Poppins) are self-hosted under `src/renderer/src/assets/fonts/`,
not loaded from Google Fonts like `apps/web` does — this app is offline-first
and shouldn't need a CDN to render its own headings on first launch.

The Phase 2 storage foundation lives in `src/main/storage`; its validated IPC
and recovery contract, local schema, checks and remaining Windows acceptance
are documented in [the offline migration guide](docs/existing_migration.md#phase-2--add-persistent-desktop-storage).
Existing module screens still use their API adapters until Phase 6. Native
SQLite binaries are pinned with the driver; postinstall checks their Electron
loading and packaging runs a separate Windows persistence smoke check.

Phase 3 adds signed offline enrollment in the main process. Run root
`pnpm offline:keys`, restart the API, and rebuild desktop with the matching public
pin. The private key stays server-only. See the
[auth integration guide](../../docs/auth-development.md#desktop-offline-enrollment).
Enrollment retains pending work on expiry/logout and checks account/business,
device and permissions. Phase 4 downloads now complete bootstrap before allowing
local business use; current module screens still need Phase 6's local adapters. Windows
Electron/DPAPI runtime acceptance remains open as recorded in OFF-009.

Apply API migration `0031_chemical_lilandra` plus manual
`0004_workspace_downloads.sql` before using downloads. Desktop automatically
applies SQLite migration 2 with a pre-upgrade recovery copy. Capture/page retries
preserve unsent work; confirmed datasets and the cursor publish together. See
[the sync API guide](../../docs/sync.md) for setup, permissions and recovery.
