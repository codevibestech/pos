# web — browser app

**Owner:** Dev 3

## Scope decision (made): back-office, not a billing counter

Offline **reading** only — Service Worker caches the app shell plus recent data
so reports and lists survive a flaky connection. Read-only when fully offline.

**No offline billing in the browser.** Browser storage is best-effort: Safari
wipes IndexedDB after ~7 days of no interaction, and Chrome evicts under storage
pressure. An unsynced invoice deleted by the browser is lost money and a missing
legal record. Anyone who needs to bill offline uses the desktop or mobile app —
which also handle the thermal printer, something the browser cannot do reliably.

Revisit only when a real customer is blocked on it.

## Still open: where does superadmin live?

A route inside this app, or its own `apps/admin`? Your call — it mostly depends
on whether the auth model differs enough to be worth the split.

## Setup

```bash
pnpm init        # then add your own deps
```

Import shared logic from `@pos/domain` — never recompute tax locally.
