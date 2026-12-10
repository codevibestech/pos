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

### Desktop offline enrollment

Implemented 2026-12-07 for Windows desktop (POS policy, not a claim of reference
app parity). Initial sign-in, business creation and enrollment require online
access. Phase 6 routes connected Party, Inventory/Godown and Business Profile
screens through grant-checked local repositories, both online and offline.
The [workspace download](sync.md) must finish consistent bootstrap before local business use is enabled.

Run `pnpm offline:keys` from the repository root. It creates an Ed25519 pair in
the existing root `.env`, preserves other values and an existing matching pair,
and refuses a public-only or mismatched pair. It prints no keys. The local root
pair was configured during implementation; restart the API and rebuild desktop
to use it. For another deployment, configure that deployment's pair through the
existing root environment/release setup:

| Configuration | Format and consumer |
| --- | --- |
| `OFFLINE_GRANT_PRIVATE_KEY` | Base64 PKCS8 DER Ed25519 private key; API only. Never ship it to a client, image intended for clients, renderer, repository or HTTP response. |
| `OFFLINE_GRANT_PUBLIC_KEY` | Matching base64 SPKI DER public key; API checks the pair, desktop main pins it at build time via the explicit public projection. This is not the JWT secret. |

Both empty disables issuance with 503 `offline_not_configured`; authentication
and other online clients continue, but Phase 6 desktop modules require the pair,
an enrolled business and completed bootstrap. A desktop build with no public pin
shows a configuration error instead of sending module saves directly to HTTP.
A configured invalid/partial/mismatched pair fails
configuration validation rather than signing with a different identity. Rotation
requires an API restart, rebuilt desktop pin and fresh online enrollment; an old
pin cannot accept a new signing key. Grants signed by a previous key cannot be
unlocked by that new pin. Pending records are retained for authorized recovery.
No PostgreSQL migration is added for this endpoint.

If Parties and its totals, Items/Godowns and Manage Business all fail to load
while login works, check the desktop workspace status message first. These
screens share the grant-checked local database, including while online. Empty
offline keys in the root `.env` prevent enrollment; run `pnpm offline:keys`,
restart the API to load the pair, and restart desktop development or rebuild the
installed app to embed the matching public key. Keep the app connected until
the initial download finishes. Desktop now displays storage-status errors above
the screen instead of hiding them behind the generic module loading errors.
Do not clear the profile, reset SQLite or bypass local authorization to recover
these screens; pending work must be preserved.

`POST /auth/offline-grant` requires `Authorization: Bearer <accessToken>` for the
selected business and `Content-Type: application/json`. It accepts no path/query
parameters; unknown body/query fields are rejected. Call in this order:

1. Sign in using the selected auth method and save the returned session securely.
2. Generate/reuse a persistent device UUID for this API environment/account/
   business. Call existing `POST /auth/switch-business` with the current
   `refreshToken`, `businessId`, that `deviceId`, `platform: "windows"` and an
   optional `deviceLabel`. Save both rotated tokens and the returned device ID.
3. Send the grant request below through the trusted client. If access refreshes
   during this call, rebuild its refresh proof from the newly saved token.
4. Verify the signature against the pinned public key, then validate all claims
   and expected account/business/device/key ID/nonce/policy. Keep the exact
   signed bytes in OS-protected, scoped storage. Never use an unverified role.
5. Complete bootstrap separately. Renew online before expiry (desktop renews in
   the final day), or after clock/role/recovery changes. Only a new server grant
   can renew writes. Uploads will recheck live membership independently.

```json
{
  "deviceId": "01900000-0000-7000-8000-000000000001",
  "nonce": "01900000-0000-7000-8000-000000000002",
  "refreshToken": "current-opaque-refresh-token-from-secure-storage"
}
```

The frontend/trusted client supplies all three fields. `deviceId` is the UUID
already registered for this selected-business session. `nonce` is a fresh UUID
per issuance attempt and must match the signed response. `refreshToken` is the
current opaque token (20–256 characters), never a previously rotated token.
Actor, tenant, role, permissions, timestamps and duration cannot be requested.
The API serializes with session/membership changes and checks the current
unrevoked/unused/unexpired refresh proof, device platform and membership epoch.
Issuance does not rotate tokens, mutate business data or emit a sync event.

Success is 200 with `Cache-Control: no-store` and exactly two required fields:

| Field | Meaning |
| --- | --- |
| `payload` | Exact UTF-8 JSON string, 1–16384 characters, containing all claims below. Do not parse/reserialize before checking its signature. |
| `signature` | 64-byte Ed25519 signature as 86 unpadded base64url characters. Verify over UTF-8 `POS-OFFLINE-GRANT-V1`, one NUL byte, then exact `payload` bytes. This grant is not an API bearer token. |

Complete cryptographically verified owner and read-only-member request/response
examples are included in generated Swagger (`/docs`, **auth → offline-grant**)
and [its source](../apps/api/src/http/offline-openapi.ts). They use synthetic
IDs and a discarded fixture signing key, not the deployment key. Every signed
claim is required, non-null and supplied by the server:

| Claim | Values, units and use |
| --- | --- |
| `version` | `1`, format version; reject unknown versions. |
| `issuer`, `audience` | Exactly `pos-api`, `pos-offline`; domain separation from other tokens. |
| `keyId` | 64 lowercase hexadecimal characters: SHA-256 of the deployment public SPKI DER; must equal the pinned key identity. Never trust a key from the response. |
| `userId`, `businessId`, `deviceId` | UUIDs of the authenticated account, selected tenant and registered Windows workspace; all must match local scope. |
| `businessName` | Current display name, 1–200 characters, used in the offline selector. |
| `membershipSessionVersion` | Positive integer security epoch, checked against bearer/session/live membership during issuance. It does not make disconnected revocation immediate. |
| `role` | `owner`, `partner`, `salesman_edit`, `salesman_view`, `delivery`, `stock_manager`, `accountant`, or legacy `manager`/`staff`, as defined by the shared role schema. Detailed cross-module permissions remain deferred. |
| `permissions` | Unique array, up to 100 shared operation names. Owners receive `workspace.read`, `party-bank.read`, `recovery.export` and the supported local command operations; all other roles receive only `workspace.read`. Command names map to the existing module operations in the [migration operation tables](../apps/desktop/docs/existing_migration.md#operation-map-and-required-local-records) and [shared enum](../packages/contracts/src/local-storage.ts). This authorizes no new module UI or financial posting flow. |
| `policyVersion` | `1`, supported offline policy. Reject unknown policies. |
| `issuedAt`, `expiresAt` | Safe nonnegative integer Unix seconds. Expiry is exclusive and exactly `issuedAt + 604800` (seven days), calculated by the server. |
| `nonce` | UUID copied from this request; reject a different issuance response. |

Desktop returns only account/business summaries, context and optional
`offlineAccess: {mode: "offline", reason, canWrite, expiresAt}` to the renderer.
`reason` is `ready`, `bootstrap_required`, `offline_expired` or `clock_rollback`;
`canWrite` is true only for a ready owner, and `expiresAt` is an ISO UTC timestamp.
Signature/session credentials remain in the main process. A status banner and
periodic check reflect the state; every trusted operation checks independently.

Expiry/clock rollback pauses writes and retains authorized reads/recovery and
all pending commands. Incomplete bootstrap blocks business reads and writes;
only authorized recovery/status can operate. The protected clock high-water is
outside SQLite recovery files, advances with wall/monotonic elapsed time and
latches backward wall-clock changes until online renewal. Restored databases
clear their grants and require online validation. These checks do not defeat a
malicious Windows administrator restoring the entire OS/secure-storage state.

Logout removes the protected offline unlock first and locks account entries,
even if the server is unreachable; it retains device IDs/commands. Logout,
revocation and selection changes invalidate in-flight authorization work, so a
late enrollment cannot restore access or overwrite the newly selected workspace.
A subsequent authorized online sign-in can recover them. Offline switching accepts only
enrolled businesses of the active actor. Known online revocation, role change
or denied session blocks cached authorization; a disconnected server cannot
revoke a previously issued lease immediately. Never fall back after a known
401/403, validation error or secure-storage failure. Transient fetch/timeouts or
HTTP 408/429/5xx may use a verified cached grant.

| Status / error | Trigger and next step |
| --- | --- |
| 400 `validation_failed` | Invalid UUID/token length or unsupported fields. `error.issues` contains validation objects: `path` (field path), `code` (validation category), `message` (reason), and rule-specific details such as `validation`. Correct input; no grant issued. |
| 401 `unauthorized` | Missing/invalid/expired bearer. Refresh through the normal coordinated flow, then use the new refresh proof. |
| 403 `business_required`, `membership_revoked`, `forbidden` | Missing selected-business context or live access denied. Lock local authorization; select/sign in online with an authorized account. |
| 403 `offline_session_invalid` | Refresh proof is missing, used, revoked, expired, for another user/business/device or old membership epoch. Obtain the current authorized session; never reuse an old grant to bypass the denial. |
| 403 `offline_device_required` | Request/device/session mismatch or non-Windows registration. Register the persistent Windows workspace and use its rotated session. |
| 404 `not_found` | Business no longer exists; retain pending work for authorized recovery. |
| 503 `offline_not_configured` | Configure the deployment pair and matching desktop pin; online use is still available. |
| 503 `database_unavailable` | Retry online issuance using the current secure session and retained nonce. Issuance creates no business command or ledger effect. |

Application errors contain `error: {code, message}`; validation errors contain
`error: {code, issues}`. `code` identifies the action above; `message` is optional
human-readable text, and `issues` is optional validation detail. Examples and
the generated shared schema match the actual route/error handler. Desktop IPC
also returns safe storage/access codes (`offline_not_enrolled`, `offline_locked`,
`offline_permission_denied`, `bootstrap_required`, `offline_expired`,
`clock_rollback`) without exposing tokens, signatures, paths or SQL.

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

Recorded auth verification includes unit/database tests and client builds.
These do not establish complete native UI, offline recovery or production signup.
Current cross-module rollout/verification is summarized in the
[single backlog](project-backlog.md#infrastructure-and-production-readiness);
platform acceptance remains separate. Do not treat an older build failure or
per-pass test count as the current project status. Use Node 22.18+ on PATH.

## Shared source of truth

Request/response schemas, inferred session types, roles, phone/password/OTP rules
and route definitions live in `@pos/contracts`. Mobile imports them directly;
`@pos/api-client` supplies typed requests, response validation and coordinated
refreshes. Express, JWT signing/verification, scrypt and database operations remain
backend concerns. SecureStore/SQLite are mobile adapters. See `docs/shared-code.md`
for the mandatory shared-first AI policy.
