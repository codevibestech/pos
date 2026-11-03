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
neon init -y --no-agent-setup --org-id org-frosty-fog-88870636 --project-id nameless-flower-42791963 --branch production --services postgres
neon deploy
pnpm neon:configure
pnpm --filter api db:prepare
pnpm neon:check
```

If the CLI requests authentication, complete `neon login` in your browser. If
global installation is unavailable, use `npx neon@latest` for CLI commands. The
initial requested init command tried agent integration setup automatically; the
repeat command above avoids reinstalling unrelated agent integrations.

`neon.ts` declares only implicit Postgres. Existing Express authentication,
Drizzle/node-postgres, deferred S3 and local mobile SQLite are preserved. No Neon
Auth, Functions, Data API, Storage, AI Gateway or Realtime is provisioned. The API
still runs locally/in Docker; `neon deploy` here configures the database services,
not an externally hosted Express server or frontend.

The CLI writes the ignored `.neon` project link and pulls provisioning variables
into root `.env.local` (or existing root `.env`). These owner URLs are used only
for provisioning. They must never be mounted into client services or copied into
`apps/api/.env` as runtime credentials. This user-requested CLI output is the
explicit exception to the usual no-root-secrets rule; it is not a shared env file.

`pnpm neon:configure` loads that provisioning env, creates a SQL role `pos_app`
with NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOREPLICATION/NOBYPASSRLS, and grants
database CONNECT/CREATE plus public-schema USAGE/CREATE for this repository's
migration model. The role owns the tables/migrations it creates, but FORCE RLS
still applies. The supplied owner role has BYPASSRLS and is never used by the API.
Runtime startup and migrations reject a superuser or BYPASSRLS connection.

The configure command writes restricted pooled/direct URLs only to
`apps/api/.env`, retains an existing JWT secret and other settings, and uses mode
0600. Repeating setup against this configured endpoint reuses its password. If
the role exists but its runtime credentials are not present, setup refuses to
rotate an unknown password: obtain the existing URLs securely from the maintainer.
Do not create a replacement role through the Console/API assuming it has the
same privileges: Neon-managed roles can receive administrative membership.

## Other teammates

```sh
pnpm install --frozen-lockfile
pnpm docker:setup
# Put the restricted connection URLs received securely from the maintainer
# in apps/api/.env. Do not use neondb_owner as the runtime role.
pnpm dev:backend
# Or: pnpm dev:web / pnpm dev:mobile / pnpm dev:desktop
```

The relevant server-only variables are:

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
[the backlog](settings-backlog.md). [Manage Users](manage-users.md) documents the
current session/invitation integration and deferred granular permissions.
