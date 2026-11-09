# Inventory and godown API

These endpoints require a business access token. Current members can read.
Only the current owner can write. All IDs, inputs and responses are defined
in `@pos/contracts`. The corresponding calls are under `client.inventory`
in `@pos/api-client` and are listed in development Swagger.

| Method and path | Behavior |
| --- | --- |
| GET /inventory/godowns | List Main Godown and the business's active and archived godowns. |
| POST /inventory/godowns | Create a godown with a name and optional address. |
| PATCH /inventory/godowns/{id} | Rename, change address, archive or restore. Include the current `baseVersion`. |
| GET /inventory/balances | Read an item's balances with `itemId` and optional `godownId`. |
| GET /inventory/movements | Read movement history with `itemId`, optional `godownId`, `limit` and `offset`. |
| POST /inventory/opening-stock | Record a positive opening quantity at a location with no prior movements for that item. |
| POST /inventory/adjustments | Add or reduce stock using a signed quantity. |
| POST /inventory/transfers | Move one or more items between two active godowns using explicit quantities. |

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
The API rejects primary unit changes after stock activity and rejects item
deletion while any location has a nonzero balance.

Multi-location voucher allocations, transfer corrections, alternate-unit
input, batching, serials and advanced reporting are tracked in
[the shared backlog](settings-backlog.md).

### Inventory list API

GET /inventory/items returns all active items ordered by name and ID.
Each item includes its existing catalog prices and unit, signed
`stockQtyMilli` summed across all locations, and `lowStock`. The response
includes `lowStockCount`. Items without movements have zero stock.
An item is low on stock when it has a configured threshold and its stock
is at or below that threshold. The typed call is `client.inventory.listItems()`.

### Web Inventory integration

The web Items route uses the live catalog, signed stock, API low-stock flags,
item create/edit/delete, per-item balances and paged movements, and godown
create/edit/archive/restore. Item stock actions use the opening, adjustment and
transfer endpoints. Opening stock is a separate action after item creation.
The screen submits one item per transfer. `?item=<id>` keeps the selected item
on refresh. Reads and writes use the selected business session and the UI shows
writes only to the owner.

The existing Items Inventory list, detail tabs and editor define the UI contract.
Keep the existing fields and controls visible when API support is missing, and
disable unsupported writes with an explanation. Track contract gaps in the shared
backlog so the API can catch up with the UI.

Stock and godown retries retain the original mutation ID and payload. Item
creation retains its client ID and checks the catalog on retry. Item edits
use `baseVersion`. If the edit response is lost and retry reports a conflict,
reload the item to confirm the result. The item endpoints have no mutation
replay contract and the item write routes lack the owner check used by inventory
writes. See the shared backlog for unsupported preview controls.
