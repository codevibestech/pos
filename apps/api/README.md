# api — backend

**Owner:** Dev 1

## Stack: not decided yet

Set it up however you land. Candidates discussed:

- **Express 5 + Sequelize** — fine, familiar, ships fast
- **Express 5 + Drizzle** — better TypeScript inference, generated migrations
- NestJS if you want the structure imposed

PostgreSQL either way.

## Non-negotiables, whatever you pick

These are decisions the other apps depend on. Changing them later is expensive.

1. **Row-Level Security on every tenant table.** `business_id` column plus an
   RLS policy, and `set_config('app.business_id', $1, true)` at the start of
   every request transaction. A forgotten `WHERE business_id` must return zero
   rows, not another shop's data.
   Note: `SET LOCAL` cannot take bind parameters — use `set_config(...)` or you
   have built an injection hole into your tenancy layer.

2. **Money is `bigint` paise. Quantities are `bigint` scaled by 1000.**
   No floats, no `numeric` round-tripping through JSON. Use `@pos/domain` for
   every calculation — do not reimplement tax here.

3. **Every write appends a `sync_log` row in the same transaction.** A write
   path that skips this is invisible to every other device.

4. **`sync_log.seq` must not come from a bare `bigserial`.** Concurrent
   transactions commit out of order and a client will skip a change silently and
   permanently. Take the number from a per-business counter row instead.

5. **Ledger and invoices are append-only.** Cancellation writes a reversal;
   the original row stays.

## Setup

```bash
pnpm init        # then add your own deps
```

Add `build`, `test`, `typecheck` and `dev` scripts to `package.json` so Turborepo
picks this app up.
