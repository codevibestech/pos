# Business Profile API

Implemented 2026-10-29. Portable contracts/rules/catalogs live in
`packages/contracts`; server adapters live in `apps/api`. This is the POS contract; the reference findings are summarized below.
It does not duplicate myBillBook's broad settings PUT.

## Routes and access

| Route | Access | Result |
| --- | --- | --- |
| GET `/businesses/catalogs` | Any authenticated account, including one without a business | `{ version, businessTypes, industryTypes, registrationTypes }` |
| GET `/businesses/current` | Any active selected-business membership | `{ business }` |
| PATCH `/businesses/current` | Selected-business owner token | `{ business }` |

All routes return `Cache-Control: no-store`. The selected business and actor come
from verified token claims. Body/query IDs cannot select another tenant; unknown
query fields and patch fields are rejected. `x-business-id` has no authority.
Online authentication now checks the current membership, role and session version.
Revocation takes effect on the next online request and old sessions remain invalid
after re-add. Granular permissions remain deferred; see [Manage Users](manage-users.md).

`POST /account/businesses`, `/account/me`, login, refresh and business switching
keep their existing request/response shapes. A new minimal profile starts at
version 1 with unknown optional metadata and empty classification/custom arrays.
As of 2026-11-05, creation may omit stateCode. Migration
0009_optional_business_state permits SQL NULL; profile/sync stateCode is then null,
with no inferred GST jurisdiction. Existing supplied codes are preserved. An owner
may set a known state later via the existing versioned PATCH; omitting stateCode
from other patches preserves the unknown/current value. PATCH still rejects null.

## Read and update

Read `/businesses/current` after business selection, including on a new device.
The profile contains:

```text
id, name, phone, email, billingAddress, stateCode, pincode, city,
gstRegistered, gstin, panNumber, businessTypes, industryType,
registrationType, customFields, version, updatedAt, updatedByUserId
```

`updatedAt` is a UTC ISO timestamp. `updatedByUserId` is server supplied and may
be null for older data. `gstRegistered=null` means unknown; missing GSTIN does
not imply an unregistered business.

A PATCH request has this shape (replace the illustrative UUID with a fresh
client-generated mutation ID):

```json
{
  "mutationId": "019f0000-0000-7000-8000-000000000001",
  "baseVersion": 1,
  "changes": {
    "name": "Example Store",
    "city": "Example City",
    "email": null,
    "businessTypes": ["retailer"],
    "customFields": []
  }
}
```

Omitted fields retain their current values. Explicit null clears nullable fields.
Arrays are full replacements; an empty array clears the list. Name and stateCode
cannot be cleared. Supply at least one field, and read the catalog endpoint for
accepted classification IDs. Those IDs belong to this application, not to the
reference app. Catalog version 1 has five business types, 58 industries and eight
registration types; IDs are stable slugs maintained in `packages/contracts/src/businesses.catalogs.ts`.

## Validation policy

These are application rules, not a claim about myBillBook's server validation:

| Field | Policy |
| --- | --- |
| name | Trimmed, 1–200 characters |
| phone | Optional `+` followed by 7–15 digits, or null; independent of sign-in phone |
| email | Trimmed email, maximum 254 characters, or null |
| billingAddress / city | Trimmed, maximum 2000 / 120 characters, or null |
| stateCode | Integer 1–99, retaining the existing creation contract; this range is not a validated state-code catalog |
| pincode | Exactly six ASCII digits as text, or null; leading zeros preserved |
| gstin | Trimmed, uppercased, 15 alphanumeric characters, or null |
| panNumber | Trimmed, uppercased, five letters + four digits + one letter, or null |
| businessTypes | Unique catalog IDs |
| industryType / registrationType | One catalog ID, or null |
| customFields | At most 20 objects, each with unique UUID `id`, trimmed nonblank label ≤200 and text value ≤200 |

`gstRegistered=true` requires GSTIN in the resulting profile. Setting it false
requires GSTIN to be null; send both changes together when clearing registration.
Format checks do not verify government registration, GSTIN checksum, legal PAN
ownership, state-prefix agreement or tax eligibility. Existing metadata accepted
by older creation clients is preserved on unrelated edits. State/country mapping
and non-Indian postal formats need a separate contract before expanding this API.
Custom values are plain text; client rendering must escape them.

## Concurrency, retries and sync

PATCH locks the selected business row, checks stored mutation state, then checks
baseVersion. A stale new mutation returns 409. A successful change increments
version once and writes the profile, mutation result and one `business` sync event
in the same transaction. Failures roll all of them back.

Retry the identical request with the same mutationId and baseVersion after a
dropped response. The same actor receives the original stored response even if
later edits have advanced the profile. Object-key order and input trimming/case
normalization do not distinguish requests; replacement-array order does. A reused
ID with another actor, operation, baseVersion or normalized payload returns 409.
The existing `applied_mutations` table has a globally unique UUID: cross-business
UUID collisions return a generic conflict and never expose the other result.

The change feed retains its existing envelope and adds `entity: "business"` with
a full profile payload, `op: "create" | "update"`, profile version and the existing
device attribution. Business creation now publishes version 1 transactionally.
PATCH uses the verified actor for `updatedByUserId` and mutation metadata. This is
write attribution and replay storage, not a complete immutable audit-history API.

`sync_log.version` is widened to PostgreSQL integer to match the profile's integer
version. The maximum is 2,147,483,647; the last stored version cannot be edited
without a future version-range migration. No invoice-numbering, ledger or sync
push behavior changes. The API does not rewrite historical invoices; a future
invoice module still needs an explicit seller-profile snapshot contract.

## Migration and existing businesses

Apply generated migrations through `0004_business_profile.sql` to the intended
database before running the updated server. New databases also need the existing
manual RLS/append-only/counter SQL and auth SQL as described in the API README.
Existing databases already have those policies; migration 0004 preserves them.
The widening of a populated sync_log is a database migration that may lock/rewrite
that table, so include it in the deployment plan.

New fields are nullable or have empty-array defaults. Existing businesses get
version 1 without invented registration state or actor attribution. Their prior
creation paths did not publish profiles. After migration, publish each known
legacy business explicitly, from `apps/api`, using the intended environment:

```bash
node ../../scripts/with-env.mjs api node scripts/backfill-business-profiles.mjs <business-uuid> [<another-business-uuid> ...]
```

The script uses the normal tenant transaction and business lock. It initializes
a missing counter when no profile was published, appends the current profile,
and skips businesses with an existing business event. Repeating/concurrently
running it is safe. It does not bypass RLS or discover arbitrary tenant IDs.
Review the explicit ID list through your administrative membership records.

New clients should always use GET current for initial profile state; a historic
sync cursor alone cannot supply a profile that has never been published. Mobile
and Windows still need local profile storage and sync adapters for the new
business entity. Desktop's online profile integration is described below.
Normal setup applies the migrations. Shared Neon is configured as described in
[the setup guide](neon-development.md).

## Web Manage Business integration — 2026-11-06

The existing /app/settings/company screen now loads current profile/catalogs
through @pos/api-client under the same cross-tab session lock as authentication.
The shared view accepts an integration adapter. The web delivery used the
existing backend routes and wire schemas.

- Owner edits use shared businessEditFormSchema and businessRegistrationIssue.
  API DTOs remain BusinessProfile/PatchBusinessInput; UI-only normalization/diff
  helpers live in @pos/contracts/business-forms. Blank nullable fields clear with
  null, while untouched legacy values are omitted rather than normalized away.
- Unknown GST renders neither radio selected; the user requires explicit Yes/No
  before saving. Yes requires GSTIN, and No clears GSTIN atomically. State is not
  required; an existing known state cannot be cleared by the current PATCH.
  Saved legacy state/catalog codes remain visible and are not silently replaced.
- Profile save keeps the same mutation ID/base version for unchanged retries,
  uses the returned profile/version as its baseline, and updates the selected
  business name in session summaries. A 409 retains the draft and offers an
  explicit discard-and-reload. Failed reloads do not unmount a dirty form.
- Add Business Details uses UUIDv7 IDs and validates the API's field/count limits.
  Members can read the real profile but only the owner can edit it. Creation
  remains an account-auth operation rather than an owner-only profile action.

The original Create Business modal creates id/name without a guessed state,
then saves Business Type/Industry/Incorporation through the existing profile
PATCH. This is a multi-step client workflow, not an atomic backend command.
For an existing selected business, temporary new-business tokens stay inside a
session-locked client until classification is saved and the original business is
restored with its original device/counter identity. For the first business, the new business is selected. All entry points
share duplicate-submission protection.

The browser stores a validated, account-bound recovery checkpoint under
pos.web.business-creation.v1 containing the draft IDs/classification, original
business ID, phase and exact PATCH identity, but no passwords/tokens. Partial
failures retain that checkpoint and lock the attempted draft. Reopening retries
the existing business/metadata step, not a fresh UUID. Ambiguous create responses
are reconciled only against the retained UUID, membership, matching saved name
and actor. Edited/cross-account retries are rejected. Return to the original
business before resuming its checkpoint. Ambiguous token rotation requires fresh
login; the existing rotation journal prevents reuse of a consumed token.

Logo/signature controls are explicitly local previews; they are excluded from
API save/dirty semantics and do not claim uploaded/rendered assets. TDS/TCS,
e-invoicing, financial-year closing, Tally, business deletion and support delivery
remain unavailable rather than reporting synthetic success. Layout/navigation
are retained; no setup page or shell status bar was introduced.

Web acceptance: 21 browser scenarios pass against production web assets and the
unmodified API/disposable database, with focused creation refinements rechecked.
Tests cover original selection restoration, first-business selection, classification
retry after committed/lost response, profile retry without duplicate versions,
GST choice, optional clearing, stale-draft recovery, non-owner access and narrow
modal reachability. Shared contract/client/UI tests and affected typechecks pass;
full Turbo is blocked by pnpm registry fetch failure. Browser-only captures and
fixture profiles/containers were removed after verification.

## Desktop Manage Business integration — 2026-11-10

Desktop and web use the same connected Manage Business screen. Electron calls
`GET /businesses/catalogs`, `GET /businesses/current` and
`PATCH /businesses/current` through its main-process session controller. The
owner form uses the server's saved profile and version after a successful save.
Other active business members can read the profile. Account-only sessions can
load catalogs and open Create Business.

The original modal uses the shared creation workflow. It creates the business,
selects it to save classification, and restores the previous selection when
there was one. For an account's first business, the new business stays selected.
Desktop keeps the account-bound recovery checkpoint in OS-encrypted storage
scoped to the API address. Reopening the modal with the matching account can
resume the same draft and IDs after a partial failure. Desktop manual acceptance
is pending.

## Verification and remaining scope

The disposable PostgreSQL suite runs as a non-superuser/non-bypass-RLS role with
FORCE RLS, and covers HTTP access/validation, cross-tenant reads and UUID collisions,
concurrent writes and retries, stored-result replay, rollback on sync failure,
initial publication, legacy backfill and versions beyond the former smallint
range. Schema tests cover catalog IDs, field bounds, clearing and normalization.
OpenAPI uses the same request/response schemas as the implementation.

Deferred profile-adjacent work: real signature/logo assets, TDS/TCS calculations,
e-invoicing, subscription rules, financial-year closing, Tally export and business
deletion. Manage Users and bank metadata/QR APIs are now implemented in their own
modules; granular staff permissions and the complete bank ledger remain open. Reference validation cases and platform
parity remain investigation gaps.

## Common imports

Use `@pos/contracts` for `patchBusinessSchema`, `businessProfileResponseSchema`,
`businessRegistrationIssue`, catalogs and DTO types. GSTIN/PAN format validators
are in `packages/contracts/src/primitives.ts`; the pure registration consistency
rule is in `packages/contracts/src/businesses.ts`. The API applies it after merging
stored state with a patch. Client forms can apply the same function to full form
state. Do not recreate these rules locally. `@pos/api-client` exposes
`client.businesses.current()`, `.patch()` and `.catalogs()` with the same schemas.
See [the mandatory AI shared-code workflow](shared-code.md).

## Current team boundary

The user assigned Business Settings UI and integration to the other team members.
They should consume the existing shared contracts/client methods. Media assets
(business logo and signature) remain dummy UI placeholders until AWS S3 is
implemented in a later task. The current API does not claim to upload/store media;
do not persist invented S3 URLs or add credentials in clients. Dummy previews do
not require an upload service. Terms and signature presentation preferences use [Invoice Settings](invoice-settings.md);
they are not fields in the profile PATCH. Actual signature assets remain deferred.

## Reference findings retained for future work

myBillBook web9.25.1,2026-10-29: a controlled City edit, save, restore and reload
confirmed GET `/api/web/companies` and PUT `/api/web/companies/{id}`. Both PUTs
returned200 even though the user reported an expired plan. Only City persistence
was verified; server validation, conditional GST fields, other roles/plans and
Android/Windows behavior remain open in BIZ-01 and VERIFY-01/05.

The reference PUT carries `id,name,gst_number,address,business_type,industry_type,
mobile_number,pan_number,company_settings,email,incorporation_type,user_id`.
Address has street_address/state/city/pincode; pincode was numeric in that sample.
POS deliberately uses text pincodes and a bounded profile PATCH. The City save
also automatically changed godown_enabled_date: restoration confirmed City,
not byte-for-byte rollback of all metadata. No fiscal/user/financial-year/deletion
operation was performed. Profile catalogs expose POS-owned IDs rather than
claiming unverified reference wire enums.

The company list includes profile/settings plus role, permissions,
disabled_via_subscription and feature_limits. Broader settings groups include
item,party,loyalty,invoice,online_store,reports,print,mbb_pay,serialisation,cpp,
barcode. Their presence is not permission enforcement or a finished module.
TDS/TCS, e-invoicing, Close Financial Year, Tally export and Delete Business were
visible; do not add them to an unrestricted settings bag. Generated recordings,
REA summaries and superseded design reports were deleted after these findings
and the backlog were consolidated.
