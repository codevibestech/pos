# API — backend development

Express 5, Drizzle and PostgreSQL. Start with the [root README](../../README.md)
for the team workflow, the [module guides](../../README.md#module-guides) for
integration, and the [single backlog](../../docs/project-backlog.md) for open work.

## Run the backend

From the repository root:

```sh
pnpm docker:setup
# Set restricted Neon URLs in root .env; see the Neon guide.
pnpm dev:backend
```

Docker applies generated and manual migrations, then starts the API on port 3000. It does not start local PostgreSQL. [Neon setup](../../docs/neon-development.md)
explains credentials and the explicit local-only fallback.

For host-only development, install root dependencies and configure root `.env`,
then run:

```sh
pnpm --filter api db:prepare
pnpm neon:check
pnpm --filter api dev
```

Runtime uses the pooled connection; migrations use the direct connection and a
session advisory lock. Both reject superuser/BYPASSRLS roles. Use the normal
migration runner rather than applying selected old migration numbers manually.
Never use the Neon owner as the API role.

## Source map

| Path under this app                   | Responsibility                                                      |
| ------------------------------------- | ------------------------------------------------------------------- |
| `src/server.ts`, `src/app.ts`         | Startup, routing and graceful shutdown                              |
| `src/env.ts`                          | Validated server configuration from the root environment projection |
| `src/db/types.ts`, `src/db/client.ts` | PostgreSQL bigint parsing, pool and Drizzle                         |
| `src/db/tenant.ts`, `src/db/sync.ts`  | Tenant transaction and committed per-business sync sequence         |
| `src/db/schema/`, `drizzle/`          | Schema, generated migrations and manual security SQL                |
| `src/http/`                           | Authentication, context, validation, errors and generated OpenAPI   |
| `src/modules/`                        | Feature routes and application/database services                    |

## Adding or changing backend behavior

1. Read root and API `AGENTS.md`/`CLAUDE.md` instructions where present and
   [shared-code policy](../../docs/shared-code.md). Search existing modules and
   shared packages before adding a new path.
2. Put portable validation, API schemas/types and paths in `@pos/contracts`;
   financial calculations in `@pos/domain`; typed calls in `@pos/api-client`.
3. Enforce live tenant/role access in the backend. Run tenant queries on the
   `tx` supplied by `withTenant`, not a separate pool connection. Retain FORCE RLS.
4. Commit related records, replay/version checks, audit where applicable and sync
   events atomically. Use the business counter for sync order. Financial records
   and revisions remain append-only; correction/cancellation creates linked facts.
5. Register changed routes in `src/http/openapi.ts`, using shared schemas and
   frontend-readable field/workflow/examples/errors documentation. Check actual
   route/validation/response behavior; generated schemas alone do not prevent
   incorrect descriptions, examples or missing route registration.
6. Update the existing module guide and backlog, then run appropriate checks.
   Item CRUD now uses the shared transaction-backed owner/replay helper; see
   [safe item writes](../../docs/inventory.md#safe-item-master-writes) for retry and versioned-delete behavior.

Keep the `db/types.ts` import before pool initialization. It configures bigint
handling; money is integer paise and quantities use scaled integers. Development
runs TypeScript with Node type stripping: avoid enums, namespaces and constructor
parameter properties that need emitted runtime code.

## Swagger and authentication

Development Swagger: `http://localhost:3000/docs`; raw definition:
`http://localhost:3000/openapi.json`. Both are disabled in production.

Use [the authentication guide](../../docs/auth-development.md) for signup/login,
Bearer authorization, business selection, device registration and refresh.
Development defaults to phone + password; mock enrollment does not send SMS or
verify phone ownership. Account-only tokens cannot enter tenant routes. Do not
copy mock credentials or assume production enrollment is implemented.

## Verification

From the repository root:

```sh
pnpm --filter api typecheck
pnpm --filter api test
pnpm check:shared
# Requires Docker; creates and removes its own disposable PostgreSQL database:
pnpm --filter api test:integration
```

The integration runner applies generated/manual migrations twice and tests with
an isolated non-superuser/non-bypass-RLS role. It covers auth, settings, users,
parties, transactions and tenant guarantees. Ordinary tests may skip integration
cases without their explicit test configuration. Do not run financial/destructive
fixtures against shared Neon. Live rollout, platform acceptance and provider
behavior require separate evidence recorded in the relevant guide/backlog.
