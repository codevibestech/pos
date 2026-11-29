# Run only the apps you need

The default backend database is shared **Neon**, configured in the root `.env` shared by all app commands. Docker runs the API/migration job and selected clients; it does
not start local PostgreSQL. See [the Neon setup guide](neon-development.md) for
project access, restricted roles, connection URLs and verification.

Start Docker Desktop/Engine with Compose v2, use Node22.18+ and pnpm11.0.0,
and run commands from the repository root.

## First setup

```sh
pnpm docker:setup
# Configure the restricted Neon pooled/direct URLs in the root .env.
# Maintainers: see neon-development.md for provisioning with --no-env-pull.
pnpm dev:backend
```

Setup preserves existing configuration, migrates/removes old env files and creates
one root .env plus a missing API JWT secret. It cannot invent a Neon role password
for a new teammate. Docker installs container dependencies; host pnpm install is
needed only when using host tools/tests/native apps.
Obtain the restricted URLs securely from the maintainer. The Neon Console owner
connection bypasses RLS and must not be the API runtime. Use Neon --no-env-pull to avoid overwriting runtime URLs. The optional root
NEON_ADMIN_DATABASE_URL is used only by the role provisioning command.

## Choose your work

| Command                                               | Starts                                                  |
| ----------------------------------------------------- | ------------------------------------------------------- |
| pnpm dev:backend                                      | Neon migration job → API in Docker                      |
| pnpm dev:web                                          | Same plus Docker Vite web server                        |
| pnpm dev:mobile                                       | Same plus host Metro, Android emulator defaults         |
| pnpm dev:mobile -- --device ios                       | Host Metro with iOS simulator localhost                 |
| pnpm dev:mobile -- --device phone --host 192.168.1.20 | Host Metro/API accessible over the selected LAN address |
| pnpm dev:mobile:docker                                | Same backend plus Docker Metro                          |
| pnpm dev:desktop                                      | Docker API plus host Electron                           |

Commands add services without stopping an earlier selected stack. Use
pnpm docker:down first if you want only the next selected services. Stopping the
local stack never deletes Neon data. Each teammate using the same Neon branch
sees shared records; use separate branches for isolated experiments.

The default Compose service list contains migrate and api (plus optional client
profiles). Existing local PostgreSQL volumes are preserved but unused.
pnpm docker:db is rejected in Neon mode. Explicit local fallback, only when
needed, uses DATABASE_PROVIDER=local pnpm docker:setup and compose.local.yaml;
restore Neon URLs/provider afterwards. No volumes are automatically reset.

## React Native is still a native app

Docker Metro supplies JavaScript, not Android/iOS SDKs, emulators or native apps.
Install a development build on the emulator/device first:

```sh
pnpm --filter mobile run android
# Or on macOS with Xcode:
pnpm --filter mobile run ios
```

Stop any Metro launched by that command before starting the root dev command.
Use a development build, not Expo Go; rebuild after native dependencies change.
Host Metro is recommended. Docker Metro is optional: connect the installed
client using its URL/QR in pnpm docker:logs mobile. Container terminal keys
cannot launch a host emulator. Local SQLite still supports offline billing;
using Neon does not remove the on-device database.

| Client                                  | API address                      |
| --------------------------------------- | -------------------------------- |
| Host browser / Electron / iOS simulator | http://localhost:3000            |
| Android emulator                        | http://10.0.2.2:3000             |
| Physical phone on same Wi-Fi            | http://your-computer-LAN-IP:3000 |
| Vite proxy inside Docker                | http://api:3000                  |

The launcher injects public mobile URL defaults without rewriting the mobile
env file. Physical phone mode validates the LAN address and publishes API/Metro
on LAN interfaces. Other modes bind API to loopback. Phone firewall/network
configuration and native build tools remain host responsibilities.

## Addresses and commands

API readiness: http://localhost:3000/health. Development docs:
http://localhost:3000/docs. Web: http://localhost:5173. Metro: port8081.
Database inspection: the Neon Console, not a local port5432 service.

```sh
pnpm docker:status
pnpm docker:logs api
pnpm docker:logs web
pnpm docker:logs mobile
pnpm docker:down
```

For host-only server development:

```sh
pnpm --filter api db:prepare
pnpm --filter api dev
```

The local migration command loads root .env if present; explicitly injected
environment variables take precedence. The migration runner uses
DATABASE_URL_UNPOOLED, rejects a pooled migration hostname, serializes jobs with
a session advisory lock and journals generated/manual SQL. Both migration and
API startup reject superuser/BYPASSRLS connections. On Docker startup the API
waits until migrations succeed. A failed migration blocks API startup.

## Live edits and secrets

Relevant source folders are read-only bind mounts into their containers;
API/Vite/Metro watch source edits. Host and Linux node_modules stay separate.
Rerun a dev command after dependencies, lockfile or root .env changes.
The new payments shared package is included in the API image and source mounts.

The root .env is the single source, but Database/JWT variables are injected into
API services only. Host clients use the same public projection as Docker clients. Client containers
receive public URLs, and the image build context excludes all env files,
private captures, Git history and native output. Never paste full Compose config
or docker inspect output into a chat because it may contain server secrets.
Web requests under /api use Vite's proxy. Existing mock web/desktop auth and
Manage Users screens still need their own API integration.

## Verification boundary

The previous local-Postgres setup was validated with fresh/disposable databases;
that historical result does not prove the new Neon wiring. Current Neon
verification and remaining issues are recorded in docs/neon-development.md and
[the shared backlog](project-backlog.md). Automated disposable database tests
remain available and must never be pointed at the shared production branch.

Root-env migration verification: all22 workspace typecheck/test/build tasks pass,
including all client exports. The3 environment boundary tests pass; all87
disposable PostgreSQL integration tests pass with zero skips. API migrations/Neon
checks and Docker API/web startup pass using only the root file. Client process
projections/Compose configuration and built outputs were checked for server
credentials. Legacy app envs/.env.local are removed; the actual root .env remains
ignored with mode0600 and its credentials/JWT preserved. Native packaged Windows
and physical-device execution remain outside this check.
