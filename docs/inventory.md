# Inventory and godown API

These endpoints require a business access token. Current members can read.
Only the current owner can write. All IDs, inputs and responses are defined
in `@pos/contracts`. The corresponding calls are under `client.inventory`
in `@pos/api-client` and are listed in development Swagger.

| Method and path               | Behavior                                                                                |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| GET /inventory/godowns        | List Main Godown and the business's active and archived godowns.                        |
| POST /inventory/godowns       | Create a godown with a name and optional address.                                       |
| PATCH /inventory/godowns/{id} | Rename, change address, archive or restore. Include the current `baseVersion`.          |
| GET /inventory/balances       | Read an item's balances with `itemId` and optional `godownId`.                          |
| GET /inventory/movements      | Read movement history with `itemId`, optional `godownId`, `limit` and `offset`.         |
| POST /inventory/opening-stock | Record a positive opening quantity at a location with no prior movements for that item. |
| POST /inventory/adjustments   | Add or reduce stock using a signed quantity.                                            |
| POST /inventory/transfers     | Move one or more items between two active godowns using explicit quantities.            |

Main Godown has the permanent API ID `main`. Other godown IDs are UUIDs.
Main's label and lifecycle are fixed. A warehouse can be archived only when
every item's balance there is zero. Archived locations remain visible in
history. Active names are unique within a business, ignoring case.

Use integer thousandths of the item's primary unit. For example, send
`qtyMilli: 1250` for 1.25 units and `qtyMilli: -1250` to reduce the same
quantity. Quantities can become negative after adjustments and transfers.
Each transfer writes two movements per item with opposite quantities and a
common `refId`. Opening stock, adjustments and transfers take a `date` in
YYYY-MM-DD and an optional `note`. Future dates are rejected.

Send a client-generated UUID `mutationId` on every write. Retry with the
same ID and payload to retrieve the original result. Reusing the ID with
different inputs or another actor returns a conflict. Inventory changes,
sync events and the replay result commit in one transaction.

The balance endpoint returns only locations with movement history when
there are movements in scope. It returns a zero balance for an empty scope.
With a location filter, `totalQtyMilli` is the total for that location.
History is ordered by effective date, creation time and movement ID, newest
first. Use `nextOffset` to continue. Refresh from the first page after writes.

Migration 0014 adds warehouse metadata and optional location and date to
stock movements. Legacy rows map to Main Godown through their null location,
so the ledger and item totals carry forward without updating old rows. The
legacy date fallback is the record's creation day in Asia/Kolkata. Existing
sales, purchases, linked returns and cancellations continue posting to Main.
The API rejects primary unit changes after stock or posted invoice activity and rejects item
deletion while any location has a nonzero balance.

Multi-location voucher allocations, transfer corrections, alternate-unit
input, batching, serials and advanced reporting are tracked in
[the shared backlog](project-backlog.md).

### Inventory list API

GET /inventory/items returns all active items ordered by name and ID.
Each item includes its existing catalog prices and unit, signed
`stockQtyMilli` summed across all locations, and `lowStock`. The response
includes `lowStockCount`. Items without movements have zero stock.
An item is low on stock when it has a configured threshold and its stock
is at or below that threshold. The typed call is `client.inventory.listItems()`.

### Paged catalogue search

Call **GET `/inventory/items/search`** with a business bearer token. Any
current member can search that business's catalogue. Search defaults to active items. The API derives
the business from the token and returns `Cache-Control: no-store`. There is
no request body or path parameter. The existing `GET /inventory/items`
full list remains available for workflows that need every item at once.

| Query            | What to send                                                                                                                                                                                             |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `search`         | Optional literal, case-insensitive substring. Send 1–200 characters after trimming. Matches item name, SKU, HSN/SAC, category name, active batch numbers, stored serial numbers and custom field values. |
| `itemId`         | Optional exact item UUID. Use it to reopen a selected item directly.                                                                                                                                     |
| `sku`            | Optional exact case-insensitive SKU, up to 100 trimmed characters. Use for the existing scanner flow. SKU remains separate from future barcode mappings.                                                 |
| `categoryId`     | Optional UUID from `GET /items/categories`.                                                                                                                                                              |
| `type`           | Optional `product` for stock goods or `service` for services.                                                                                                                                            |
| `status`         | Optional `active` (default), `archived`, or `all`. This filter applies to rows and `totalCount`. Summary counts still cover active items. |
| `lowStock`       | Optional string `true` to keep low-stock rows or `false` to keep other rows. Omit for both.                                                                                                              |
| `sortBy`         | `name` (case-insensitive default), `stock` (numeric) or `createdAt`.                                                                                                                                     |
| `sortOrder`      | `asc` (default) or `desc`. Ties use ascending item UUID.                                                                                                                                                 |
| `page`           | Page number from 1 to 10000, default 1.                                                                                                                                                                  |
| `perPage`        | Page size from 1 to 100, default 25.                                                                                                                                                                     |
| `includeSummary` | Optional string `true` for Inventory counts. Omit or send `false` for a smaller picker response.                                                                                                         |

All supplied filters combine. Start at page 1, then use `page` and `perPage`
to request another page. Reset to page 1 after changing filters or sorting.
The server returns `totalCount` for all matching items before paging.
An unavailable item UUID, no matches or a page past the end gives an empty
`items` list. A page past the end still returns the matching count.

`items` contains the existing item fields described in Swagger, plus
`stockQtyMilli` (current stock in primary-unit thousandths across locations)
and `lowStock` (true if a threshold is set and stock is at or below it).
The server supplies stock, timestamps, item versions and counts. Use item ID
to load details or to request availability for the selected godown, batch or
serial. A serial search identifies the item even if the serial is already sold.
Check availability before posting an invoice. When requested, `summary` has
`lowStockCount` and `categoryCounts` with `categoryId` and `itemCount`.
These are whole-business active item counts, independent of search and page.
Treat categories missing from the count list as zero.

```http
GET /inventory/items/search?search=sample&includeSummary=true
Authorization: Bearer <business-access-token>
```

```json
{
  "items": [
    {
      "id": "01900000-0000-7000-8000-000000000001",
      "businessId": "01900000-0000-7000-8000-000000000003",
      "name": "Sample product",
      "type": "product",
      "categoryId": null,
      "sku": "SKU-001",
      "description": null,
      "showInOnlineStore": false,
      "hsn": "1234",
      "unit": "PCS",
      "salePricePaise": 10000,
      "purchasePricePaise": 6000,
      "gstRateBp": 1800,
      "cessRateBp": 0,
      "priceIsInclusive": 0,
      "lowStockAtMilli": null,
      "alternativeUnit": null,
      "salesDiscount": null,
      "tracking": { "mode": "none" },
      "customFields": [],
      "image": null,
      "version": 1,
      "createdAt": "2026-11-30T00:00:00.000Z",
      "updatedAt": "2026-11-30T00:00:00.000Z",
      "deletedAt": null,
      "stockQtyMilli": 2000,
      "lowStock": false
    }
  ],
  "page": 1,
  "perPage": 25,
  "totalCount": 1,
  "summary": { "lowStockCount": 0, "categoryCounts": [] }
}
```

Exact scanner lookup with no match returns HTTP 200:

```http
GET /inventory/items/search?sku=UNKNOWN&perPage=2
Authorization: Bearer <business-access-token>
```

```json
{ "items": [], "page": 1, "perPage": 2, "totalCount": 0 }
```

Use `api.inventory.searchItems(query)` in the shared client. Web and Windows
Inventory use server paging for the table and item sidebar. The web Sales
Invoice picker retains selected lines across pages and uses the selected
item's tracking mode to choose the right availability API.

| Status                     | Cause and client action                                                                                                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 400 `validation_failed`    | Unknown, repeated or invalid query field. Read `error.issues` and correct the request. Each issue includes `path`, `code` and `message`. |
| 401 `unauthorized`         | Missing, invalid or expired token. Refresh or sign in.                                                                                   |
| 403 `forbidden`            | No selected business or current membership. Select an accessible business.                                                               |
| 404 `not_found`            | Selected business unavailable. Reload business selection.                                                                                |
| 409 `conflict`             | Stock exceeds the supported integer quantity range. Inspect stock movements.                                                             |
| 500 `internal_error`       | Unexpected server error. Retry or report a persistent failure.                                                                           |
| 503 `database_unavailable` | Temporary database failure. Retry the read.                                                                                              |

Application errors return `error.code` and a readable `error.message`.
Validation errors use `error.issues`. The endpoint only reads data.

### Restore an archived item

1. Call `GET /inventory/items/search?status=archived` with a business Bearer
   token. Get its `id` and archived `version`. Use `status=all` to include both
   states. `deletedAt` is the archive timestamp, or null for active items.
   The default catalogue and business summary counts still cover active items.
2. As the current owner, call `POST /items/{id}/restore` with
   `{"baseVersion":2,"mutationId":"019ab1f2-63c2-7b29-a6bb-ae8fd5f78dc2"}`.
   Replace 2 with the archived version and use a fresh client-generated retry UUID.
   The shared client exposes `api.items.restore(id, input)`.
3. HTTP 200 returns `{item}` with its original ID, a new version, and
   `deletedAt: null`. Refresh the active list and use the returned version for
   the next edit. Stock and existing invoices stay intact.

If restoration fails because the category is archived, restore the category
first using its current version. If a different active item uses that SKU,
resolve the SKU conflict first. After a version conflict, reload and confirm
the current state. If the outcome is uncertain, repeat the original body
with the same UUID. If you omitted the UUID, omit it again.

### Web and desktop Inventory integration

The shared Inventory view uses the live catalog, signed stock, API low-stock flags,
item create/edit/delete, per-item balances and paged movements, and godown
create/edit/archive/restore. Item stock actions use the opening, adjustment and
transfer endpoints. Opening stock is a separate action after item creation.
The per-item screen submits one item per transfer. `?item=<id>` keeps the
selected item on refresh. Reads and writes use the selected business session and the UI shows
writes only to the owner. On desktop, open **Items → Inventory** or **Items →
Godown (Warehouse)**. Electron's main process checks the current actor, business
and owner role for each inventory write. It forwards an allowlisted operation
through the shared client and retains session credentials in the main process.

The Godown Management view loads stock by location, including batch balances,
and submits transfers for multiple untracked items or one batch at a time.
Item Settings uses the live business preferences and custom field definitions.
Web Items opens a SKU-based label printing screen. Desktop offers barcode
preview within Items.

On POS Web, the Low Stock card and Reports menu open the same Low Stock Summary.
It calls `GET /inventory/items/search?lowStock=true` with the selected category
and page. The report uses `totalCount` for the matching item count and shows
the current stock and saved warning threshold in each item's unit. The card's
count covers all active items in the business regardless of list filters. Stock
Value and the 30-day Items Expiring count still need business-wide APIs.
The Web Items header refreshes silently when a cached list is already visible.

#### Web item management

- **Batches** · Open a batched item and use **Batches** in Item Details or
  open its **Godown** tab. The list shows batch prices and stock per godown.
  Owners can add, edit, transfer, and archive. Archive with stock requires
  explicit write-off confirmation. Existing opening allocations are retained on edit.
- **Serial numbers** · Open a serialized item, select pending serials, and
  choose **Post Opening Stock**. The API posts one unit per serial at its saved
  opening godown. The list reloads to show availability and current godown.
  Owners can add serials and edit setup while the API permits it.
- **Prices** · Open **Pricing Details → Wholesale & Party Pricing**. Owners
  can save a rate and minimum quantity or manage rates per party. Each save
  uses the latest confirmed price-book version. Batched items use batch rates.
- **Categories** · Open the category filter to choose an active category. Owners
  can add, rename and archive categories.
- **Search** · Type part of a name, SKU, HSN, category, batch, serial or custom
  field value. The scanner icon focuses the search field. A keyboard scanner
  filters the same list using an exact SKU match.
This integration uses the online API. Offline inventory and packaged Windows
verification are tracked in the shared backlog.

The existing Items Inventory list, detail tabs and editor define the UI contract.
Keep the existing fields and controls visible when API support is missing, and
disable unsupported writes with an explanation. Track contract gaps in the shared
backlog so the API can catch up with the UI.

Stock and godown retries retain the original mutation ID and payload. Item
creation retains its client ID and checks that exact ID through the paged search
endpoint before retrying the setup. Item edits and deletes use `baseVersion`.
The server requires current owner access for item writes and handles identical
retries as described below. See the shared backlog for unavailable actions.

## Safe item master writes

`GET /items` returns active item masters for the selected business; members may
read. `POST /items`, `PATCH /items/{id}` and `DELETE /items/{id}` require the
**current owner**. Membership is rechecked under the business lock, including
on retries. All writes commit the item, replay receipt and one sync event together.
No new table/migration is needed for these safeguards.

| Operation            | Input and behavior                                                                                                                                                                                                                                                                           |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST `/items`        | Client item `id`, `name` and optional catalogue/setup fields. Optional `mutationId` is a client UUID for this intent. Returns HTTP 201 `{item}`. Same exact retry returns the original snapshot, not a new item/version.                                                                     |
| PATCH `/items/{id}`  | Flat editable fields plus required `baseVersion` from the item the user saw; optional `mutationId`. Returns HTTP 200 `{item}`. First success increments version once. Omitted fields are preserved; nullable fields can clear with null and arrays replace in full.                          |
| DELETE `/items/{id}` | **JSON body required:** `{baseVersion, mutationId?}`. Version must match and every godown balance must independently be zero. Sets deletion/update timestamps, increments version and emits one tombstone; returns HTTP 204 with no body. Exact replay remains 204 after the item is hidden. |

Use `Authorization: Bearer <business-access-token>`. Tenant, actor and server
fields come from the token/database; do not send database credentials, tenant
headers or `businessId`. The path `id` is the item UUID from the catalogue.
Reads expose numeric `priceIsInclusive` 0/1; writes retain boolean input. Money is
integer paise, stock thresholds/conversions are primary-unit thousandths and
rates are basis points. All fields, nested batch/serial/custom/discount objects,
null/default behavior and response timestamps are explained in Swagger.

New callers should supply a stable `mutationId`. For compatible create/update
callers, omission derives a deterministic UUIDv8 retry identity bound to the
business, current actor, operation, item and normalized request; versioned DELETE
also supports this fallback. Reordered JSON object keys do not change it. Keep the
same original payload/version/key on an uncertain retry. If the key was omitted,
omit it again; adding a key midway is a different intent. Changed explicit-key
payloads/actors/operations conflict. The internal retry key is never item data.
A replay can return an older accepted snapshot after a later edit; reload for
current state rather than using an old replay as the next version baseline.

### Convert existing stock to a batch

In POS Desktop Inventory, open the item's actions and choose **Convert Stock to Batch**.
The current owner can also call `POST /inventory/batches` with
`action: "convert"`. Send the active item's ID and version, a client mutation
UUID, a conversion date, an optional note and the first batch's metadata.
The API calculates quantities from current stock. At each occupied godown it
removes the unbatched quantity and adds the same quantity to the conversion
batch. It commits both movements, the new item version and the retry receipt
together. The result includes the batch, its godown balances and both movements
for each location. See Swagger for the full request and response.

Use a date on or after all existing stock movements. If any godown has
negative stock, reconcile it before retrying. Clear configured wholesale and
party prices before conversion because batch items use batch pricing.
Use the returned batch ID and
godown allocations in new invoices. Older invoice lines retain their original
details. Later edits, returns and cancellations use this batch at the original
godown for originally unbatched stock changes. Apply those changes on or after
the conversion date. If a reversal needs to remove stock and the batch is short
in that godown, transfer the required batch stock back first. The conversion
batch remains available for these historical adjustments.

### Item tax prices and MRP

Save `salePriceIncludesTax` and `purchasePriceIncludesTax` separately on
`POST /items` or versioned `PATCH /items/{id}`. Both are booleans. Older
items inherit their previous shared tax value for both prices. The legacy
numeric field `priceIsInclusive` still reflects the sale basis on reads.
When an older caller writes only the legacy boolean, it updates both bases
if they previously matched. It preserves a purchase basis already set
independently. Supply both new fields to choose both values explicitly.

Use `mrpPaise` for an optional non-negative whole number of paise per primary
unit on products. The editor displays it when Item Settings enables MRP. Turning
the setting off hides the field and preserves existing values. Leave the field out on an edit to preserve it or send null to clear it.
MRP is item metadata. It does not cap prices or contribute to invoice totals.

Call `POST /transactions/preview` with kind `sale` or `purchase`, and omit
the line's tax basis to use the corresponding catalogue default. Existing
batch or price-book overrides still apply. Post the resolved line values from
the preview to `POST /transactions`. Previously issued invoices preserve their
saved values. The migration leaves legacy item and invoice rows intact.

On December 3, the myBillBook test item saved sales Without Tax and purchase
With Tax and reopened with both choices. The test business did not expose
Item Settings, so live MRP save limits remain unverified. The field visibility
and products-only behavior follow the
[myBillBook MRP setup guide](https://knowledge.mybillbook.in/en/help/articles/5967655-how-to-add-mrp-of-an-item-in-mybillbook)
and [MRP discount guide](https://knowledge.mybillbook.in/en/help/articles/8528238-how-to-show-discount-on-mrp-in-mybillbook-invoices).


### Type and primary unit changes

Use `GET /items/{id}/activity` to read stock and invoice history flags for the editor.
Use `PATCH /items/{id}` with the current item version. An unused, untracked
product can switch to a service, and an unused service can switch to a product.
For a service, clear any alternate unit and low-stock threshold in that same
request. Services cannot use batch or serial tracking. An item with existing
batch or serial tracking cannot switch type, even if stock is zero.

After any stock movement or posted invoice line, a changed type or primary
unit returns HTTP 409 `conflict`. This includes service invoices and invoices
that were later cancelled. If a stock or invoice conflict occurs, keep the
existing type and unit and create a separate item for the new setup. Other
item fields can still be edited. Existing invoices retain their line snapshots.

**Delete integration change:** raw bodyless DELETE now returns 400. The typed
client is `client.items.remove(id, {baseVersion, mutationId?})`; shared web/desktop
inventory passes the displayed catalogue version. Do not fetch the latest version
just to bypass a stale delete confirmation, and do not swallow an unrelated 404
as if deletion succeeded. Keep the original request on response loss. Coordinate
backend/client rollout for external consumers of the former bodyless endpoint.

Example create request (the UUIDs are synthetic):

```json
{
  "id": "01900000-0000-7000-8000-000000000001",
  "mutationId": "01900000-0000-7000-8000-000000000002",
  "name": "Sample product",
  "sku": "SKU-001",
  "hsn": "1234",
  "salePricePaise": 10000,
  "purchasePricePaise": 6000,
  "gstRateBp": 1800
}
```

Complete HTTP 201 response (tenant/timestamps are supplied by the server):

```json
{
  "item": {
    "id": "01900000-0000-7000-8000-000000000001",
    "businessId": "01900000-0000-7000-8000-000000000003",
    "name": "Sample product",
    "type": "product",
    "categoryId": null,
    "sku": "SKU-001",
    "description": null,
    "showInOnlineStore": false,
    "hsn": "1234",
    "unit": "PCS",
    "salePricePaise": 10000,
    "purchasePricePaise": 6000,
    "gstRateBp": 1800,
    "cessRateBp": 0,
    "priceIsInclusive": 0,
    "lowStockAtMilli": null,
    "alternativeUnit": null,
    "salesDiscount": null,
    "tracking": { "mode": "none" },
    "customFields": [],
    "image": null,
    "version": 1,
    "createdAt": "2026-11-30T00:00:00.000Z",
    "updatedAt": "2026-11-30T00:00:00.000Z",
    "deletedAt": null
  }
}
```

Next call PATCH `/items/01900000-0000-7000-8000-000000000001` with
`{"baseVersion":1,"mutationId":"01900000-0000-7000-8000-000000000005","name":"Renamed product"}`.
Use the returned `item.version` (2) for a later DELETE body
`{"baseVersion":2,"mutationId":"01900000-0000-7000-8000-000000000006"}`.
DELETE succeeds only if stock is reconciled; it returns no JSON. Full rename,
clear-field, service, legacy-input and batch-setup scenarios are in Swagger.
Creating master/batch/serial setup alone does not post stock. Post stock through
the existing inventory endpoints with separate retry identities; multi-step
setup remains a recoverable workflow, not a single transaction across HTTP calls.

| Status / error code        | Trigger and client action                                                                                                                                                                |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400 `validation_failed`    | Invalid body/version/UUID; `error.issues` has field `path`, `code`, `message` and type-specific details. Correct those fields. DELETE without a body/version is invalid.                 |
| 400 `bad_request`          | Invalid active category, service stock/tracking or alternate-unit combination. Read `error.message` and correct the selection.                                                           |
| 401 `unauthorized`         | Missing/invalid session. Authenticate/refresh through the shared client.                                                                                                                 |
| 403 `forbidden`            | Actor is not the current owner, including revocation/demotion before replay. Reads still use current membership.                                                                         |
| 404 `not_found`            | Item/business/location unavailable in this tenant or unrelated archived item. Reload; never assume an unrecognized delete succeeded.                                                     |
| 409 `conflict`             | Stale version, duplicate SKU/ID, key collision, nonzero location stock or forbidden tracking/type/unit change. Reload/reconcile, then use a new identity for a genuinely changed intent. |
| 503 `database_unavailable` | Connection lost; outcome can be uncertain. Retain original intent/version/key and retry; never invent a replacement invoice/payment/item to recover.                                     |
| 500 `internal_error`       | Unexpected database/sync failure, sanitized response. Keep original intent for retry and report persistent failure.                                                                      |

Errors use `{error:{code,message? ,issues?}}`. No internal SQL/credentials are
returned. `message` describes application errors; validation uses `issues`.

## Item catalogue fields

The shared item editor can save and clear the image placeholder in **Stock
Details**. The marker uses the existing item API and stores no image file.
Item details show the saved type, description, online-store preference,
custom values, alternate unit and default sales discount. The HSN finder
searches codes already saved on items in the current business through the
paged catalogue. GST provider lookups are a separate workflow.


The existing item create, update, and list APIs and `GET /inventory/items`
support the following fields. Use the shared item contracts and
`client.items.create` or `client.items.update`.

| Field               | Behavior                                                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `type`              | `product` or `service`. Existing items and requests that omit it default to `product`. Select the type when creating an item. |
| `categoryId`        | Active category in the current business, or `null` to unassign.                                                               |
| `sku`               | Optional user-facing item code. Trimmed and unique among active items in the business, ignoring case. Send `null` to clear.   |
| `description`       | Optional text up to 2,000 characters. Send `null` to clear.                                                                   |
| `showInOnlineStore` | Saved visibility preference, defaulting to false. Store publishing remains a separate integration.                            |

Services can appear on sales, purchases, and linked returns, and the normal
party ledger rules apply. They have no warehouse movements, including on
cancellation. Opening stock, adjustments, transfers, and low-stock thresholds
apply to products.

`GET /items/categories` lists active and archived categories for the selected
business. Owners can create categories with `POST /items/categories`, and
rename, archive, or restore them with `PATCH /items/categories/{id}`. Writes
take a `mutationId`, and updates require `baseVersion`. Remove assignments
from active items before archiving a category.

### Alternative units and sales discounts

Item create and update accept these fields. Item list and inventory reads
return both fields. On PATCH, omit a field to preserve it or pass `null` to
clear it. Existing items default to `null`.

| Field             | Example                                                                         | Rules                                                                                         |
| ----------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `alternativeUnit` | `{"unit":"BOX","primaryQtyMilli":12000}`                                        | One BOX contains 12 primary units. Products only. The unit must differ from the primary unit. |
| `salesDiscount`   | `{"kind":"percent","basisPoints":1500}` or `{"kind":"fixed","amountPaise":500}` | Stores a 15% or ₹5 default. A percentage must be between 0 and 100%.                          |

These catalogue values are available to billing clients when composing
drafts. The transaction API already supports alternate selling units and exact stock
conversion; preview resolves default discounts. Posted input must preserve the
resolved values. See [Transactions](transactions.md#alternate-unit-sales-and-purchases).

### Batch, serial, custom field, and image setup

Item create and update accept the following fields. Item list and inventory
reads return them. PATCH uses the current item `baseVersion`.

| Field          | Payload                                                                                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tracking`     | `{"mode":"none"}`, `{"mode":"batch","batches":[...]}`, or `{"mode":"serial","serials":[...]}`.                                                                    |
| Batch          | `id` (client UUID), `number`, optional `manufacturedOn` and `expiresOn` (calendar dates), and `openingAllocations` containing `godownId` and positive `qtyMilli`. |
| Serial/IMEI    | `id` (client UUID), `number` (up to 25 characters), and `openingGodownId`. Use `main` for Main Godown.                                                            |
| `customFields` | Array of `{id, name, value}` records with client UUIDs and text values. Keep the UUID when renaming a field.                                                      |
| `image`        | `{"kind":"placeholder"}` to display the client placeholder or `null` to clear it.                                                                                 |

Omit a field on PATCH to preserve it. Sending tracking or custom fields
replaces that field in full. Batch and serial numbers are case-insensitively
unique within an item. The API validates opening godowns against the current
business. Tracking applies to products. A saved tracked item keeps its mode,
and an untracked product can enable tracking before its first stock movement.

Item-level opening allocations are draft setup data. Use the batch API below
to post them. General stock endpoints reject tracked items. Sales vouchers use explicit batch allocations or serial selections.
Custom fields are scoped to the item. The image marker requires no upload or
external storage.

### Live batch inventory

`GET /inventory/batches?itemId=<uuid>` returns batch metadata, the item version,
and live balances per godown. Use `search` for a case-insensitive batch number
match and `status` with `active` (default), `expired`, `unexpired`, `archived`
or `all`. Expiry starts the day after the expiry date in India time.

`POST /inventory/batches` accepts owner-only commands with `itemId`,
`mutationId` and one of these actions:

| Action     | Request fields                                                                                                                                                                                                                      |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `save`     | `baseVersion` and the full `batch` setup including its UUID, number, optional dates, sales/purchase prices in paise, independent tax-inclusive flags, opening allocations and their `openingDate`. Reuse the batch UUID to edit it. |
| `transfer` | `batchId`, `date`, `fromGodownId`, `toGodownId`, `qtyMilli`, and optional `note`.                                                                                                                                                   |
| `archive`  | `batchId`, `baseVersion`, `date`, optional `note`, and `writeOffStock: true` if stock remains.                                                                                                                                      |

A save posts opening allocations once. After posting, preserve the opening date
and allocations in edits. The server sets the creation timestamp. Older
drafts can have a null timestamp until saved. Null prices represent an unset
batch price. Transfer and archive dates cannot precede the batch's latest
movement. An archive with stock appends a write-off for each affected godown.
Archived metadata and original movements remain available. Batch stock
movements include `batchId` in history and sync. Retrying the exact command
with the same mutation ID replays the original result.

### Business-wide Item Settings

`GET /businesses/current/item-settings` returns the current business's
preferences and field definitions. Any active member can read them. A business
without a saved row gets version `0` and defaults without a write.

`PATCH /businesses/current/item-settings` requires an owner and accepts
`{mutationId, baseVersion, changes}`. Omitted settings stay unchanged. Retry
the same request with the same mutation ID to receive the original response.
The save and its `item-settings` sync event commit together.

| Setting                 | API fields                                                                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stock Value Calculation | `stockValuationMethod`: `purchase-with-tax`, `purchase-without-tax`, `sales-with-tax`, or `sales-without-tax`.                                                            |
| Batching and expiry     | `batchingEnabled`, `expiryAlertEnabled`, and `expiryAlertDays`. The UI presets are 30, 60, and 90. The POS API accepts 1–365 days.                                        |
| Serial Number/IMEI      | `serialTrackingEnabled` and `serialFieldLabel`.                                                                                                                           |
| Pricing                 | `mrpEnabled`, `showDiscountOnMrp`, `wholesalePriceEnabled`, and `partyWisePriceEnabled`.                                                                                  |
| Custom Field tab        | `customFields` contains `{id, name, archived}` definitions. Send only definitions to add or edit. Keep the UUID when renaming and set `archived: true` to retire a field. |

Custom field names are unique among active definitions and cannot duplicate
the reserved labels for Batch No., Exp. Date, and Mfg Date. The shared
contract exports the valuation choices, expiry presets, and built-in fields.
Invoice column visibility belongs to Invoice Settings.

These APIs persist preferences and definitions. Valuation reports, expiry
notification delivery, enforcement of feature toggles, pricing calculations,
and linking the definitions to item values are separate integration work.
Existing item values remain readable through the Items API.

### Web request policy (2026-11-27)

The live Inventory adapter uses 30-second query freshness and disables focus
refetch for catalogue, categories, godowns, item balances/history, warehouse
stock and custom-field definitions. Freshness is not a polling timer. Stale
mounts/reconnects, explicit retry and mutation invalidation still fetch; returning
to a tab alone does not discover another client's changes. Reload for fresh data.

Web groups same-turn read operations for the same actor/business under one live
`/account/me` check and the existing session lock, then runs the data reads in
parallel. No identity is cached across batches. The lock waits for every read,
including failures; writes retain separate live checks and owner validation.
Initial catalogue loading needs one scope check plus items, categories and
godowns (four requests); a full page startup also restores auth separately.

Category create/rename/archive uses the complete returned category to update the
scoped category cache. Item rows resolve category names through stable category
IDs, so these writes do not refetch items, categories or godowns. A category save
needs only its live scope check and mutation request. Godown metadata writes also
update returned records directly. Item writes refresh catalogue/invoice item
pickers; stock writes additionally refresh stock/history/warehouse dependencies.
These writes do not refetch unrelated categories or godowns. Warehouse view skips
unused categories and avoids scope/stock reads when the eligible item list is empty.

Invoice item/location pickers and barcode printing reuse the canonical inventory
keys; Print Settings and item custom fields share the Item Settings snapshot.
See [the web API audit](web-api-performance.md) for request counts, freshness,
accessibility verification and the endpoint-specific backend handoff.

Verification: a browser test with synthetic intercepted responses checked initial
request counts, a tab return after 31 seconds and category creation from the item
editor (two save requests, updated selected category, no follow-up reads). This
does not verify a live backend or shared Neon.

### Serial opening stock and availability

`GET /inventory/serials?itemId=<uuid>` lists a serialised item's saved
serials with `unposted`, `available`, or `out` status and the current
godown when available. Status is derived from the stock movements.

`POST /inventory/serials` accepts
`{itemId, mutationId, date, serialIds}` from an owner. Each selected saved
serial posts one primary unit to its configured opening godown. Repeat the
same request and mutation ID to replay the result. A new opening request
for a serial with movement history is rejected. Posted serial identities
and opening locations are retained when updating the item setup. New
serials can be added to setup and then posted separately.

Stock movement history includes `serialId`. Each serial has at most one
available unit, in one godown. Serial transfers and general stock
adjustments remain tracked in the shared backlog.

## Wholesale and party-specific price records

Migration `0022_item_pricing` adds a versioned price book per item, protected by
FORCE RLS and a composite tenant/item foreign key. Existing items logically have
version 0, no wholesale rate and no party prices; GET does not write defaults.
Use the normal migration runner before deploying this API. The migration creates
its required item composite unique key before the pricing foreign key. Existing
item prices and posted invoices are preserved.

| Method and path                                | Typed client method                          | Behavior                                                                   |
| ---------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------- |
| GET `/items/{id}/pricing`                      | `items.pricing(id)`                          | Read the price book.                                                       |
| PATCH `/items/{id}/pricing`                    | `items.patchPricing(id, input)`              | Set wholesale fields or clear with `wholesale: null`.                      |
| PUT `/items/{id}/pricing/parties/{partyId}`    | `items.putPartyPrice(id, partyId, input)`    | Create or replace that party's rate.                                       |
| DELETE `/items/{id}/pricing/parties/{partyId}` | `items.deletePartyPrice(id, partyId, input)` | Remove that party's rate; retains the versioned resource and sync history. |

Current business members can read; current owners can write. Detailed item/user
permissions remain deferred. Every write includes `mutationId` and the price
book's `baseVersion`, starting at 0. The returned `pricing.version` applies to
all entries in that item's book. Reusing a mutation with the same actor/request
replays the result; changed requests or stale versions return 409. Metadata,
replay and one complete `item-pricing` sync event commit atomically. The event
uses the item ID as `entityId` and does not alter the item's separate version.

```ts
const saved = await client.items.patchPricing(itemId, {
  mutationId,
  baseVersion: 0,
  wholesale: {
    pricePaise: 1600,
    priceIncludesTax: true,
    minQtyMilli: 3000,
  },
});
await client.items.putPartyPrice(itemId, partyId, {
  mutationId: nextMutationId,
  baseVersion: saved.pricing.version,
  pricePaise: 1400,
  priceIncludesTax: false,
});
```

Prices are nonnegative safe integer paise **per primary unit**, including zero.
The positive wholesale minimum is primary-unit thousandths. Each price has its
own tax-inclusivity flag. A book supports up to 500 distinct party entries;
parties must be active and belong to the same tenant when adding/replacing a
price. Removal also works after the party is archived. Configure prices while
feature toggles are off if desired; saving does not enable automatic selection.

Invoice preview applies the enabled Item Settings toggles. For non-batched sales,
POS precedence is explicit line override, matching party price, qualifying
wholesale price, then the regular catalogue price. A wholesale threshold is met
at equality and compares the **individual line's converted primary quantity**.
With 1 PCS = 2 UNT and a minimum of 3 PCS, 3 UNT does not qualify and 6 UNT does;
a ₹16/PCS wholesale rate becomes ₹8/UNT. Repeated invoice lines are evaluated
individually for wholesale eligibility. Sale presets apply after price selection;
before-tax invoice discounts suppress preset item discounts. Purchases keep
purchase/batch purchase rates. `preview.priceSources` identifies each line's
source (`regular`, `batch`, `wholesale`, `party`, `override`) and price-book
version. This is preview provenance; actual posted line rates and taxes remain
the authoritative immutable financial snapshot.

Party-over-wholesale precedence was verified in subham for primary units without
GST (see the example below). In the earlier business, myBillBook blocked
party-price enabling because batching was on, and refused disabling batching
while batched items existed. POS supports price books on plain/serial items alongside other
batched inventory, rather than copying that business-wide restriction. Batched
items continue using batch prices: advanced automatic pricing on them is
unsupported. Creating/changing those advanced rates on batched items returns
409; dormant prices from a prior tracking mode can still be removed. Existing
records are preserved when tracking/settings change. Batch/advanced-price
precedence and wider reference parity remain in `docs/project-backlog.md`.

Preview returns concrete rates for posting through the existing transaction API.
Keep raw draft choices separate from `preview.input`: the returned input contains
concrete rates and discounts for posting. When party, quantity, unit or settings
change, omit previously calculated rate/discount/tax-inclusivity fields to ask
preview to select defaults again. Retaining them means an explicit override.

Post, return and cancellation retain the original financial amounts after price
book edits. Updating a book neither reprices old invoices nor reserves a price
for a future preview. Frontend/offline adapters must consume the new sync entity
and call the shared resolver; they are not implemented by these endpoints.

Reference check on 27 Nov 2026 in the authorized subham test business verified
party pricing above wholesale: regular ₹100, wholesale ₹80 at 3 PCS, party ₹90
and a 10% preset discount produced ₹243 for 3 PCS and ₹324 for 4 PCS. The
party price survived reopening the editor. Test invoice drafts were discarded.
This covers primary units with no GST; tax modes and manual-rate repricing
remain separate reference checks. See the single backlog for retained fixtures.

Migration 0022 was applied and safely rerun on an isolated Neon clone and shared
Neon on 27 Nov 2026. All 134 database integration tests passed on the clone
with zero skips. Shared checks passed with restricted `pos_app`, verified TLS,
25 FORCE-RLS tables and tenantless zero-row reads. Pricing GET and invoice
preview returned HTTP 200; unauthenticated pricing GET returned 401.

## Retained myBillBook reference findings

Consolidated from November 8–10 web checks and supplied batch screenshots.
These are selected-business observations, not universal vendor rules or POS
policy. Later invoices changed fixture balances; historical quantities below
are evidence of those operations, not a claim about current live stock.

- Untracked opening 10, adjustment +3 then −2 gave 11 in the QA warehouse.
  A transfer of 12 was accepted, leaving source −1/Main 12; compensating transfer
  restored stock. POS deliberately rejects overdraw in supported financial paths.
  Negative-stock reference behavior needs explicit per-workflow decisions.
- Bulk transfer of selected products moved their full stock (11 and 8), with no
  quantity fields; same source/destination was rejected. Editing a transfer from
  11 to 10 left Main 10/source 1, and restoring 11 reconciled it. Transfer
  cancellation/replay/races were not fully established.
- Unit locking was observed after use. With 1 PCS = 2 UNT, a 0.5 UNT transfer
  moved 0.25 PCS. POS primary quantities support three decimal places; finer
  reference input must not be silently rounded.
- Batch creation required number and exposed sales/purchase prices with tax,
  opening quantity/as-of date, optional manufacture/expiry dates. Duplicate
  batch number was rejected in the tested UI. Initial batch had 4 PCS;
  a second expired batch had 2 PCS, sales 20, purchase 10. Transferring 1 PCS
  of the first batch left Main 1/QA 3 without moving the second batch.
- December 3: Item Details → Add New Batch showed both prices with inline
  `With Tax` labels. Clicking either label opened no selector. The form used
  `As of Date`, showed a custom-value input, and showed no godown picker for
  the checked item. The dialog was closed without saving. The opening godown
  rule and custom-value persistence were not verified in this check.
- Supplied screenshots showed Edit Batch, Transfer Batch and Delete Batch.
  Delete warned that batch and stock were permanently removed. POS deliberately
  uses archive and append-only write-offs instead; those APIs are implemented.
- An expired batch was actually sold on invoice 25; warning did not universally
  block posting. Linked return 1 restored 0.25 PCS/₹5 against the ₹20 sale.
  Expiry warnings must not be described as an always-enforced vendor prohibition.
- Purchase 9 received Product B 2 PCS at ₹10 into previously empty QA, keeping
  Main 8. Purchase Return 1 removed 1 PCS from QA. A 3-quantity draft was blocked;
  that UI check alone does not establish every server return-cap rule.
- Sale 26 split one unit from Main and one from QA. Full Sales Return 2 restored
  the original distribution. Invoice 29 separately verified split-batch depletion;
  invoice 30 verified 1 UNT reducing primary stock by 0.5 PCS.
- Serial stock was linked to Main and excluded from Godown Management. Invoice
  28 marked the selected serial Sold and depleted it. Duplicate serial attempts
  produced inconsistent UI evidence; uniqueness/reuse/server behavior needs more
  verification. Tracked mode and Product/Service controls were disabled for a
  used tracked fixture; transitions on unused items remain unverified.
- December 3 Web check. Enable Serialisation opened the IMEI/Serial No tab with
  opening stock, measuring unit, add/scan and spreadsheet paste. Entering one
  draft serial showed 1 PCS, with no separate posting action on the create form.
  Item Details showed Date Created, Invoice Number and Status, with All, Sold
  and Unsold filters. Saved rows included Sold and Reduced. A Sold row opened
  an editable serial-number dialog. Adjust Stock offered new serial entry on
  Add and existing serial selection on Reduce. All dialogs were closed without
  saving, so opening-stock persistence and the edit and adjustment write rules
  remain unverified.
- Item Settings exposed four valuation modes (purchase/sales, with/without tax),
  batching/expiry, serial label, MRP/discount and wholesale/party pricing. Expiry
  choices showed 30/60/90 with numeric entry; three batch custom fields were
  locked in the reference. POS 1–365 alert lead days and 100 definitions are
  explicit POS limits, not proved vendor limits. Valuation/notifications/MRP
  consumers remain open even though settings persistence exists.
- Reference godown address had street/state/pincode/city. POS currently stores
  free text. A two-godown selector or accepted draft is not successful posting
  evidence. Batch and serial modes are mutually exclusive per item in POS.

The December 2 web comparison was read-only. In myBillBook, Stock Summary
showed stock totals, date/category filters and Excel/PDF actions. Item Stock
Details showed invoice numbers and closing quantities. Party Wise Report showed
sales and purchases by party. Manage Offer opened a form with a name, percentage,
validity dates and item/category selection. The Bulk Actions menu showed purchase
bill upload, Product Library, import from other software, bulk edit, GST-rate
edit and saved drafts. The item form showed separate sales and purchase tax modes
and advertised up to five PNG/JPEG images at 5 MB each. No save, export, or email
action was executed in this comparison.

BARELLY fixtures included the QA warehouse, `REA-INV-QA-01`, `REA-INV-QA-02`,
`REA Inventory QA Batch` (`REA-QA-BATCH-01` and an expired batch), and serial
fixtures `REA-QA-SERIAL-01` and `REA-QA-SERIAL-02`. Posted test invoices/returns remain historical
bookkeeping; do not bulk-clean them during documentation maintenance. No payment
execution was performed by stock/posting tests.

Vendor guide references retained for later comparison (not re-browsed in this
cleanup): [Godowns](https://mybillbook.in/s/features/godown-management/),
[units](https://knowledge.mybillbook.in/articles/5396207-how-to-add-or-edit-units-of-an-item-in),
[batching](https://knowledge.mybillbook.in/en/help/articles/4727101-how-to-use-batching-in-mybillbook),
[serials](https://knowledge.mybillbook.in/articles/1667710-how-to-add-imei-and-serial-number-details-to-items),
[valuation](https://knowledge.mybillbook.in/en/articles/0497559-how-to-choose-stock-value-with-or-without-tax-in),
[negative stock](https://knowledge.mybillbook.in/en/help/articles/3017267-how-to-manage-stockout-items-in-pos-billing),
[default discount](https://knowledge.mybillbook.in/en/help/articles/1254355-how-to-set-default-item-level-discount-in-mybillbook),
[bulk items](https://knowledge.mybillbook.in/en/articles/0441947-how-to-add-items-in-bulk-using-mybillbook).

## Client-assigned godown and category IDs

Godown creation (`POST /inventory/godowns`) and item-category creation
(`POST /items/categories`) accept an optional client-supplied `id` UUID. Offline
clients persist it before creating dependent records. The successful response's
`godown.id` or `category.id` is the same UUID. Existing callers can omit `id`
and retain server-generated identity. The existing required `mutationId`, owner
permission, replay and name validation still apply. An unavailable supplied ID
returns 409 `conflict` without exposing another tenant's data. Invalid UUIDs
return 400 `validation_failed`. Name conflicts remain 409.

For example, create a category with the following body and retain the returned
category ID and version for item assignments and future edits.

```json
{
  "id": "01900000-0000-7000-8000-000000000011",
  "mutationId": "01900000-0000-7000-8000-000000000010",
  "name": "Accessories"
}
```

```json
{
  "category": {
    "id": "01900000-0000-7000-8000-000000000011",
    "name": "Accessories",
    "version": 1,
    "archived": false
  }
}
```

Godown creation uses the same optional UUID alongside `mutationId`, required
`name` and optional nullable `address`, and returns the existing godown shape.
The [workspace sync guide](sync.md#command-request) includes its complete request
and response. Upload commands use their `resourceId` as the create ID.
