# Shared Neon database

The team's backend now uses the existing Neon project **POS**
(`nameless-flower-42791963`), organization `org-frosty-fog-88870636`, branch
`production`, database `neondb`, in Singapore. This is the branch requested by the
user; its name does not change the API's NODE_ENV or turn development signup into
production authentication. Local PostgreSQL is no longer the default.

All teammates using these connection URLs see the same database. Each person
needs their own Neon login and project invitation from a maintainer to inspect
tables in the Console. This setup does not invite other people or grant project
access automatically. Never share a Neon login or add SQL credentials to a client.

## One-time maintainer setup

```sh
npm install --global neon@latest
pnpm install --frozen-lockfile
pnpm docker:setup
neon link -y --no-env-pull --org-id org-frosty-fog-88870636 --project-id nameless-flower-42791963 --branch production
neon deploy --no-env-pull
# For first role setup only, securely set NEON_ADMIN_DATABASE_URL in root .env.
pnpm neon:configure
pnpm --filter api db:prepare
pnpm neon:check
```

If the CLI requests authentication, complete `neon login` in your browser. If
global installation is unavailable, use `npx neon@latest` for CLI commands. The
link/deploy commands preserve the shared root file by disabling automatic env pull.

`neon.ts` declares only implicit Postgres. Existing Express authentication,
Drizzle/node-postgres, deferred S3 and local mobile SQLite are preserved. No Neon
Auth, Functions, Data API, Storage, AI Gateway or Realtime is provisioned. The API
still runs locally/in Docker; `neon deploy` here configures the database services,
not an externally hosted Express server or frontend.

The CLI writes the ignored `.neon` project link. Always use `--no-env-pull`
with link/checkout/deploy: its default owner URLs must not replace restricted
DATABASE_URL/DATABASE_URL_UNPOOLED in the single root .env. For first role setup,
put the direct owner URL in the optional NEON_ADMIN_DATABASE_URL field of that
same file; existing teammates need only restricted URLs from their maintainer.
There is no separate .env.local or per-app env file.

`pnpm neon:configure` loads only server/provisioning settings from root .env and creates a SQL role `pos_app`
with NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOREPLICATION/NOBYPASSRLS, and grants
database CONNECT/CREATE plus public-schema USAGE/CREATE for this repository's
migration model. The role owns the tables/migrations it creates, but FORCE RLS
still applies. The supplied owner role has BYPASSRLS and is never used by the API.
Runtime startup and migrations reject a superuser or BYPASSRLS connection.

The configure command writes restricted pooled/direct URLs only to
`.env`, retains an existing JWT secret and other settings, and uses mode 0600. Repeating setup against this configured endpoint reuses its password. If
the role exists but its runtime credentials are not present, setup refuses to
rotate an unknown password: obtain the existing URLs securely from the maintainer.
Do not create a replacement role through the Console/API assuming it has the
same privileges: Neon-managed roles can receive administrative membership.

## Other teammates

```sh
pnpm docker:setup
# Put the restricted connection URLs received securely from the maintainer
# in the root .env. Do not use neondb_owner as the runtime role.
pnpm dev:backend
# Or: pnpm dev:web / pnpm dev:mobile / pnpm dev:desktop
```

The server-only fields in the shared root .env are:

```dotenv
DATABASE_PROVIDER=neon
DATABASE_URL=<restricted pooled pos_app URL>
DATABASE_URL_UNPOOLED=<restricted direct pos_app URL>
JWT_SECRET=<this API's secret>
```

Use SSL certificate verification and channel binding. Runtime uses the pooled
endpoint through the existing reusable `pg.Pool`; migrations use the direct URL
because the migration runner holds a session advisory lock. Never send these
variables to Vite, Expo or Electron's renderer. They need only the API URL.

The default Compose stack starts **migrate → API**, plus the selected client.
There is no database container/dependency or local DB port. Migrations complete
before the API starts; the API verifies its role before listening. The existing
volume remains untouched but unused. Shared Neon data remains after containers
stop, and a teammate's changes affect everyone on this branch. Use separate Neon
branches for isolated experiments and test migrations on a branch before applying
them to shared production. Never run destructive integration fixtures on production.

No records were copied from an older local PostgreSQL volume. This task initialized
the previously empty Neon database using the repository migrations. Keep the old
volume until any required historical data has been reviewed and migrated separately.

`pnpm neon:check` verifies the restricted role, TLS, all sixteen FORCE-RLS tables,
a pooled transaction write/read rolled back using a temporary table, and a
tenantless read returning zero rows. It creates no public application records.
Normal API readiness is `GET /health`; web's Vite proxy exposes `/api/health`.

To run the server directly without Docker:

```sh
pnpm --filter api db:prepare
pnpm --filter api dev
# In another terminal:
pnpm --filter web dev
```

The mobile on-device SQLite database remains necessary for offline billing.
This change removes the team's local backend PostgreSQL requirement, not the
offline-first mobile data model or the still-pending client sync work.

## Optional local-only fallback

For an explicit isolated/local exercise, not normal shared team data:

```sh
DATABASE_PROVIDER=local pnpm docker:setup
pnpm dev:backend
```

This replaces the selected server URLs with local ones and selects
`compose.local.yaml` as an override. Existing local passwords/volumes are retained.
Restore the restricted Neon URLs/provider before returning to shared work.
`pnpm docker:db` is rejected in Neon mode because no local database is needed.
Automated disposable PostgreSQL integration tests still use temporary containers;
they do not reset or populate the shared database.

## Source and verification notes

The implementation follows Neon's documentation for
[roles](https://neon.com/docs/manage/roles),
[connection pooling](https://neon.com/docs/connect/connection-pooling),
[driver selection](https://neon.com/docs/connect/choose-connection), and
[neon.ts](https://neon.com/docs/reference/neon-ts).
The full-build issue in expo-sqlite was resolved by registering its shipped
`wasm` asset in Metro, as required by [Expo's SQLite web setup](https://docs.expo.dev/versions/latest/sdk/sqlite/#web-setup).
This proves bundling; SQLite on a hosted web page also needs the documented
COOP/COEP headers and is not claimed to have been exercised in a browser here.

## Current verification

Verified2026-11-03 with Node22.23.4/pnpm11.0.0: shared branch has eight generated
migrations through0007 and three manual migrations. All87 integration tests
passed with zero skips on disposable PostgreSQL and a temporary production clone;
the actual migration runner also passed twice on the clone. The clone was deleted
and no test fixtures were written to the shared branch.

`pnpm neon:check` passes with verified TLS, restricted pos_app,16 FORCE-RLS tables,
rolled-back pooled read/write and tenantless zero-row reads. API health and Swagger
return200. All18 workspace typecheck/test tasks, shared boundaries and all4 builds
pass, including iOS/Android/web exports. Physical mobile execution, hosted browser
SQLite, teammate access and historical local-data transfer remain open in
[the backlog](project-backlog.md). [Manage Users](manage-users.md) documents the
current session/invitation integration and deferred granular permissions.

On 2026-11-05, Parties migration `0008_parties` passed on a temporary clone of
production. A rerun confirmed it applied only once. The clone was deleted, then
the migration was applied and its checksum verified on shared Neon. Two earlier
entries in the shared migration journal have no matching SQL in this checkout.
Both entries were preserved, and the migration left the existing
`registration_challenges` table intact on the clone. The shared check passed with
TLS, restricted `pos_app`, 18 FORCE-RLS tables, a rolled-back pooled read/write
transaction, and zero rows without a tenant context.

On 2026-11-09, migrations `0015_account_profile` through
`0019_batch_stock_movements` were tested twice with the normal runner on a
temporary Neon clone, then applied to shared Neon. Each SQL checksum and
journal timestamp matched exactly once. Existing journal entries were
preserved and the clone was removed. The shared check passed with verified
TLS, 23 FORCE-RLS tables, a rolled-back pooled transaction, and zero rows
without tenant context. API health and OpenAPI returned HTTP 200. All 119
API integration tests and 22 fresh workspace tasks passed.

On 2026-11-26, migration `0021_serial_stock_movements` passed twice on
a temporary Neon branch before rollout to shared Neon. Its checksum and
journal timestamp matched exactly once. Existing journal entries were
preserved. Shared checks confirmed the new nullable UUID column and serial
index, verified TLS, 24 FORCE-RLS tables and a rolled-back pooled transaction.
API health and Swagger returned HTTP 200; serial inventory reads require
authentication. All 123 API integration tests and 22 workspace tasks passed.
The temporary branch was removed.

On 2026-11-27, migration `0022_item_pricing` passed twice on an isolated Neon
clone and shared Neon. The checksum/timestamp matched once and all 24 previous
journal entries were preserved, including the two historical unmatched entries.
All 134 API integration tests passed on the clone with zero skips. Shared checks
passed with TLS, restricted `pos_app`, 25 FORCE-RLS tables and a rolled-back
pooled write. API health, OpenAPI, pricing GET and invoice preview returned 200;
unauthenticated pricing GET returned 401. No smoke-test business records were
posted to shared Neon. All 22 workspace typecheck/test/build tasks passed.

The temporary item-pricing verification Neon clone was deleted and its removal
verified. Task-owned rollout scripts/logs were removed after consolidating the
results here; user-supplied captures were preserved.

On 2026-11-28, migration `0023_invoice_revisions` was tested twice on an isolated
Neon clone before shared rollout. SHA/timestamp matched once and all 25 prior
journal entries were preserved. The clone passed end-to-end revision, replay,
history, stock, as-of report, balance, list and cancellation checks. Shared Neon
passed TLS/restricted-role checks, 26 FORCE-RLS tables, the revision append-only
trigger and tenantless reads. Authenticated transaction list/history and public
health/Swagger returned 200; unauthenticated history returned 401. No shared
business records were posted for smoke testing. All 140 local database tests
passed with zero skips and all 22 workspace tasks passed. The temporary clone
was deleted after verification.

On 2026-12-03, migration `0028_staff_attendance` ran twice on an isolated Neon
branch. Staff HTTP checks passed for role and business isolation, enrollment,
attendance save and clear, settings and retry behavior. Shared Neon then recorded
the same migration checksum once and retained the earlier journal entries. The
three Staff tables have forced row-level security and tenantless reads returned
zero rows. The isolated branch was removed.

On 2026-12-03, migration `0029_staff_manage_users` passed two runs and the
staff membership HTTP test on an isolated Neon branch. Shared Neon recorded the
checksum once, preserved prior entries, and passed the membership trigger,
forced RLS and tenantless read checks. There were zero active Staff memberships
to backfill in shared Neon at rollout. A populated disposable PostgreSQL upgrade
verified backfilling existing staff and preserving an existing Staff ID, pay and
attendance. The temporary Neon branch was removed.

## Connection loss and safe recovery

The API handles idle `pg.Pool` errors so a disconnected idle client does not crash
the process. The pool discards that connection; later requests can establish a
new one. Availability failures during a request return HTTP 503
`{error:{code:"database_unavailable",message:...}}`; internal SQL/driver details
are not exposed. `/health` still returns 503 `{ok:false}` while its probe fails
and 200 `{ok:true}` when connectivity works again.

An interrupted COMMIT acknowledgement can leave an uncertain result. The server
never automatically reruns the business transaction. Retry the original request
with its original mutation identity, version and payload. If a compatible item
caller omitted mutationId, preserve that omission on retry. A conflict requires
explicit reconciliation, not silently choosing a newer version. These safeguards
use existing replay/sync tables; no new migration is introduced by this change.

Verification uses the disposable PostgreSQL runner, including a real terminated
idle backend and subsequent HTTP health/catalogue reads, an injected HTTP
connection failure returning 503 without automatic retry, and item fault/replay
checks. This does not claim all long outages, active COMMIT-loss cases or every
Neon incident have been physically reproduced.


On 2026-12-03, Staff overtime migration `0030_staff_overtime` was applied twice
to a temporary Neon clone and once to shared Neon. The clone and shared journal
recorded the same SQL checksum
`b8448db458eb1f67894f43f8f6d48c7798b9914684c460c0f59eb1b90db772d0`; the shared
journal contains it once. The `staff_attendance.overtime` column is nullable JSONB.
The table still has forced RLS, and tenantless reads returned zero rows. Shared
Neon checks passed with TLS, restricted `pos_app`, 30 FORCE-RLS tables and a
rolled-back pooled transaction. All 160 disposable PostgreSQL integration tests
passed with zero skips. The focused Staff HTTP suite on the Neon clone stalled
and was stopped; it is not claimed as clone-level API verification. The clone
was deleted.
