# Workspace downloads and synchronization

Phase 4 desktop downloads were implemented on 2026-12-07. This is the POS
contract, not newly observed myBillBook behavior. It supports complete initial
hydration and consistent incremental refresh. Uploads, command acknowledgement,
conflict resolution and local screen adapters remain Phases 5–7 in the
[desktop migration](../apps/desktop/docs/existing_migration.md#phase-4--build-bootstrap-and-incremental-downloads).
Mobile can reuse the portable coordinator; its SQLite adapter is not wired here.

## Setup and access

Apply generated `0031_chemical_lilandra.sql` and manual
`0004_workspace_downloads.sql` with the normal migration runner before running
the new API. Both new tables have tenant RLS and FORCE RLS. They contain temporary
capture metadata/pages; no source business record is changed by downloading.
Migrations were verified on disposable PostgreSQL, not applied to shared Neon in
this pass. Desktop SQLite migration 2 upgrades existing scoped workspaces with a
pre-upgrade backup, protected staging and indexed integer confirmed facts.

Both endpoints require `Authorization: Bearer <accessToken>` for the selected
business, live membership and its registered `deviceId` in that session. Follow
[auth enrollment](auth-development.md#desktop-offline-enrollment) first. Business,
actor, role and device come from verified authentication, never request overrides.
Owners can download separate Party bank records; all other coarse roles receive
public workspace data only. Every page rechecks identity, role and membership
epoch, so a cached owner capture cannot be read after known demotion/revocation.
Responses use `Cache-Control: no-store`; no grant, password or token is included.

## Workflow

1. Persist a fresh UUID `requestId` and `cursor:null` locally before starting.
2. `POST /sync/downloads` with JSON below captures all included data and a feed
   watermark in one PostgreSQL repeatable-read transaction. Retry the identical
   body after a lost response; the same request returns its original manifest.
3. Save the manifest, then `GET /sync/downloads/{id}/pages?offset=0`. Continue
   with exactly `nextOffset` until null. Pages are stable despite later writes.
4. Validate scope/schema/data and stage each page with its received position in
   one local transaction. Incomplete data is never published to confirmed views.
5. After `rowCount` entries, atomically replace the declared confirmed master
   datasets, append verified immutable facts, save `id` as the opaque cursor and
   set bootstrap complete. Never clear pending intents, overlays, dependencies
   or effects. A crash after the last page can finish publication on restart.
6. For catch-up, start a new request with the last fully published cursor.
   The feed chooses affected datasets; their current complete contents and the
   new watermark share one consistent capture. An unchanged feed returns no
   datasets and one empty final page. The new capture ID still becomes the cursor.
7. On expired pages/cursor, missing feed history or changed authorization,
   discard only staging/cursor and bootstrap with a new ID. Retain pending work.
   Unsupported format versions require a compatible client; never fabricate
   completion or silently skip unknown data.

Desktop starts downloads after successful online restore/enrollment and retries
while open every 30 seconds. Launch and renderer reconnection restore trigger
the same path. Only one download runs in the process; account/business selection
is checked before every local operation. Network calls hold no SQLite handle or
local-operation lock. Publication rechecks the live online account. Failures keep
the durable request/page position for the next attempt. Initial bootstrap and a
resnapshot keep local business use blocked until publication; a normal incremental
download leaves the previous consistent confirmed view available until replaced.

```json
{
  "requestId": "01900000-0000-7000-8000-000000000004",
  "cursor": null,
  "formatVersion": 1
}
```

The trusted client supplies every request field. All are required:

| Field | Meaning and validation |
| --- | --- |
| `requestId` | UUID, stable for this capture/retry; do not reuse it with another cursor. |
| `cursor` | Last fully committed capture UUID, or null for bootstrap. It is not a sequence or a page offset. |
| `formatVersion` | Exactly `1`. Unknown values return validation errors. |

POST accepts no query/path parameters or extra JSON fields. GET has UUID path
`downloadId` (the manifest `id`) and optional integer query `offset` (default 0,
nonnegative safe integer). Use only returned boundaries, normally 0, 200, 400,
etc.; never calculate a cursor from an incomplete page. No other query fields
are accepted. GET has no request body.

## Manifest and page fields

POST returns 200. Every manifest field is required and server-supplied:

| Field | Meaning |
| --- | --- |
| `id` | Capture UUID equal to `requestId`; use in page paths and as the next cursor after publication. |
| `baseCursor` | Requested cursor, nullable. Null means complete bootstrap. |
| `formatVersion` | Payload schema version, currently 1. |
| `userId`, `businessId`, `deviceId` | Account, selected tenant and registered device UUIDs; compare to the expected local scope. |
| `role` | Current shared role catalog value; only owner permits private Party bank entries. This does not introduce granular module permissions. |
| `membershipSessionVersion` | Positive integer membership security epoch; old captures are rejected after an epoch change. |
| `mode` | `bootstrap` for null base, otherwise `incremental`. |
| `headSeq` | Nonnegative safe integer feed watermark, internal provenance. Use the capture UUID as the new download cursor. |
| `datasets` | Unique array of authoritative replacement sets listed below. An empty dataset can remove stale confirmed master rows. An empty array means no included changes. Bootstrap names every dataset. |
| `rowCount` | Nonnegative safe integer count of entries across all pages, not per-dataset totals or balances. |
| `createdAt`, `expiresAt` | UTC ISO timestamps; page data is valid for 24 hours from capture, without extension on retries. Cursor metadata remains usable for 30 days. |

GET returns 200 with required `downloadId` (capture UUID), `offset` (this
zero-based position), `entries` (up to 200 ordered typed entries), and
`nextOffset` (next position, or null when done). Even an empty capture returns
one final empty page. Complete validated bootstrap, unchanged-incremental,
member and historical-stock examples are in development Swagger `/docs`
under **sync**, generated from the shared schemas in
[download-openapi.ts](../apps/api/src/http/download-openapi.ts). Its response
examples and nested record schemas are checked by tests.

Each `entries` element has required `kind` and exactly one corresponding field:

| Kind | Fields and source |
| --- | --- |
| `record` | `record: {entity, recordId, version, value}`. Entity is one of the record datasets below; recordId is a UUID, or `main` for the permanent godown. Version is a nonnegative safe integer matching the resource version (logical defaults may be 0; immutable facts use 1). Value is the existing typed module resource, shown per entity in Swagger. |
| `stock` | `value` contains source `id`, `itemId` UUIDs, `godownId` UUID or `main`, signed safe-integer `qtyMilli` (thousandths), calendar `date`, ISO `createdAt`, string `reason`, nullable UUID `refId`, nullable text `note`, and optional UUID `batchId`/`serialId`. These are movements, never stock totals. |
| `ledger` | `value` contains `id`, `partyId` UUIDs, calendar `date`, ISO `createdAt`, string `kind`, nullable UUID `referenceId`, nullable text `note`, signed safe-integer `amountPaise`, and `source` (`party-opening` or `ledger`). Original openings occur once; no running balance is downloaded. |

## Included data and deletion behavior

| Record dataset | Value contract and completeness |
| --- | --- |
| `party`, `party-category`, `party-custom-field` | Full [Party](parties.md) profiles/definitions, archived rows, original opening entries, stable shipping/custom IDs and lifecycle versions. |
| `party-bank` | Separate `{partyId, version, details}` from the existing Party bank contract, including null details. Owner only; never part of a public profile/feed payload. |
| `item`, `item-category` | Full [Items](inventory.md#item-catalogue-fields) masters/categories including archived rows, tracking/batch/serial definitions, units, both tax bases, MRP and discount defaults. |
| `godown` | Full [Inventory](inventory.md) location catalog, archived flags and permanent `main` location. |
| `business`, `business-catalogs` | Selected [Business Profile](business-profile.md) and shared classification catalogs. Media remains placeholder-only. |
| `item-settings`, `item-pricing` | Existing [Item Settings](inventory.md#business-wide-item-settings) and [Pricing](inventory.md#wholesale-and-party-specific-price-records) contracts, including logical version-0 defaults and empty price books for items without a stored row. |
| `transaction` | Original immutable [posted transaction](transactions.md) document, with saved party/item/tax/price snapshots. Current revisions are separate facts. |
| `transaction-revision` | `{id, transactionId, version, effectiveDate, reason, actorId, createdAt, transaction}`. IDs are UUIDs, version a positive integer, effectiveDate a calendar day, createdAt ISO, reason text; transaction is the immutable revised document from the existing history contract. |
| `transaction-cancellation` | `{id, transactionId, date, reason, createdAt}`: UUID cancellation and document IDs, effective calendar date, saved reason and ISO creation time. |
| `payment-allocation` | `{id, paymentId, transactionId, amountPaise, date, createdAt}`: UUID fact/payment/invoice IDs, positive safe-integer paise, nullable effective calendar date and ISO creation time. Legacy null effective dates retain their existing creation-date fallback. |
| `legacy-invoice` | `{id, partyId, number, reversesId, issuedAt, createdAt}`: invoice UUID, nullable party/reversed-invoice UUIDs, saved number, nullable ISO issue time and ISO creation time. These establish older accounting history; an unknown issue date remains null. |

All nested module fields retain their existing guide/schema meaning; values are
supplied by the backend, not calculated or submitted by the download client.
`stock` and `ledger` are additional dataset names with the fact shapes above.
History is complete for the included flows, without a seven-day data cutoff.
Ledger dates reuse the existing party-ledger rules (revision/cancellation/document
effective dates, then India creation date). Party ledger facts omit entries with
no party, since they cannot affect a party balance. This is not a general ledger.

Archived masters retain full versioned archive/delete markers. If a record is
absent from an authoritative master dataset, remove only its confirmed mirror;
keep its local pending overlay and original command/base version. Empty price
books and bank details explicitly remove old values. Immutable stock/ledger and
financial document history must not change or disappear; local publication fails
closed and retains the previous cursor/data if it does. Pending vs confirmed
facts remain separate; acknowledgement/echo reconciliation is Phase 5.

Incremental refresh operates on **whole affected datasets**, resolving partial
feed payloads and invalidations from current source rows. Party events refresh
profiles/private banks/ledger; item events refresh items/default pricing; stock
events refresh stock history; financial events refresh documents, revisions,
cancellations, allocations, legacy invoice provenance and stock/ledger facts.
Known direct dataset events refresh that dataset. Unknown event types refresh
all datasets. This favors correctness for current small-business data; large
history capture cost/bandwidth still needs profiling before broad rollout.

## Errors and recovery

Application errors use `{ "error": { "code": "...", "message": "..." } }`;
validation errors use `error.code: "validation_failed"` and optional
`error.issues` with `path` (field/index path), `code` (validation category),
`message` and rule-specific details. Message is human-readable and optional;
code controls recovery. No cursor should move on any error.

| Status / code | Client action |
| --- | --- |
| 400 `validation_failed`, `invalid_download_offset` | Correct unsupported version, malformed/extra fields or offset. Upgrade the client for an incompatible format. Retain pending work. |
| 401 `unauthorized` | Normal coordinated refresh/sign-in; keep staged data protected. |
| 403 `business_required`, `membership_revoked`, `forbidden`, `download_device_required` | Select/register an authorized business/device. Known access denial locks offline authorization; do not use an old grant to bypass it. |
| 404 `not_found` | Business/download unavailable or capability belongs to another actor/device. Use a fresh authorized bootstrap. |
| 409 `download_scope_changed` | Current role/epoch differs: reset only staged data/cursor, then bootstrap with current access. |
| 409 `conflict` | Request UUID was reused with a different base cursor. Keep a stable body per request identity; never reinterpret an accepted request. |
| 410 `download_expired`, `download_cursor_expired` | Page/cursor expiry, missing feed range or reset. New ID, cursor null, fresh bootstrap; preserve all unsent work. |
| 503 `database_unavailable`, `download_retry` | Transient availability/concurrent capture/serialization. Retry the same request/page; never acknowledge progress optimistically. |

Expired page rows are cleaned up on a later tenant capture; cursor metadata is
retained independently. There is no cross-tenant background deletion job here.
Physical removal timing is not the access expiry: expired pages are denied even
before cleanup. Recovery-file restore clears grants and download cursor/staging,
retains commands/facts and requires online enrollment plus a complete resnapshot.

## Existing pull compatibility and limits

`GET /sync/pull?since=0&limit=500` retains its existing numeric cursor, extensible
raw events and response `{changes,nextSeq,hasMore}`. Each change carries tenant,
sequence, entity/ID, operation/version, payload, device and creation timestamp.
It is useful for existing consumers/invalidations, but is not complete workspace
bootstrap and can omit private values. Do not mix its numeric cursor with the
new opaque download cursor. Push/result lookup remains unimplemented.

The implementation is covered by disposable restricted-role PostgreSQL tests,
shared contract/Swagger checks and real SQLite restart/atomicity/recovery tests.
Packaged Windows/DPAPI/physical restart acceptance remains blocked as recorded in
OFF-009/044. No shared Neon fixture or deployment change was made by this pass.
