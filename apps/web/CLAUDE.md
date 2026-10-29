# apps/web — browser app

Read the root `CLAUDE.md` first.

---

## Scope: back-office, not a billing counter

This app is for reports, administration and viewing data. **It does not do
offline billing.**

Offline **reading** only: a Service Worker caches the app shell and recent data
so reports survive a flaky connection. When fully offline the app is read-only.

## Why — do not "improve" this without asking

Browser storage is best-effort, not durable. Safari clears IndexedDB after about
seven days without interaction, and Chrome evicts under storage pressure.
`navigator.storage.persist()` is a request, not a guarantee.

An unsynced invoice deleted by the browser is lost money and a missing legal
record. That risk is fine for a cached report and unacceptable for a bill.

Anyone who needs to bill offline uses the desktop or mobile app — which are
durable and can drive a thermal printer, something the browser cannot do
reliably.

If a real customer is blocked on browser billing, that is a product decision for
the team, not something to add inside a PR.

## Consequences

- Never write unsynced financial data to IndexedDB or localStorage.
- Never build a local mutation queue here.
- Writes go to the API. If the API is unreachable, say so — do not queue silently.

## Tax and money

Display only. Totals come from the API or from `@pos/domain` — never computed
ad hoc in a component.

## Open question

Superadmin: a route inside this app, or its own app? Ask before assuming.

## Shared-code responsibility

Follow root AGENTS.md/CLAUDE.md and docs/shared-code.md. Search packages before
writing a rule, schema, DTO, catalog, formatter or transport helper. If missing,
put reusable code in the common package first, then import it; do not create an
app-local copy. Use @pos/contracts, @pos/domain and @pos/api-client as appropriate.
Keep app-specific security/database/native/UI adapters here. Update all consumers
and run shared checks. Routine extraction is authorized; team review still applies.
