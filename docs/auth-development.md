# Development authentication

Updated 2026-10-29. The user selected phone + password during development.
Production's final password/OTP choice remains open. This is our implementation;
no myBillBook API behavior is claimed by this document.

## Configuration

`AUTH_METHOD=password` is the default; set it explicitly in `apps/api/.env` for
clarity. `AUTH_METHOD=otp` enables the retained OTP entrypoints instead. The
unselected method's signup/login endpoints return 403. Existing refresh sessions
remain valid until expiry/revocation. Never store passwords in client local storage.

Password self-registration is enabled only in development/test. It does not verify
ownership of the phone number and is rejected in production. Existing OTP-only
accounts have a nullable password hash; registering the same phone returns 409,
never adds a password to that existing account. Recovery/credential enrollment
needs a separately designed ownership check before production.

## Database changes

Run `pnpm --filter api db:migrate` against the explicitly chosen development DB.
The changes are additive except that refresh-token business IDs become nullable:

- `0002_password_auth`: nullable `users.password_hash`, persistent
  `password_attempts`, and account-only refresh sessions (`business_id=NULL`).
- `0003_device_last_seen`: a separate nullable timestamp column. The old device
  schema accidentally mapped both creation and last-seen to `created_at`, which
  made device INSERTs fail. Historical last-seen timestamps remain unknown/null.

Fresh databases also need both manual SQL files, as described in the API README.
No existing development or production database was migrated by this coding task;
only disposable test databases were initialized.

## HTTP contract

- `GET /auth/config` -> `{ method, registrationEnabled }`.
- `POST /auth/register` -> 201 session. Body: `phone`, `password`, optional `name`,
  `deviceId`, `deviceLabel`, `platform`. Development/test only.
- `POST /auth/login` -> 200 session. Body: `phone`, `password`, optional device fields.
- `POST /auth/otp/request`, `POST /auth/otp/verify`: require OTP mode.
- `POST /auth/refresh`: rotates a refresh token. Replaying an old token revokes its
  family, including the newest descendant. Logout also revokes its family.
- `POST /auth/switch-business`: refresh token, business ID, and optional device
  fields. Current membership is checked before issuing a business token.
- `POST /account/businesses`: an account token may create a business and owner
  membership. The existing `{ business }` response is preserved.
- `GET /account/me`: verified user/business/role/device token context. The business
  and role are null before business selection; this is not a database profile API.

Session responses include `accessToken`, `refreshToken`, `expiresIn`, `businessId`,
`businesses`, `deviceId`, and `counterCode`. A new account gets real account-scoped
tokens with null business/role. Those tokens cannot access `/items` or `/sync`.
After creating a business, switch or refresh to obtain business-scoped tokens.
Clients must replace both rotated tokens on every successful refresh/switch.

Devices remain business-scoped. When switching to a different business, provide
its separate client-generated device ID if device registration is needed. An old
business's device ID is not automatically attached to a new business. The existing
invoice series format and local numbering algorithm are preserved.

## Live membership and user-management integration

Every online tenant request now checks the active membership, current database
role and membership session version. Existing JWTs without the optional `mv`
claim mean version1. New tenant sessions and refresh tokens store the current
version. Revoke increments it and revokes the target business's refresh tokens;
re-add cannot resurrect old sessions. Account routes strip a revoked/old selected
business to null and remain available for switching/recovery. Tenant routes return
403 membership_revoked. Already in-flight requests/offline cached data cannot be
erased. Detailed permissions are deferred.

Invitations require the authenticated matching-phone account and a signed
capability; they neither create accounts nor reset credentials. New users use
the configured enrollment first. The existing production enrollment limitation
above still applies. See [Manage Users](manage-users.md) for all fourteen operations.

## Password storage and request budgets

Registration accepts 15–128 characters without trimming or truncating passwords.
Node's asynchronous scrypt uses independent random 16-byte salts and parameters
N=131072, r=8, p=1, with a 64-byte derived key. Stored hashes carry a versioned
parameter prefix. Unknown/null/malformed credentials perform dummy KDF work and
receive the same invalid-credentials response; plaintext passwords are not logged
or returned. At most two KDF operations run concurrently per API process.

A committed database budget permits 10 password operations per phone per 15-minute
window, including failed login attempts and development registration. It resets
on the next request after the window expires. This is not a complete production
abuse-prevention system; deployment-level request/IP limits, credential recovery,
phone ownership, and production enrollment remain future work. Expired budget rows
can be removed by a maintenance job after the window; no cleanup scheduler is added.

References: [Node crypto](https://nodejs.org/docs/latest-v22.x/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback),
[OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt).

## Transaction and isolation guarantees

OTP failure counters and refresh-reuse revocations commit before HTTP errors are
returned. User-row locks serialize refresh/reuse/logout; token state is re-read
after locking. OTP phone operations are serialized to prevent double consumption.
Business membership lookups select each business under that membership's tenant
context rather than assuming `withSystem` bypasses RLS. Device registration locks
the business row before allocating the next counter code.

## Mobile compatibility

The existing screen reads the server's auth configuration and uses password signup
and sign-in by default. OTP is shown only when explicitly selected by the server.
First-business setup happens before entering the billing demo. Session credentials
stay in SecureStore; business ID and returned counter code are persisted in SQLite.
Mobile refuses to open a different business over existing local business data;
isolated multi-business databases remain future work. Offline billing behavior
and shared money calculations were not changed.

## Verification

`pnpm --filter api test:integration` uses Docker to create an isolated PostgreSQL 16
container, applies every generated migration and both manual SQL files, connects
as a non-superuser/non-bypass-RLS app role, runs tests, and removes its container.
It never points at an existing application database.

The suite covers development signup, duplicate-account protection, invalid
credentials, account/tenant boundaries, business creation/selection, device setup,
item writes and sync reads, unauthorized switching, refresh replay and races,
logout, request budgets, disabled production signup, OTP attempt persistence,
concurrent OTP consumption, tenant isolation, sequence allocation, and append-only
storage. These tests are separate from unit tests, so ordinary test commands do
not implicitly start Docker or modify a database.

Validation in this task: unit and disposable-database suites pass, the API builds,
and the Android app bundles. Full mobile web export still encounters the existing
expo-sqlite WASM asset-resolution issue; native UI interaction was not tested.
Use a supported Node runtime (22.18+) on the command PATH when running pnpm tasks.

Final results: 32 unit tests and 17 disposable-database integration tests passed.
All six Turbo typecheck/test tasks completed successfully; API compilation and
Android export passed. Normal test runs intentionally skip database cases; the
separate integration run executed them without skips.

## Shared source of truth

Request/response schemas, inferred session types, roles, phone/password/OTP rules
and route definitions live in `@pos/contracts`. Mobile imports them directly;
`@pos/api-client` supplies typed requests, response validation and coordinated
refreshes. Express, JWT signing/verification, scrypt and database operations remain
backend concerns. SecureStore/SQLite are mobile adapters. See `docs/shared-code.md`
for the mandatory shared-first AI policy.
