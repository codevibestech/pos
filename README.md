# POS

GST billing and POS software in one monorepo: backend, React Native mobile,
Windows desktop and browser back-office. The backend/mobile developer owns
`apps/api` and `apps/mobile`; teammates own web and desktop. Reusable code lives
in `packages/`.

## Start here

| You need to…                              | Read                                                                        |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| Run the project                           | Quick start below; [Docker details](docs/docker-development.md)             |
| Connect to the shared database            | [Neon setup](docs/neon-development.md)                                      |
| Integrate an API                          | [Swagger](http://localhost:3000/docs), then the relevant module guide below |
| Understand remaining work and priorities  | [Single project backlog](docs/project-backlog.md)                           |
| Change shared logic or use a coding agent | [Shared-code policy](docs/shared-code.md), root `AGENTS.md` and `CLAUDE.md` |

## Quick start

Install Node.js 22.18+ in the Node 22 line and pnpm 11.0.0. Start Docker
Desktop, or Docker Engine with Compose v2. On Windows use Linux containers.
Run all commands from this repository root.

```sh
npm install --global pnpm@11.0.0
pnpm docker:setup
```

Setup creates the single root `.env` from `.env.example` and a missing JWT
secret, preserving existing configuration. Obtain the restricted Neon connection
URLs securely from the maintainer and put them in root `.env`. Maintainers use
[Neon provisioning](docs/neon-development.md#one-time-maintainer-setup).
Never put the database owner URL or server secrets in a client app.

Choose only the stack you need:

| Your work                 | Command                                                 | Runs                                                         |
| ------------------------- | ------------------------------------------------------- | ------------------------------------------------------------ |
| Backend                   | `pnpm dev:backend`                                      | Migrations → Docker API, connected to Neon                   |
| Web + backend             | `pnpm dev:web`                                          | Docker API + Vite                                            |
| Mobile + backend          | `pnpm dev:mobile`                                       | Docker API + host Metro, Android defaults                    |
| iOS + backend             | `pnpm dev:mobile -- --device ios`                       | Docker API + host Metro, iOS defaults                        |
| Physical phone            | `pnpm dev:mobile -- --device phone --host 192.168.1.20` | API/Metro on your actual LAN address; replace the example IP |
| Windows desktop + backend | `pnpm dev:desktop`                                      | Docker API + host Electron                                   |

Docker installs its own dependencies. For host tools, tests, Metro or Electron,
install workspace dependencies too:

```sh
pnpm install --frozen-lockfile
```

After intentionally changing dependencies, use `pnpm install` to update the
lockfile and commit it with that change. Frozen installation checks that an
existing checkout matches the committed dependency versions.

Mobile needs Android Studio/SDK/JDK or Xcode. Build/install the development
client once with `pnpm --filter mobile run android` or
`pnpm --filter mobile run ios`. Stop any Metro started by that command before
using the root launcher. Use a development build, not Expo Go. See
[mobile networking and native tools](docs/docker-development.md#react-native-is-still-a-native-app)
for simulators, phones and optional Docker Metro.

| Service                             | Address                                                            |
| ----------------------------------- | ------------------------------------------------------------------ |
| API and readiness                   | `http://localhost:3000`, `http://localhost:3000/health`            |
| Swagger / raw OpenAPI (development) | `http://localhost:3000/docs`, `http://localhost:3000/openapi.json` |
| Web                                 | `http://localhost:5173`                                            |
| Metro                               | Port 8081                                                          |
| Shared database                     | Neon Console; no local PostgreSQL in the default stack             |

```sh
pnpm docker:status
pnpm docker:logs api
pnpm docker:down
```

Starting another stack adds services. Stop the previous one first if you only
want the newly selected apps. Stop host Metro/Electron separately. Stopping
containers preserves Neon data; teammates using the same branch see the same
records. Use disposable databases/branches for destructive tests.

## Repository map

```text
apps/api        Express 5 + Drizzle + PostgreSQL
apps/mobile     Expo / React Native; local SQLite for offline billing
apps/desktop    Electron / Windows; shared React UI with native adapters
apps/web        React / Vite browser back-office; offline reading only
packages/contracts   Shared schemas, types, catalogs and API paths
packages/domain      Integer money/GST calculations and input scaling
packages/api-client  Typed HTTP client and coordinated refresh
packages/payments    Static UPI URI / QR generation, no payment execution
packages/ui          Shared web/desktop presentation and UI behavior
```

Use integer paise, quantities scaled by 1000 and basis-point rates through
`@pos/domain`. Clients may calculate immediate previews with shared logic; the
backend validates and recalculates before saving. PostgreSQL migrations, tenant
isolation, append-only financial records and atomic sync remain API concerns.

The root `.env` is the only environment file. Launchers pass explicit server
and public client projections; do not copy it into clients or Docker images.
[Shared environment tooling](docs/shared-code.md#shared-environment-tooling)
explains this boundary.

## Module guides

Swagger describes endpoint fields, examples and errors. These guides explain
integration workflows and relevant research; open tasks live only in the backlog.

| Module / responsibility                                                     | Guide                                                                                         |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Login, signup, sessions, device/business selection                          | [Authentication](docs/auth-development.md)                                                    |
| Business profile                                                            | [Business Settings](docs/business-profile.md)                                                 |
| Invoice preferences and frontend designer                                   | [Invoice Settings](docs/invoice-settings.md)                                                  |
| Bank metadata and payment QR                                                | [Bank accounts](docs/bank-accounts.md)                                                        |
| Memberships, invitations and role labels                                    | [Manage Users](docs/manage-users.md)                                                          |
| Party profiles, addresses, categories and custom fields                     | [Parties](docs/parties.md)                                                                    |
| Items, Item Settings, stock, batches, serials and godowns                   | [Inventory](docs/inventory.md)                                                                |
| Sales/purchases, payments, returns, balances, reports and invoice revisions | [Transactions](docs/transactions.md)                                                          |
| Shared web/desktop views and platform adapters                              | [Shared UI](docs/desktop-shared-ui.md)                                                        |
| Backend development                                                         | [API README](apps/api/README.md)                                                              |
| Platform development                                                        | [Web](apps/web/README.md), [desktop](apps/desktop/README.md), [mobile](apps/mobile/README.md) |

## Checks

Installing host dependencies with `pnpm install --frozen-lockfile` enables the
Husky pre-commit hook. It runs `pnpm lint` (currently web only) and
`pnpm check:shared` before each commit.

Run from the root after installing host dependencies:

```sh
pnpm check:shared
pnpm turbo run typecheck test
pnpm build
# Docker-based disposable database suite:
pnpm --filter api test:integration
```

Choose checks appropriate to your change. Ordinary test runs can skip database
cases; use the disposable integration runner to verify database behavior. Never
point destructive integration fixtures at shared Neon. See the module guide and
[backlog](docs/project-backlog.md) for verification limits and remaining scope.
