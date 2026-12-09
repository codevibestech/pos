# Workspace downloads and synchronization

Phase 4 desktop downloads were implemented on 2026-12-07 and reviewed on
2026-12-08. Phase 5 adds durable uploads, result lookup and acknowledgement.
This POS contract supports complete hydration, consistent incremental refresh
and background command replay. Module screen adapters and interactive conflict
resolution remain Phases 6–7 in the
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

Uploads additionally require generated `0032_workspace_commands.sql` and manual
`0005_workspace_commands.sql`. The receipt table has FORCE RLS and an immutable
row trigger. SQLite migration 3 adds durable retry timing and reconciliation.
These migrations are verified on disposable databases. Shared Neon rollout
remains a separate operator action.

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
  "formatVersion": 1,
  "includeItemProvenance": true
}
```

The trusted client supplies these fields; only the provenance capability is optional:

| Field                   | Meaning and validation                                                                                                                                                                                            |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `requestId`             | UUID, stable for this capture/retry; do not reuse it with another cursor.                                                                                                                                         |
| `cursor`                | Last fully committed capture UUID, or null for bootstrap. It is not a sequence or a page offset.                                                                                                                  |
| `formatVersion`         | Exactly `1`. Unknown values return validation errors.                                                                                                                                                             |
| `includeItemProvenance` | Optional literal `true`, supplied by new desktop adapters. Includes legacy invoice `itemIds`; omit for the original payload/manifest shape. Bound to the request UUID and cursor; changing it requires bootstrap. |

POST accepts no query/path parameters or extra JSON fields. GET has UUID path
`downloadId` (the manifest `id`) and optional integer query `offset` (default 0,
nonnegative safe integer). Use only returned boundaries, normally 0, 200, 400,
etc.; never calculate a cursor from an incomplete page. No other query fields
are accepted. GET has no request body.

## Manifest and page fields

POST returns 200. Manifest fields are server-supplied; the provenance capability is optional:

| Field                              | Meaning                                                                                                                                                                                        |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                               | Capture UUID equal to `requestId`; use in page paths and as the next cursor after publication.                                                                                                 |
| `baseCursor`                       | Requested cursor, nullable. Null means complete bootstrap.                                                                                                                                     |
| `formatVersion`                    | Payload schema version, currently 1.                                                                                                                                                           |
| `includeItemProvenance`            | Present as `true` only when requested. Its omission preserves the original manifest shape.                                                                                                     |
| `userId`, `businessId`, `deviceId` | Account, selected tenant and registered device UUIDs; compare to the expected local scope.                                                                                                     |
| `role`                             | Current shared role catalog value; only owner permits private Party bank entries. This does not introduce granular module permissions.                                                         |
| `membershipSessionVersion`         | Positive integer membership security epoch; old captures are rejected after an epoch change.                                                                                                   |
| `mode`                             | `bootstrap` for null base, otherwise `incremental`.                                                                                                                                            |
| `headSeq`                          | Nonnegative safe integer feed watermark, internal provenance. Use the capture UUID as the new download cursor.                                                                                 |
| `datasets`                         | Unique array of authoritative replacement sets listed below. An empty dataset can remove stale confirmed master rows. An empty array means no included changes. Bootstrap names every dataset. |
| `rowCount`                         | Nonnegative safe integer count of entries across all pages, not per-dataset totals or balances.                                                                                                |
| `createdAt`, `expiresAt`           | UTC ISO timestamps; page data is valid for 24 hours from capture, without extension on retries. Cursor metadata remains usable for 30 days.                                                    |

GET returns 200 with required `downloadId` (capture UUID), `offset` (this
zero-based position), `entries` (up to 200 ordered typed entries), and
`nextOffset` (next position, or null when done). Even an empty capture returns
one final empty page. Complete validated bootstrap, unchanged-incremental,
member and historical-stock examples are in development Swagger `/docs`
under **sync**, generated from the shared schemas in
[download-openapi.ts](../apps/api/src/http/download-openapi.ts). Its response
examples and nested record schemas are checked by tests.

Each `entries` element has required `kind` and exactly one corresponding field:

| Kind     | Fields and source                                                                                                                                                                                                                                                                                                                                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `record` | `record: {entity, recordId, version, value}`. Entity is one of the record datasets below; recordId is a UUID, or `main` for the permanent godown. Version is a nonnegative safe integer matching the resource version (logical defaults may be 0; immutable facts use 1). Value is the existing typed module resource, shown per entity in Swagger. |
| `stock`  | `value` contains source `id`, `itemId` UUIDs, `godownId` UUID or `main`, signed safe-integer `qtyMilli` (thousandths), calendar `date`, ISO `createdAt`, string `reason`, nullable UUID `refId`, nullable text `note`, and optional UUID `batchId`/`serialId`. These are movements, never stock totals.                                             |
| `ledger` | `value` contains `id`, `partyId` UUIDs, calendar `date`, ISO `createdAt`, string `kind`, nullable UUID `referenceId`, nullable text `note`, signed safe-integer `amountPaise`, and `source` (`party-opening` or `ledger`). Original openings occur once; no running balance is downloaded.                                                          |

## Included data and deletion behavior

| Record dataset                                  | Value contract and completeness                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `party`, `party-category`, `party-custom-field` | Full [Party](parties.md) profiles/definitions, archived rows, original opening entries, stable shipping/custom IDs and lifecycle versions.                                                                                                                                                                                                                                                                                                                                                                                                          |
| `party-bank`                                    | Separate `{partyId, version, details}` from the existing Party bank contract, including null details. Owner only; never part of a public profile/feed payload.                                                                                                                                                                                                                                                                                                                                                                                      |
| `item`, `item-category`                         | Full [Items](inventory.md#item-catalogue-fields) masters/categories including archived rows, tracking/batch/serial definitions, units, both tax bases, MRP and discount defaults.                                                                                                                                                                                                                                                                                                                                                                   |
| `godown`                                        | Full [Inventory](inventory.md) location catalog, archived flags and permanent `main` location.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `business`, `business-catalogs`                 | Selected [Business Profile](business-profile.md) and shared classification catalogs. Media remains placeholder-only.                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `item-settings`, `item-pricing`                 | Existing [Item Settings](inventory.md#business-wide-item-settings) and [Pricing](inventory.md#wholesale-and-party-specific-price-records) contracts, including logical version-0 defaults and empty price books for items without a stored row.                                                                                                                                                                                                                                                                                                     |
| `transaction`                                   | Original immutable [posted transaction](transactions.md) document, with saved party/item/tax/price snapshots. Current revisions are separate facts.                                                                                                                                                                                                                                                                                                                                                                                                 |
| `transaction-revision`                          | `{id, transactionId, version, effectiveDate, reason, actorId, createdAt, transaction}`. IDs are UUIDs, version a positive integer, effectiveDate a calendar day, createdAt ISO, reason text; transaction is the immutable revised document from the existing history contract.                                                                                                                                                                                                                                                                      |
| `transaction-cancellation`                      | `{id, transactionId, date, reason, createdAt}`: UUID cancellation and document IDs, effective calendar date, saved reason and ISO creation time.                                                                                                                                                                                                                                                                                                                                                                                                    |
| `payment-allocation`                            | `{id, paymentId, transactionId, amountPaise, date, createdAt}`: UUID fact/payment/invoice IDs, positive safe-integer paise, nullable effective calendar date and ISO creation time. Legacy null effective dates retain their existing creation-date fallback.                                                                                                                                                                                                                                                                                       |
| `legacy-invoice`                                | `{id, partyId, number, reversesId, issuedAt, createdAt, itemIds?}`: invoice UUID, nullable party/reversed-invoice UUIDs, saved number, nullable ISO issue time and ISO creation time. These establish older accounting history; an unknown issue date remains null. Captures requested with `includeItemProvenance:true` include `itemIds`, a sorted unique array of non-null invoice-line item UUIDs (empty when none). Older captures omit it; local type/unit edit checks fail closed until refreshed. Original invoice fields remain immutable. |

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

| Status / code                                                                          | Client action                                                                                                                         |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 400 `validation_failed`, `invalid_download_offset`                                     | Correct unsupported version, malformed/extra fields or offset. Upgrade the client for an incompatible format. Retain pending work.    |
| 401 `unauthorized`                                                                     | Normal coordinated refresh/sign-in; keep staged data protected.                                                                       |
| 403 `business_required`, `membership_revoked`, `forbidden`, `download_device_required` | Select/register an authorized business/device. Known access denial locks offline authorization; do not use an old grant to bypass it. |
| 404 `not_found`                                                                        | Business/download unavailable or capability belongs to another actor/device. Use a fresh authorized bootstrap.                        |
| 409 `download_scope_changed`                                                           | Current role/epoch differs: reset only staged data/cursor, then bootstrap with current access.                                        |
| 409 `conflict`                                                                         | Request UUID was reused with a different base cursor. Keep a stable body per request identity; never reinterpret an accepted request. |
| 410 `download_expired`, `download_cursor_expired`                                      | Page/cursor expiry, missing feed range or reset. New ID, cursor null, fresh bootstrap; preserve all unsent work.                      |
| 503 `database_unavailable`, `download_retry`                                           | Transient availability/concurrent capture/serialization. Retry the same request/page; never acknowledge progress optimistically.      |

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
new opaque download cursor. Uploads and result lookup use the separate endpoints below.

The implementation is covered by disposable restricted-role PostgreSQL tests,
shared contract/Swagger checks and real SQLite restart/atomicity/recovery tests.
Packaged Windows/DPAPI/physical restart acceptance remains blocked as recorded in
OFF-009/044. No shared Neon fixture or deployment change was made by this pass.

## Upload pending workspace commands

Desktop Phase 6 uses these endpoints in the background. Its existing Party,
Inventory/Godown and Business Profile screens read and save through local SQLite,
including while connected. Saves retain normalized commands, projected records,
integer effects, dependency heads and their local response atomically. They do
not wait for HTTP. Server eligibility remains authoritative on upload; no saved
base version is silently replaced. Conflicts retain the original local projection
and block dependent uploads; the Phase 7 review flow below handles correction.

Original stock/ledger facts are combined with unreconciled local effects. Stable
opening fact IDs and stock command references suppress already downloaded echoes,
including a response lost before receipt lookup. A covering capture retires the
accepted overlay atomically. Party cards use complete dated facts and effective
invoice revisions/settlements; current stock does not come from cached balances.
Local module results are provisional until uploaded and remain protected in the
intent for exact retries after restart. Local module coordination is portable;
native authorization, encryption, IPC and SQLite transactions remain in desktop.

`POST /sync/push` uploads existing module commands.
`GET /sync/commands/{mutationId}` recovers their results. Both require the current
selected-business owner and a registered device in the bearer session. Identity
comes from verified authentication. Result reads require the original account
and device. Expired offline grants preserve queued work, and uploading that work
requires fresh online authorization. All responses use `Cache-Control: no-store`.

Use `client.sync.push({ commands })` and `client.sync.command(mutationId)`.
Persist each command and its local effects atomically before transport. Retry
with its exact normalized body and dependency list. Each command commits
independently with its existing module mutation/replay record, source changes,
sync events and upload receipt in one PostgreSQL transaction. If a later command
fails, earlier commands may already have committed. Lookup/replay recovers their
original results. Domain rejection rolls back business effects before storing
its rejection receipt. Receipts have no automatic expiry, including after the
seven-day offline window.

### Command request

POST has one required body field, `commands`, an array of 1–25 commands with
unique mutation IDs. Unknown envelope/command fields and query parameters are
rejected. GET takes the original UUID in `mutationId`, with no body or query.

| Command field   | Client-supplied meaning                                                                                                                                                                                                       |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `formatVersion` | Currently `1`, also the default when omitted. Persist the normalized value.                                                                                                                                                   |
| `mutationId`    | Stable command UUID matching `payload.mutationId`. Reuse it for every retry.                                                                                                                                                  |
| `operation`     | Existing module operation from the Swagger discriminator.                                                                                                                                                                     |
| `resourceId`    | Target or client-assigned create UUID. Use the business UUID for `business.patch`, `item-settings.patch` and `stock.transfer`. Stock opening/adjustment, batch and serial commands use the item UUID.                         |
| `relatedId`     | Required Party UUID for `item-pricing.put-party` and `item-pricing.delete-party`. Omit otherwise.                                                                                                                             |
| `payload`       | The selected module's existing request schema, including original mutation and base versions. Swagger exposes its nested fields. Godown/category create IDs default to `resourceId`, and a different supplied ID is rejected. |
| `dependsOn`     | Up to 512 unique parent command UUIDs, default `[]`. Parents must be accepted for this actor/device. Self-dependencies are rejected.                                                                                          |

Supported operation groups are `party.create/patch/opening/archive/restore/bank`,
`party-category.create/rename/archive`, `party-custom-field.create/rename/archive`,
`item.create/update/delete/restore`, `item-category.create/update`,
`item-settings.patch`, `godown.create/patch`, `stock.opening/adjust/transfer`,
`batch.mutate`, `serial.opening`, `item-pricing.patch/put-party/delete-party` and
`business.patch`. Payload and response fields reuse the existing module schemas
and appear explicitly in generated Swagger. Financial invoice posting remains
outside this command set.

```json
{
  "commands": [
    {
      "formatVersion": 1,
      "mutationId": "01900000-0000-7000-8000-000000000010",
      "operation": "godown.create",
      "resourceId": "01900000-0000-7000-8000-000000000011",
      "payload": {
        "mutationId": "01900000-0000-7000-8000-000000000010",
        "id": "01900000-0000-7000-8000-000000000011",
        "name": "Back room",
        "address": null
      },
      "dependsOn": []
    }
  ]
}
```

### Receipts and lookup

POST returns HTTP 200 with `results` in input order. A result is an
accepted/conflict/rejected receipt, or a nonterminal blocked result. A successful
HTTP response can contain rejected business operations.

| Receipt field                      | Server-supplied meaning                                                                                                                            |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `command`                          | Original normalized command with the fields above. Compare it to the saved command before acknowledgement.                                         |
| `userId`, `businessId`, `deviceId` | Original authorized upload scope UUIDs.                                                                                                            |
| `status`                           | `accepted` means committed. `conflict` means current state prevents application. `rejected` means domain validation or a required resource failed. |
| `completedAt`                      | Original result time in ISO UTC, preserved on replay.                                                                                              |
| `appliedSeq`                       | Nonnegative feed watermark covering accepted effects. Null for conflict/rejection.                                                                 |
| `response`                         | Existing module response for an accepted command. Item deletion returns null. Conflict/rejection returns null.                                     |
| `error`                            | Null for acceptance. Otherwise `code` identifies the domain error and `message` explains it.                                                       |

A complete accepted response for the command above follows.

```json
{
  "results": [
    {
      "command": {
        "formatVersion": 1,
        "mutationId": "01900000-0000-7000-8000-000000000010",
        "operation": "godown.create",
        "resourceId": "01900000-0000-7000-8000-000000000011",
        "payload": {
          "mutationId": "01900000-0000-7000-8000-000000000010",
          "id": "01900000-0000-7000-8000-000000000011",
          "name": "Back room",
          "address": null
        },
        "dependsOn": []
      },
      "userId": "01900000-0000-7000-8000-000000000001",
      "businessId": "01900000-0000-7000-8000-000000000002",
      "deviceId": "01900000-0000-7000-8000-000000000003",
      "status": "accepted",
      "completedAt": "2026-12-08T00:00:00.000Z",
      "appliedSeq": 12,
      "response": {
        "godown": {
          "id": "01900000-0000-7000-8000-000000000011",
          "name": "Back room",
          "address": null,
          "version": 1,
          "archived": false
        }
      },
      "error": null
    }
  ]
}
```

A blocked result contains only `mutationId`, `status: "blocked"` and
`error: {code: "dependency_pending", message: "..."}`. It has no terminal receipt.
Resolve/upload its parents and retry unchanged. Swagger contains complete accepted,
conflict and blocked response examples, validated by the API documentation tests.

GET returns `{ "receipt": null }` when no terminal upload result is recorded.
Otherwise `receipt` has the complete shape above. A stored conflict/rejection also
replays unchanged. A reviewed correction uses a fresh command through the review flow below.

| HTTP status | Meaning and recovery                                                                                                                                                                                                                   |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400         | `validation_failed` with `error.issues` for malformed input, unsupported format/operation or invalid identities. Issues include the affected `path`, validation `code` and `message`. Correct the draft before creating a new command. |
| 401         | `unauthorized`. Refresh or sign in before recovering/retrying original commands.                                                                                                                                                       |
| 403         | `forbidden`, `membership_revoked` or `sync_device_required`. Lock denied local authorization and preserve queued work.                                                                                                                 |
| 404         | `not_found` for a result owned by another actor/device. No receipt data is exposed.                                                                                                                                                    |
| 409         | `conflict` for a changed command/dependency list under the same mutation ID or a globally unavailable identity. Earlier batch commands may have committed. Use lookup with their original IDs.                                         |
| 500/503     | Unexpected failure or `database_unavailable`. Preserve the uncertain command and lookup before retry. The server does not automatically retry writes.                                                                                  |

Common HTTP failures use `{ "error": { "code": "...", "message": "..." } }`,
with validation issues as described above. Domain failures inside HTTP 200 use
the receipt's `error` object. Response schemas, operation payloads, permissions
and complete examples are available in the Swagger sync group.

### Desktop worker and local reconciliation

The single main-process worker downloads current confirmed data, processes up
to 25 ready commands per pass, then downloads again. It sends one command per
request to isolate uncertain results. A ready command has accepted parents and
has reached its persisted retry time. Retry delays grow from one second to five
minutes, checked by the running worker every 30 seconds. Retry Pending resets
pending retry times and wakes the same worker. Network calls hold no SQLite
connection. Account/business/device changes stop the old scope's work.

Persist an attempt before upload. After uncertainty, lookup precedes resend.
Store the complete validated receipt and terminal status atomically. Conflicts
and rejections remain protected recovery records, and independent commands stay
eligible. The owner sees pending/synchronized/conflicting/failed states, error
messages, Retry Pending and recovery export.

Accepted commands retain local overlays/effects until a consistent download
covers `appliedSeq`. Publication and marking those effects reconciled share one
SQLite transaction. Pending-effect queries exclude reconciled commands even
when server movement IDs differ from local IDs. Original local effect rows remain
available for recovery/audit. Backup/restore verifies hashes, receipts, states,
dependencies and complete effects before requiring online reauthorization and
resnapshot.

Phase 6 module screens use the local repositories above. This worker processes
commands committed through the trusted offline access gate.

## Desktop conflict review and recovery

Phase 7 covers the existing Party, Inventory/Godown and Business Profile local
commands. It reuses the download, upload and command-result endpoints above;
there is no additional HTTP endpoint. SQLite migration 5 applies automatically
on opening the scoped database and adds protected append-only resolution groups
and original-to-replacement links. Phase 4/5 API migrations and matching offline
signing keys remain rollout prerequisites.

The queue distinguishes pending, blocked by an earlier command, conflicting,
rejected, accepted awaiting download, synchronized and explicitly resolved.
Unresolved local projections continue contributing to displayed values/totals;
record badges and the banner identify this. Recovery shows downloaded records,
original local payload/effects and the complete affected branch separately.
Accepted effects disappear from the overlay only when their download is covered.

Owner workflow:

1. Open **Review saved changes** and select a failed change. A blocked child links
   to the failed ancestor. Inspection/history and recovery export use authorized
   local access; refreshing and deciding require current online owner access.
2. Edit the existing displayed fields (including dependent entries). Preview
   refreshes server data and looks up each affected command result using the
   original account/business/registered device. Uncertain or mismatching results
   prevent resolution. If any affected command was accepted, retain that receipt
   and require reconciliation before continuing.
3. Choose **Preview resubmission** or **Preview keeping downloaded values**.
   Resubmission replans against current versions, stock and opening eligibility
   using the normal local validators. Duplicate additions can explicitly request
   new record IDs; dependent reference IDs are remapped, plain text is preserved.
   New mutation/opening/effect identities do not change the originals. Archived
   references, insufficient tracked stock or invalid opening history must be
   corrected; they cannot be forced through recovery.
4. Review all affected changes and new effects, then **Apply reviewed resolution**.
   The native process rechecks live owner/device/receipts and the local data
   fingerprint. A ten-minute preview expires on changed data or process restart.
   Replacement writes also require current write authorization for every operation.
   Keeping downloaded values is explicit removal of unaccepted local projections;
   it can be authorized online after seven-day write expiry.
5. One SQLite transaction appends the protected decision, links every original in
   the branch and commits replacement commands/effects. Original commands, base
   versions, receipts and stock/ledger rows remain unchanged for audit. Unrelated
   commands stay eligible. The worker resumes replacement dependencies normally;
   new server conflicts return for review rather than being silently rebased.

The UI editor changes existing scalar fields and array entries. Adding/removing
complex structures uses the existing module editor after explicitly keeping
downloaded values. Previewing does not save edited values or alter the queue.
A failed/expired preview or failed transaction retains the original branch.
Repeated apply of an already committed review returns the retained decision,
including after restart. Opening **Resolved history** shows the original branch
and decision; resolution does not mean its new commands have synchronized yet.

Restore validates protected audit payloads, original receipts, replacement saves
and exact branch membership. A backup that removes or changes an already recorded
resolution is refused, so old backups cannot resurrect discarded commands.
Restoring an intact backup still requires existing online reauthorization and
resnapshot. Different-account/business/device commands cannot be reviewed or
resubmitted. This is same-enrolled-device recovery; cross-device reassignment of
pending commands is not implemented. Preserve/export them for authorized recovery.

Verification on 2026-12-08 used portable planner tests, real SQLite recovery tests,
a disposable PostgreSQL suite (183 tests, zero skips) and a built Electron
real-IPC/SQLite run with synthetic signing, encryption and HTTP responses. The host
run verified edited review, explicit apply, resumed dependent uploads and offline
restart/history. Temporary synthetic profiles/keys/scripts/captures were removed.
This does not verify packaged Windows DPAPI, physical device replacement, shared
Neon rollout or the Phase 8 long-outage/release acceptance scenarios.


## Desktop financial reads for Web parity

DWP-027 adds named `financialRequest` IPC operations: `transactions`,
`transaction`, `ledger`, `outstanding` and `ageing`. These are local reads using
existing HTTP response/query schemas; no HTTP endpoint or database migration is
added. Main validates scope and operation, authorizes `workspace.read`, requires
complete bootstrap and executes the shared financial projector over protected
SQLite data. Renderer requests cannot supply records, SQL, URLs or financial
writes. This does not enable invoice issuance, payments, returns or cancellation.

`@pos/api-client/workspace-local-financials.ts` projects the existing original
transactions, effective-date revisions, cancellations, dated payment allocations
and ledger facts. Current transaction lists use current settlement independent
of document-date filters; report dates select historical revisions and effective
settlement. Ledger opening/closing totals include local one-time opening effects,
retain opening-before-ledger ordering and carry running balances across pages.
Outstanding/ageing describe posted invoices; openings and unallocated advances
are not invoice debt. Amounts aggregate through `@pos/domain`; no derived total
is persisted or synced. Matching page filters, global summaries and archived
Party/category references reuse the existing contracts.

Desktop Party Transactions/Ledger, Outstanding and Ageing routes now use these
reads. Sales invoice links open downloaded snapshots in the existing shared
view; financial write/print actions remain unavailable until their offline
foundation is implemented. Views label the downloaded history and local opening
effects; the existing record badges and queue banner identify pending changes.
Desktop's QueryClient uses `networkMode: always` so Chromium's offline flag
cannot pause native reads or local saves. Online account/user/store operations
still require their live adapters and current server authorization.

The user approved explicit owner review for financial conflicts. DWP-018–022 now
implement the immutable financial review extension described below. Production
Sales screen wiring and snapshot printing remain Phase 6 work.

## Offline financial foundation (Desktop Web Parity Phase 5)

DWP-018–022 add local issuance and synchronization infrastructure. Phase 6 still
owns connecting the Sales editor, full list/history, linked-action dialogs and
snapshot printing. Existing preview/demo routes are not enabled as production
posting screens by this foundation.

### Upgrade and authorization

Deploy the updated API before releasing this desktop build. No new PostgreSQL
migration is required: accepted issued snapshots are retained in the existing
immutable `workspace_commands` rows, and publish a `financial-issue` invalidation
inside the posting transaction. Desktop migration **6** adds protected immutable
`financial_issues` history with unique device/year/serial keys. The normal upgrade
keeps a database-aware pre-upgrade backup. Existing commands and grant signatures
remain readable.

1. Register the persistent Windows device through the existing session flow.
2. Request `POST /auth/offline-grant` with the current secure refresh token,
   deviceId, fresh nonce and **financialVersion:1**. The signed claims add
   financialVersion:1 and the registered counterCode. Verify the existing signature,
   account/business/device/nonce/key and seven-day expiry. Native main checks the
   exact operation permission; role alone cannot authorize an offline save.
3. Capture `POST /sync/downloads` with **includeFinancials:true**, preferably with
   includeItemProvenance:true. The manifest echoes these flags. The four additional
   complete datasets are `bank-account`, `invoice-settings`, `device-series` and
   `financial-issue`. Existing complete transaction, revision, cancellation,
   allocation, original-opening, stock and ledger facts remain prerequisites.
4. Stage and publish all pages atomically. Financial publication requires invoice
   settings and the selected device series. Bank metadata includes archived
   accounts; it follows existing all-member business-bank read permissions and
   does not include private Party bank details. Invoice settings include logical
   version-0 defaults. The device-series value contains id (registered device UUID),
   counterCode, financialVersion:1 and nextByYear (financial-year tag to next unused
   positive safe-integer serial). A capture does not reserve numbers.

Both new capabilities are optional. Omitted requests preserve legacy permissions,
manifest fields and datasets. Reusing requestId with a changed capability returns
409; changing capability on an old cursor returns 410, requiring a fresh requestId
and cursor:null. Pending work is retained. Desktop renews an otherwise valid legacy
grant when financial-v1 becomes required. Expiry blocks new saves; reads and
recovery remain available under the existing policy. Uploads require current online
owner/device authorization, even after the offline lease expires.

### Native intentions and local saves

The existing scoped `financialRequest` bridge adds `preview`, `issue`, `issues`,
`issueDetail`, `banks` and `settings`. Renderer requests contain scope, the named
operation and at most two args. `preview` receives the ordinary invoice preview
input; `issue` receives one validated intention:

| Intention | Input | Queued command |
|---|---|---|
| invoice.issue | Preview draft plus mutationId; no number | transaction.create |
| payment.issue | Existing payment-create input without number | transaction.payment |
| return.issue | Existing linked-return input without number | transaction.return |
| payment.allocate | transactionId and existing allocation input | transaction.allocate |
| transaction.cancel | transactionId and existing cancellation input | transaction.cancel |
| invoice.revise | transactionId and existing revision input | invoice.revise |

Use client-generated UUIDs and reuse the same mutationId only for an exact retry.
The renderer cannot supply a number, issued snapshot, confirmed facts, SQL or
authorization. Main performs the signed-grant/bootstrap checks and takes an
exclusive SQLite transaction. It first resolves an exact saved retry, then takes
the maximum of the downloaded sequence baseline and immutable local consumption.
Invoices, payments and returns share `INV/<counterCode>/<financialYear>/<serial>`;
revisions and cancellations retain the original document number and consume no
new invoice serial. Failed transactions consume no number. Successful saves retain
the intention, command, response, issued event and stock/ledger projections together.
A crash after commit preserves them all. Explicit local voids never release numbers.

Shared `resolveFinancialDraft`, `prepareInvoiceSnapshot` and
`prepareReturnSnapshot` are used by both API and local preparation. Calculations,
price selection, discounts, GST, primary/alternative quantities, return proration
and balances use `@pos/domain`. Local validation checks complete local source facts,
credit, bank selections, chronology, active locations, batch/serial availability,
linked entitlement and the same restricted invoice-edit rules as the API. Preview
returns the existing preview response, including resolved input, exact invoice,
settings, price sources, availability and blocking issues; it reserves nothing.
Posting validates again. Documents exceeding 1,900,000 encoded command bytes are
rejected before issuance to stay below the existing HTTP body limit.

`issues`/`issueDetail` retain issued snapshots, including downloaded accepted
snapshots and locally voided/failed issuance. Read the saved-change inspection and
resolution decision for their upload/void state; snapshot presence alone is not
proof of acceptance or a printable settled invoice. Working lists and reports
project active local commands over confirmed facts. Restoring a backup cannot roll
back locally retained issued history or consumed numbers. A recovered workspace
still requires online authorization and a fresh authoritative bootstrap before
writing. Device identity cloning is unsupported; conflicting issued numbers require
owner review and are never silently replaced.

### Upload fields and revalidation

`POST /sync/push` and `GET /sync/commands/{mutationId}` retain their existing methods,
permissions, ordering, per-command receipt and result-lookup rules. Each new
financial operation is documented as a typed payload in Swagger. The ordinary
posting fields, units and validation remain documented in [Transactions](transactions.md).
Financial payloads add these fields:

| Field | Required meaning |
|---|---|
| issued.id | Immutable issued-event UUID: document id on create/payment/return; correction/cancellation payload.id on those actions; original mutationId on allocation. Preserve through reviewed retry. |
| issued.operation | The exact queued financial operation. |
| issued.issuedAt | Native issuance time, UTC ISO timestamp. Audit information, never authorization. |
| issued.deviceId / counterCode | Registered Windows device and its signed counter code. |
| issued.transaction | Full issued document, including original party/shipping, line, unit, batch/serial, pricing, tax, payment and totals snapshots. Server preparation must match, apart from server createdAt. |
| issued.business | Full selected-business profile captured for issuance/output. |
| issued.invoiceSettings | Full versioned settings/default snapshot, including referenced display/QR account selectors. |
| issued.bankAccounts | Exactly the unique accounts referenced by payments or display/QR selectors, ordered by UUID; empty when none. Full existing metadata, not a payment-execution instruction. |
| allocationIds | Required only for payment and allocation commands. Unique client UUIDs in the same order/count as allocations; empty for a payment without allocations. Server persists these exact IDs. |

resourceId is the target transaction UUID, also for allocate/cancel/revise. For
cancel/revise, payload.id identifies the separate append-only event. payload.mutationId
must equal the envelope mutationId. On a reviewed retry, only mutationId/dependency
links change; issued.id, original issued snapshot, number and allocation IDs remain.

Under the existing business lock and tenant transaction, upload verifies the live
owner, registered device, dependencies, series/number collision, bank metadata and
business/settings semantic values. Version/update audit fields alone do not alter
printed metadata identity. It then calls the ordinary transaction service and
compares the resulting document with the immutable issued snapshot. Posting,
allocation identities, stock, ledger, mutation replay, issued invalidation and
accepted receipt commit together. Any mismatch rolls them back. Exactly-once
receipts and result lookup recover an uncertain/lost upload response. Accepted
issued snapshots and their facts suppress local overlays together even if a download
arrives before the lost receipt, preventing duplicate stock or balances.

Swagger's **financial** request/accepted-response examples contain a complete
50000-paise cash advance, its issued metadata/settings and empty allocations.
The **financialConflict** example uses the same complete command with null response
and appliedSeq and an `issued_snapshot_conflict` error. These examples are parsed
against the runtime schemas by API tests; no placeholder signature, real account or
payment execution is implied.

A 200 batch can contain a conflict, rejection or blocked result. A conflict may be
`issued_snapshot_conflict`, credit-limit, stock/serial/return/allocation eligibility,
stale revision or unavailable document/number/allocation identity. Retain the
command and show its error.message. Malformed payloads fail validation; unaccepted
schema/domain failures retain a rejected receipt where supported. Known 401/403
requires current session/access recovery; 503 or lost connection is uncertain and
must use result lookup or retry the unchanged original command. Do not invent a
replacement number after any response.

### Explicit owner review

Only the existing current-owner online verification flow can resolve a failed
branch. A financial review displays immutable issued values and disables generic
payload editing, new resource IDs and automatic version rebasing. It can preview
an unchanged resubmission with fresh mutation IDs, then explicitly apply it; local
and server validation must still accept the exact original issued values. If current
stock, credit or eligibility cannot support them, review remains unresolved until
the owner chooses a supported action. The owner can explicitly void an entirely
unaccepted local branch: its working projections retire, while issued documents,
consumed numbers, original effects/commands, receipts and resolution decisions stay
immutable. Already accepted documents cannot use this action and need their normal
append-only cancellation. Only affected dependent uploads pause; unrelated work
can continue. No automatic renumbering, snapshot rewrite or history deletion occurs.

## Offline Staff (Desktop Web Parity Phase 7)

Implemented 2026-12-09 (DWP-030/031). Desktop Staff Attendance now reads and
writes the local workspace and uploads through the normal command queue. Web is
unchanged and keeps calling the Staff API directly. All Staff data stays
owner-only, exactly like the Staff API.

### Agreed policy

These choices were approved by the user before implementation:

- **Offline scope:** all Staff writes — Add Staff, profile/pay/status edits,
  attendance marks (status, times, overtime) and Staff settings.
- **Conflicts:** a stale `baseVersion` (the same profile, day or settings changed
  elsewhere first) becomes a retained `conflict` receipt for owner review in the
  Sync panel: **Discard** or **Replace** on the latest version. Nothing is
  overwritten automatically.
- **Enrollment date:** staff added offline keep the India date they were added,
  so marks saved before upload stay valid. The API accepts it from today back
  7 days and never in the future.
- **Linked (Manage Users) staff:** attendance and first-time pay setup work
  offline; mobile and active status stay read-only and follow Manage Users. If
  the membership was removed meanwhile, the server refuses the upload and it
  goes to owner review.

Payroll balances, payments and collections remain unavailable, as on Web.

### Capabilities and upgrade

Staff-v1 is opt-in on both the grant and the download, so older desktop builds
keep parsing their grants and downloads:

| Request | Field | Effect |
|---|---|---|
| `POST /auth/offline-grant` | `staffVersion: 1` | Signed claims add `staffVersion: 1` and, for owners only, the `staff.create`, `staff.update`, `staff.attendance` and `staff.settings` permissions. |
| `POST /sync/downloads` | `includeStaff: true` | Adds the `staff`, `staff-attendance` and `staff-settings` datasets. Non-owners receive them empty; desktop rejects any staff row in a non-owner capture. |

Changing `includeStaff` needs a fresh bootstrap: an old cursor returns `410
download_cursor_expired`, and desktop resets and re-downloads automatically.
Deploy the API before the desktop build. No PostgreSQL or SQLite migration is
needed; Staff records use the existing local record tables.

### Local records

| Entity | `recordId` | Value |
|---|---|---|
| `staff` | staff ID | The Staff API member (`staffMemberSchema`). |
| `staff-attendance` | `staffId/YYYY-MM-DD` | One saved day: the Staff API day entry plus `staffId`. Same key the API uses for day writes. |
| `staff-settings` | business ID | `{ version, settings }` as returned by `GET /staff/settings`. |

Staff writes publish **invalidation-only** sync events (`staff`,
`staff-attendance`, `staff-settings`) carrying IDs, dates and versions — never
salaries, phones or marks. The values reach owner devices only through the
download. Manage Users membership changes already invalidate every dataset, so
linked staff refresh too.

### Commands

| Operation | `resourceId` | Payload |
|---|---|---|
| `staff.create` | new staff ID | `POST /staff` body plus `enrolledOn` (India date added offline). |
| `staff.update` | staff ID | `PATCH /staff/{staffId}` body. |
| `staff.attendance` | staff ID | `PUT /staff/{staffId}/attendance/{date}` body plus `date`. |
| `staff.settings` | business ID | `PUT /staff/settings` body. |

Example — a staff member added offline on 6 December and marked present that
day, uploaded later:

```json
{
  "commands": [
    {
      "formatVersion": 1,
      "mutationId": "01900000-0000-7000-8000-000000000030",
      "operation": "staff.create",
      "resourceId": "01900000-0000-7000-8000-000000000031",
      "payload": {
        "id": "01900000-0000-7000-8000-000000000031",
        "mutationId": "01900000-0000-7000-8000-000000000030",
        "name": "Ravi Kumar", "staffType": "Salesman", "phone": "+919000000001",
        "pay": { "payout": "Monthly", "salaryPaise": 1500000, "cycleDay": 1, "openingBalancePaise": 0 },
        "enrolledOn": "2026-12-06"
      },
      "dependsOn": []
    },
    {
      "formatVersion": 1,
      "mutationId": "01900000-0000-7000-8000-000000000032",
      "operation": "staff.attendance",
      "resourceId": "01900000-0000-7000-8000-000000000031",
      "payload": {
        "mutationId": "01900000-0000-7000-8000-000000000032",
        "date": "2026-12-06", "baseVersion": 0, "code": "P",
        "checkIn": "09:30", "checkOut": "18:30", "overtimeMinutes": 0
      },
      "dependsOn": ["01900000-0000-7000-8000-000000000030"]
    }
  ]
}
```

The accepted attendance receipt's `response` is the saved day entry
(`{ date, code, checkIn, checkOut, overtimeMinutes, overtime, version }`).

### Dependencies

An attendance day waits only for its staff member's latest profile command and
for earlier saves of the **same day**. Different days are independent, and a
later profile edit does not wait for attendance, so discarding one day's
conflict never discards other days. Settings saves chain only on settings.

### Server revalidation and errors

The upload runs the same Staff service as the REST endpoints, which shares its
rules with the offline planner (`@pos/api-client` `staff-rules.ts`):

| Situation | Receipt |
|---|---|
| Stale `baseVersion` | `conflict`: "Reload the record before editing. Current version is N." |
| `enrolledOn` in the future or more than 7 days ago | `rejected` |
| Day before enrollment or after today | `rejected` |
| Staff inactive (including a removed Manage Users member) | `conflict` |
| Duplicate mobile, pay already configured, linked mobile/status change | `conflict` |
| Overtime multiplier without pay | `conflict` |
| Not the current owner | The upload request fails with 403 and no receipt is stored; the command stays queued. |

The REST `POST /staff` endpoint is unchanged: it keeps the server's India date
and rejects `enrolledOn`.

## Offline Quotations (Desktop Web Parity Phase 10)

Server side (slice 1) and desktop offline storage (slice 2) implemented
2026-12-09 (DWP-039); the shared screens use the clients below (see
[Quotations](quotations.md#screens-web-and-desktop)).
The workflow, fields and lifecycle are in [Quotations](quotations.md).

### Capabilities and upgrade

Quotation-v1 is opt-in on both the grant and the download, so older desktop
builds keep parsing their grants and downloads:

| Request | Field | Effect |
|---|---|---|
| `POST /auth/offline-grant` | `quotationVersion: 1` | Needs `financialVersion: 1` too (it supplies the signed `counterCode`). Signed claims add `quotationVersion: 1` and, for owners only, the `quotation.create`, `quotation.update`, `quotation.cancel` and `quotation.convert` permissions. |
| `POST /sync/downloads` | `includeQuotations: true` | Adds the `quotation` dataset: every quotation with its version history, for every member. |

Changing `includeQuotations` needs a fresh bootstrap: an old cursor returns
`410 download_cursor_expired`. Deploy the API (with migration
`0033_quotations`) before any desktop build that requests these capabilities.

### Local records and numbering

| Entity | `recordId` | Value |
|---|---|---|
| `quotation` | quotation ID | `GET /quotations/{quotationId}` response, including `versions`. |

Quotation writes publish **invalidation-only** `quotation` sync events
(`{ id, version }`); content reaches devices through the download.

There is no separate series dataset. A device's next quotation serial for a
financial year is the highest serial of its own `QTN/<counterCode>/<year>/`
numbers among downloaded quotations and **every** local `quotation.create`
command (pending, accepted, refused or owner-voided), plus one. Local commands
are never deleted, so a voided offline quotation never frees its number.
`@pos/domain` `deviceQuotationSerial` parses them.

### Desktop local workspace

Desktop main exposes the scoped `quotationRequest` IPC: `{ scope, operation,
args }` with `operation` one of `list`, `get`, `create`, `update`, `cancel`,
`convert` and the same arguments as the Quotations API client.
`createQuotationWorkspaceClient` (`@pos/api-client`) wraps it with that
client's exact method shapes, so shared screens can use either.

- **create** omits `number`. Main takes this device's ID and counter code from
  the signed offline grant (never from the renderer) and the shared planner
  issues the next number inside the same exclusive SQLite transaction that
  queues the command. An exact retry (same `mutationId`) keeps its first number.
  Without a quotation-v1 grant, create fails with "Renew offline access".
- Edits, cancellation and conversion check the same `quotation-rules.ts` as the
  server against local data: a pending invoice issued offline can be linked
  immediately, and `quotation.convert` then waits for that invoice's upload.
- Until the server's copy is downloaded, locally saved versions show
  `actorName` "This device (not yet synced)". The Sync panel labels quotation
  changes "number · party".
- Restoring an older backup can bring back an earlier high-water mark; a
  re-issued number is then refused by the server's unique number and goes to
  owner review. Quotations, unlike invoices, have no separate immutable
  issuance table.

`pnpm --filter desktop test:app` (`tests/app/quotations.spec.ts`) creates two
quotations and converts one offline in the built app, reconnects, and checks
the server kept the device numbers and the invoice link.

### Commands

| Operation | `resourceId` | Payload |
|---|---|---|
| `quotation.create` | new quotation ID | `POST /quotations` body with the device-issued `number` (required). |
| `quotation.update` | quotation ID | `PATCH /quotations/{id}` body. |
| `quotation.cancel` | quotation ID | `POST /quotations/{id}/cancel` body. |
| `quotation.convert` | quotation ID | `POST /quotations/{id}/convert` body. Depends on the invoice's `transaction.create` command and the quotation's latest command. |

Uploads run the same quotation service as the REST endpoints, which shares its
rules with the offline planner (`@pos/api-client` `quotation-rules.ts`). A
stale `baseVersion`, an already converted or cancelled quotation, an archived
party, a deleted item or an invoice that is cancelled or linked elsewhere
returns a retained `conflict` receipt for owner review; a number outside the
device's series is `rejected`. Nothing is renumbered or overwritten.

## Offline Cash & Bank (Desktop Web Parity Phase 10)

Implemented 2026-12-09 (DWP-040). Workflow and rules: [Cash & Bank](cash-bank.md).

| Request | Field | Effect |
|---|---|---|
| `POST /auth/offline-grant` | `cashBankVersion: 1` | Needs `financialVersion: 1`. Signed claims add `cashBankVersion: 1` and, for owners only, the `cash-bank.entry` permission. |
| `POST /sync/downloads` | `includeCashBank: true` | Needs `includeFinancials: true` (400 otherwise). Adds the `cash-bank-entry` dataset; only owners receive rows. |

Changing `includeCashBank` needs a fresh bootstrap (`410 download_cursor_expired`
for an old cursor). Deploy the API with migration `0034_cash_bank_entries`
before a desktop build that requests these capabilities.

| Entity | `recordId` | Value |
|---|---|---|
| `cash-bank-entry` | entry ID | The `entry` of `POST /cash-bank/entries` |

Entry writes publish a `cash-bank-entry` sync event carrying the immutable
entry. Balances are never synced: desktop derives them from local bank
accounts, transactions, cancellations and entries with the same rules as the API.

Desktop main exposes the scoped `cashBankRequest` IPC (`summary`, `statement`,
`createEntry`). Reads need the owner-only `party-bank.read` permission and are
not treated as changes; `createEntry` needs `cash-bank.entry`, is checked with
`cashBankEntryProblem` against local data, queued as `cash-bank.entry` and
waits for the upload of any bank account it names. The server revalidates on
upload; a refused entry becomes a normal sync conflict.

