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

## Auth and tokens

Tokens live in `expo-secure-store` (Keychain / EncryptedSharedPreferences),
never in AsyncStorage or SQLite. The refresh token mints access tokens for a
whole business for 90 days — it is a credential, not app data.

`api/client.ts` refreshes once on a 401 and retries, transparently. A device
returning from days offline will always need that on its first sync.

**Never put `api/client.ts` on the path of a user action.** Screens read and
write local SQLite and return immediately. If billing a customer awaits a fetch,
the app now needs the network, which is the one thing it is built not to need.

`deviceId()` is generated once and kept in `sync_state`. The server ties this
device's invoice series (C1, C2…) to it — a device that forgets its id gets a
new series and restarts numbering at 0001.

## Do not

- Do not use Expo Go once native modules are needed — build a development build.
- Do not add a dependency that needs a Mac or breaks `eas build`.
- Do not store money as a float in SQLite. `INTEGER` paise.
- Do not sync stock levels or party balances. They are derived from movements.

## Known risk to settle early

Bluetooth ESC-POS thermal printing. The RN libraries are thinly maintained and
some need a config plugin for Android 12+ permissions. Print a real receipt from
a development build before building features on top of it.
