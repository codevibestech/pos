# Existing desktop workflows — offline migration

Agreed on 6 December 2026. Phase 1 source mapping completed on 7 December 2026.
Phases 2–7 storage, access, synchronization, connected module adapters and conflict recovery are implemented at code level.
Phase 4 was reviewed and Phase 5 completed at code level on 8 December 2026.
Phase 6 module adapters were implemented on 8 December 2026.
Phase 7 conflict recovery was implemented on 8 December 2026.
Phase 8 verification pass completed on 8 December 2026.
The user deferred the remaining other-PC acceptance checks; release approval remains open.

This checklist covers the workflows already connected to the desktop API and
the backend synchronization needed to support them offline. Work through the
phases in order. A module is complete when its local reads, writes, background
sync, conflict recovery and packaged Windows acceptance have passed.

The [project backlog](../../../docs/project-backlog.md#desktop-offline-migration)
holds cross-module dependencies and deferred work. This user-requested document
holds the desktop migration tasks. Keep the OFF IDs stable and record completion
dates, checks and evidence beside each completed task.

## Confirmed decisions

| Topic            | Agreed behavior                                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Initial coverage | Offline reads and writes for connected Parties, Items/Inventory, Godowns and Business Settings operations.                       |
| Seven-day window | Allow writes for seven days from server-issued authorization. At expiry, pause new writes and retain local reading and recovery. |
| Pending data     | Preserve unsynced records beyond seven days until accepted or explicitly resolved. Seven days describes authorization duration.  |
| Local access     | Resume the enrolled POS account under the same Windows user while offline authorization remains valid.                           |
| Credentials      | Keep credentials in existing OS-protected storage and database access behind Electron IPC.                                       |
| Conflicts        | Preserve the local operation for authorized review and pause uploads that depend on it.                                          |
| Background sync  | Run while the application is open; resume on the next launch.                                                                    |
| Backend work     | Include the sync and authorization API changes required by these existing desktop workflows.                                     |

Initial authentication, registration, business creation and first-time business
enrollment require an online connection. An already enrolled business can reopen
offline when its local setup is complete and access is permitted.

Sales, purchases, invoice numbering and printing, Staff, Online Orders and other
future desktop integrations follow this migration. Account Settings, Manage
Users, Tally Export, dashboard previews and placeholder report screens enter
their own integration work when connected. Existing controls and supported
actions define each included module's scope.

## Current foundation and target flow

Desktop now routes Party, Inventory/Godown and Business Settings profile
operations through grant-checked SQLite repositories in the trusted process.
The existing screen and bridge interfaces are preserved. Phase 2 supplies scoped
SQLite storage and durable intents; Phase 6 supplies projections and local saves.
Phase 3 adds signed enrollment and offline unlock, with local business use gated on complete bootstrap. The API has
cursor-based sync pull and module mutation replay. Phase 4 adds consistent
bootstrap and dataset refresh. Phase 5 adds upload/result APIs and the durable
worker. Phase 6 supplies local module adapters and Phase 7 supplies explicit
conflict review, replacement/discard decisions and retained recovery history.

The target flow is desktop screen → local repository → SQLite. A background
worker exchanges pending commands and server changes through the POS API to
Neon. Both online and offline saves use the local transaction path.

Keep portable contracts in `@pos/contracts`, calculations in `@pos/domain`, and
HTTP transport in `@pos/api-client`. Put reusable synchronization coordination
in a shared package usable by mobile. Keep Windows storage, database drivers,
OS-protected credentials and Electron IPC in the desktop platform layer. Reuse
the existing shared screens and backend module services.

Stock and Party balances derive from supported historical facts. Retain enough
history or a reviewed baseline to calculate them accurately. A recent page of
API results cannot establish the complete local balance.

## Phase 1 — Map the existing workflows

- [x] **OFF-001** Inventory every reachable desktop read and write, including item pricing, tracking, categories, Item Settings, Party bank metadata and opening entries. Completed 2026-12-07: route/control and bridge inventory below; bridge-only and unavailable actions are distinguished.
- [x] **OFF-002** Map each operation to its existing shared contract, API, required local records, permissions and command dependencies. Completed 2026-12-07: operation tables and local transaction/dependency rules below cover both workspace bridges and the connected business-profile adapter.
- [x] **OFF-003** Identify missing history, incomplete sync events, invalidation-only events and server validations needed by each included operation. Completed 2026-12-07: backend dependency table below records required work for phases 3–7; these dependencies are identified, not implemented.
- [x] **OFF-004** Record phase acceptance criteria and link the affected CLIENT-02, DAUTH-02, RECOVERY-01/02, PART-16, Items INV-09 and NEON-04 work in the project backlog. Completed 2026-12-07: phase gates and backlog cross-reference below. Verification evidence is recorded at the end of this phase.

Exit when every included UI action has a documented local read or write path
and the required backend dependencies have been identified.

### Reviewed scope and source evidence

Source review on 2026-12-07 at repository HEAD `ee4febb`, with pre-existing root
`package.json` and `pnpm-lock.yaml` changes left untouched. This is a source map;
it does not establish live API or packaged Windows behavior.

Entry points are [desktop routes](../src/renderer/src/App.tsx),
[workspace adapter](../src/renderer/src/platform/workspaceAdapter.ts),
[Inventory wrapper](../src/renderer/src/pages/Inventory.tsx),
[Business Settings wrapper](../src/renderer/src/pages/settings/CompanySettings.tsx),
[preload](../src/preload/index.ts) and [main-process handlers](../src/main/auth.ts).
Party operations come from [party-workspace.ts](../../../packages/api-client/src/party-workspace.ts)
and the shared [Party hooks](../../../packages/ui/src/workspace/parties/usePartiesAdapter.ts).
Inventory operations come from [inventory-workspace.ts](../../../packages/api-client/src/inventory-workspace.ts),
[Inventory integration](../../../packages/ui/src/workspace/inventory/useInventoryIntegration.ts)
and [workspace composition](../../../packages/ui/src/workspace/inventory/InventoryWorkspace.tsx).
HTTP methods/paths were checked against the shared client, `apiRoutes` and API
route registrations; validation and events against their module services.

| Reachable desktop surface           | Current behavior and migration boundary                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/app/parties`, `/new`, `/:partyId` | Live list/search/filter/sort/page, business-wide cards, profile, create/edit, archive/restore, categories, custom definitions/values, shipping/default address and separate owner bank save. Transactions, Ledger and Item Wise Report have no desktop financial adapter; their visible unavailable states remain.                                                                                                                                                                  |
| `/app/items` and selected `?item=`  | Live paged search/detail, archive filter/restore, create/edit/delete, categories, Item Settings, stock history/balances, adjustment, conversion of eligible untracked stock to batch and transfer from item godown detail. Creation supports plain opening allocations, batch setup/opening and serial definitions. Basic sales/purchase prices, tax basis, MRP and default discount are item-master fields.                                                                        |
| Advanced inventory controls         | Desktop omits `enableItemManagement` (default false). Wholesale/party-price panels, dedicated batch maintenance and serial opening/status panels are not enabled, although their bridge methods exist. Live rows use `batch: null`/`serials: undefined`, so preview tracking editors are not live desktop persistence. Batch reads/transfers still run through Godown Management; batch save runs inside item creation. Do not enable extra panels as an incidental offline change. |
| `/app/items/godowns`                | Live full catalogue and location list, create/edit/archive/restore locations, stock by location, untracked multi-item transfer (up to 100 lines) or one batch transfer. Serialized items are excluded by the current screen. Main Godown cannot be edited/archived.                                                                                                                                                                                                                 |
| `/app/settings/company`             | Live selected-business profile/catalogues, owner profile save, custom detail add/remove and visible business-name update. Logo/signature are local previews; e-Invoicing, TDS/TCS editing, deletion and Tally export are unavailable. Business creation remains online.                                                                                                                                                                                                             |
| Auth and workspace shell            | Online login/signup/OTP/config/restore, business creation/switch and logout use main-process session control. Sidebar collapse is a local display preference, not business sync data. Offline resume/switch to an already enrolled business needs a separate local authorization path.                                                                                                                                                                                              |
| Other routes/actions                | Account Settings, Manage Users, Tally Export, dashboard/audit previews, Party exports/reports/SharedLedger/greetings and invoice-create actions are restricted or unconnected. Inventory bulk/import/offers, report placeholders, stock-value preview and barcode preview do not establish live write/report/printing contracts. Preserve their current availability; new integrations follow this migration.                                                                       |

### Operation map and required local records

Tables name existing bridge operations, shared schemas and current HTTP routes.
`M` means a current selected-business member can read; `O` means current owner
only. All writes below require O. Offline equivalents must check the enrolled
account/business/device grant, expiry and operation permission in the trusted
process; cached role labels alone are insufficient. Uploads recheck live server
authorization. Granular permissions remain deferred.

Local record groups below are logical requirements, not a SQLite schema:

- **Party:** full versioned profiles including archived records, category/custom
  definitions, stable field/address IDs, shipping defaults and original opening
  facts. Owner bank metadata is a separately protected record with its resource
  version; do not put it in general profile/export/cache data.
- **Financial facts:** original party openings plus dated signed ledger facts,
  posted documents/revisions/cancellations, initial payments, returns and dated
  allocations needed for current/as-of net and overdue cards. Retain legacy
  history/eligibility provenance. Separate local pending effects from confirmed
  facts. No desktop financial posting UI is added by this requirement.
- **Item:** versioned item masters including archived records, category records,
  Item Settings/defaults, tracking definitions, stable batch/serial IDs and
  historical activity needed to lock units/types. Pricing is a separate versioned
  resource when applicable; it does not share the item-master version.
- **Stock:** all required dated movements with IDs, item/location/batch/serial,
  reason/reference and creation order, plus location records and the virtual
  `main` location (`null` in PostgreSQL). Never sync a stock balance as a mutable
  fact. Balances/search/low-stock counts are local projections.
- **Business:** selected profile, classification catalogues, account-accessible
  business summaries and enrolled access state. Preserve null/omitted field
  behavior and update displayed business identity after a local save.
- **Queue:** scope, operation/schema version, stable command/mutation/record IDs,
  exact validated payload, base version/provenance, dependencies, status/result,
  retry state and conflict record; confirmed records, pending overlays, grants,
  bootstrap completion and cursors persist separately.

Every mapped read becomes a repository query over these records, with the same
filters, pagination, sorting and response shape. Every mapped write commits its
local effect and queue command(s) in one SQLite transaction before reporting a
local save. Server confirmation is a distinct state. Shared request/response
schemas remain canonical; local storage metadata belongs to the platform layer.

#### Parties — all 19 bridge operations

Contracts are [parties.ts](../../../packages/contracts/src/parties.ts), plus
`partyBalanceQuerySchema`/`partyBalanceResponseSchema` in
[transactions.ts](../../../packages/contracts/src/transactions.ts).
Transport is `createApiClient().parties`, exposed through `PartyWorkspaceApi`.

| Desktop action / bridge operation                                              | Existing HTTP and shared contract                                                                                     | Local path, access and dependencies                                                                                                                                                                   |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List/directory/search/filter/sort/page — `list`                                | GET `/parties`; `partiesQuerySchema` → `partiesResponseSchema`                                                        | M; Party + Financial facts. UI asks for `includeBalance=true`. Name/phone search and balance filters/sort apply before paging; archived/type/category/as-of semantics stay intact.                    |
| Global cards — `summary`                                                       | GET `/parties/summary`; `partySummaryQuerySchema` → `partySummaryResponseSchema`                                      | M; all active Party + Financial facts. Independent of table filters/page; overdue invoices differ from signed net balances.                                                                           |
| Profile/editor/lifecycle version — `get`                                       | GET `/parties/{id}`; `partyResponseSchema`                                                                            | M; full Party profile/opening; definitions required before editor. Owner additionally loads bank data at a matching profile version.                                                                  |
| `balance` (bridge-only; no direct desktop hook call)                           | GET `/parties/{id}/balance`; party balance schemas                                                                    | M; Financial facts through requested as-of date; same projection as list, never opening amount alone.                                                                                                 |
| Create — `create`                                                              | POST `/parties`; `createPartySchema` → `partyResponseSchema`                                                          | O; Party + Queue; client profile/opening IDs; category/field creates precede assignment. Opening can be part of this atomic server create.                                                            |
| Edit basic/contact/tax/credit/address/shipping/default/custom values — `patch` | PATCH `/parties/{id}`; `patchPartySchema` → `partyResponseSchema`                                                     | O; Party + Queue; original profile baseVersion and stable nested IDs; referenced definitions must be available/active. No separate address endpoint.                                                  |
| Add original opening to existing party — `createOpeningEntry`                  | POST `/parties/{id}/opening-entry`; `createPartyOpeningEntrySchema` → `partyResponseSchema`                           | O; Party + Financial facts + Queue; active/no prior opening/no accounting history. Commit local opening once; upload before dependent profile/bank steps.                                             |
| Archive / Restore — `archive`, `restore`                                       | POST `/parties/{id}/archive`, `/restore`; `partyMutationSchema` → `partyResponseSchema`                               | O; Party + Queue; baseVersion. Archive requires no opening/invoice/ledger history; restore may clear an archived category assignment. Preserve tombstone and pending edits for review.                |
| Load private bank — `bankDetails`                                              | GET `/parties/{id}/bank-details`; `partyBankDetailsResponseSchema`                                                    | O; protected Party bank record; full account fields never inferred from a general profile event.                                                                                                      |
| Save/clear bank — `setBankDetails`                                             | PATCH `/parties/{id}/bank-details`; `setPartyBankDetailsSchema` → `partyBankMutationResponseSchema`                   | O; protected record + Queue; profile/opening/patch acknowledgement before bank baseVersion is fixed. Validate confirmation; bank save advances the party version but returns only presence/version.   |
| Category / custom-definition lists — `listCategories`, `listFields`            | GET `/parties/categories`, `/parties/custom-fields`; `partyDefinitionsQuerySchema` → `partyDefinitionsResponseSchema` | M; all Party definitions including archived; current hooks page at 100 until complete. Category assignment counts derive from all active profiles.                                                    |
| Create category / field — `createCategory`, `createField`                      | POST same collections; `createPartyDefinitionSchema` → `partyDefinitionResponseSchema`                                | O; Party definitions + Queue; client UUIDs, active-name uniqueness and field limit; dependent party values refer to IDs.                                                                              |
| Rename category / field — `renameCategory`, `renameField`                      | PATCH same collections `/{id}`; `renamePartyDefinitionSchema` → `partyDefinitionResponseSchema`                       | O; versioned definitions + Queue; preserve assignments and values by ID when captions change.                                                                                                         |
| Archive category / field — `archiveCategory`, `archiveField`                   | POST same collections `/{id}/archive`; `partyMutationSchema` → `partyDefinitionResponseSchema`                        | O; definitions + Queue; clear active category assignments first. Archived custom definitions retain historical values. Definition restore endpoints exist but are not exposed by this desktop bridge. |

The current [Party save coordinator](../../../packages/api-client/src/party-save.ts)
is an in-memory multi-request workflow: for an existing party, optional opening
→ profile patch using the returned version → optional bank write; for a new
party, create (including optional opening) → optional bank write. Persist each
step's original intent, result and dependency, including partially accepted
saves across restarts. Custom-definition settings similarly run multiple
independent create/rename/archive commands; a settings Save is not one atomic
server operation. Do not regenerate IDs or replay a successful opening twice.

#### Items, inventory and Godowns — all 33 bridge operations

Shared contracts: [items.ts](../../../packages/contracts/src/items.ts),
[inventory.ts](../../../packages/contracts/src/inventory.ts),
[item-settings.ts](../../../packages/contracts/src/item-settings.ts),
[item-batches.ts](../../../packages/contracts/src/item-batches.ts),
[item-serials.ts](../../../packages/contracts/src/item-serials.ts) and
[item-pricing.ts](../../../packages/contracts/src/item-pricing.ts).
Transport is `createApiClient().items`, `.inventory`, `.itemSettings` and
`.parties`, exposed through `InventoryWorkspaceOperation`.

| Desktop action / bridge operation                                     | Existing HTTP and shared contract                                                                                                                  | Local path, access and dependencies                                                                                                                                                                                                                                                                                       |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Godown catalogue — `listItems`                                        | GET `/inventory/items`; `inventoryListResponseSchema`                                                                                              | M; Item + Stock across all catalogue rows, not one search page.                                                                                                                                                                                                                                                           |
| List/detail/directory — `searchItems`                                 | GET `/inventory/items/search`; `inventorySearchQuerySchema` → `inventorySearchResponseSchema`                                                      | M; Item + Stock; preserve supported name/code/barcode/serial search, filters, stable sort, paging and global summary scope.                                                                                                                                                                                               |
| Item categories — `listCategories`                                    | GET `/items/categories`; `itemCategoriesResponseSchema`                                                                                            | M; Item categories including archived and current assignments.                                                                                                                                                                                                                                                            |
| Location selectors/list — `listGodowns`                               | GET `/inventory/godowns`; `godownsResponseSchema`                                                                                                  | M; Stock locations including virtual `main` and archived rows.                                                                                                                                                                                                                                                            |
| Item/location stock — `balances`                                      | GET `/inventory/balances`; stock balance query/response schemas                                                                                    | M; Stock projection by item/location; no mutable balance sync record.                                                                                                                                                                                                                                                     |
| Paged stock history — `history`                                       | GET `/inventory/movements`; stock history query/response schemas                                                                                   | M; complete Stock facts; same effective date/creation/ID ordering and offset semantics. A visible history page is not a bootstrap.                                                                                                                                                                                        |
| Unit/type eligibility — `itemActivity`                                | GET `/items/{id}/activity`; `itemActivityResponseSchema`                                                                                           | M; historical stock/invoice activity, including legacy invoice lines, even if present stock is zero. Used when editing.                                                                                                                                                                                                   |
| Settings load / save — `itemSettings`, `saveItemSettings`             | GET/PATCH `/businesses/current/item-settings`; `patchItemSettingsSchema` → `itemSettingsResponseSchema`                                            | M read/O write; Item Settings + Queue, version-0 logical defaults; valuation, batch/expiry/serial, MRP/discount display, wholesale/party-price toggles and stable custom definitions. A toggle does not enable an unconnected desktop panel.                                                                              |
| Create including setup — `createItem`                                 | GET search by ID, POST `/items`, optional POST `/inventory/batches`, then POST `/inventory/opening-stock`; create item/batch/opening schemas       | O; Item + Stock + Queue. Preserve item UUID, batch UUID, per-opening mutation IDs, location dependencies and partial-step receipts. Serial definitions are saved in the item; this form does not post serial openings.                                                                                                    |
| Edit master/prices — `updateItem`                                     | PATCH `/items/{id}`; `updateItemSchema` → `itemResponseSchema`                                                                                     | O; Item + Queue; original baseVersion; category/settings dependencies and activity guard. Basic pricing/tax/MRP/discount, units, low-stock null/zero, custom values and placeholder image remain master fields.                                                                                                           |
| Delete / Restore — `removeItem`, `restoreItem`                        | DELETE `/items/{id}` (`deleteItemSchema`, 204); POST `/items/{id}/restore` (`restoreItemSchema` → `itemResponseSchema`)                            | O; Item + Stock + Queue; baseVersion; deletion needs every location balance zero, not net total zero. Keep hidden record/tombstone for restore and history.                                                                                                                                                               |
| Category create / rename/archive — `createCategory`, `updateCategory` | POST `/items/categories`, PATCH `/items/categories/{id}`; create/update item-category schemas → `itemCategoryResponseSchema`                       | O; Item categories + Queue; new server ID is a contract gap below. Unassign active items before archive. PATCH supports restore, but current picker only offers active categories.                                                                                                                                        |
| Godown create / edit/archive/restore — `createGodown`, `patchGodown`  | POST `/inventory/godowns`, PATCH `/inventory/godowns/{id}`; create/patch godown schemas → `godownResponseSchema`                                   | O; Stock locations + Queue; create precedes stock references. New server ID is a gap; archive requires each item balance zero. Preserve reserved Main Godown.                                                                                                                                                             |
| Plain item opening — `openingStock`                                   | POST `/inventory/opening-stock`; `openingStockSchema` → `stockWriteResponseSchema`                                                                 | O; Stock + Queue; positive qty, active product/location, no prior item/location movements, valid non-future date. Currently reached through item-create setup; bridge also exposes it individually.                                                                                                                       |
| Adjustment — `adjustStock`                                            | POST `/inventory/adjustments`; `adjustStockSchema` → `stockWriteResponseSchema`                                                                    | O; signed nonzero Stock effect + Queue; plain product and active location. Preserve current delta semantics; do not invent a new negative-stock policy.                                                                                                                                                                   |
| Plain transfer — `transfer`                                           | POST `/inventory/transfers`; `transferStockSchema` → `stockWriteResponseSchema`                                                                    | O; paired Stock effects + one Queue command; distinct active source/destination and up to 100 unique product lines. Both sides commit together locally and on server.                                                                                                                                                     |
| Stock by location — `loadGodownStock`                                 | Composite GET `/inventory/batches` for batched items, GET `/inventory/balances` otherwise; batch list/stock balance schemas                        | M; local join of Item + Stock by location; currently fans out over catalogue. Godown screen excludes serialized items and services.                                                                                                                                                                                       |
| Batch conversion — `convertToBatch`                                   | POST `/inventory/batches`, action `convert`; `itemBatchMutationSchema` → `itemBatchMutationResponseSchema`                                         | O; Item + Stock + Queue; preserve item baseVersion, batch identity, conversion facts and all location effects atomically; concurrent stock/history can invalidate eligibility.                                                                                                                                            |
| Batch transfer — `transferBatch`                                      | POST `/inventory/batches`, action `transfer`; same batch schemas                                                                                   | O; Item + Stock + Queue; used by Godown Management even without advanced panels; one selected batch, active locations and availability/date checks.                                                                                                                                                                       |
| `listBatches`, `mutateBatch`                                          | GET/POST `/inventory/batches`; batch list/mutation schemas                                                                                         | M read/O write; Item tracking + Stock + Queue. Dedicated management callbacks are bridge-only in desktop; composite item-create and Godown reads still need save/list. Supported batch actions (save/archive/convert/transfer) retain their server rules if later enabled; no batch-adjust command exists in this schema. |
| `listSerials`, `postSerialOpening` (bridge-only panels)               | GET/POST `/inventory/serials`; `itemSerialQuerySchema`/`itemSerialListResponseSchema`, `itemSerialOpeningSchema`/`itemSerialOpeningResponseSchema` | M read/O write; Item serial definitions + Stock + Queue; unposted/available/out derives from history; opening once per serial at configured active location. Do not advertise serial stock posting from current desktop creation.                                                                                         |
| `itemPricing`, `patchItemPricing` (bridge-only panel)                 | GET/PATCH `/items/{id}/pricing`; `patchItemPricingSchema` → `itemPricingResponseSchema`                                                            | M read/O write; separate versioned wholesale/party-price resource + Queue; version-0 defaults, item/settings dependencies.                                                                                                                                                                                                |
| `putItemPartyPrice`, `deleteItemPartyPrice` (bridge-only panel)       | PUT/DELETE `/items/{id}/pricing/parties/{partyId}`; put/delete item-party-price schemas → `itemPricingResponseSchema`                              | O; Pricing + Party + Queue; pricing baseVersion, active tenant party; multiple queued edits need resource-version dependencies.                                                                                                                                                                                           |
| `listPricingParties`, `pricingParty` (bridge-only panel)              | GET `/parties`, `/parties/{id}`; Party query/list/profile schemas above                                                                            | M; reuse Party repository; no second item-local copy of party master data.                                                                                                                                                                                                                                                |

Current item setup is recoverable multi-request work, not one server transaction.
Its shared coordinator compares an existing item before retrying setup. Local
adapters must preserve each accepted step and the exact outgoing payload. Item
mutation IDs are optional for legacy HTTP callers (the backend derives a stable
identity); the new outbox must explicitly persist mutation IDs before sending.
Never silently substitute a freshly read version to make a stale edit pass.

#### Business profile and online prerequisites

| Desktop action / operation                                                         | Existing HTTP and shared contract                                                                                                                                                | Local path, access and dependencies                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `businessCatalogs`                                                                 | GET `/businesses/catalogs`; `businessCatalogsResponseSchema` in `businesses.ts`                                                                                                  | Authenticated account read; persist allowed classification values for enrolled profile editors. Keep account/catalogue version provenance when adding bootstrap.                                                                                        |
| `businessProfile`                                                                  | GET `/businesses/current`; `businessProfileResponseSchema`                                                                                                                       | M; Business profile for the verified selection, including custom details and legacy nullable metadata.                                                                                                                                                  |
| `saveBusinessProfile`                                                              | PATCH `/businesses/current`; `patchBusinessSchema` → `businessProfileResponseSchema`                                                                                             | O; Business + Queue; original baseVersion/mutationId, field validation and stable custom IDs. Update local workspace identity immediately; reconcile confirmed profile/name on ack. Images remain previews and outside commands.                        |
| `config`, `login`, `register`, `requestRegistrationOtp`, `requestOtp`, `verifyOtp` | GET `/auth/config`; POST `/auth/login`, `/auth/register`, `/auth/register/otp/request`, `/auth/otp/request`, `/auth/otp/verify`; shared `auth.ts` schemas via session controller | Online-only enrollment/auth prerequisites; preserve password/OTP configuration and OS-encrypted credentials. No cached-password login.                                                                                                                  |
| `restore`, `switchBusiness`, `logout`                                              | GET `/account/me`, POST `/auth/switch-business`, `/auth/logout`; `/auth/refresh` as needed                                                                                       | Online session validation/rotation today. Add a grant-checked local resume/switch path only for enrolled complete workspaces. Logout attempts server revocation and clears credentials today; future pending records must remain protected/recoverable. |
| `businessCreationDraft`, `completeBusinessCreation`                                | Existing encrypted checkpoint + account validation; POST `/account/businesses`, then session switch/profile completion through `business-creation.ts`                            | Remains online; reuse existing recovery and account ownership checks. It is not an offline business-create command.                                                                                                                                     |

### Backend dependencies identified (OFF-003)

These are remaining implementation requirements, linked to existing OFF tasks;
no new endpoint, payload or policy is asserted to exist.

| Dependency and observed source limitation   | Required work and owner phase                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Consistent initial data                     | `/sync/pull` is only `seq > since`, up to 500 rows, with an extensible unknown payload. Independent list pages have no common snapshot cursor/completion guarantee. Add resumable schema-versioned bootstrap including archived dependencies, full profiles, virtual Main Godown and logical settings/pricing defaults. OFF-016–021.                                                                                                                                                                                                           |
| History completeness                        | Stock/Party list balances and current batch/serial statuses are derived responses. Party summary additionally needs dated invoices/revisions/cancellations/payments/returns/allocations for overdue totals. Legacy invoice lines can lock item units even with no current stock. Define complete fact export or a reviewed dated baseline plus history/eligibility coverage; a seven-day/page-limited download is insufficient. OFF-007, 017–018, 030–032.                                                                                     |
| Financial producers affect included reads   | `transactions.service.ts` writes ledger/stock rows but its events are `transaction`, `transaction-cancellation`, `payment-allocation` and `invoice-revision`/updated transaction, not a complete direct stock/ledger-row feed. Publish authorized canonical effects or implement a reviewed deterministic materialization contract covering all producers and legacy rows. Do not both reconstruct an effect and also count its row event. Required for Parties/Inventory even though desktop financial posting is deferred. OFF-017–018, 026. |
| Full and partial entity events              | `party`, `party-category`, `party-custom-field`, `item`, `item-category`, `item-settings`, `item-pricing`, `godown` and inventory-origin `stock-movement` events exist. Party archive has only ID/archive time; item delete has null payload. Retain prior records, apply envelope versions/tombstones, validate versioned entity payloads and supply archived profiles at bootstrap. Category counts and stock/Party totals remain derived. OFF-018–021.                                                                                      |
| Owner bank synchronization                  | Bank changes advance the Party version and publish a sanitized Party profile, never full bank data; replay returns presence/version only. Add an owner-authorized private bootstrap/delta hydration path with matched versions and protected local storage/recovery export. Do not widen the general member feed. OFF-008, 018, 029.                                                                                                                                                                                                           |
| Membership invalidations and offline access | `member`, `user-invitation`, `user-activity` events are sanitized invalidations, not permissions snapshots. Current pull returns the tenant feed, without entity-specific grant visibility. Implement device enrollment/signed grant, operation policy/version, private hydration authorization and online membership/device revalidation. Offline revocation cannot be immediate; expiry/clock/recovery behavior must be tested. OFF-011–015, 018, 042.                                                                                       |
| Stable local IDs                            | `createGodownSchema` and `createItemCategorySchema` have no record ID; their services call `uuidv7()`. Stock movement IDs are also server-generated. Add compatible client IDs or an explicit durable local/server identity correlation before dependent commands upload. Never rewrite already bound retry payloads. Correlate returned movement IDs/echoes to pending effects and transfer pairs. OFF-022, 024, 026.                                                                                                                         |
| Durable replay/status/errors                | `writeTenantResource` rechecks owner under the business lock and binds receipts to actor/operation/canonical request. Business profile uses its existing actor-bound replay path. There is no sync command-upload/result-lookup API or documented recovery retention guarantee. Define command versions, status lookup, retention beyond the authorization window, result/error categories and old-client compatibility; IPC currently reduces errors to message/status, losing structured code/details. OFF-008, 024–027, 035–038.            |
| Multiple queued edits and partial saves     | Current Party/settings retry state is in memory; item-create setup spans requests. Later edits of an unsynced resource cannot assume a confirmed baseVersion or replace earlier payloads. Persist step receipts, resource-version chains and category/field/item/godown/bank dependencies, resume after restart and block only dependent uploads. OFF-022–026, 035–039.                                                                                                                                                                        |
| Recheck server-only eligibility             | Keep authoritative validation for active tenant definitions/locations/items/parties, unique SKU/names, field limits, opening history, immutable tracking/openings, activity-based unit/type locks, zero-balance archive rules, valid dates, batch conversion/write-off/availability. Local cached checks improve feedback but concurrent devices can invalidate them; stale eligibility becomes a preserved conflict. Do not introduce stricter general transfer/negative-stock rules incidentally. OFF-024, 030–038.                          |
| Reusable projection/coordination            | Existing SQL computes balances/search/report rules; the shared packages have no complete portable outbox engine or equivalent local projections. Extract/add required portable rules/contracts in common packages with API/mobile consumers where applicable; SQL/SQLite adapters remain platform-owned. Do not copy server SQL semantics into unrelated UI helpers or add another sync loop in desktop. OFF-007, 023, 028–034.                                                                                                                |

### Acceptance gates and backlog dependencies (OFF-004)

| Phase         | Evidence required before completion                                                                                                                                                                                                                                                                                                  | Related existing backlog work                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| 1 — mapping   | All desktop routes/control families classified; all 19 Party and 33 Inventory bridge operations plus business-profile adapter mapped to current contracts, permissions, local records and dependencies; backend gaps recorded without implementing proposed APIs. Source/link/operation coverage checks, with runtime limits stated. | CLIENT-02; DAUTH-02; RECOVERY-01/02; PART-16; Items INV-09; NEON-04 |
| 2 — storage   | Local save survives app/Windows restart; migration/storage-full failures preserve recovery; scoped storage, protected bank/queue records and native SQLite loading verified.                                                                                                                                                         | CLIENT-02; RECOVERY-01/02; NEON-04                                  |
| 3 — access    | Online enrollment then offline restart; seven-day expiry/clock rollback; account/business isolation; logout/revocation preserve pending work under authorized recovery.                                                                                                                                                              | DAUTH-02; RECOVERY-01; CLIENT-02                                    |
| 4 — downloads | Consistent resumable bootstrap, complete master/history or reviewed baseline, private hydration, atomic cursor commits; interrupted/expired-cursor resnapshot preserves pending work.                                                                                                                                                | CLIENT-02; RECOVERY-02; PART-16; Items INV-09                       |
| 5 — upload    | Atomic local save/outbox, single worker, ordered dependencies, restart/backoff, lost-response replay/result lookup, acknowledgement/echo reconciliation without duplicate ledger/stock effects.                                                                                                                                      | CLIENT-02; RECOVERY-01/02                                           |
| 6 — modules   | Every live action above reads/writes locally online and offline; permissions, paging/cards, save-step recovery, navigation, validation and visible business identity match supported behavior. Bridge-only/unavailable controls retain their boundary.                                                                               | PART-16; Items INV-09; CLIENT-01/02                                 |
| 7 — conflicts | Concurrent edits/stock/opening eligibility, archived dependencies, restore/device recovery and stale versions preserve original commands, distinguish pending facts and unblock only valid dependencies after authorized resolution.                                                                                                 | RECOVERY-01/02; DAUTH-02; CLIENT-02                                 |
| 8 — release   | Shared/workspace/affected builds and disposable DB checks; packaged Windows install/upgrade/crash/disk/expiry/reconnect/concurrency scenarios; actual API docs verified and task evidence consolidated/cleaned.                                                                                                                      | NEON-04; PART-16; Items INV-09; CLIENT-02; RECOVERY-01/02           |

Phase 1 verification (2026-12-07): an in-memory TypeScript AST coverage check
matched all 19 Party and 33 Inventory bridge operations to the tables, verified
62 local links across this guide/backlog and confirmed only OFF-001–004 are
checked. `git diff --check` and `pnpm check:shared` passed (the latter retains
the two known legacy web tax-type warnings). `pnpm turbo run typecheck test`
passed all 18 tasks without cache; 14 API database-dependent tests skipped
without a configured test database, and desktop/mobile test scripts remain
placeholders. No live API, disposable-database, build or packaged Windows check
was run for this documentation-only phase. No application code, database, shared
contract or teammate-owned screen changed. No temporary project files/captures
were created; the inline coverage script was not retained.

## Phase 2 — Add persistent desktop storage

- [x] **OFF-005** Add the desktop SQLite driver and versioned local migrations, with transactions, foreign keys, WAL journaling and an explicit durable-save configuration. Implemented 2026-12-07; Windows Node SQLite tests verify FULL/WAL/FK configuration, atomic rollback, reopen and abrupt child-process exit recovery.
- [x] **OFF-006** Store databases in a persistent application-owned Windows data directory and isolate records and queues by API environment, business and authorized account access. Implemented 2026-12-07; scope/path checks, live IPC authorization and encrypted payload scope binding tested.
- [x] **OFF-007** Add local tables for supported master data, historical stock/ledger facts, pending commands, sync cursors, offline grants and conflicts. Implemented 2026-12-07; local migration 1 and shared validated record/intent schemas. Grant/conflict tables are reserved; verification, hydration and projections remain later phases.
- [x] **OFF-008** Expose validated repository operations through Electron IPC and keep database connections and credentials in the trusted desktop process. Implemented 2026-12-07; strict status/read/recovery requests, live scope/owner checks and native file selection. Renderer SQL, arbitrary paths and mutation injection are rejected. Actual Electron sender/DPAPI runtime acceptance remains OFF-009/044.
- [ ] **OFF-009** Verify native SQLite builds, packaging and upgrades on Windows, including the existing `npmRebuild: false` configuration. Driver loads under Windows Node; app builds and package assembly succeed, but the mandatory packaged smoke fails because Windows Application Control blocks `pos-desktop.exe`. Installed Electron also lacks its executable/path metadata in this environment. Actual Electron/DPAPI, installer/upgrade and Windows restart checks remain open; no policy bypass attempted.
- [x] **OFF-010** Add database-aware backup, restore and recovery export for pending work, including storage-full and failed-migration handling. Implemented 2026-12-07; live SQLite backup, staged validated restore, preserved original, interrupted replacement journal and refusal to replace current pending work tested. Real and injected disk-full failures roll back safely.

Exit when a committed local change survives application restart and Windows
restart, and database migration failures preserve the recoverable original data.

### Phase 2 storage and recovery contract

Implementation: [repository](../src/main/storage/workspace.ts),
[local migrations](../src/main/storage/migrations.ts),
[IPC handlers](../src/main/storage/ipc.ts),
[request authorization](../src/main/storage/requests.ts) and
[shared local schemas](../../../packages/contracts/src/local-storage.ts).
No server endpoint or PostgreSQL migration changed.

- Databases open lazily below Electron `app.getPath('userData')` at
  `workspaces/<API URL hash prefix>/<account+business hash prefix>/workspace.sqlite`.
  Both path prefixes are 128 bits; the full environment hash and exact account/
  business are checked inside the database. Environment includes the API path.
  No renderer-supplied environment, filename or directory chooses a database.
- Main-process storage reuses the existing OS secure-storage requirement. JSON
  record/intent/effect payloads are encrypted and bound to environment, account,
  business and record identity; credentials stay in their existing separate store.
  The SQLite file is not wholly encrypted: IDs, versions, dates, integer fact
  values and queue metadata are indexed plaintext. Full Party bank values and
  command bodies are encrypted. Recovery requires the same Windows secure-storage
  identity; copying a file does not enable another Windows user to decrypt it.
- Local migration 1 creates `workspace_identity`, checksum `schema_migrations`,
  confirmed `records`, `pending_commands`, `command_dependencies`,
  `pending_records`, immutable `stock_facts`/`ledger_facts`, `sync_state`,
  `offline_grants` and `conflicts`. Money/quantity columns are safe SQLite INTEGERs;
  ledger facts retain source and creation ordering, without running balances.
  Master JSON uses the existing shared module schemas; indexed module query
  projections and historical hydration are Phase 4/6 work, not completed screens.
- SQLite uses foreign keys, WAL, `synchronous=FULL`, a five-second busy timeout,
  immediate write transactions and `trusted_schema=OFF`. Migration SQL and its
  checksums are append-only after release. Existing workspaces receive a SQLite
  backup before an upgrade; all pending migrations commit together or roll back.
  Unknown newer versions and mismatched identity/history fail closed.
- Trusted adapters can call `putConfirmed`, `readRecord`, `commit` and `pending`.
  `commit` atomically stores one validated intent, dependent command IDs, pending
  record overlays and exact stock/ledger effects; an identical retry is a no-op,
  while changed intent under the same mutation ID conflicts. Pending effects do
  not overwrite confirmed master records. No upload worker, local business-rule
  authorization, balance projection or acknowledgement reconciliation runs yet.
  `commit` is not renderer-accessible; Phase 3/6 must enforce grants and module
  rules before connecting local business writes.

`window.api.storage.request(input)` invokes `pos:storage:request` from the trusted
top-level POS renderer only. `input` is one of:

| Operation                   | Fields the renderer sends                                                                   | Success `value` / access                                                                                                                                                                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status`                    | `operation`, `scope: {userId, businessId}` (UUIDs)                                          | Current member; `{schemaVersion, pendingCount, conflictCount, bootstrapComplete, requiresOnlineValidation}`. Counts are workspace-scoped; pending includes every non-accepted command. New workspaces start incomplete and require online validation.                     |
| `readRecord`                | Same scope, `entity` from `localRecordEntitySchema`, `recordId` (UUID or `main` for Godown) | Current member, or owner for `party-bank`; a validated `{entity, recordId, version, value}` confirmed record or null. `value` uses the linked shared module schema. Pending overlays are not silently merged.                                                             |
| `backup` / `exportRecovery` | Same scope; no filename/path                                                                | Current owner; native Save dialog, then `{cancelled: true}` if cancelled or `{cancelled: false}` only after a complete SQLite snapshot. Both formats contain the full scoped database, including pending work/dependencies; recovery export is not a lossy CSV.           |
| `restore`                   | Same scope; no filename/path                                                                | Current owner; native Open dialog and the same cancellation result. Refuses replacement while current non-accepted work exists. Checks scope, integrity/FKs, migration history/schema, payload decryption, retry identities, effects and dependencies before replacement. |

Example request: `{operation: 'status', scope: {userId, businessId}}`.
Success: `{ok: true, value: {schemaVersion: 1, pendingCount: 0, conflictCount: 0,
bootstrapComplete: false, requiresOnlineValidation: true}}`.
Failures: `{ok: false, code, message}`; no file paths, SQL or private payloads
are returned in errors. `invalid_request` rejects unsupported/extra input;
`forbidden` requires the correct live account/business/owner;
`storage_full` means free disk space and retry the original operation;
`storage_busy` means wait and retry; `storage_unavailable` retains files for
recovery; `migration_failed` retains the original plus any pre-upgrade copy;
`invalid_backup` requires a valid compatible recovery file;
`pending_work` requires exporting/resolving current work first;
`conflict` rejects changed retry intent or an existing backup filename.

Backup uses SQLite's online backup API to include committed WAL content, flushes
the temporary snapshot and finalizes it without intentionally replacing an
existing file. Restore stages and validates a copy, clears any restored grants,
marks bootstrap incomplete/revalidation required, checkpoints/closes the current
database and retains it as `before-restore-<UUID>.sqlite`. A flushed replacement
journal recovers an interrupted rename on next open. Pre-upgrade copies are
`before-migration-<version>-<UUID>.sqlite`; they are not silently pruned.
Phase 2 only creates pending commands; recovery currently rejects unsupported
receipt/conflict states. Extend this validation with protected receipts and
conflict payloads when Phase 5/7 implements those states. Sync never starts merely
because a recovery file contains old access data.

`better-sqlite3` is pinned to 13.2.0 with bundled Node-API binaries. Keep
`npmRebuild: false`; generic rebuilding attempted Python/node-gyp and failed on
this host. `postinstall`/`test:native` now check Electron loading, and
`scripts/after-pack.cjs` checks SQLite persistence using the packaged Windows
executable. Native binaries are explicitly unpacked from ASAR. See the
[driver release](https://github.com/WiseLibs/better-sqlite3/releases/tag/v13.2.0)
and [electron-builder native/ASAR configuration](https://www.electron.build/v26/docs/contents/).
Do not mark OFF-009 complete from Node tests or package contents alone.

Phase 2 verification (2026-12-07): all 12 desktop storage tests and two new shared
contract tests passed, including real SQLite page exhaustion, interrupted rename,
upgrade failure rollback, WAL backup, private ciphertext copied across scopes,
strict IPC authorization and abrupt process exit. All 18 workspace typecheck/test
tasks passed (two cached); 14 API database-dependent tests skipped without a test
database. Shared checks, documentation links and `git diff --check` passed.
Web, desktop, API and mobile exports built; mobile initially hit the sandbox's
global Expo telemetry-directory restriction, then passed with per-command
`EXPO_NO_TELEMETRY=1`, without changing global settings.

`build:unpack` assembled the Windows application, including unpacked native
binaries, but failed its required `afterPack` runtime probe. A direct launch
reported **Windows Application Control blocked this file**. The installed
Electron native probe separately failed because its runtime/path installation
was incomplete. No policy bypass was attempted. Runtime DPAPI, actual Electron
IPC/sender enforcement, installed upgrade and physical Windows restart remain
unverified; OFF-009 stays open and this phase's exit gate is not complete.
The failed unpacked output and task-generated synthetic database fixtures were
removed after consolidation. Application code, tests and build hooks remain;
original user artifacts and unrelated workspace edits were preserved. No shared
Neon data, PostgreSQL schema, commit or push changed.

## Phase 3 — Implement enrollment and offline access

- [x] **OFF-011** Register persistent device identity during online enrollment and associate it with the local business workspace. Implemented 2026-12-07: protected per-environment/account/business device UUID reused through the existing registered Windows device/session flow; restart and two-business isolation tested.
- [x] **OFF-012** Add a server-signed seven-day offline grant bound to account, business, device, permitted operations and policy version; verify it locally. Implemented 2026-12-07: POST /auth/offline-grant requires current bearer, refresh session, membership epoch and registered Windows device. Ed25519 signature, pinned deployment key, exact claims bytes, nonce and scope checked outside the renderer.
- [x] **OFF-013** Restore the enrolled POS account under the same Windows user and authorize permitted local actions through the local grant. Implemented 2026-12-07: main-process offline snapshots contain summaries/context/access status only. Trusted local commit/read/recovery checks enforce signed operation permissions and bootstrap completion; initial login and enrollment stay online. Real Electron/DPAPI acceptance remains OFF-009/044.
- [x] **OFF-014** Handle grant expiry, restart and clock rollback; pause new writes at expiry and require successful online authorization before enabling them again. Implemented 2026-12-07: exact exclusive seven-day boundary, durable clock high-water outside SQLite recovery files, process monotonic elapsed time and latched backward-clock detection; reads/recovery retained and online renewal tested.
- [x] **OFF-015** Handle logout, account/business switching and revoked access while preserving pending work and keeping it accessible only through authorized recovery. Implemented 2026-12-07: local unlock removed before logout/revocation, old account entries locked, enrolled business selection scoped to the same actor. Queues/device identity retained; denied/rotated session, role demotion, failed lock-state rewrite and restart tested.

Exit when restarting without internet restores an enrolled workspace, the
seven-day boundary is enforced, and pending work remains protected and intact.

### Phase 3 access and enrollment contract

Implementation: [main-process access controller](../src/main/storage/offline.ts),
[portable grant/clock schemas](../../../packages/contracts/src/offline-access.ts),
[portable verification and fallback rules](../../../packages/api-client/src/offline-access.ts)
and [API integration/setup guide](../../../docs/auth-development.md#desktop-offline-enrollment).
No PostgreSQL migration is needed; existing membership, refresh-session and
device rows are checked under the normal security locks. This is POS policy,
not newly verified myBillBook behavior.

- Online restore registers/reuses a separate Windows device UUID for each
  workspace, then obtains a signed grant. Owner grants name supported local
  commands, reads, private Party bank reads and recovery export; other roles
  receive general reads only. Uploads will still require current server access.
- `pnpm offline:keys` configures the root `.env` pair without printing keys or
  replacing an existing matching pair. The API receives both keys; desktop main
  receives only the public pin at build time. Restart API and rebuild desktop
  after setup/rotation. The local pair was configured in this pass; no shared
  deployment was restarted. Missing keys keep ordinary online use available.
- Enrollment is OS-protected and bound to the database scope. The separate
  protected registry holds active account/business, persistent device identity,
  grant nonce and clock high-water; it is outside SQLite backup/restore. Logout
  removes a separate protected unlock marker before fallible state rewrites or
  network logout. Reauthentication can recover retained commands; logout does
  not delete them. A restored database clears its grant and requires online
  validation, so it cannot renew an old lease from a backup.
- Only transient connectivity/HTTP 408, 429 or 5xx failures allow cached resume.
  Known identity, membership, role or session denials lock cached authorization.
  Offline selection accepts only already enrolled businesses of the active actor;
  initial sign-in, registration, creation and recovery-file restore stay online.
- Every local action verifies signature, scope, device, nonce, policy and
  permission, persists clock progress and checks bootstrap. Expiry is exclusive
  at server `issuedAt + 604800` seconds. Clock rollback latches write denial until
  online renewal. Neither expiry nor rollback removes pending records or grants
  another account recovery access. Software clocks/OS encryption do not prevent
  a malicious Windows administrator from rolling back the entire OS state;
  disconnected server revocation is not immediate.
- The renderer receives optional `offlineAccess: {mode, reason, canWrite,
expiresAt}` and a status banner. It never receives grant signatures or tokens.
  Reasons are `ready`, `bootstrap_required`, `offline_expired`, `clock_rollback`.
  A 30-second check updates expiry/clock state; main-process actions enforce it
  independently. Online/reconnect restore rechecks live access.
- Enrollment **does not set `bootstrap_complete`**. New workspaces show a
  reconnect/download message and deny local business reads/writes until Phase 4
  commits complete data. Recovery export remains owner-authorized. The trusted
  `commit` gate is not renderer-exposed. Module validation/adapters were subsequent
  Phase 6 work; the screens still used HTTP at the end of Phase 3.

Phase 3 verification (2026-12-07): 21 desktop SQLite/access tests cover signed
resume after controller restart using a synthetic complete-bootstrap fixture,
incomplete bootstrap, expiry/renewal, clock rollback, restored old backup,
business isolation, logout/revocation, role demotion, changed signatures and
failed lock-state writes. The disposable PostgreSQL suite passed 166 tests with
zero skips, including HTTP signing, device/session checks, refresh-proof rotation,
live role and membership epoch. It ran normal migrations twice and removed the
container; no shared Neon data changed. Signed Swagger examples are verified
against their discarded fixture key. Environment projection/key-generation
tests verify private-key exclusion, preserved configuration and refusal to
replace mismatched keys. All 18 workspace typecheck/test tasks and shared
boundary checks passed; ordinary API tests skipped 15 database-dependent tests,
covered separately by the disposable suite. API/web/desktop builds and mobile
Android/iOS/web export passed (mobile run separately with per-command telemetry
disabled after the restricted global-directory error). Built client artifacts
contain no configured private signing key, and desktop main contains the correct
public pin. Documentation links and `git diff --check` passed. Synthetic test
directories were removed; no task capture/report/log was retained.
Actual offline module use still depends on Phase 4/6;
packaged Windows/DPAPI/physical restart acceptance remains OFF-009/044. These
implementation checks do not close the full runtime exit gate.

## Phase 4 — Build bootstrap and incremental downloads

- [x] **OFF-016** Add a consistent paginated bootstrap tied to a server cursor and schema version, with resumable download and an explicit completion marker. Implemented 2026-12-07: repeatable-read materialized capture, stable request UUID, format version 1, immutable 200-entry pages and opaque cursor. SQLite marks complete only after verified atomic publication.
- [x] **OFF-017** Download the master data and historical facts needed by the included workflows, including dependencies older than seven days. Implemented 2026-12-07: full archived masters, tracking/pricing/settings defaults, private owner bank data, all stock/party ledger facts, original documents, revisions/cancellations/allocations and legacy invoice provenance. Historical 2025 fixtures reconcile with the live party balance; no date cutoff.
- [x] **OFF-018** Extend sync payloads, authorization and deletion markers for all included entities; resolve private metadata and invalidation events through authorized synchronization paths. Implemented 2026-12-07: separate typed download endpoints resolve affected whole datasets from current source rows, preserve archive markers and express removal by authoritative absence. Actor/device/role/epoch checks protect every page; general raw pull compatibility remains.
- [x] **OFF-019** Apply each downloaded batch and its cursor in one local transaction; retain retry position when a batch fails. Implemented 2026-12-07: encrypted page and received position commit together; confirmed dataset publication, fact insertion, opaque cursor/head sequence and completion marker commit together. Actual SQLite page exhaustion and failed final cursor commit roll back and retry safely.
- [x] **OFF-020** Recover interrupted bootstrap, incompatible schema versions and expired cursors while preserving unsent local commands. Implemented 2026-12-07: restart resumes durable request/page position, including a crash after the last page. Expired pages/feed/cursor or changed scope resets only staging/cursor; unknown formats fail closed without fabricating completion. Recovery-file restore requires enrollment and full resnapshot.
- [x] **OFF-021** Apply server changes without erasing pending local edits and retain enough provenance to identify conflicting versions. Implemented 2026-12-07: confirmed replacement leaves command bodies/base versions, overlays, dependencies and pending effects intact; source facts and financial snapshots are checked for immutable identity/content. Confirmed facts retain source IDs/dates, indexed integer quantities/paise and protected payloads separately from pending effects.

Exit when a fresh workspace can finish bootstrap, reopen offline and catch up
after interrupted downloads with complete, correctly scoped local records.

### Phase 4 download and local publication contract

The canonical [sync guide](../../../docs/sync.md) documents methods, fields,
examples, authorization, expiry, replacement semantics and recovery. Source:
[server capture](../../api/src/modules/sync/download.service.ts),
[source hydration](../../api/src/modules/sync/download-data.ts),
[portable coordinator](../../../packages/api-client/src/workspace-download.ts),
[shared schemas](../../../packages/contracts/src/workspace-download.ts) and
[SQLite staging/publication](../src/main/storage/workspace.ts).

- `POST /sync/downloads` captures the included workspace under one repeatable-read
  snapshot and feed watermark; `GET /sync/downloads/:downloadId/pages` resumes
  stable pages. Request IDs are retained before transport; lost responses retry
  the original body. Metadata binds the tenant/account/registered device/current
  role/membership epoch. Page payload expires after 24 hours; cursor metadata
  lasts 30 days. Expired payload cleanup occurs on later tenant captures.
- Incremental refresh uses feed events to choose complete affected datasets,
  resolving partial payloads and private invalidations under live permissions.
  Unknown producers refresh conservatively. This is dataset-level incrementality,
  not per-record delta optimization; large-history capture cost/bandwidth remains
  a profiling dependency before broad rollout. No balances/totals are synced.
- Generated migration `0031_chemical_lilandra` adds capture metadata/rows;
  manual `0004_workspace_downloads.sql` forces tenant RLS on both. Apply them
  through the normal runner before using the new API. They were verified on
  disposable PostgreSQL, not applied to shared Neon in this pass.
- SQLite migration 2 adds protected download state/pages and immutable confirmed
  facts with integer paise/quantity indexes. Page position is durable separately
  from the last published cursor. All pages remain invisible until a single
  publication transaction commits confirmed data plus cursor/completion. Bootstrap
  validates required business/catalog/settings/Main Godown defaults. Existing
  pending overlays and their original versions/commands remain separate.
- A single main-process downloader runs after online restore/enrollment and
  retries every 30 seconds while active. It releases native handles/local locks
  during network calls and rechecks selection before each local operation.
  Account/business changes cancel the old scope's work without deleting it.
  Every publication rechecks live identity. Known denial locks offline access;
  a normal incremental refresh leaves the previous confirmed view intact.

Phase 4 verification (2026-12-07): all 173 disposable PostgreSQL tests passed,
zero skips. New HTTP cases cover multi-page consistency across writes, lost/
concurrent response retries, default/archived/private hydration, old financial
facts, owner demotion, actor/device/tenant isolation, forced RLS, page/cursor
expiry and feed gaps. The normal migration runner applied and reran generated/
manual SQL; its disposable container was removed. All 28 desktop tests passed,
including interrupted/final-page restart, expired-cursor resnapshot with pending
overlays, immutable fact mismatch/missing history, malformed/unauthorized pages,
actual SQLite exhaustion, failed final cursor commit, upgrade and backup restore.
Contract/Swagger checks cover dependency invalidations, incompatible schemas and
typed examples. Packaged Electron/DPAPI/physical Windows restart remains the
existing OFF-009/044 blocker. At the end of Phase 4, screens still required local
adapters and outgoing sync; Phases 5/6 below supply these.

## Phase 5 — Add durable outgoing synchronization

- [x] **OFF-022** Commit every local change and its exact outgoing command atomically, including stable record IDs, mutation IDs and required base versions. Implemented 2026-12-08: existing trusted local save commits exact normalized commands, overlays, effects and dependencies in one transaction. Client category/godown IDs now survive upload. Module-specific screen saves remain OFF-028–034.
- [x] **OFF-023** Add shared command coordination with one active queue worker per scope, dependency ordering, bounded batches and retry backoff. Implemented 2026-12-08: one main-process sync coordinator per active workspace, dependency-ready selection, 25-command passes, persisted attempts and one-second to five-minute backoff. Network I/O releases SQLite handles.
- [x] **OFF-024** Add backend command upload and result lookup using existing module services, actor-bound replay and current authorization rules. Implemented 2026-12-08: POST /sync/push and GET /sync/commands/{mutationId} reuse all included module services. Command effects, module replay, feed events and actor/device-bound receipt commit together. Migration 0032/manual0005 add FORCE-RLS immutable receipts.
- [x] **OFF-025** Retain replay results across the seven-day offline window and delayed recovery; distinguish transient failures, conflicts, rejected commands and commands already applied. Implemented 2026-12-08: receipts have no automatic expiry. Uncertain attempts look up the original result before resend. Conflicts/rejections persist, unresolved dependencies remain blocked, and current owner/device access is checked on writes and result reads.
- [x] **OFF-026** Reconcile acknowledgements and server echoes without counting local stock or ledger effects twice; commit queue progress and local reconciliation together. Implemented 2026-12-08: protected acknowledgement retains effects until a consistent download covers appliedSeq. Download publication and effect retirement share one transaction. Recovery validates terminal receipts and retains pending audit rows. JSON key order does not change retry identity.
- [x] **OFF-027** Show pending, synchronized, failed and conflicting states, with recovery actions; start sync on launch and reconnection and resume after the next launch. Implemented 2026-12-08: owner queue status shows pending/synchronized/conflicting/failed states, errors, guarded Retry Pending and recovery export. Worker starts on restore/reconnect and every 30 seconds while open. Conflict correction stays OFF-035–039.

Grant and download interfaces are implemented in Phases 3/4. Command upload and
result lookup are implemented and documented in the [sync guide](../../../docs/sync.md#upload-pending-workspace-commands)
and generated Swagger. Apply generated 0032 and manual 0005 through the normal
migration runner before using uploads. Shared Neon rollout remains separate.

Exit when a lost server response can be retried with the original command and
returns one result without repeating its business effects.

### Phase 4/5 review and verification — 2026-12-08

The interrupted branch contained Phase 4 and durable local intent storage, with
no Phase 5 uploader, receipts or running queue. Phase 4's source snapshot,
resumable staging, complete datasets, authorization and atomic publication were
retained. Final publication now rechecks the actual capture page to validate its
authorization epoch, device and expiry. Original invoice documents and separate
revision facts retain their existing immutable checks.

Phase 5 adds shared upload contracts/coordination, the backend dispatcher and
atomic immutable receipts, durable local attempts/acknowledgements, background
upload/download integration and owner recovery controls. SQLite migration 3 is
additive and uses the existing pre-upgrade backup. Godown/category create APIs
accept optional client IDs while preserving existing omitted-ID behavior.

The runtime review also found tracked emitted JavaScript beside renderer sources.
Vite now resolves current TypeScript first, and renderer TypeScript checks cannot
emit new files into source folders. This ensures the built app includes the
current offline banner and queue controls rather than stale generated copies.

The review passed the complete disposable PostgreSQL suite, including HTTP
concurrent replay, dependencies, stock acknowledgement, receipt-write rollback,
current-role/device isolation and new-table FORCE RLS. Local SQLite tests cover
lost-response recovery after reopen, backoff/dependencies, receipt mismatch,
atomic acknowledgement failure, canonical echo retirement and recovery files
containing attempted/accepted/conflicting commands. Exact final check counts and
runtime limits are recorded in the project backlog. All 180 disposable database
tests, 33 desktop tests, 22 workspace checks/builds and shared boundaries passed.
An isolated built-Electron smoke check passed queue/conflict display, guarded
retry, recovery export and synchronized status using a synthetic IPC fixture.

The trusted commit path is ready for Phase 6 adapters. At the end of Phase 5, desktop module
screens still used online APIs; Phase 6 below replaces that path. Phase 5 infrastructure completion does not close
module offline acceptance, interactive conflict correction, shared Neon rollout
or packaged Windows/DPAPI/restart checks.

## Phase 6 — Migrate the connected modules

- [x] **OFF-028** Move Parties listing, search, global summaries, profiles, categories, custom definitions/values and shipping addresses to local repositories. Implemented and verified at code level 2026-12-08: Local Party list/search/filter/sort/page, complete summary, dated balances, profile, definitions, custom values and shipping use the portable projection over SQLite facts and overlays.
- [x] **OFF-029** Migrate supported Party changes, archive/restore and private bank metadata while preserving access restrictions and independent save/retry behavior. Implemented and verified at code level 2026-12-08: Local create/patch/opening/archive/restore and separate private bank save retain exact responses, resource-version chains and referenced definition dependencies. Grant permissions protect bank reads and writes in main.
- [x] **OFF-030** Preserve one-time Party opening restrictions and derive supported balances from complete facts; flag stale server eligibility for review on synchronization. Implemented and verified at code level 2026-12-08: Openings are counted once with signed, dated ledger facts. Invoice/revision/payment/allocation/return/cancellation history drives overdue cards. Legacy invoice item IDs now hydrate type/unit activity; original facts remain unchanged. Current server eligibility is rechecked on upload.
- [x] **OFF-031** Move Items catalogue/search, categories, pricing, tracking and Item Settings reads and supported writes to local repositories. Implemented and verified at code level 2026-12-08: Catalogue paging/search/counts, categories, Item Settings, prices, tracking and supported item lifecycle changes use local projections and durable commands. Advanced panels remain disabled as before.
- [x] **OFF-032** Move Godowns, balances, history, stock openings, adjustments, supported batch/serial actions and transfers to local repositories, preserving each command's atomic business effects. Implemented and verified at code level 2026-12-08: Local godowns, balances/history, opening/adjustment/transfer, batch setup/conversion/transfer/archive and serial opening/status retain exact integer effects. Composite item setup and transfer pairs commit atomically. General untracked transfer retains server negative-stock behavior.
- [x] **OFF-033** Move selected-business profile/catalogue reads and supported profile edits to local repositories, including visible business identity updates. Implemented and verified at code level 2026-12-08: Profile/catalogue reads and partial owner saves use local storage. The visible business name updates immediately and survives restart. Registration/business creation stays online; no settings screen or media flow was replaced.
- [x] **OFF-034** Verify each migrated online/offline flow preserves the shared screen, validation, current permission restrictions and navigation, with immediate local save and background upload. Implemented and verified at code level 2026-12-08: Portable and real-SQLite tests pass, real API upload/read comparisons pass, and the built Electron screens render offline and survive a process relaunch. Synthetic grant/encryption fixtures were used for the host UI run; packaged Windows/DPAPI and extended failure acceptance remain OFF-040–044.

Exit when every supported action mapped in Phase 1 operates through local
repositories and its success, retry and conflict paths have passed acceptance.

### Phase 6 integration and verification — 2026-12-08

`@pos/api-client` owns the portable local read/projection and mutation planner;
`@pos/contracts` owns trusted snapshot/intents, and `@pos/domain` owns exact
aggregation/outstanding calculations. Desktop main verifies the selected grant,
then reads/saves in SQLite without HTTP. Online and offline module saves use the
same transaction path. Renderer requests cannot submit SQL, files, arbitrary
record overlays, effects or dependency lists. The worker uses the existing APIs.

Cached auth configuration, enrolled-session resume and enrolled-business switching
also use the local path. Background validation/renewal holds no local-operation
lock. Scope-tagged main-process notifications refresh existing React Query views;
the current business name includes pending local edits. SQLite migration 4 adds
an overlay lookup index; existing backups, intents and encrypted receipts remain.
Legacy item calls without mutation IDs recover an existing matching saved intent
before assigning a new retry ID.

Prerequisites: apply the Phase 4/5 API migrations, configure matching root
`OFFLINE_GRANT_PRIVATE_KEY`/`OFFLINE_GRANT_PUBLIC_KEY` (`pnpm offline:keys`),
restart the API and rebuild desktop, sign in/enroll online and let bootstrap
finish. A build without the public pin cannot use the local modules. Old captures
without legacy invoice item IDs trigger a complete refresh; earlier immutable
invoice fields and pending commands are preserved. No new PostgreSQL migration
is needed for Phase 6; the API must support the opt-in legacy-item provenance capability.

Verification includes ten portable module scenarios, 36 desktop storage/access
cases, exact domain aggregation tests and 182 disposable database tests with no
skips. The database suite compares local/API dated balance/summary/catalogue
results and uploads real locally planned Party/bank/item/stock/batch/serial/price/
profile chains through the existing services. The built Electron smoke used real
IPC/SQLite and synthetic authorization/encryption, rendered Parties/Items/Godowns/
Business Settings offline, then closed/relaunched with records and five pending
commands intact. Simulated eight-day expiry preserved reading and disabled edit
controls through the shared auth permission state. All workspace checks/builds and shared boundaries passed.

Shared Neon was not modified. Real Windows DPAPI/installer/physical restart,
large-history performance and prolonged/multiple-device conflict acceptance remain
in the Phase 8 and OFF-009/044 gates after Phase 7 below. The projector currently loads the
scoped dataset to derive paged views; large-history profiling and any indexed-query
optimization must preserve identical results. Temporary host UI scripts/profiles
were removed after verification; no reference-app parity is claimed.

## Phase 7 — Resolve conflicts and recover safely

- [x] **OFF-035** Handle stale versions, duplicate identifiers, archived dependencies, shared stock changes and invalidated opening-entry eligibility. Implemented 2026-12-08: refresh current records, edit reviewed values and re-plan new commands using current versions/eligibility. Duplicate additions can receive explicit new record identities with dependent references remapped. Invalid stock/opening plans refuse resubmission; keeping downloaded values remains available.
- [x] **OFF-036** Preserve rejected commands and pause only their dependent uploads; allow unrelated eligible work to continue. Implemented and tested 2026-12-08: originals, receipts and stock/ledger rows remain immutable. Resolution covers the full unaccepted descendant branch; unrelated eligible uploads continue.
- [x] **OFF-037** Distinguish pending/conflicting local effects from server-confirmed facts in local views and recovery tools. Implemented 2026-12-08: Party, Item, Godown and profile record badges plus queue states distinguish pending, blocked, conflict and accepted-awaiting-download. Recovery displays original effects separately from downloaded values and keeps resolved history.
- [x] **OFF-038** Provide authorized refresh, reviewed resubmission and explicit resolution while preserving the original command and immutable financial history. Implemented and tested 2026-12-08: current online owner/device verification and result lookup precede an expiring preview and explicit apply. Replacement commands/effects have new identities; original commands/base versions are retained. Atomic, protected decisions survive restart and duplicate apply.
- [x] **OFF-039** Verify business switching, database restore, device recovery and application upgrades preserve queue ownership, replay identity and local records. Implemented and verified at code level 2026-12-08: scope/owner/device gates, migration 4→5, restart, audit validation and restore rollback guards pass isolated tests. Different-device resubmission is refused; recovery export is retained. Physical device replacement, Windows installation/upgrades and OS protection remain Phase 8 acceptance.

### Phase 7 integration and verification — 2026-12-08

The owner opens **Review saved changes**, inspects an original failed change and
its dependent branch, edits the displayed values, then previews either new
replacement commands or keeping downloaded values. Apply is a separate action.
Fresh downloads and server receipt checks require connectivity; list/inspection
and protected recovery export remain local. Write expiry pauses replacements,
while an online authorized owner can explicitly discard local projections.
Nothing silently overwrites confirmed facts or edits an original financial row.

Shared contracts and the portable planner/branch inspection live in common
packages. Desktop main owns owner/grant/device checks, preview caching, protected
SQLite audit and IPC. SQLite migration 5 adds append-only resolution groups and
links; it applies on opening an existing database. No new HTTP endpoint or server
migration is required beyond Phase 4/5 prerequisites. Old backups that would
remove a recorded decision are refused, preserving the current database.

Verification: five portable conflict scenarios and nine native SQLite recovery
scenarios cover stale-version chains, duplicate IDs, archived references,
invalidated opening eligibility, changed batch availability, dependent blocking,
expiry/scope/device checks, atomic rollback, preview expiry, restart/idempotence,
restore tampering/rollback protection and migration 4→5. The real server suite
passed 183 disposable PostgreSQL tests with zero skips, including reviewed
replacement upload/replay while the original conflict receipt stays unchanged.
All 22 workspace typecheck/test/build tasks and shared boundaries passed. The
built Electron app with real IPC/SQLite and synthetic signing/encryption/HTTP
fixtures completed edited review/preview/apply, dependent background upload and
resolved-history reopening after an offline process relaunch. Desktop and narrow
layouts were inspected. Task smoke scripts, synthetic keys/profile, logs and
screenshots were removed after consolidation.

The recovery editor changes existing fields/array entries; it does not add/remove
complex nested structures. If a correction cannot be represented, explicitly
keep downloaded values and use the existing module editor for a new operation.
Every replacement still receives final server validation, so another concurrent
change can produce another review. The seven-day policy, original registered
device binding and same-Windows-user protection remain. Packaged Windows/DPAPI,
long outages, physical device recovery and large-history performance remain
OFF-040–045; this phase does not close release acceptance or mobile adoption.

Exit: authorized scoped review and explicit resolution resume the valid branch
while retaining original records, effects, receipts and decisions.

## Phase 8 — Verify and release

User scope update — 2026-12-08: the user will perform the other-PC checks later
and explicitly requested completion of this verification pass. Checked items
record completion of the automated/host scope below. Deferred installed, physical
and elapsed-duration checks are retained as release dependencies in the backlog;
they have not passed. No installer or production release is claimed.

- [x] **OFF-040** Test seven-day offline reads/writes, grant expiry, clock changes, restart, reconnection and complete upload recovery. Automated daily restarts, the exact exclusive write-expiry boundary, renewal, rollback protection and preserved reads/pending work passed on 2026-12-08. Host Electron with real IPC/Windows encryption survived offline saves and abrupt exit, then reconnected and reconciled all five commands through a real disposable API. Injected clocks/connectivity were used; installed application acceptance and elapsed-duration testing were deferred by the user on 2026-12-08.
- [x] **OFF-041** Test crashes during local save, disk-full errors, lost responses, interrupted downloads, expired cursors and bootstrap recovery with pending work. Verified 2026-12-08: a new process-exit-before-commit test preserves earlier commands/facts and rolls back all interrupted effects; existing committed-exit, actual SQLite page exhaustion, lost-response lookup, staged-page/cursor failure and pending-preserving resnapshot cases pass. Real Windows encryption survived abrupt exit after window initialization. These are controlled failure tests, not physical power-loss acceptance.
- [x] **OFF-042** Test concurrent devices, cross-business/account isolation, access revocation and conflict/dependency resolution. Database and desktop tests pass for concurrent registered-device identities, tenant/actor/device/role boundaries, revocation epochs, stale grants, reviewed replacement branches and dependent blocking. Simultaneous installed Windows clients on separate PCs were deferred by the user on 2026-12-08.
- [x] **OFF-043** Run `pnpm check:shared`, `pnpm turbo run typecheck test`, affected builds and disposable-database integration tests; record failures and skipped verification accurately. Verified 2026-12-08: all 18 typecheck/test tasks, 52 desktop tests, four normal app builds/exports and 183 disposable PostgreSQL tests passed; the database suite had zero skips. Ordinary API tests still skip 17 database cases, covered by the separate run. Windows installer creation failed at the required packaged runtime check under Code Integrity policy; the user deferred its other-PC acceptance under OFF-044.
- [x] **OFF-044** Current verification pass closed with user-deferred packaged acceptance — 2026-12-08. Host Electron 39.8.10 loads native SQLite 13.2.0 and real Windows encryption reopens saved module data. Packaged `pos-desktop.exe` launch is blocked on this PC: Code Integrity event 3077 reports Enterprise signing requirements (3033 also recorded). The mandatory after-pack check remains enabled; no installer was produced and no clean installation/installed upgrade/physical reboot is claimed. User selected another Windows PC and explicitly deferred that verification while closing this pass; remaining release dependencies stay in the backlog.
- [x] **OFF-045** Verify API documentation against implemented contracts, consolidate completion evidence and deferred dependencies in the project backlog, and remove task-generated temporary artifacts. Verified 2026-12-08: grant/download/upload OpenAPI examples and shared-schema tests pass, routes match `docs/sync.md` and auth enrollment documentation, and the remaining acceptance steps are below. Findings are consolidated in the single backlog; task-only fixtures, profiles, captures and failed package outputs were removed.

Release exit remains successful packaged Windows acceptance for the included
modules with the agreed offline duration and recovery behavior. The user's
completion request closes the current verification scope and does not establish
that separate release exit.

### Phase 8 evidence and remaining release gate — 2026-12-08

Two persistent regressions cover daily offline process restarts through the
exclusive seven-day cutoff and a process exit inside an uncommitted local
transaction. The latter proves that an earlier committed command and its stock/
ledger facts survive, interrupted effects disappear, and the same command can
subsequently be saved. Existing disk-full and download/upload failure tests remain.

The host acceptance run used the actual built desktop main/preload, renderer IPC,
Windows `safeStorage`, native SQLite, a synthetic account and a real API against
disposable PostgreSQL with a non-superuser/non-BYPASSRLS role. Transport interception
controlled connectivity without changing the machine's network. A Party, Item
with 1.250 opening stock, Godown and business-name change produced five local
commands offline. Abrupt process exit and offline relaunch retained all five.
Reconnect uploaded/reconciled them; a separate HTTP client and tenant-scoped SQL
found exactly one Party, and local stock remained 1.250. This is host Electron
acceptance, not acceptance of the installed packaged executable or the Web UI.

Package inspection found unnecessary Turbo logs and TypeScript incremental caches;
the Windows file filters now exclude them, including workspace dependencies.
The archive was also checked for root environment files, scratch files, signing
private key, JWT secret and database URL; the public verification pin is required.
No application policy, global configuration, root environment or shared Neon data
was changed. Production rollout of Phase 4/5 migrations/keys remains a separate
target-specific action. Large-history performance, a real elapsed outage,
physical replacement-device recovery and installer signing/distribution remain
release dependencies in the project backlog.

### Acceptance on the other Windows PC

Use the current working-tree changes and an isolated test business/API. The API
must have the generated/manual migrations listed in `docs/sync.md`, matching
offline signing keys, and an address reachable from that PC. In that checkout's
single root `.env`, set `DESKTOP_API_URL` and the API's public
`OFFLINE_GRANT_PUBLIC_KEY`; keep the private key on the API machine.

1. From the repository root run `pnpm install --frozen-lockfile`,
   `pnpm --filter desktop test:native` and `pnpm --filter desktop build:win`.
   Keep the packaged SQLite check enabled. A successful build should produce
   `apps/desktop/dist/desktop-0.0.0-setup.exe` at the current version.
2. Install under a fresh Windows test profile, launch, sign into the test owner
   account, select the test business and wait for its initial download to finish.
   Record Windows/app versions and whether installation/native loading succeed.
3. Disconnect that PC. Create a clearly named test Party, edit its contact/custom/
   shipping details, create an Item with opening stock, create a Godown and make
   a supported transfer/adjustment. Edit the business name. Check local values
   and pending states immediately, then close/reopen and restart Windows while
   disconnected. Confirm the same records, quantities and pending work remain.
4. Reconnect, wait for synchronized status and refresh a separate client for the
   same test business. Confirm one Party/Item/Godown per saved identity and exact
   stock/profile values. Inspect corresponding API/database records with tenant
   scope. Record any conflict/error instead of treating pending as synchronized.
5. With two installed clients, make conflicting edits to the same test Party and
   independent edits elsewhere. Verify unrelated uploads continue, explicit owner
   review resolves the selected branch and both clients converge. Verify another
   test business/account cannot see the first scope's pending/private data; test
   known revocation using authorized test memberships.
6. If a prior installer is available, save pending test work in it, upgrade to the
   new installer and repeat reopen/sync checks. Record the exact old/new versions.
   Without a prior installer this installed-upgrade gate stays open. Report build,
   install, offline restart, reconnect, two-PC conflict and upgrade results before
   clearing the deferred release dependencies or approving release.

## Related guides

- [Shared-code responsibilities](../../../docs/shared-code.md)
- [Desktop integration](../../../docs/desktop-shared-ui.md)
- [Authentication and desktop sessions](../../../docs/auth-development.md#desktop-integration)
- [Parties API](../../../docs/parties.md)
- [Inventory and godown API](../../../docs/inventory.md)
- [Business profile API](../../../docs/business-profile.md)
