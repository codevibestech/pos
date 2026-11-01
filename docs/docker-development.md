# Run only the apps you need

This setup is for team development, not a production deployment. Start Docker
Desktop (Mac/Windows) or Docker Engine with Compose v2 (Linux). Use Node 22.18+
and the repo's pnpm 11.0.0 for the convenience commands and native tooling.
All commands below run from the repository root.

## First setup

```sh
pnpm install --frozen-lockfile
pnpm docker:setup
```

Setup creates per-app `.env` files if absent, with random API JWT/database
credentials and public client defaults. There is no root `.env`. Existing API
configuration is preserved; only missing Docker password variables are appended.
Do not share generated files. Each teammate has their own database volume and
credentials. Changing database passwords in `.env` does not change an existing
PostgreSQL volume's credentials; keep them together or rotate them deliberately.

## Choose your work

| Command | Starts |
| --- | --- |
| `pnpm dev:backend` | PostgreSQL → migration job → API, all in Docker |
| `pnpm dev:mobile` | Docker backend/database + host React Native Metro; Android emulator defaults |
| `pnpm dev:mobile -- --device ios` | Same, using localhost for the iOS simulator |
| `pnpm dev:mobile -- --device phone --host 192.168.1.20` | Same, using your computer's Wi-Fi address for a real phone |
| `pnpm dev:mobile:docker` | Docker backend/database + Docker Metro; Android emulator defaults |
| `pnpm dev:mobile:docker -- --device phone --host 192.168.1.20` | Same, reachable by a physical phone on the same LAN |
| `pnpm dev:web` | Docker backend/database + Vite web server |
| `pnpm dev:desktop` | Docker backend/database + Electron running on the host OS |
| `pnpm docker:db` | PostgreSQL only, for working on the API on the host |

Commands start the requested service and its dependencies. They do not stop apps
already running from earlier commands. Use `pnpm docker:down` before switching
if you want only the newly selected stack. Native Metro and Electron run in the
foreground; exiting them leaves Docker backend services running.

The phone command validates the LAN IP against your computer's interfaces. If
there is exactly one private LAN IPv4 address, `--device phone` can select it
automatically. A VPN/multiple interfaces require an explicit `--host`. The command
publishes the API and Docker Metro on LAN interfaces for the phone; emulator and
web commands default to loopback. Keep phone and computer on the same Wi-Fi and
allow ports 3000/8081 in your OS firewall if needed. Never use Docker's internal
`api`/`db` hostnames in a phone or browser URL.

### React Native is still a native app

Docker Metro supplies JavaScript, not an Android/iOS emulator or native SDK.
Install the development build on your emulator/device first:

```sh
pnpm --filter mobile run android
# or, on macOS with Xcode:
pnpm --filter mobile run ios
```

These commands compile/install natively and may start Metro themselves. Stop
that Metro before starting the root mobile command so port 8081 is free.
This repo uses a development build, not Expo Go. Rebuild the development client
when native dependencies change. The required `expo-dev-client` dependency is
included. Host Metro is recommended for native debugging and emulator controls.
Docker Metro is optional; open the installed app yourself and connect using the
URL/QR in `pnpm docker:logs mobile` (or enter `http://10.0.2.2:8081` in its launcher
for Android emulator, `http://127.0.0.1:8081` for iOS, your LAN URL for a phone).
The Docker terminal cannot launch your host emulator with the `a`/`i` keys.

The launcher sets the public API URL for the selected device without rewriting
`apps/mobile/.env`. For running the app directly, configure that file yourself:

| Client | Backend address |
| --- | --- |
| Host browser / Electron / iOS simulator | `http://localhost:3000` |
| Android emulator | `http://10.0.2.2:3000` |
| Real phone | `http://<computer-LAN-IP>:3000` |
| Vite's server-side proxy inside Docker | `http://api:3000` |

Electron's GUI, printing, Windows installer builds and native dependencies stay
on the host. A Linux container does not replace the Windows runtime. Web/desktop
auth screens currently use mock auth; starting their servers does not wire them
to the real authentication/profile APIs.

## Addresses and daily commands

- API health: `http://localhost:3000/health`
- API Swagger: `http://localhost:3000/docs`
- Web: `http://localhost:5173`
- PostgreSQL: `localhost:5432`, database `pos_dev`, role `pos_app`; credentials in
  `apps/api/.env`. The Docker URL is generated internally with host `db`.

```sh
pnpm docker:status
pnpm docker:logs api
pnpm docker:logs mobile
pnpm docker:down
```

Stopping containers preserves PostgreSQL data. There is deliberately no reset
command. Only explicitly remove a database volume when you intend to lose its
data. The new root stack uses `pos-dev_pgdata`; it does not adopt or remove the
legacy `apps/api/docker-compose.yml` stack or its volumes. Stop the old stack if
it occupies port 5432. Existing databases require an explicit migration plan;
do not point this fresh-volume bootstrap at a production database.

## Live edits and dependency changes

API source, each selected client's source/config files, and the shared package
source they consume are mounted from the host. API restarts with Node watch;
Vite and Metro reload changes. Web enables polling for Docker Desktop mounts.
Host and Linux `node_modules` are separate: do not mount host dependencies into
containers. Dependencies are installed from the frozen workspace lockfile in the
image. After changing package manifests, lockfile, unmounted configs or adding a
new shared dependency, rerun the relevant root dev command to rebuild the image.

Build context excludes all `.env` files, native build directories, Git history,
investigation captures and private data. Client containers receive only their
explicit public development variables, not `apps/api/.env` or database/JWT
credentials. Compose's interpolated config includes secrets; do not paste a full
`docker compose config` or `docker inspect` result into a ticket/chat.

## Database startup guarantees

PostgreSQL initializes a `pos_app` role with NOSUPERUSER/NOBYPASSRLS and makes it
the local database owner. The migration job uses that role, applies journaled
Drizzle migrations and the manual RLS/append-only/auth SQL, then exits. The API
starts only when the job succeeds and the database is healthy. A schema/policy
error blocks startup. The migration runner rejects roles that bypass RLS and
uses a database session lock to serialize concurrent migration jobs.

Manual SQL is recorded with its filename/hash and runs once. Add a new manual
migration for future changes rather than editing an applied file. This runner
is intended for databases created by this setup; it does not silently adopt a
database where SQL was manually applied without its journal. `pnpm docker:db`
alone does not apply migrations. For host API development on the generated local
configuration, run:

```sh
node --env-file=apps/api/.env apps/api/scripts/db-migrate.mjs
pnpm --filter api dev
```

## Direct Compose and port overrides

Node/pnpm are unnecessary for container runtime after setup files exist:

```sh
docker compose --env-file apps/api/.env up -d --build --wait api
docker compose --env-file apps/api/.env --profile web up -d --build --wait
docker compose --env-file apps/api/.env up -d --build --wait mobile
docker compose --env-file apps/api/.env --profile '*' down
```

Set `API_PORT`, `WEB_PORT`, or `DB_PORT` in your shell to avoid occupied ports.
For host native clients, update their public URL if the API port changes; the
mobile launcher does this automatically. `API_BIND_ADDRESS` controls API binding.
For direct Docker Metro, set `MOBILE_API_URL`, `MOBILE_DEV_HOST` and
`MOBILE_BIND_ADDRESS` as appropriate. These are orchestration variables, never
secrets or a root env file. `COMPOSE_PROJECT_NAME` allows a separate local stack,
but use distinct ports too. Defaults are shared by root commands on one computer.

If the API's existing `DATABASE_URL` points to a remote database, setup preserves
it; root Docker API still uses its own local database. A host API process uses
the original URL, so check your target before starting host migrations.

## Verification — 2026-11-01

Verified on macOS ARM64 with Docker Desktop / Linux ARM64 containers:

- All three development image targets built from the frozen lockfile.
- Fresh PostgreSQL bootstrap, five generated migrations and two manual migrations
  completed. A second migration run succeeded without duplicate SQL effects.
- The real application role is `pos_app`, with superuser and BYPASSRLS disabled;
  all 31 existing database integration checks passed against the Compose database.
- API health, Vite page/source delivery, same-origin `/api/health` and
  `/api/auth/config` proxy requests returned 200.
- Docker Metro returned its Android manifest and a successful native Android
  JavaScript bundle. The root host-Metro command also started successfully with
  the iOS simulator's localhost URL and stopped cleanly.
- Web and Metro had no API database/JWT credentials in their environment or API
  `.env` in their filesystem. Generated host `.env` files remain Git-ignored.
- Repeated setup preserved existing env values; invalid device/IP arguments were
  rejected before starting services. Shared-code guard and all 16 workspace
  typecheck/test tasks passed (ordinary database cases skip there; the separate
  Compose database integration run above had no skips).

The temporary `pos-docker-check` stack and its test-only database volume were
removed after validation. Normal `pos-dev` data and legacy volumes were not reset.
No physical phone, emulator UI, native Android/iOS compilation or Windows Electron
session was tested. Native build tooling still needs to be installed on the host.
The existing all-platform Expo export's SQLite WASM/web issue is outside this
Docker development setup; an Android bundle was verified instead.

After pulling settings UI PR #3 (`41a33bc`), the web image/mounts were extended to
include its new contracts/domain dependencies. Frozen install, shared checks and
all 16 workspace typecheck/test tasks passed again. A fresh temporary web/API/DB
stack started successfully; proxy requests, the settings screen module and both
shared package entrypoints returned 200.

References: [Compose profiles](https://docs.docker.com/compose/how-tos/profiles/),
[Compose startup dependencies](https://docs.docker.com/compose/how-tos/startup-order/),
[Expo CLI](https://docs.expo.dev/more/expo-cli/),
[pnpm Docker guidance](https://pnpm.io/docker).
