# apps/mobile — React Native

Read the root `CLAUDE.md` first.

**Expo vs React Native CLI is not decided yet.** Recommendation is Expo with
development builds (not Expo Go). If still undecided when you start, ask.

---

## Offline-first is the product, not a feature

- **The local SQLite database is the source of truth for the UI.** The UI reads
  from SQLite and renders immediately. It never awaits a network call to show a
  screen or complete a bill.
- The network is a background sync process, not a dependency.
- Nothing in the billing flow may block on connectivity. A shop with no internet
  must be able to bill a customer and print a receipt.

## Tax

Import from `@pos/domain`. Never reimplement, never approximate, never round
differently "for display" in a way that changes a stored value.

The server recomputes every invoice on sync and must reach the identical paise.
If it doesn't, one of the two is wrong and the customer's filing is affected.

## IDs

UUIDv7, generated on the device. The device creates invoices while offline, so
there is no server to ask for an ID.

## Invoice numbers

This device owns its own series (`INV/C1/2526/0001`) and numbers bills locally.
The number printed on the customer's copy is final — never provisional, never
renumbered at sync.

## Do not

- Do not use Expo Go once native modules are needed — build a development build.
- Do not add a dependency that needs a Mac or breaks `eas build`.
- Do not store money as a float in SQLite. `INTEGER` paise.
- Do not sync stock levels or party balances. They are derived from movements.

## Known risk to settle early

Bluetooth ESC-POS thermal printing. The RN libraries are thinly maintained and
some need a config plugin for Android 12+ permissions. Print a real receipt from
a development build before building features on top of it.
