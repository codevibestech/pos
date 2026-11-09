# apps/desktop — Windows (Electron)

Read the root `CLAUDE.md` first.

---

## Offline-first, same as mobile

Local SQLite (`better-sqlite3`) is the source of truth for the UI. Billing never
waits on the network. A shop with the internet down keeps selling.

## Keep desktop-only concerns behind a `platform` module

Only these are genuinely desktop-specific:

- local SQLite access
- USB / ESC-POS thermal printing
- auto-update
- filesystem access

Everything else — screens, forms, validation, calculations — should be portable.
Keeping the native bits behind one module is what makes UI sharing with
`apps/web` work without a rewrite.

## UI comes from `@pos/ui`, not a local copy

The design system and the auth flow (`AuthLanding`, `AuthRegistration`,
`AuthProvider`, and `AuthGate`) live in `packages/ui` and are shared with
`apps/web` verbatim. Import them —
do not fork a duplicate under `src/renderer/src/components/`.

`Landing.tsx`, `CreateAccount.tsx` and `Dashboard.tsx` are this app's own thin
compositions of those shared pieces (routing here is `createHashRouter`, not
`createBrowserRouter` — see `packages/ui/CLAUDE.md`). Before building a screen
`apps/web` doesn't have yet, check whether it's about to get one there too —
raise it rather than building the same thing twice in parallel PRs.

Fonts are the one place this app deliberately diverges from `apps/web`:
self-hosted under `src/renderer/src/assets/fonts/` instead of Google Fonts,
because this app has to render correctly offline from the first launch.

Electron's main process owns the auth client and OS-encrypted session storage.
The preload bridge exposes auth operations and session context to the renderer.
Use the root `DESKTOP_API_URL` for configuration. See
[`docs/auth-development.md`](../../docs/auth-development.md).

## Tax and money

From `@pos/domain`. The desktop app and the mobile app must produce identical
totals for identical input — that is the entire reason the package exists.

## Do not

- Do not store money as a float in SQLite. `INTEGER` paise.
- Do not sync stock levels or party balances. Sync the movements.
- Do not write a second sync engine. Sync logic is shared with mobile; if it
  needs changing, change the shared code.

## Shared-code responsibility

Follow root AGENTS.md/CLAUDE.md and docs/shared-code.md. Search packages before
writing a rule, schema, DTO, catalog, formatter or transport helper. If missing,
put reusable code in the common package first, then import it; do not create an
app-local copy. Use @pos/contracts, @pos/domain and @pos/api-client as appropriate.
Keep app-specific security/database/native/UI adapters here. Update all consumers
and run shared checks. Routine extraction is authorized; team review still applies.

## Shared workspace views

All implemented web views now render from `@pos/ui` through local route wrappers.
Supply desktop behavior in `src/renderer/src/platform/workspaceAdapter.ts`; see
root `docs/desktop-shared-ui.md`. Keep native services out of shared views.
