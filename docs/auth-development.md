# Development authentication

Updated 2026-11-08. The user selected phone + password during development.
Production's final password/OTP choice remains open. This is our implementation;
no myBillBook API behavior is claimed by this document.

## Web integration (2026-11-05)

Scope: frontend UI and existing-API integration for web. `apps/api` is read-only except
the user-authorized 2026-11-05 fix making creation state optional (contract,
nullable storage/migration, OpenAPI and focused regression tests);
backend developers own routes, services, migrations, security and API test runners.
Earlier task edits to the API pool, auth integration test and test runner were
reverted at the user's request. Only the optional-state correction below is an authorized backend change.

For local web development, set root `WEB_API_URL=/api`. Vite proxies same-origin
requests to the existing backend. `WEB_API_URL=http://localhost:3000` bypasses that
proxy and causes cross-origin requests from port 5173; the existing API does not
enable that browser CORS flow. After changing root configuration, recreate/restart
the web service so Vite receives the updated public value. Backend CORS changes
are not required for the local proxy integration.

Landing and `/create-account` use the shared real-session form and portable
`@pos/api-client`. `/auth/config` selects password/OTP and development signup
availability. Shared schemas validate phone, password and confirmation; passwords
are never trimmed or persisted. OTP UI has no demo-code fallback. Recovery and QR
login remain unavailable. Auth exit uses the user-approved **Stay / Discard and
leave** confirmation; navigation never submits credentials. Pending requests
cannot be discarded. Public landing remains available if authentication is offline.

The provider uses explicit checking/signed-out/needs-business/ready/unavailable
states, coalesces reloads and revalidates token and membership-metadata changes.
Protected content waits for `/account/me`; this response is token context, not an
account profile. Unknown name/email/phone and permissions are not manufactured.
The existing sidebar displays the selected business. Logout stays in its original
settings-sidebar location; no added status/sign-out bar is shown. The original
Create new business button opens its original modal. Screens are not blanket-disabled;
sample users are removed and client callbacks reject unconnected writes/exports.
Other modules still require their own integration work.

Web persists one validated bearer-session envelope under `pos.web.session.v1` in
localStorage, with Web Locks across same-origin tabs. This is browser-readable
storage, not HttpOnly cookie authentication. No password or server secret enters
it. Use the same origin; localhost and 127.0.0.1 have different storage. HTTPS is
required outside localhost. Denied storage produces an actionable retry state.
Platform is injected into the portable controller; desktop/mobile app code is
unchanged. Future session operations must use the coordinated controller.

A durable `pos.web.rotation.v1` journal stores only a SHA-256 token fingerprint
while refresh/switch is pending. If a page terminates before persisting a replacement,
the next owner clears local credentials and requires fresh login instead of
replaying the old token. If replacement tokens were persisted, a stale marker can
be cleared safely. Ambiguous network/server failures during rotation may require
reauthentication; this does not weaken the existing one-use backend refresh policy.
Ordinary temporary read failures preserve credentials. Logout clears local state
unless storage itself is unavailable; failed remote revocation is reported honestly.
Existing access tokens are not claimed to be immediately revoked by logout.

The standalone setup page was removed at the user's request. Old /app/setup links
redirect to existing Business Settings. Accounts without a selected business can
open that screen and its existing Logout/Create new business controls. No new
onboarding page or automatic modal opening is introduced.

The user approved business switching through the existing sidebar business-name
block. A native, keyboard-accessible dropdown uses actual membership summaries;
desktop's default adapter remains unchanged. Selection navigates first so existing
dirty-form blockers run before tenant rotation. Pending switching hides module
content, disables the selector and uses existing refresh/switch coordination.
Failures retain the old context where the existing API/session policy permits it;
success clears tenant query data through AuthProvider and opens the dashboard.

The user authorized a narrow backend exception: business creation no longer
requires State. POST /account/businesses accepts omitted stateCode; a supplied
value must still be an integer in 1–99. Explicit null is not a valid supplied
creation code. Migration 0009_optional_business_state drops only the NOT NULL
constraint; existing state values are preserved. Unknown state is stored and
returned as null in profile reads and sync. Profile PATCH can supply a known state
later; omitted patch state retains null/current state, and explicit clearing via
PATCH remains unsupported. No tax jurisdiction is inferred from null.

The original web Create Business modal is now integrated, including classification
PATCH, same-draft recovery and selected-business restoration. Existing business
selection is preserved; the first business is selected when none was selected.
No State field or standalone setup page is added. See business-profile.md for the
web form mappings, owner access, explicit GST choice and recovery limitations.
Browser tests exercise both product creation and isolated fixture provisioning.

Checks: shared schemas/client tests, web return-destination tests and all affected
consumer typechecks/builds. `pnpm --filter web test:browser` builds the web client,
launches the unmodified API with a restricted role on disposable PostgreSQL and
runs Chromium acceptance on ports 3105–3107. Fault injection is a web-test network
proxy, not API middleware. Shared Neon is never a test fixture; the additive development migration is run
separately through the existing restricted migration service.
The OTP UI test stubs transport; it does not verify SMS delivery. Test profiles,
screenshots and failure logs are disposable and removed after findings are recorded.
Current acceptance results and remaining limitations live in WAUTH-04/07.

Verified 2026-11-05: all 21 current Chromium scenarios pass against built web assets
and the unmodified API/disposable database. They cover the restored/deferred
creation modal, real profile save/replay, classification recovery, non-owner reads, dirty switching/discard, failed switch/retry, rapid selection,
narrow-screen keyboard selection, actual browser relaunch, multi-tab sessions,
interrupted rotation, offline/storage failures and auth/OTP UI. The OTP transport
remains stubbed. Test profiles/screenshots/failure contexts and fixture containers
were removed after recording findings.

Web and shared UI typechecks, desktop consumer checks with no emit, web unit/shared
UI tests, production web build and shared-boundary checks pass. The full Turbo
rerun remains blocked by pnpm registry fetch failure. Firefox/Safari, assistive
technology and real SMS/provider/production enrollment remain unverified.
That web integration pass left mobile and desktop source untouched and limited
backend edits to the optional-state correction.

## Desktop integration

Electron uses the same login drawer, signup page and protected-route gate as web.
The main process calls the configured backend with the shared session controller.
Set `DESKTOP_API_URL` in the root `.env` before starting or building desktop.
The default is `http://localhost:3000`. Run `pnpm --filter desktop dev` after the
API is running with migration `0010` applied.

The Electron main process keeps tokens and the rotation journal in OS-encrypted
storage, scoped to the configured API URL. The renderer receives auth status,
account context and business summaries. Session restore validates `/account/me`
and can rotate expired access tokens. Logout clears local credentials and
attempts to revoke the server session. The sidebar selector sends
`POST /auth/switch-business` through Electron's main process. The shared session
controller persists the rotated tokens, then desktop reloads the account context
and opens the dashboard on success. Account-only sessions can create their first
business from the existing Manage Business screen. See [Business Profile](business-profile.md).

## Configuration

`AUTH_METHOD=password` is the default; set it explicitly in `.env` for
clarity. `AUTH_METHOD=otp` enables the retained OTP entrypoints instead. The
unselected method's signup/login endpoints return 403. Existing refresh sessions
remain valid until expiry/revocation. Never store passwords in client local storage.

Password self-registration is enabled only in development/test. The signup code
is always `123456`. The server calls the mock delivery utility and sends no SMS.
The mock flow does not establish phone ownership. An existing phone returns 409
after a valid challenge and retains its original credentials.

## Database changes

Run `pnpm --filter api db:migrate` against the explicitly chosen development DB.
The changes are additive except that refresh-token business IDs become nullable:

- `0002_password_auth`: nullable `users.password_hash`, persistent
  `password_attempts`, and account-only refresh sessions (`business_id=NULL`).
- `0003_device_last_seen`: a separate nullable timestamp column. The old device
  schema accidentally mapped both creation and last-seen to `created_at`, which
  made device INSERTs fail. Historical last-seen timestamps remain unknown/null.
- `0010_registration_default_business`: adds nullable `users.default_business_id`.
  New signups store the first business ID. Existing accounts keep their prior
  selection behavior.

Fresh databases need every sorted manual SQL migration, as described in the API README.
The 2026-11-05 optional-state correction was originally applied as
0008_optional_business_state to the configured development database through the
existing migration service. The merge now sequences it as
0009_optional_business_state after the deployed 0008_parties migration. Apply the
merged migration runner on each target; the repeated DROP NOT NULL is safe. It only drops state_code NOT NULL. Regression fixtures use disposable
databases; no test account/business was written to shared Neon.

## HTTP contract

- `GET /auth/config` -> `{ method, registrationEnabled }`.
- `POST /auth/register/otp/request` takes `{ phone }` and returns 202 with
  `{ sent: true }` when the mock challenge is created. The challenge expires in
  five minutes, allows three incorrect attempts, and can be requested up to
  five times per phone per 15 minutes.
- `POST /auth/register` takes `phone`, `password`, `code`, and
  `business: { id, name, stateCode?, gstin? }`. Optional account/device fields
  are `name`, `deviceId`, `deviceLabel`, and `platform`. Signup commits
  challenge consumption, account, first business, owner membership, initial
  business sync event, and the new session together. A successful request
  returns 201 with a business-scoped session.
- `POST /auth/login` -> 200 session. Body: `phone`, `password`, optional device fields.
  Login selects the stored default when the business is still accessible.
- `POST /auth/otp/request`, `POST /auth/otp/verify`: require OTP mode for sign-in.
- `POST /auth/refresh`: rotates a refresh token. Replaying an old token revokes its
  family, including the newest descendant. Logout also revokes its family.
- `POST /auth/switch-business`: refresh token, business ID, and optional device
  fields. Current membership is checked before issuing a business token.
- `POST /account/businesses`: an account token may create a business and owner
  membership. The existing `{ business }` response is preserved.
- `GET /account/me`: verified user/business/role/device token context. The business
  and role are null before business selection; this is not a database profile API.

Session responses include `accessToken`, `refreshToken`, `expiresIn`, `businessId`,
`businesses`, `deviceId`, and `counterCode`. An account without an accessible
business gets account-scoped tokens with null business/role. Such accounts can
create a business, then switch or refresh to access `/items` and `/sync`.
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

Registration accepts 8–128 characters without trimming or truncating passwords.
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
and sign-in by default. Password signup requests the mock code and includes the
first business in the signup request. OTP-only sign-in remains server-selected.
Account-only sessions use the existing first-business setup. Session credentials
stay in SecureStore; business ID and returned counter code are persisted in SQLite.
Mobile refuses to open a different business over existing local business data;
isolated multi-business databases remain future work. Offline billing behavior
and shared money calculations were not changed.

## Verification

`pnpm --filter api test:integration` uses Docker to create an isolated PostgreSQL 16
container, applies every generated migration and all sorted manual SQL files, connects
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

Historical 2026-10-29 results: 32 unit tests and 17 disposable-database integration tests passed.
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
