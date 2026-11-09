# apps/api — backend

Read the root `CLAUDE.md` first. These rules are additional and specific to the
backend.

**Stack: Express 5 + Drizzle + PostgreSQL.** Decided; do not swap it.

The default team database is shared Neon. Use pooled `DATABASE_URL` for requests
and direct `DATABASE_URL_UNPOOLED` for migrations/session advisory locks, with
verified TLS/channel binding. Both use restricted `pos_app`, never the supplied
owner role. Startup/migrations enforce non-superuser/non-BYPASSRLS. Root .env is shared configuration;
NEON_ADMIN_DATABASE_URL is provisioning-only and excluded by the API loader. See
`docs/neon-development.md` and keep destructive fixtures off shared production.

Keep raw SQL in `db/queries/` rather than scattered through services, so
reports and aggregates stay ORM-independent.

Never remove the `import "./types.ts"` at the top of `db/client.ts`. It installs
the int8 parser, without which every bigint — all our money — arrives as a
string and arithmetic silently becomes concatenation.

---

## Authentication

The user chose phone + password for development. `AUTH_METHOD=password` is the
default. Passwords use Node's asynchronous scrypt with independent salts;
`POST /auth/register/otp/request` and `POST /auth/register` implement
development/test signup with a mock challenge. `/auth/login` signs in.
Production's final method remains undecided. `AUTH_METHOD=otp` explicitly selects
the retained OTP routes; production delivery still needs an SMS provider.
Keep the signup mock code scoped to password registration outside production.
Do not add a default password or credential-reset-by-phone path.

Password signup creates the first owner business and starts a business-scoped
session. Accounts without an accessible business receive account tokens
(`biz=null`, `role=null`). `authenticateAccount` permits account/bootstrap routes;
`authenticate` requires a selected business for all tenant data routes.
Create a business, then switch/refresh to obtain its tenant token. The caller's
chosen business must be checked against current memberships before token issuance.

**businessId comes from a verified JWT claim and nowhere else.** Never a header,
query parameter or body field. RLS faithfully enforces whatever tenant it is
handed, so a client that can name its own tenant makes RLS decorative.
`http/auth.ts` is the only place that decides what the tenant is.

Failed OTP attempt counts and reuse-triggered revocations must commit before
returning an error. Return a failure outcome from the transaction and throw after
it commits. Throwing inside the transaction rolls back the security update.
Serialize refresh/reuse/logout operations per user, and re-read tokens after
acquiring the lock. Business names are read under each verified membership's
RLS context; `withSystem` does not exempt queries from database policies.

**Auth runs through `withSystem`, not `withTenant`.** users, memberships,
otp_challenges and refresh_tokens are system tables with no business_id policy —
a user exists before any business, and membership lookups are cross-business by
definition. `withSystem` is deliberately awkward to name and grep for. If you
reach for it from a feature module, you are bypassing tenant isolation.

**Refresh tokens rotate and detect reuse.** Presenting an already-rotated token
means it was captured and replayed, so the whole family is revoked. Do not
"fix" that by making tokens reusable.

Access tokens are 1 hour even though devices go offline for days. A device needs
no token to work offline — it reads and writes its own SQLite. Tokens only
matter when syncing, and a syncing device is online and can refresh.

Manage Users is an authorized exception for reading/writing system memberships
inside `withTenant`: explicitly scope every membership query to the verified
business and actor/target keys, and recheck the current owner under the business
lock before management mutations. Never run unrestricted identity searches from
clients. Account invitation acceptance derives its tenant only from the verified,
domain-separated invitation capability, with matching authenticated phone identity.
See docs/manage-users.md. Detailed permissions are deferred by the user.

## Two things that break `pnpm dev`

Node runs this app's TypeScript directly by **stripping** types, which erases
annotations but cannot emit code. So these are unusable here, and fail at boot
with `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` rather than at typecheck:

- **constructor parameter properties** — `constructor(readonly x: string)`.
  Declare the field and assign it in the body. See `http/errors.ts`.
- **`enum`** and **`namespace`** — use `as const` arrays and plain objects.

`tsc --noEmit` accepts all of them, so CI stays green while the dev server is
dead. If you add one, you will only find out by running the server.

## API docs

`src/http/openapi.ts` generates the spec from the zod schemas the routes already
validate with. When you add a route, register it there — do not write a separate
schema for the docs, or they start lying the first time someone adds a field.

Docs are disabled when NODE_ENV is production. Keep it that way.

## Tenant isolation — get this right before any table has data

Every tenant table gets a `business_id` column and Row-Level Security:

```sql
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON invoices USING (
  business_id = current_setting('app.business_id', true)::uuid
);
```

Every request runs inside one transaction with the tenant set:

```ts
await db.transaction(async (tx) => {
  // SET LOCAL cannot take bind parameters — use set_config, or you have
  // built SQL injection into the tenancy layer.
  await tx.execute(sql`SELECT set_config('app.business_id', ${businessId}, true)`);
  // every query in here must run on tx, not on the pool
});
```

A query that escapes the transaction gets a different pooled connection with no
tenant set. With RLS on that returns **zero rows** — a visible bug. Without RLS
it returns **every business's rows**. Fails closed, not open. That is the whole
point, so never disable RLS to make a query work.

## Every write appends to `sync_log`, in the same transaction

```
sync_log(business_id, seq, entity, entity_id, op, version, payload, device_id, created_at)
```

A write path that skips this is invisible to every other device. There are no
exceptions — if you add a new table that clients read, it emits sync_log rows.

## `sync_log.seq` must not come from a bare `bigserial`

This is subtle and it silently loses data.

Transaction A takes seq=100, B takes seq=101, **B commits first**. A client
pulling at that moment sees 101 and advances its cursor. When A commits, seq=100
is in the past — that change is never delivered to that device. Permanently.

Take the number from a per-business counter row instead, late in the transaction:

```sql
UPDATE sync_counters SET seq = seq + 1
 WHERE business_id = $1 RETURNING seq;
```

## Invoice numbering

Per-device series: `INV/C1/2526/0001`. Each device numbers its own series
offline, so the number printed on the customer's copy is final. GST Rule 46(b)
permits multiple series as long as each is internally consecutive.

The server issues `device_id` and `counter_code` once, at device registration.
Do not assign invoice numbers centrally at sync time — that requires the device
to be online at billing time, which defeats the product.

## Idempotency

Every mutation from a client carries a client-generated `mutation_id`. Record it
in `applied_mutations`. A replay returns the stored result and writes nothing.
A dropped response must be safe to retry — clients will retry.

## Also

- Business profiles use GET/PATCH `/businesses/current`, tenant identity from the
  JWT, owner-only writes, and `{ mutationId, baseVersion, changes }`. Keep patch
  fields strict; never accept actor/tenant IDs or broad financial settings here.
- Profile retries use actor/operation/request metadata in `applied_mutations`.
  Acquire the business row lock before checking replay state, and commit profile,
  replay result and one `business` sync event together. Creation publishes the
  initial profile; explicit-tenant legacy backfill is documented separately.

- Tax comes from `@pos/domain`. Never recompute it here, not even for validation.
- Snapshot endpoint for new devices — never make a device replay years of log.
- Money columns are `bigint` paise; quantities are `bigint` scaled by 1000.

## Shared-code responsibility

Follow root AGENTS.md/CLAUDE.md and docs/shared-code.md. Search packages before
writing a rule, schema, DTO, catalog, formatter or transport helper. If missing,
put reusable code in the common package first, then import it; do not create an
app-local copy. Use @pos/contracts, @pos/domain and @pos/api-client as appropriate.
Keep app-specific security/database/native/UI adapters here. Update all consumers
and run shared checks. Routine extraction is authorized; team review still applies.
