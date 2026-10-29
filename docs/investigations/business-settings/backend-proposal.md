# Proposed first backend module: business profile

Status: **baseline implemented after user approval**. See the
[implemented contract](../../business-profile.md) for final validation, payloads,
replay behavior and migration/backfill instructions. This document records the
original design proposal; tentative choices below are superseded by that contract. The field inventory is
[observed in the reference UI](README.md), with a limited
[recorded save/restore contract](network-findings.md). The API names, models,
validation and permission choices below are **our design proposals**, distinct
from the captured myBillBook contracts. The initial investigation changed no server behavior; the subsequent authorized
implementation added profile endpoints and migration 0004. Financial workflows
and client profile adapters remain deferred.

## First delivery scope

Selected-business profile read/update, discoverable classification labels and
bounded custom business details. Preserve existing business creation, login and
switching behavior. Store registration metadata; do not implement TDS/TCS,
e-invoicing or financial-year operations just because their controls are visible.

## Proposed routes

| Method/path | Authentication | Behavior |
| --- | --- | --- |
| GET `/businesses/current` | Business-scoped token | Return full profile for the JWT business; no caller-selected business ID |
| PATCH `/businesses/current` | Business-scoped owner token, initial proposed policy | Validate a partial patch; use baseVersion and mutationId; return updated profile |
| GET `/businesses/catalogs` | Account token | Return our versioned business-type/industry/registration labels and stable IDs |

The write policy starts owner-only as a proposal. Manager/staff rights are not
established by the gated reference UI; do not silently grant broader rights.
Use the existing auth middleware and role helper, not a parallel login system.
Membership revocation/access-token lifetime follows the current auth contract;
any stronger per-write check belongs in the auth boundary, not an unrestricted
`withSystem` shortcut in a profile service.

Keep `POST /account/businesses` and its `{ business }` response compatible. It may
continue creating a minimal profile; optional new fields must not become required
for existing mobile callers. `/account/me` continues to describe the token and is
not repurposed as the profile endpoint. Reuse `/auth/switch-business` for selection.

An authenticated business-list endpoint can be added later if client navigation
requires it; the existing session summaries are sufficient for initial selection.
No arbitrary-business read/update route is needed for this first delivery.

## Proposed response and patch shape

Keep existing names (`id`, `name`, `phone`, `stateCode`, `gstin`) consistent with
the current backend. Add metadata without changing the sign-in phone identity:

```json
{
  "business": {
    "id": "<business UUID>",
    "name": "Example Business",
    "phone": null,
    "email": null,
    "billingAddress": null,
    "stateCode": 29,
    "pincode": null,
    "city": null,
    "gstRegistered": null,
    "gstin": null,
    "panNumber": null,
    "businessTypes": [],
    "industryType": null,
    "registrationType": null,
    "customFields": [],
    "version": 1,
    "updatedAt": "<server timestamp>"
  }
}
```

Patch body: `{ mutationId, baseVersion, changes: { ...editable fields } }`.
Immutable IDs, timestamps, tenant selection, ownership/roles and credentials are
not patchable. Arrays are full replacements within the guarded profile version;
custom fields carry stable client-generated IDs, label and value.

The example is a proposed schema illustration, not a runnable request or recorded
response. Null `gstRegistered` means legacy/unknown registration state; it must
not be silently interpreted as registered or unregistered.

## Data changes

Extend `businesses` with optional email/address/pincode/city, explicit nullable GST
registration state, optional PAN, classification fields, bounded custom-field JSON,
and a version counter. Reuse existing phone/name/stateCode/GSTIN/timestamps.

- Backfill new classifications/custom fields to empty arrays; nullable metadata
  remains unknown. Do not manufacture registration state from missing GSTIN.
- Prefer stable application-owned catalog IDs with labels from a versioned catalog.
  The 58 industry/eight registration labels were observed; their reference-server
  IDs and formats were not. Our IDs must never be described as extracted wire IDs.
- The existing schema uses RLS on `businesses.id`; preserve that policy. It is the
  existing root-business exception to the `business_id` convention.
- A new version counter should be large enough for repeated profile edits.
  `sync_log.version` is currently smallint: review and migrate its range consistently
  before introducing a wider entity version. This is a shared schema decision.
- Preserve the actor from verified claims in update/audit metadata. Current
  `sync_log` stores device ID, not user ID, so full actor history needs an explicit
  design rather than an unsupported claim that it already exists.

## Proposed application validation

These are our starting choices; only the labeled client maxlengths in the evidence
file were observed. Confirm server errors/normalization during a later capture.

- Preserve the current name limit of 200; reject blank-after-trim names.
- Company contact phone is independent of `users.phone`. Normalize/validate it
  under a documented contact policy; the reference UI's maxlength 11 is not an
  E.164 server specification and should not become the login policy.
- Validate email format and cap stored text; constrain address/city lengths.
- Store pincode as text to preserve leading zeros. The observed Indian control
  accepts at most six characters; Foreign Country/Other Territory selections
  require an explicit mapping/validation decision before implementation.
- Never use dropdown ordering as GST state codes. Verify canonical mappings.
- Confirm GST/PAN server normalization, conditional requiredness and error behavior
  before treating the observed text limits as a complete identifier validator.
- Business type supports multiple values from our catalog; industry and registration
  type use one value each. Unknown IDs should be rejected or migrated explicitly.
- Proposed custom-field cap: 20 entries, each label/value up to the observed 200
  characters, unique stable IDs and nonblank labels. The 20-entry cap is our choice.
  Treat values as plain text, not executable markup.
- Patches must distinguish omitted fields from explicit null/clearing. Tax identity
  changes need explicit confirmation in product flow and historical-document rules.

## Consistency, idempotency and client integration

Use `withTenant`, optimistic concurrency and one transaction for the profile write,
version increment, deduplication record and `appendSyncLog`. A stale baseVersion
returns 409 without overwriting another device's edit. A repeated mutation ID
returns its original result; the same ID with different operation/payload must be
rejected. Bind deduplication to the authenticated business and actor; never replay
another tenant's stored response. The existing `applied_mutations` table is a
foundation, not an already implemented profile deduplication service.

The existing create-business path does not publish a business sync event. Define
creation/backfill publication as part of this module so older devices are not
silently missing the profile. Coordinate the new business entity/version with the
mobile and desktop clients; preserve `/sync/pull`'s existing envelope.

Do not expand this into sync push, rewrite invoice numbering, or duplicate the
shared calculation package. Mobile currently has no rich local business-profile
table or working sync loop, so an API alone does not supply offline profile UI.
Record the later client adapter/migration requirements explicitly.

Business edits must not rewrite historical invoices. The current invoice schema
has buyer snapshots but no complete seller-profile snapshot; seller metadata and
document snapshot rules must be settled before implementing live invoice rendering.

## Deferred boundaries

Signature/logo upload and invoice presentation; TDS/TCS calculations and applicability;
e-invoice integration; staff invitations/roles; subscription entitlements; financial-year
closing; Tally export; destructive business deletion; bank/payment workflows.

An initial profile API must not expose these operations through a generic JSON
settings bag or treat a UI toggle as sufficient domain behavior.

## Acceptance checks for implementation

1. Account-only token cannot read/update a selected-business profile.
2. Business A cannot read/write Business B through body/query/header manipulation.
3. Read returns the active profile with null/legacy fields handled explicitly.
4. Successful owner patch updates one version and one business-scoped sync event.
5. Staff/manager mutation behavior matches the agreed policy; denied writes do nothing.
6. Concurrent stale patch receives 409; replay does not duplicate the write/event.
7. Reusing a mutation ID for another payload/actor/tenant cannot replay private data.
8. Invalid fields/catalog IDs, oversized custom fields and immutable fields are rejected.
9. New fields survive PostgreSQL storage and a subsequent GET.
10. Existing registration/create-business/switch-business clients remain compatible.
11. Generated OpenAPI uses the same request/response schemas as validation.
12. Real PostgreSQL tests run with FORCE RLS and a non-superuser/non-bypass-RLS role.

## Remaining evidence needed

The City load/save/restore recording has been analyzed with REA. Remaining gaps
are controlled validation cases, the GST-registered branch, an unlocked staff-role
view, full catalog encodings, and Android/Windows evidence. We can implement
our agreed baseline from UI requirements, but must retain these gaps rather than
claiming exact myBillBook server behavior or full feature parity.
