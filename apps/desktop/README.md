# desktop — Windows (Electron)

**Owner:** Dev 2

## Open question: how much does this share with `apps/web`?

Electron is a shell around a React app. If the billing screens here and in
`apps/web` end up being the same screens, they belong in one shared UI package
rather than two copies that drift apart within a month.

Evidence worth knowing: myBillBook's own frontend job posting covers **both**
the web app and the Electron desktop app in one role — which only works if the
code is shared.

Decide with Dev 3 before either of you builds the same screen twice.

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

Import shared logic from `@pos/domain` — never recompute tax locally.
