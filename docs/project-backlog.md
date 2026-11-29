# Project module backlog — remaining work

Updated: **2026-11-29, Asia/Kolkata**.

This is the single backlog for all modules. It records open implementation,
product decisions and verification gaps. An implemented API does not establish
myBillBook parity, frontend integration or production readiness. Statuses below
refer to the remaining scope only. Completed work is removed from active tasks;
its contract and useful reference findings stay in the existing module guides.

## Important backend work and recommended order

1. **Item mutation safeguards — INVENTORY-WEB-03.** Align item create/update/delete
   authorization with owner-only inventory writes. Add safe mutation replay and
   delete version checks. Tenant isolation exists; frontend owner gating alone
   cannot enforce the backend write policy. This is separate from the deferred
   granular role-permissions project.
2. **Database connection resilience — WAUTH-05.** Handle idle pool errors and
   verify recovery after connection loss. Graceful shutdown already exists.
3. **Edit-aware sales invoice preview — TXN-13.** Preview a replacement invoice
   using released original stock and replaced credit exposure, without saving.
   Saving restricted unpaid sales edits already performs these checks.
4. **Item and party reports — Items INV-07, PART-02, TXN-05.** Item Sales,
   Party-wise Item Sales/Purchases, stock valuation and business-wide party
   To Collect/To Pay summaries. Reuse existing posted transactions and movements.
5. **Purchase workflow gaps — PUR-01.** Research the remaining purchase-specific
   behavior and extend the existing posting/returns APIs; do not rebuild the core.
6. **Payment adjustments and standalone notes — TXN-02/03/06.** Settlement
   discounts, write-offs, allocation changes, opening corrections and standalone
   credit/debit notes need explicit append-only accounting rules.

This is a recommendation, not authorization to implement every task. PDF/CSV,
imports, provider lookups, reminders, fiscal integrations and mobile sync remain
open below. Media and granular permissions retain the user's explicit deferral.

## Implemented foundation to reuse

| Module                          | Existing backend capability                                                                                                                                                                                                                    | Current guide                                                                                               |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Authentication/business/account | Development phone/password signup and sessions; create/switch business; versioned selected-business profile; account profile                                                                                                                   | [Authentication](auth-development.md), [business profile](business-profile.md)                              |
| Settings and users              | Invoice and Item Settings persistence; bank metadata and local UPI QR; 14 Manage Users operations with owner guards, audit and online revocation                                                                                               | [Invoice Settings](invoice-settings.md), [Manage Users](manage-users.md), [bank accounts](bank-accounts.md) |
| Parties                         | Master CRUD/archive/restore, categories, shipping, private bank metadata, stable custom definitions/values, one-time opening, credit settings and page-row balances                                                                            | [Parties](parties.md)                                                                                       |
| Items/inventory/godowns         | Product/service, category, SKU, description, online-store preference, alternate units, default discounts, dummy image, custom fields, batch/serial setup; stock history/adjustments, godowns, transfers, batch actions and serial availability | [Inventory](inventory.md)                                                                                   |
| Financial transactions          | Sale/purchase posting; split initial payments, Payment In/Out, advances and allocations; linked returns and append-only cancellation; party history, running balance, statements, outstanding/ageing and credit enforcement                    | [Transactions](transactions.md)                                                                             |
| Invoice pricing and edits       | Shared GST/discount/charges/rounding; batch/serial/godown/alternate-unit allocations; wholesale/party pricing; new-invoice preview; server list filters/sort/full-match totals; restricted unpaid sales revisions and immutable history        | [Transactions](transactions.md), [inventory](inventory.md)                                                  |
| Development setup               | Selectable Docker services, shared Neon, single root environment with server/public projections                                                                                                                                                | [Docker](docker-development.md), [Neon](neon-development.md)                                                |

Completed IDs retained only for traceability: **WAUTH-01, WAUTH-02, WAUTH-03, WAUTH-06, WAUTH-07,
WBIZ-01, WBIZ-02, USERS-12, PART-01, TXN-01, TXN-04 and ROLLOUT-02**.
Mixed tasks below retain only their unfinished portion. Signup migration 0010,
account migration 0015 and invoice revision migration 0023 are not outstanding
shared-Neon rollout tasks. Earlier build/CORS/Docker failures are not current
blockers solely because a historical note mentioned them.

## Business and Account Settings

| ID       | Status                          | Remaining scope                                                                                                                                                               |
| -------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MEDIA-01 | Deferred by user                | Business logo, seller signature and item image uploads/storage. Keep dummy media until the separately authorized AWS S3 work; no fake upload claims.                          |
| BIZ-01   | Decision / verification         | Stronger GSTIN checksum/PAN/state rules and provider verification. Basic format and state consistency exist; decide actual product requirements before tightening validation. |
| BIZ-02   | Pending                         | Government e-invoice/e-way enablement, provider configuration and behavior; tracked with FISCAL-01.                                                                           |
| BIZ-03   | Pending                         | TDS/TCS configuration and effects; tracked with FISCAL-02.                                                                                                                    |
| BIZ-04   | Research then build             | Financial-year close: date locks, carry-forward, correction/reopening policy and retries.                                                                                     |
| BIZ-05   | Research then build             | Tally export mappings, date ranges, file formats, authorization and lifecycle.                                                                                                |
| BIZ-06   | Decision / research             | Business deletion/closure/recovery, owner checks and retention of immutable financial history.                                                                                |
| BIZ-07   | Deferred remainder              | Detailed staff permissions only; staff management is implemented. See USERS-05/08.                                                                                            |
| BIZ-08   | Decision then build             | Plans/entitlements, business counts and staff seat limits. Centralize policy instead of hard-coding UI restrictions.                                                          |
| BIZ-09   | Product decision                | User-facing settings change-history API. Attribution and sync events exist; these are not a complete settings audit screen/API.                                               |
| ACCT-01  | Client / reference verification | Account profile GET/PATCH and web form exist. Desktop/live acceptance and reference write capture remain unverified.                                                          |
| ACCT-02  | Deferred                        | Subscription/referral APIs and upgrade/payment/entitlement behavior.                                                                                                          |
| ACCT-03  | Deferred                        | Account billing history, authenticated receipt downloads and ownership checks.                                                                                                |
| ACCT-04  | Deferred                        | Support/suggestion delivery and destination.                                                                                                                                  |

## Invoice Settings and document output

The legacy IDs **INV-01 through INV-08 occur in two module sections**. Always
qualify them as **Invoice Settings INV-xx** or **Items INV-xx**; do not merge the
unrelated tasks. Settings APIs persist preferences; they do not render documents.

| ID (Invoice Settings) | Status                 | Remaining scope                                                                                                                                                                  |
| --------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| INV-01                | Research then build    | Custom theme editor: theme schema, ownership, revisions, save/select and renderer integration.                                                                                   |
| INV-02                | Research then build    | Overlay/theme store assets, selection, expiry and automatic application. Captured keys alone do not prove these rules.                                                           |
| INV-03                | Deferred research      | AI styling provider, bounded output, image input, limits, errors, undo and saved result.                                                                                         |
| INV-04                | Reference verification | Advanced layouts and serialization-description controls, including actual output and column interactions.                                                                        |
| INV-05                | Reference verification | Distinguish invoice, business, party and item custom fields; verify reference CRUD, limits and rendering. Reuse existing POS definitions rather than creating duplicate systems. |
| INV-06                | Pending                | Historical item/party invoice price queries and selection. Wholesale/party price books already exist and are a different feature.                                                |
| INV-07                | Deferred dependency    | Logo/signature rendering and asset lifecycle depend on MEDIA-01 and DOC-01.                                                                                                      |
| INV-08                | Research then build    | Sharing/theme/image/overlay behavior beyond saved preferences, with authorization and expiry.                                                                                    |

| ID       | Status           | Remaining scope                                                                                                                                                                                                    |
| -------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| DOC-01   | Pending          | Actual invoice PDF/layout renderer, historical seller/payment/terms snapshots and document delivery. The existing calculation preview is not a PDF preview.                                                        |
| DOC-02   | Partial          | Remaining display-setting consumers, free quantity and item-image output. Alternate-unit, batch/serial, purchase pricing and party financial APIs already exist; connect their snapshots to output where relevant. |
| PRINT-01 | Deferred by user | Thermal settings/output and printer acceptance: Compact/Advanced/Simple/Classic, 2/3-inch widths and margins.                                                                                                      |
| PRINT-02 | Partial          | Barcode preferences beyond browser-local storage, MRP data/behavior, label geometry, hardware scanner/printer and native acceptance. Local barcode UI is not backend persistence.                                  |

Retained print observations: 50×25 and 38×25 labels displayed two per row,
100×50 one per row; up to six text fields, including Business Name, Item Code,
Item Name, MRP and Selling Price. A captured font size of 22 is one example,
not a verified range. See [Invoice Settings](invoice-settings.md) for settings mappings.

## Manage Users — investigation and implementation backlog

Detailed permissions remain deferred by user. Existing owner checks and online
revocation must continue to work while that project is deferred. The retained
reference permission matrix lives in [Manage Users](manage-users.md).

| ID       | Remaining scope                                                                                                                                                      |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| USERS-01 | Reference large lists, role/plan differences and client acceptance; list API exists.                                                                                 |
| USERS-02 | Automatic invitation SMS/email delivery and successful reference invitation/acceptance capture; manual capability delivery already works.                            |
| USERS-03 | Reference edit locks/global account identity boundaries and client acceptance; member name/email/role mutations exist.                                               |
| USERS-04 | Ownership transfer/recovery policy and reference revoke/re-add checks; POS protected-owner handling and revoke/re-add exist.                                         |
| USERS-05 | Deferred granular role/action/data visibility rules. Stored role labels do not enforce the full reference matrix.                                                    |
| USERS-06 | CA report consent, entitlement, report scope, scheduling and delivery; ordinary accountant invitations exist.                                                        |
| USERS-07 | Cross-module financial/settings activity feed, missing filter/search/sort behavior and producers; immutable management audit already exists.                         |
| USERS-08 | Deferred cross-module authorization and denied-path tests, including reports/sync visibility. Item CRUD's existing-policy gap remains urgent under INVENTORY-WEB-03. |
| USERS-09 | Client/offline cache invalidation and in-flight access limits; next-request live membership/session-epoch revocation exists.                                         |
| USERS-10 | Production verified enrollment and recovery; reuse AUTH-SIGNUP-02.                                                                                                   |
| USERS-11 | Seat counting/plan-limit policy and enforcement; replay/version/audit/sync safety for management mutations already exists.                                           |
| USERS-13 | Web/mobile/desktop adapters, actual invite delivery workflow and role/platform acceptance; backend integration tests do not prove these.                             |

## Parties

| ID      | Status                            | Remaining scope                                                                                                                                                                                                                                                                     |
| ------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PART-02 | Backend / verification            | Business-wide To Collect/To Pay/overdue summaries, balance-direction filtering and balance sorting. `includeBalance=true` returns current page-row balances already; name/phone search, type/category filtering and name/createdAt sorts exist. Verify large pages and UI adoption. |
| PART-03 | Reference verification            | Category duplicate/case/whitespace, archive/assignment/concurrency/platform behavior. POS category CRUD/counts and active-name uniqueness already exist.                                                                                                                            |
| PART-04 | Reference verification            | Shipping address edit/remove/limits and copy-versus-link behavior; POS versioned address replacement/defaults and invoice snapshots already exist.                                                                                                                                  |
| PART-05 | Partial                           | Opening corrections/settlements after financial history. Opening create/one-time add, dated balance and sales credit enforcement exist. Reference month/week display conversion and edge cases still need acceptance.                                                               |
| PART-06 | Reference / provider verification | Bank clear/create failure semantics, IFSC/UPI validation/ownership if required. POS private bank metadata read/save/clear exists; metadata is not a verified account.                                                                                                               |
| PART-07 | Partial                           | Greeting scheduling/providers/consent/opt-out and reference custom-field limits/default visibility/rename wires. Stable POS definitions/values exist.                                                                                                                               |
| PART-08 | Research then build               | GST/pincode provider lookup: valid, invalid, not-found, outage and shared state mapping. Reference pincode 200/400 was observed; full provider integration is absent.                                                                                                               |
| PART-09 | Adjacent workflows / verification | Quotation, order, challan, proforma and standalone note links; verify remaining type/status/date behavior. Sales/purchases/payments/linked returns, party history and balances already exist.                                                                                       |
| PART-10 | Partial                           | Item reports and historical data backfill. Statements, outstanding and ageing for posted invoices already exist; reuse TXN-05/07.                                                                                                                                                   |
| PART-11 | Pending                           | CSV/PDF exports and provider-backed reminders, delivery/retry/consent tracking. Reference manual WhatsApp test is not a POS notification service.                                                                                                                                   |
| PART-12 | Research then build               | Nonempty bulk import jobs, row validation, duplicates, partial errors, limits, retries and commit/status. Empty reference job does not prove import behavior.                                                                                                                       |
| PART-13 | Adjacent / unverified             | SharedLedger portal/link authorization, loyalty and virtual-account/collection workflows.                                                                                                                                                                                           |
| PART-14 | Deferred / client verification    | Granular permissions, mobile offline synchronization and other-role/platform checks; coordinate USERS-05/08 and CLIENT-02.                                                                                                                                                          |
| PART-15 | Cleanup / verification            | Reference Save & New, lifecycle/server-error checks and authorized fixture cleanup. Main synthetic party is already deleted; category, custom definition and reminder fixture remain. See fixture record in parties guide. No deletion is authorized by this documentation cleanup. |
| PART-16 | Client acceptance                 | Desktop adapter is wired; packaged Windows/live API financial views and retry/error acceptance remain unverified.                                                                                                                                                                   |

See [Parties reference findings](parties.md#retained-mybillbook-reference-findings)
for confirmed vendor endpoints, report fields, sample exports and fixture status.

## Items, Inventory and Godowns

| ID (Items) | Status                 | Remaining scope                                                                                                                                                                                                                                                                                                                          |
| ---------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| INV-01     | Partial                | Server-side catalogue search/filter/pagination and reference uniqueness/limits. Existing API list is unbounded; SKU, category, product/service, description, dummy image, custom fields and online-store preference are implemented. Actual online-store publishing/barcode behavior is separate.                                        |
| INV-02     | Partial / verification | Wider pricing precedence, manual override, historical price selection, tax-flag changes, repeated-line thresholds and precision. Alternate-unit voucher conversion, default discounts and wholesale/party preview selection already work. POS primary quantities have three decimals; do not silently accept finer reference quantities. |
| INV-03     | Partial / verification | General tracked-stock adjustment workflows, effective-date and negative-stock parity. Existing untracked openings/adjustments, batch opening/actions, serial opening and stock ledger are implemented.                                                                                                                                   |
| INV-04     | Partial / verification | Structured godown street/state/pincode/city versus current free-text address; enable/disable/legacy-stock policy and plan limits. Existing Main Godown, lifecycle checks and default behavior are implemented.                                                                                                                           |
| INV-05     | Partial / verification | Transfer edit/cancellation/reversal lifecycle, replay races, alternate-unit transfer workflow and negative-stock policy. Untracked multi-line transfers, batch transfers and invoice allocation/reversals exist. Do not copy an accepted reference negative-stock transfer as a universal POS rule.                                      |
| INV-06     | Partial / verification | General batch adjustments, serial transfer/adjustment, tracking-mode transitions, identifier reuse and expiry policy. Batch CRUD/archive/write-offs, prices/tax flags, location balances and serial invoice/return/cancel management exist.                                                                                              |
| INV-07     | Pending                | Item Sales, Party-wise Item Sales/Purchases, Rate List, Stock Summary/valuation, IMEI/Serial reports and report exports. Basic stock balance/history/low-stock reads exist. Verify purchase/sales with/without-tax valuation, negative stock, as-of reconciliation and profit cost basis.                                                |
| INV-08     | Partial                | Item Settings consumers: valuation, scheduled expiry alerts, MRP data/discount/barcode behavior; bulk item create/edit/GST import and platform/plan parity. Settings/custom-field APIs and wholesale/party-price preview consumers exist. Saving a toggle is not implementing its downstream feature.                                    |
| INV-09     | Client acceptance      | Packaged Windows/live fixture verification of catalogue, categories, settings, stock and godowns. Offline inventory, printing and unfinished reports remain separate.                                                                                                                                                                    |

| ID               | Remaining scope                                                                                                                                                                                                                                            |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| INVENTORY-WEB-01 | Wire the existing item fields/typed client and error handling where not yet adopted; live form/search acceptance. Do not request new APIs for catalogue fields that already exist. Backend pagination/search is Items INV-01.                              |
| INVENTORY-WEB-02 | Tracked-item UI acceptance/adapters, report/bulk consumers, warehouse lists and multi-line transfer UI. Batch/serial setup and stock APIs exist; current screen limitations are not missing backend data management.                                       |
| INVENTORY-WEB-03 | **Backend safety:** item create/update/delete lack the owner guard used by other stock writes. PATCH has a version check but lacks replay; DELETE lacks base-version/replay checks. Add consistent policy, atomic replay/sync and denied/race/retry tests. |

Reference observations and fixture provenance live in
[Inventory reference findings](inventory.md#retained-mybillbook-reference-findings).

## Sales, purchases and financial transactions

| ID       | Status                   | Remaining scope                                                                                                                                                                                                                                                             |
| -------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TXN-02   | Partial                  | Payment settlement discounts/write-offs and allocation management/reversal without rewriting history. Payment In/Out, advances, initial split payments and later allocations already work.                                                                                  |
| TXN-03   | Partial                  | Standalone credit/debit notes and exchange flows. Linked partial/full sales and purchase returns already work.                                                                                                                                                              |
| TXN-05   | Partial                  | Item and party-wise item reports. Party transaction history, balances, statements, outstanding and ageing already work. Coordinate Items INV-07.                                                                                                                            |
| TXN-06   | Partial                  | Append-only opening corrections/settlement workflows. One-time opening before accounting activity is implemented.                                                                                                                                                           |
| TXN-07   | Data decision            | Review legacy accounting/backfill needs and reconciliation before importing history. Shared migration rollout through 0023 is verified; it is not waiting on this task.                                                                                                     |
| TXN-08   | Client / sync            | Mobile offline save/outbox/bootstrap/push, snapshot materialization and device acceptance; client work must reuse existing shared contracts/calculations.                                                                                                                   |
| TXN-09   | Reference verification   | Remaining financial save/cancel/allocation wires, paid/cancelled/returned edit behavior, caps, provider/fiscal restrictions and role/platform differences. Existing controlled UI observations do not prove every server rule.                                              |
| TXN-10   | Client integration       | Adopt implemented server search/status/overdue/sort/full-match summary in invoice lists. Bulk download, quick settings and mobile row workflows remain separate.                                                                                                            |
| TXN-11   | Client integration       | Connect invoice editor selection, numbering, shared calculations, preview and posting. Backend exists; frontend ownership remains with teammates.                                                                                                                           |
| TXN-12   | Partial                  | Integrate revision/history APIs, version conflicts, blockers and return-to-detail after save. Broader edits (paid/returned invoices, purchase edits, party/date/number changes) need separate accounting rules/research. Restricted unpaid sales revisions are implemented. |
| TXN-13   | Pending                  | Edit-aware preview: identify the original invoice/version, exclude its superseded stock/credit effects, validate its replacement and return calculations/errors without writes. Existing new-invoice preview cannot correctly preview every edit.                           |
| TXN-14   | Pending / scope decision | Duplicate-to-draft and persistent draft lifecycle. Copy editable input, reset paid/allocation/identity fields and perform no financial posting until explicitly saved. Reference duplicate draft was observed, not submitted.                                               |
| PUR-01   | Research then extend     | Complete purchase-specific workflow/validation (including supplier bill identity/duplicate handling), edit support and UI needs. Existing purchase posting, godown/batch/serial receipts, original-linked returns, payments and reversals must be reused.                   |
| SALES-01 | Research then build      | Recurring invoices: schedule/timezone, numbering, term snapshots, job ownership, failures, cancellation and retries. Reference repeat controls alone are not a verified scheduler contract.                                                                                 |
| SALES-02 | Research then build      | OCR/Mira-style file import, review/matching and validation. Reference upload accepted PDF/JPG/JPEG/PNG up to 5 MB; successful extraction/posting is unverified.                                                                                                             |
| SALES-03 | Pending                  | Invoice profit/cost analysis and historical cost basis, coordinated with inventory valuation. A reference sample is not a verified valuation algorithm.                                                                                                                     |
| FLOW-01  | Adjacent modules         | Quotation/estimate, sales/purchase orders and delivery challan/proforma lifecycle and conversion. Research before implementation; preserve quantity fulfillment and snapshot links.                                                                                         |
| BANK-01  | Adjacent module          | Expenses and full cash/bank transaction ledger, transfers, reconciliation, opening corrections and provider-confirmed collections. Existing bank metadata/static UPI QR is not payment execution or a bank ledger.                                                          |

The existing signed party ledger is not a complete balanced general ledger.
Provider refunds, bank transfers and government submissions are not implied by
bookkeeping entries. Reference pricing/edit observations are retained in
[Transactions](transactions.md#retained-mybillbook-reference-findings).

## Fiscal and wider reference verification

| ID        | Remaining scope                                                                                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FISCAL-01 | e-Invoice/e-Way provider registration, eligibility, IRN/QR, export/reverse-charge/e-commerce GSTIN rules and output/cancellation. Displaying an e-way number is not generation. |
| FISCAL-02 | TDS/TCS effective rules, settings enforcement, calculations, posting and reporting.                                                                                             |
| FISCAL-03 | Establish the meaning/effective applicability of captured `add_kerela_cess`; do not derive rules from its name.                                                                 |
| FISCAL-04 | Foreign currency exact scaling, rate source/effective date, snapshots and accounting.                                                                                           |
| FISCAL-05 | Legacy `new_calculation_used`/`invoice_level_discount_applied` semantics and wider rounding parity. Current shared versioned invoice pricing already exists.                    |
| VERIFY-01 | Business profile conditional validation, state mapping and limits beyond the tested save/restore.                                                                               |
| VERIFY-02 | Isolated field/theme/custom-column writes and resulting documents. Capture only remaining unverified controls; retain existing settings mappings.                               |
| VERIFY-03 | Terms in other nine document types, clear/empty/fallback and output. POS supports ten document IDs already.                                                                     |
| VERIFY-04 | Successful reference seller-bank/QR lifecycle wires and output. POS metadata/QR APIs are independently tested; reference evidence gaps are not missing CRUD.                    |
| VERIFY-05 | Other staff roles, plans and Android/Windows behavior. One premium web session cannot prove all-platform parity.                                                                |
| VERIFY-06 | Actual PDF/thermal/barcode output and payment-app QR scan acceptance. Generating/scanning a QR is never payment confirmation.                                                   |

Captured settings also exposed adjacent loyalty earn/burn, online-store ordering/
delivery/stock visibility, CA report sharing and payment-provider flags. These
are reference feature leads, not implemented capabilities or complete contracts;
cover them under PART-13, USERS-06, BANK-01 and the relevant future module.

## Frontend and platform acceptance

These are integration/manual checks, not claims that their backend APIs are
missing. Coordinate with the UI owners before editing their screens.

| IDs                                       | Remaining scope                                                                                                                                                                                                                  |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AUTH-SIGNUP-01, WAUTH-04                  | Remaining signup/browser/accessibility acceptance. Mock development signup is implemented; stale Docker and migration blockers are removed. Broader Firefox/Safari and production enrollment are separate.                       |
| DAUTH-01, DAUTH-03                        | Packaged desktop signup/login/restore/logout and business-switch acceptance; online adapters exist.                                                                                                                              |
| DAUTH-02                                  | Offline workspace unlock and tenant-local state policy.                                                                                                                                                                          |
| WUI-AUTH-01, WUI-BIZ-01                   | Real API/populated-data visual acceptance of redesigned auth and business forms.                                                                                                                                                 |
| WBIZ-03                                   | Client gating for remaining capabilities, known-State clearing behavior and proper unsupported actions; backend work is linked under BIZ/FISCAL/MEDIA.                                                                           |
| DBIZ-01, DBIZ-02                          | Desktop profile/create/select, encrypted recovery, lost responses and reload acceptance.                                                                                                                                         |
| WUI-SURFACE-01, WUI-NAV-01, WUI-LAYOUT-01 | Narrow/mobile/laptop/wide populated-data layouts, switching/logout, mutation/error flows and packaged Windows. Earlier stubbed browser checks do not replace live acceptance.                                                    |
| UX-LOAD-01                                | Loading/empty/error/submit behavior as live modules are wired; preserve drafts and retries. Historical Docker denial is not an outstanding backend blocker.                                                                      |
| CLIENT-01                                 | Settings integration: selected-business tokens, defaults/null, catalogs, version conflicts and replay; teammates own these screens. Verify their current work before labelling it absent.                                        |
| CLIENT-02                                 | Tenant-isolated local state, bootstrap/sync materialization, mobile outbox/push and offline snapshots. Backend currently has sync pull, not the full push loop. Mobile billing reads local SQLite; web scope is offline reading. |

## Infrastructure and production readiness

| ID             | Status                            | Remaining scope                                                                                                                                                                                                               |
| -------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WAUTH-05       | Backend safety                    | `pg.Pool` lacks an idle-error listener. Reproduce loss/reconnect and prove safe health/recovery behavior; do not blindly retry financial writes. SIGINT/SIGTERM shutdown and pool closing already exist.                      |
| AUTH-SIGNUP-02 | Required before production signup | Choose verified enrollment/recovery/delivery. Static development code `123456` is not phone ownership verification. Password authentication may remain a production choice; the missing piece is trusted enrollment/recovery. |
| ROLLOUT-01     | Per-target release work           | Apply/check migrations and restricted roles on each new target, reconcile legacy data and retain recovery policy. Existing shared Neon rollout through 0023 is complete.                                                      |
| NEON-01        | Data decision                     | Decide whether historical local data needs a reviewed migration; preserve volumes and never reset shared data.                                                                                                                |
| NEON-02        | Team administration               | Individual teammate invitations and secure restricted runtime access; require actual authorized recipients. No owner credentials in clients.                                                                                  |
| NEON-03        | Before customer use               | Separate development/test/production lifecycle, backup/restore and release policy. A testing branch called production is not proof of production readiness.                                                                   |
| NEON-04        | Device verification               | Actual mobile/emulator and packaged desktop end-to-end verification with shared Neon, including local SQLite/client boundaries.                                                                                               |

Most recent recorded backend verification (prior implementation, **not rerun for
this documentation cleanup**): 140 database integration tests with zero skips,
47 contract tests, 37 domain tests and 22 workspace tasks passed. Migration 0023
was applied/rerun on a disposable Neon clone and shared Neon; 26 FORCE-RLS tables
and append-only revision protection were checked. Two older unmatched database
journal entries were preserved, not deleted. Temporary clone/artifacts were
removed. See [Neon guide](neon-development.md) and [transactions](transactions.md).

## Retained product and release requirements

These requirements replace the old October blueprint's proposals. They are open
scope/acceptance criteria, not proof of implementation or a new release commitment.
Current shared contracts, integer units, selected runtimes and platform boundaries
supersede the blueprint's earlier alternatives. Applicable earlier tasks remain
linked instead of maintaining a second screen backlog.

| ID          | Remaining scope / acceptance                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| COUNTER-01  | Hold/resume and durable drafts, scan/SKU/name search, compatible-line merging, tender/change and split payments, shift readiness and keyboard-only checkout. Reuse existing posting/calculation APIs. Confirm pilot scope; browser remains back-office, offline cashier flows belong to mobile/desktop.                                                                                                                                                                            |
| ALIAS-01    | Product versus action aliases: scope/precedence, normalization, barcode collisions, inactive targets, uniqueness, versioned distribution and import preview. Actions inherit command permissions/confirmation and never execute user scripts. Lookup order and shortcuts are proposals to validate.                                                                                                                                                                                |
| STOCK-01    | Physical counts concurrent with sales, in-transit dispatch/receipt, sellable/damaged/quarantined returns and location-specific reorder policy. These extend current atomic transfers/movements; approve semantics before changing their contracts.                                                                                                                                                                                                                                 |
| CASH-01     | Register/operator/location sessions, opening float, cash tender/change, cash movements, refunds, handover and counted-close variance. Unknown payments/rejected sales remain visible; unresolved sessions need an explicit provisional-close policy. Coordinate BANK-01.                                                                                                                                                                                                           |
| RECOVERY-01 | Bounded mobile/desktop offline grants/actions, tax/price freshness, outage/retention limits and storage quota failure. Require explicit policy for offline credit, discounts, returns/refunds and transfers; disconnected revocation cannot be immediate. Preserve unsent work on logout/switch and resnapshot. Coordinate CLIENT-02/TXN-08.                                                                                                                                       |
| RECOVERY-02 | Bootstrap/cursors/tombstones, transactional local delta application, one queue coordinator/lease, command dependencies, schema versions and canonical-payload-bound replay. Define replay retention, expired cursors, device generations after restore, safe status lookup and recovery export/import. Test clock skew, lost responses, crashes, expired/revoked devices and resnapshot with unsent invoices. Existing pull/replay paths are a foundation, not this complete loop. |
| RELEASE-01  | Old/new client-server compatibility, additive migration/replay windows, safe application updates and local-schema rollback limits. Validate native/Windows packaging, exclude mock adapters from production, partition secrets/data and require affected-consumer CI checks. Web authenticated caching stays read-only and tenant-scoped.                                                                                                                                          |
| RELEASE-02  | Define server-accepted versus unsent-device recovery point/time objectives, backup/restore drills, encrypted recovery access, incident ownership and audit retention. Test sale rejected after cash/goods collection, lost acknowledgement and printer failure without charging twice. Redact sensitive evidence/logs.                                                                                                                                                             |
| PERF-01     | Agree reference hardware/workload and measure p95 search/cart/local commit separately from network/provider/printing. Historical 150/100/500 ms budgets were proposals, not measured guarantees. Cover large catalogues, outbox/storage thresholds and long sessions without sacrificing durability.                                                                                                                                                                               |

Before real customer rollout, nominate owners/reviewers for scope, numbering and
financial-year rollover/device restore, supported GST/non-GST modes, negative
stock, provider-confirmed payments/refunds, offline grants, compatibility and
recovery. Do not treat nil-rated, exempt, unregistered and non-GST supplies as one
universal zero-tax mode. Finance-approved fixtures and current applicable rules
are needed for enabled document types. Static QR/cash bookkeeping does not
implement provider callbacks: authenticate/deduplicate callbacks and reconcile
out-of-order states when BANK-01 is implemented. Track refund amounts separately
from linked return quantities and limit both cumulatively.

## Rules for maintaining this backlog

- Keep stable IDs and explicit remaining scope. Remove completed active rows;
  retain a short completion reference and useful facts in existing module guides.
- Search shared packages and existing endpoints before implementing. Reuse
  contracts, calculations and typed clients; do not duplicate business rules.
- Every changed API ships matching Swagger, frontend workflow/field/error examples
  and appropriate verification in the same change.
- Separate observed reference behavior, POS policy, proposed design and unverified
  cases. UI success, network evidence, database tests and platform checks prove
  different things; do not claim complete parity from one of them.
- Keep original user-supplied captures private/ignored and untouched. Consolidate
  useful findings before deleting task-owned temporary captures/notes. Record
  their provenance and deletion; an evidence ID/hash is not an available capture.
- Never run destructive verification fixtures against shared production data.
  Documentation cleanup does not authorize account changes, sending reminders,
  deleting fixtures, committing or pushing code.
