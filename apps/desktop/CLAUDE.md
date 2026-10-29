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
`apps/web` possible later without a rewrite.

## Before building a billing screen

Check whether `apps/web` already has it, or is about to. If the same screen is
built twice it will drift within a month.

That decision is open and belongs to Dev 2 and Dev 3 together — raise it rather
than deciding it inside a PR.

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
