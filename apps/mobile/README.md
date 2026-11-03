# mobile — React Native (Expo SDK 57)

Expo with **development builds**, not Expo Go.

## Setup

To work with the Docker backend, from the repo root run `pnpm docker:setup` and
`pnpm dev:mobile` (Android emulator), or `pnpm dev:mobile -- --device ios`.
A physical phone uses `--device phone --host <computer-LAN-IP>`.
Optional `pnpm dev:mobile:docker` runs Metro in Docker too. Build/install the
native development client with the commands below first. See
[Docker development](../../docs/docker-development.md).

```bash
# From repository root; use MOBILE_API_URL in the shared root .env.
pnpm docker:setup
pnpm install --frozen-lockfile
pnpm --filter mobile run android     # or: run ios
```

The first run compiles a development build and installs it. After that,
`pnpm --filter mobile dev` starts the bundler against that build.

**Do not use Expo Go.** This app needs native modules (SQLite now, a Bluetooth
printer shortly) and Expo Go cannot load them. People hit that wall, conclude
"Expo can't do native", and switch to the bare CLI unnecessarily.

## Structure

```
index.ts               registerRootComponent
metro.config.js        workspace resolution — see below
src/
  App.tsx              runs migrations, then renders
  db/
    client.ts          openDatabaseSync + PRAGMA user_version migrations
    migrations.ts      local schema, append-only list
  lib/
    ids.ts             UUIDv7, generated on device
    finYear.ts         Apr–Mar financial year as "2526"
    series.ts          this device's next invoice number
  screens/
    QuickBillScreen.tsx  smoke test for @pos/domain
```

## metro.config.js — don't simplify it

It watches the workspace root so `@pos/domain` resolves and hot-reloads.

It also deliberately leaves **hierarchical lookup enabled**. Most monorepo
guides tell you to disable it — those are written for npm and yarn, which hoist
everything into one flat `node_modules`. pnpm does the opposite: a package's
dependencies live beside it under `.pnpm/`, so Metro must be able to walk up
from a resolving file to find them. Disabling it breaks Expo's own internals
with `Unable to resolve module expo-modules-core`.

Verify a change to it with a real bundle, not just by starting the app:

```bash
pnpm --filter mobile run build
```

## Local database is the source of truth

Screens read from SQLite and render immediately. The network is a background
process, never something a screen awaits — a shop with no internet must still
be able to bill a customer and print a receipt.

Migrations are a plain array in `db/migrations.ts`, tracked with
`PRAGMA user_version`. Append to it; never edit a migration that has shipped,
or devices in the field diverge from new installs.

## Invoice numbers

This device owns its own series — `INV/C1/2526/0001` — and allocates numbers
locally with no network. The number printed on the customer's copy is final.
GST Rule 46(b) allows multiple series as long as each is internally
consecutive, which is exactly what one-series-per-device gives you.

`counterCode` comes from the server once, at device registration.

## Do this before building features

**Print a receipt to a real Bluetooth thermal printer from a development
build.** ESC-POS libraries in this ecosystem are thinly maintained and some
need a config plugin for Android 12+ permissions. It is the only part of the
Expo decision that could genuinely go wrong — find out in week one.

## Not built yet

- The sync engine (outbox drain, pull cursor). The `outbox` and `sync_state`
  tables exist; the loop does not. It belongs in `packages/sync` when the
  desktop app needs it too — not copied.
- Full navigation, item and party screens, printing.
- Business switching with isolated local databases; the client currently blocks
  opening another business over existing local data.

Diagnostics: `npx expo-doctor` checks for SDK version mismatches.

## Authentication

The server reports its selected method through `/auth/config`. Development uses
phone + password and offers account creation with a 15–128 character password.
OTP fields appear only when the server selects OTP explicitly. New accounts
create their first business before entering billing. Tokens remain in SecureStore;
the selected business and returned counter code are kept in local sync state.

The password/OTP production decision remains open. See
[the auth contract](../../docs/auth-development.md).

## Shared contracts and transport

Login/forms use `@pos/contracts` validators and session types. The API adapter
injects the public base URL and SecureStore methods into `@pos/api-client`;
typed endpoints/response checks/refresh coordination live in the common package.
`@pos/domain` supplies calculations, exact numeric input scaling and invoice
formatting. SQLite allocation, credentials and UI stay platform-specific.
Read [the mandatory shared-code workflow](../../docs/shared-code.md).
