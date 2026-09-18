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
| `test` | placeholder until there's UI worth testing |
| `typecheck` | `tsc --noEmit` for both the node (main/preload) and web (renderer) configs |

Import shared logic from `@pos/domain` (money/tax) and `@pos/ui` (design
system, auth flow) — never recompute tax locally, never fork a component
that already exists there.

Fonts (Inter, Poppins) are self-hosted under `src/renderer/src/assets/fonts/`,
not loaded from Google Fonts like `apps/web` does — this app is offline-first
and shouldn't need a CDN to render its own headings on first launch.
