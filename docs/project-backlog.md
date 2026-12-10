# Project module backlog — remaining work

Updated: **2026-12-08, Asia/Kolkata**.

This is the single backlog for all modules. It records open implementation,
product decisions and verification gaps. An implemented API does not establish
myBillBook parity, frontend integration or production readiness. Statuses below
refer to the remaining scope only. Completed work is removed from active tasks;
its contract and useful reference findings stay in the existing module guides.

## Desktop Web Parity — 2026-12-08

User-approved roadmap: include every implemented Web screen; port session demos
before their later API completion; issue numbered operational invoices offline.
Account/user management and live store actions require a connection. Reuse the
OFF foundation, retaining its Windows acceptance limitations. A source audit at
cc7b023 found shared desktop demos, live online account/users/Staff adapters,
advanced offline Inventory and barcode/Low Stock routes already implemented.
Phases 3–8 are now complete at code level; Phases 1/2 remain partial.
The financial foundation and live desktop Sales screens are implemented; offline
Staff and merchant screens remain open. See the user-requested [integration plan](../apps/desktop/docs/new_integration_plan.md).

The user approved explicit owner review for financial conflicts before financial
writes are implemented: preserve issued numbers/original commands/history, pause
affected dependencies and revalidate server stock/credit/payment/return eligibility.
Never silently renumber, overwrite or discard an issued financial document.
DWP-018–022 now implement this policy in the local planners, native issuance, server upload and owner review; Phase 6 (2026-12-09) wires the production Sales screens to them.
Staff stale versions, attendance/settings changes and linked-membership conflicts
were discussed on 2026-12-09: all Staff writes offline, owner review for stale versions, offline enrollment kept within 7 days, linked staff marks + first pay only (DWP-030/031 implemented).

### Phase 1 — Shared navigation and integration foundations
- [x] **DWP-001** Record the live/preview/unavailable/already-integrated matrix. Source matrix refreshed on 2026-12-08 against cc7b023 and the current adapters; live, demo and unavailable behavior are distinguished.
- [x] **DWP-002** Add canonical routes and legacy aliases; meaningful unavailable states. Done 2026-12-09: all Web destinations, including Sales and merchant routes, are routed; `route-parity.test.ts` passes with only documented Web-only exceptions.
- [x] **DWP-003** Share portable workflows/presentation and update existing Web consumers. Existing shared demo models/screens, printing controls and named clients are reused. New financial read contracts/projectors are shared; Web invitation preflight uses the same helper.
- [x] **DWP-004** Add validated, scoped IPC for additional named module operations. Scoped named account/users/bank/store operations, financial read/preview/issue/history IPC and the local `staffRequest` IPC (DWP-030) exist.

### Phase 2 — Existing Web demos on desktop
- [x] **DWP-005** Manual Quotation list/editor/detail/history/duplicate/demo conversion. Shared QuotationPage/provider supplies list/editor/detail/history/duplicate and demo conversion. Session data resets with account/business scope and never enters the real queue.
- [x] **DWP-006** Standalone Payment In/Sales Return demos and shortcuts. Shared SalesVoucherPage/provider supplies standalone payment/return demo routes and supported shortcuts; scope reset follows the enclosing demo provider.
- [x] **DWP-007** Cash & Bank session preview and statement/dialog flows. Shared CashBankView supplies the preview accounts/movements/transfers/dialogs and resets with the selected account/business.
- [x] **DWP-008** Expenses session preview with existing real selector reads. Done 2026-12-09: Party and business bank selectors both read local data (bank metadata hydrated by DWP-019), so they work offline.
- [x] **DWP-009** Invoice Designer/customization previews; retain save/media restrictions. Shared designer/customization previews are routed; desktop now remounts their draft on account/business changes. Authenticated save and media restrictions remain.

### Phase 3 — Account and business-access management
- [x] **DWP-010** Connect Account Settings GET/PATCH. ConnectedAccountSettings uses account-profile GET/PATCH through main-process withAccount. This account-management exception intentionally requires a connection.
- [x] **DWP-011** Connect all current Manage Users operations and owner restrictions. ManageUsersView uses named scoped main-process operations with live owner/protected-owner checks at the existing API; detailed role permissions remain deferred.
- [x] **DWP-012** CA navigation, existing Web invitation acceptance and membership refresh. CA navigation retains unavailable report-delivery controls. Existing Web invitation acceptance is reused; Refresh business access rotates the session and reloads memberships through main.
- [x] **DWP-013** Configure a public Web origin for invitation/storefront links. DESKTOP_WEB_ORIGIN already exists in root public projection. Invitation issue/renewal now validates its link configuration before any write and shows the variable/setup instruction when absent.

### Phase 4 — Inventory and barcode parity
- [x] **DWP-014** Enable supported advanced inventory panels. Desktop enables existing shared item management; its pricing, batch and serial operations already use the durable local planner/queue.
- [x] **DWP-015** Verify local pricing, batch and serial workflows. Existing local and API upload tests cover wholesale/party price version chains, batch maintenance/conversion/transfers and serial opening/status; no second inventory engine was added.
- [x] **DWP-016** Barcode printing and device-local print settings. Shared barcode/settings screens use local item/settings reads and local printing. Corrected a catalogue cache-shape collision and scoped desktop preferences by account/business/device storage. Physical Windows printing remains DWP-038.
- [x] **DWP-017** Local Low Stock report/navigation. Low Stock Summary reads local search/stock projections and is reachable through report navigation. Local queries now run when Chromium reports offline.

### Phase 5 — Offline financial foundation
- [x] **DWP-018** Shared financial commands/planners and SQLite migrations. Implemented: six shared financial commands, common invoice/default/return preparation used by API and local planners, trusted intention-only native issuance, and SQLite migration 6 for immutable issued history.
- [x] **DWP-019** Capability-compatible downloads, grants and required metadata. Implemented: opt-in financialVersion:1 grants with signed counterCode and includeFinancials:true captures for bank accounts, invoice settings, registered-device series and accepted issued snapshots; legacy clients retain their old payloads and cursor upgrades require bootstrap.
- [x] **DWP-020** Atomic device-series/financial-year number allocation and recovery. Implemented: exclusive SQLite issuance takes the downloaded/local high-water maximum, commits number/snapshot/command/effects together, returns exact retries, preserves fiscal-year sequences across restart/crashes and rejects recovery that rolls back consumed numbers.
- [x] **DWP-021** Shared local preview/validation with complete source facts. Implemented: local preview resolves shared catalogue defaults and exact domain calculations over complete facts; bank, stock/batch/serial, credit, chronology and linked eligibility are validated while immutable issued snapshots retain original numbers.
- [x] **DWP-022** Upload/replay/dependencies/conflicts and exact effect reconciliation. Implemented: registered-device upload uses existing transaction services with exact snapshot/metadata validation, stable allocation IDs, atomic receipts/effects/events, dependency blocking, lost-result recovery and echo suppression. Explicit owner review retries unchanged snapshots or voids an entirely unaccepted local branch while retaining all history; accepted documents require append-only cancellation.

### Phase 6 — Live Sales and Party financial screens
- [x] **DWP-023** Local invoice list/detail/filter/totals/history. Reviewed 2026-12-09 against 484778b: local list (filters, sort, totals, pagination) with per-row sync markers; detail with revision/issue history and Party/credit-note/duplicate links.
- [x] **DWP-024** Create/preview/duplicate/Save & New and supported revisions. Local preview/issue, duplicate, Save & New and the shared revision editor; cancelled invoices are refused before the editor opens.
- [x] **DWP-025** Durable invoice-linked payments and returns. Detail-page payment and credit-note editors issue `payment.issue`/`return.issue` locally; source entitlement and allocation limits come from the shared planner.
- [x] **DWP-026** Append-only cancellation/reversal and dependencies. List and detail cancel via `transaction.cancel`; linked returns/payments must be cancelled first; follow-up changes now mark the original invoice row as pending.
- [x] **DWP-027** Party Transactions/Ledger/Outstanding/Ageing projections. Added native-authorized local Transactions, Ledger, Outstanding and Ageing adapters, dates/filtering/paging/global summaries and saved invoice links. Downloaded history and pending opening effects are labelled; all money uses domain helpers.
- [x] **DWP-028** Snapshot-based PDF/system printing and pending state. Main renders the selected issued snapshot in a sandboxed window for PDF save or system print, with its sync state. Physical printing remains DWP-038.

### Phase 7 — Staff Attendance
- [x] **DWP-029** Live Staff roster/detail/settings routes. Shared Staff roster/detail/settings routes exist; since DWP-030 they read and write the local workspace.
- [x] **DWP-030** Local Staff records/commands and synchronization. Implemented 2026-12-09: opt-in staff-v1 grants (`staffVersion`) and downloads (`includeStaff`); owner-only `staff`, `staff-attendance` (`staffId/date`) and `staff-settings` records; `staff.create/update/attendance/settings` commands planned locally with the shared `staff-rules.ts` and revalidated on upload by the same Staff service; invalidation-only Staff sync events; stale versions go to owner review. Desktop Staff now uses the local client (`createStaffWorkspaceClient`). See [the sync guide](sync.md#offline-staff-desktop-web-parity-phase-7).
- [x] **DWP-031** Preserve current access and unavailable payroll capabilities. Owner-only grants, downloads and uploads; linked Manage Users staff keep mobile/status read-only offline while marks and first pay setup work; offline enrollment is limited to today back 7 days; payroll balances, payments and collections stay unavailable as on Web.

### Phase 8 — Merchant Online Orders
- [x] **DWP-032** Merchant list/detail/settings and quotation/history destinations. Implemented 2026-12-09: desktop routes render the shared list, store settings, quotation view/history and conversion screens through the `onlineStoreRequest` bridge; last-read lists, quotations, settings and bank accounts are cached encrypted per business and labelled when shown offline.
- [x] **DWP-033** Online source-review conversion and durable uncertain recovery. Implemented 2026-12-09: Web's review-token conversion with this PC's device-series number held for the order (offline issuance skips it; release frees it or keeps a skipped number); settings, cancellations and conversions keep their exact request for "Retry original action".
- [x] **DWP-034** Public storefront links and truthful cached/online states. Implemented 2026-12-09: View/Copy link use `DESKTOP_WEB_ORIGIN` + `/store/<slug>` in the default browser ("Store web address not configured" otherwise); publication, cancellation and conversion stay online. See [the Online Orders guide](online-orders-plan.md#desktop-integration--2026-12-09-dwp-032034).

### Phase 9 — Parity verification
- [x] **DWP-035** Routes, navigation, shortcuts, dialogs and responsive shared UI. Route-parity unit test (Web-only list with reasons) plus the Electron suite rendering all static desktop routes online/offline.
- [x] **DWP-036** Offline issuance/expiry/crashes/numbering/conflicts/isolation. `pnpm --filter desktop test:app`; expiry via storage tests. Finding: first-launch safeStorage key is written ~10 s after start (see plan).
- [x] **DWP-037** Shared/workspace/build/disposable DB checks and API examples. Passed 2026-12-09 after Phases 6–8 (22/22 tasks, API integration 189/189, Electron suite).
- [ ] **DWP-038** Other-PC installation/printing/upgrade/restart when user resumes the deferred acceptance. Checklist: `apps/desktop/docs/dwp-038-acceptance.md`.

### Verification and limits for this integration pass

Earlier source-audit verification (2026-12-08): shared boundaries, all 22 workspace typecheck/test/build
tasks and five root environment/key tests passed. The disposable PostgreSQL
suite passed 183 tests with zero skips, including API/local comparisons for
current transaction sorting/settlement, effective-date revisions, dated/cancelled
allocations, opening/closing/running statements across pages and outstanding/
ageing totals for both debt directions. Existing Party overdue cards and the new
reports share the same effective-date source projector. No backend service, HTTP
contract, database migration or shared Neon data was changed.

The built Electron application with real IPC/SQLite and synthetic HTTP/signing/
encryption fixtures passed: Chromium navigator offline mode; legacy-to-canonical
Party navigation with query parameters; Transactions/Ledger/Outstanding/Ageing;
saved invoice detail; Inventory-to-Barcode navigation; online membership refresh
and reopening reports after an offline process relaunch. The print-job unsaved
change guard was respected; no physical printer or real invitation was used.
Temporary fixture keys, profile, scripts, screenshots and logs were deleted after
consolidation. These host checks do not verify real Windows DPAPI/printing,
other-PC installation, signing policy or physical restarts (DWP-038 remains open).

Phase 5 implementation verification: DWP-018–022 are complete at code level.
All 22 workspace typecheck/test/build tasks, shared boundaries, five root
environment/key tests and 201 contracts/client/desktop tests passed. The final
API disposable-PostgreSQL suite passed 185 tests with zero skips; the normal
migration runner applied and safely reran all existing migrations. Financial-v1
coverage includes legacy capability compatibility, exact document/allocation IDs,
linked payments/returns/revisions/cancellations, immutable original replay,
changed stock and metadata conflicts, explicit unchanged owner-reviewed retry,
and rollback of transaction/stock/ledger after a changed party snapshot.

Six native financial storage tests also passed under Electron 39.8.10 on this
host, including fiscal-year allocation, restart/exact retry, rollback, backup
high-water protection and abrupt exits before/after commit. Signed native access
tests verify upgrading a still-valid legacy grant, offline restart and the exact
seven-day write cutoff. Local financial tests cover serial return entitlement,
batch/alternative-unit revisions and echo suppression before a lost receipt is
recovered. This is host code/runtime verification, not packaged Windows
DPAPI, physical printing or another-PC acceptance. Production Sales screens and
snapshot output are wired (Phase 6); Staff/merchant work remains in later phases.
Phase 6 is verified by source review, workspace typecheck/tests and shared checks,
not by an interactive Electron session.

The changed endpoint schemas and complete financial upload/receipt examples are
in Swagger and [the financial sync guide](sync.md#offline-financial-foundation-desktop-web-parity-phase-5).
Deploy the API before the new desktop build; desktop automatically applies SQLite
migration 6. No PostgreSQL migration was added or applied to shared Neon. No real
account or financial history was changed. Test containers were removed; temporary
Phase 5 logs were deleted after consolidation. Retained tests and API examples
are the reproducible provenance. No commit or push was performed.

Next implementation dependencies remain visible (DWP-008 and DWP-032–034 were
completed 2026-12-09). DWP-039–043 deliberately remain the
later backend/API milestone. No commit or push was requested or performed.

### Phase 10 — Later durable APIs for demos
User chose desktop demos first; these are subsequent backend milestones with
the existing accounting/research dependencies, not claims of live persistence.
- [x] **DWP-039** Durable Quotations/conversion (FLOW-01). Done 2026-12-09: API/contracts/sync, desktop offline numbering, shared screens on Web and desktop with conversion through the Sales invoice editor ([Quotations](quotations.md)). Follow-ups: quotation Quick Settings are not persisted; the party picker lists the first 100 parties. Note: on macOS the DWP-036 crash/restart Electron test fails at `waitForProfileKey` (also on unchanged HEAD) and its `crash()` uses Windows `taskkill`; run that test on Windows.
- [x] **DWP-040** Cash/Bank movements/statements/corrections (BANK-01, CASH-UI-04). Done 2026-12-09: derived balances and running statements, append-only entries (cash opening, dated opening corrections, add/reduce, transfers), reversal rows for cancellations, owner-only API with Swagger, desktop offline via `cash-bank.entry`, shared live screen on Web and desktop ([Cash & Bank](cash-bank.md)). Follow-ups: desktop cannot create bank accounts from Cash & Bank (online bridge reads only); statements read every money document per request (add bounded reads for large shops).
- [ ] **DWP-041** Expenses posting/catalogues/settings (EXP-UI-02/03).
- [ ] **DWP-042** Standalone payments/returns and unresolved settlement/TDS/correction rules (TXN-02/03, WEB-PAYIN-02, WEB-RETURN-02).
- [ ] **DWP-043** Invoice Designer/settings mapping and persistence; S3/media remains deferred.

## Completion plan: Items, Parties, Sales and Purchases

**User direction, 2026-11-29:** plan all four areas and their connections before
further implementation. This section contains the working checklist and execution order; the ID tables later
in this same file hold the detailed open tasks. There is no separate module plan.

### Read this first

We already have the core financial engine. We will extend it, rather than build
separate stock/balance/payment calculations for each document. A feature is not
complete just because its form or create API exists. We must also check edit,
return, cancellation, reports and its effect on other modules.

**Status language:** Built = code/contracts exist, with the previously recorded
verification limits. Partial = some workflow exists but more work remains.
Missing = not represented by the current backend. Research = reference behavior
or a product decision still needs proof. These are not completion percentages.

**Planning boundary:** the checklist covers the current code, retained earlier
research and the fresh selected-business web review below. It does not claim all
hidden, conditional, other-role or Android/Windows features have been verified.
Every newly discovered field/action must be added here before its implementation;
no unresolved feature silently disappears or counts as completed. UI-only evidence
is not an API request/response recording or a successful-save test.

### Working checklist — check tasks off here

**Use this section when implementation starts.** Work from step 0 onward; search
its linked existing backlog IDs for detail. Each checkbox has a stable PLAN ID.
The feature matrices later in this file explain scope; this checklist tracks execution. Do not
maintain a second competing checklist in a module guide or another file.

- `[ ]` means work or final verification is still required. A task saying
  **Verify existing** reuses built code; it does not mean rebuilding that feature.
- Change to `[x]` only when the scoped work and the mandatory checks below are
  finished. Add a short completion note on that same item: date, commit/reference,
  relevant test evidence and any separately tracked dependency.
- For partial work, leave `[ ]` and append `In progress — ...`. For a blocked or
  deferred task, leave `[ ]` and record its blocker/next action. Never check it
  simply because it was deferred, a menu was visible, or the create API exists.
- If research proves an action does not apply, retain the item and its evidence/
  scope decision; do not silently delete it or claim the feature was implemented.
- A new myBillBook feature gets a new unchecked PLAN ID, links to its affected
  modules and tests, and a position before dependent work. Keep existing IDs.
- Before each feature starts, inspect all its reference controls and saved
  lifecycle. Before closing a module, repeat discovery for hidden/conditional
  actions. **An exhaustive parity claim stays open until that evidence exists.**

#### Step 0 — Verify the full reference scope and fix safety gaps

- [ ] **PLAN-001** Research: inventory every Items, Parties, Sales and Purchases screen/submenu, including enabled/disabled, plan-specific and platform-specific entries. Keep the 12 observed document workflows as the minimum, not a final feature ceiling. (COVER-01)
- [ ] **PLAN-002** Research: record every field, dropdown option, menu/row action, quick setting, bulk action, keyboard action, report and document conversion; add newly found work to this checklist before implementation. (COVER-01)
- [ ] **PLAN-003** Research: inspect conditional controls with plain/service/batch/serial/alternate-unit items, multiple godowns, GST/non-GST cases, customer/supplier, paid/unpaid/returned documents and different settings. (COVER-01, VERIFY-05)
- [ ] **PLAN-004** Research: capture successful save/read-back, validation failures, edit/cancel and conversion request/response behavior for the next work package; distinguish observed behavior, POS policy and unresolved cases. Menu inspection alone does not close this task. (COVER-01, TXN-09)
- [x] **PLAN-005** Implement item create/update/delete owner enforcement, actor-bound replay, delete-version checks and atomic sync; test denied, stale, concurrent and lost-response cases. Completed 2026-11-30 in the working tree: Items integration tests cover live owner checks, denied/stale/concurrent/replayed writes, rollback, tenant isolation and per-godown delete guards; shared client and Swagger examples verified. See [safe item writes](inventory.md#safe-item-master-writes). Client screen/release acceptance remains INVENTORY-WEB-01/02 and CLIENT-01. (INVENTORY-WEB-03)
- [x] **PLAN-006** Implement safe database idle-error handling and connection-loss recovery; prove uncertain financial writes are not blindly repeated. Completed 2026-11-30 in the working tree: real idle-connection termination/reconnection, injected HTTP connection loss (one attempt, sanitized 503), exact-intent replay and error tests passed. No automatic transaction retry was added. Physical connection loss during financial COMMIT remains outside this test evidence; deployment/outage acceptance remains ROLLOUT-01/NEON-03. See [connection recovery](neon-development.md#connection-loss-and-safe-recovery). (WAUTH-05)
- [ ] **PLAN-007** Agree source/target document rules, correction dates, cumulative return/refund limits, costing/valuation inputs and historical snapshot rules before extending posting. (LINK-01, NOTE-01, PAY-01, Items INV-07)
- [ ] **PLAN-008** Inventory existing contracts/routes/client/tests against the checklist; retain implemented features and record their actual verification evidence. (COVER-01) In progress, 2026-11-30 — item write safeguards and the connected financial fixture are verified. The broader field audit remains open: reconcile catalogue versus voucher numeric bounds (catalogue base prices currently lack the voucher safe-integer bound; catalogue GST/cess allows up to 100000 basis points versus voucher 10000), and verify every remaining field/lifecycle against the reference before tightening contracts. Coordinate PLAN-012/140/142.

#### Step 1 — Finish the Items and Parties inputs used by invoices

- [x] **PLAN-009** Add server-side item catalogue search, filters, sorting, pagination and counts. Completed 2026-12-01 with [paged inventory search](inventory.md#paged-catalogue-search). Web and desktop Inventory share the paged view. The web Sales Invoice picker preserves selected lines across pages and supports exact SKU lookup. Verified tenant isolation, 300 items over three pages, literal matching, tracking labels, numeric stock sort and browser navigation. All 154 database tests, 35 affected browser tests and 22 workspace checks passed. Independent barcode mappings, scanner labels and production-scale measurements remain under PLAN-014, PLAN-112 and Items INV-01.
- [x] **PLAN-010** Verify existing product/service, category, SKU, HSN, units, description, default discounts, online-store preference, custom values and dummy image create/read/edit behavior. (Items INV-01/02/08) Completed 2026-12-01. Product fields and clears were verified in the browser and read back from PostgreSQL. Service fields, readonly unit behavior, invoice picker and no stock effects were verified. Added image placeholder controls, saved item details and paged HSN lookup. Passed 154 database tests, 18 workspace type/unit checks and 37 browser scenarios across the full run and corrected service assertion rerun. See [item catalogue fields](inventory.md#item-catalogue-fields). Packaged Windows and external lookup acceptance remain separate.
- [x] **PLAN-011** Finish item and category duplicate rules, archive/restore, used-item deletion and safe type, unit and tracking transitions. Completed 2026-12-02. POS allows duplicate names and keeps SKU matching case-insensitive to preserve a unique scanner lookup. The shared Inventory UI restores archived items, checks editable types/units and converts existing stock into one batch across godowns. Older invoice edits, returns and cancellations route unbatched stock changes into that batch while preserving original snapshots. Verified with 158 database tests, the focused Inventory browser flow, shared checks and Swagger examples. See [item restore](inventory.md#restore-an-archived-item) and [batch conversion](inventory.md#convert-existing-stock-to-a-batch). (Items INV-01/04/06)
- [ ] **PLAN-012** POS implementation added independent sale and purchase tax defaults, MRP storage/validation and shared editor controls. Migration 0027 preserves the original tax basis through explicit fallback for older rows. Verified myBillBook saved sales Without Tax and purchases With Tax and showed both choices on reopening the item. MRP is product-only and its editor visibility follows Item Settings, as documented by myBillBook. Deferred live MRP save validation until a test business exposes Item Settings. Enable MRP and test a two-decimal amount, blank clearing, zero, negative input, excess decimals, MRP below the selling price, and the maximum amount. Reopen the item after each accepted save and record the stored value or exact rejection. This check can resume independently of PLAN-019. (ITEM-12)
- [ ] **PLAN-013** Finish alternate-unit precision, rate conversion and defaults; verify primary-unit quantities are conserved in sale/purchase/return/transfer workflows. (Items INV-02/05)
- [ ] **PLAN-014** Finish barcode identity/mapping/generation/lookup distinct from SKU and serial/IMEI; verify collisions and scanner resolution. (ITEM-11, PRINT-02)
- [ ] **PLAN-015** Verify existing wholesale and party pricing, thresholds, explicit overrides, zero prices, unit/tax conversions and changes of party/quantity; resolve tracked/service/repeated-line cases. (Items INV-02)
- [ ] **PLAN-016** Implement historical last-five item prices by party/direction with labelled unit/tax/date/document context and safe access. (Invoice Settings INV-06)
- [ ] **PLAN-017** Verify existing party master/category/private-bank/custom-field/address/default-shipping CRUD, clear/null/duplicate rules and Save & New integration contract. (PART-03/04/06/07/15) Save & New, explicit clears and omitted fields passed API integration checks. The web flow and remaining reference cases are open.
- [x] **PLAN-018** Implement global party To Collect/To Pay/overdue summaries and balance filter/sort; keep filtered page totals separate from whole-business totals. (PART-02) Completed 2026-12-01. Added the active-party summary, overdue invoice totals, balance filters and numeric sorting. Connected the shared Parties cards. Verified with 153 disposable PostgreSQL tests and all 11 Parties browser scenarios, including the focused retry rerun. See [Parties API](parties.md#business-wide-summary-and-balance-filters-plan-018).
- [ ] **PLAN-019** Finish opening-balance corrections/settlement after activity using append-only entries; preserve original openings and as-of statements. (PART-05, TXN-06)
- [ ] **PLAN-020** Verify credit-period/default due-date and credit-limit zero/unlimited behavior, customers who are also suppliers, advances, revisions and returns. (PART-05)
- [ ] **PLAN-021** Finish shared document metadata needed by invoices: supplier bill identity, references, terms/custom values, seller/payment snapshots and deferred-media references. Research each supported field first. (TXN-15, DOC-01/02)
- [ ] **PLAN-022** Verify changes to master data and settings never rewrite an already issued invoice, stock fact or historical statement. (TXN-15)

#### Step 2 — Complete Purchase Invoice

- [ ] **PLAN-023** Research purchase-specific forms, quick settings, list actions, detail/history, editing, duplicate and cancellation behavior. (PUR-01, TXN-09)
- [ ] **PLAN-024** Implement separate supplier Original Invoice No. and internal document number; research original date, supplier-scoped duplicates and number-series rules. (PUR-01, TXN-15)
- [ ] **PLAN-025** Complete purchase preview/posting for product/service, mixed taxes/cess, inclusive/exclusive prices, discounts, taxed charges, rounding and due dates. Reuse the existing engine. (PUR-01)
- [ ] **PLAN-026** Verify purchase receipt into Main/other godowns, split locations, batches/new batches and serials/new serials with exact alternate-unit conversion. (PUR-01, Items INV-05/06)
- [ ] **PLAN-027** Implement supported purchase revision/edit-aware preview/history with stock, supplier balance and historical cost corrections; define paid/returned/consumed-stock blockers. (PUR-01, TXN-12/13)
- [ ] **PLAN-028** Verify purchase initial payment, split payments, later Payment Out and advances against supplier balances and due amounts. (PUR-01, TXN-02)
- [ ] **PLAN-029** Complete purchase draft/duplicate/Save & New and version/retry behavior without premature stock or payable effects. (PUR-01, TXN-14)
- [ ] **PLAN-030** Complete purchase list/search/status/date/sort/global totals, detail snapshots, linked document navigation and archive/cancel visibility. (PUR-01, TXN-10)
- [ ] **PLAN-031** Verify cancellation/dependency reversals after payments/returns and consumed batch/serial stock; never erase the original invoice. (PUR-01, TXN-09)
- [ ] **PLAN-032** Research separate goods receipt, landed costs, purchase expenses and ITC/tax categories; record implementation or explicit unresolved scope under their existing tasks. (PUR-01, STOCK-01, FISCAL-01/02)

#### Step 3 — Complete Sales Invoice

- [ ] **PLAN-033** Implement edit-aware sales preview using the replaced invoice stock/credit effects, with no writes and version-aware errors. (TXN-13)
- [ ] **PLAN-034** Verify existing post/preview across regular/party/wholesale pricing, explicit overrides, all discount timings, mixed GST/cess, charges and manual/auto rounding. (TXN-09, Items INV-02) Fixed and regression-tested the PLAN-012 inclusive-rounding case. A single ₹100 line inclusive of 18% intra-state GST now previews and posts at ₹100.00. The broader pricing and rounding checks remain open.
- [ ] **PLAN-035** Verify godown/batch/serial/alternate-unit allocation, service exclusion, insufficient/expired/negative stock policy and current credit exposure. (TXN-09, Items INV-05/06)
- [ ] **PLAN-036** Complete persistent drafts, hold/resume if supported, duplicate reset rules, Save & New and invoice numbering/retry behavior. (TXN-14, COUNTER-01)
- [ ] **PLAN-037** Complete invoice metadata, notes/terms, shipping, custom values, bank/QR/signature references, free quantities and display consumers where supported. (TXN-15, DOC-02)
- [ ] **PLAN-038** Verify existing restricted unpaid edits/history, including omitted/defaulted fields and latest-versus-as-of projections. (TXN-12)
- [ ] **PLAN-039** Research then implement supported wider edits, or document explicit product restrictions, for paid/returned invoices and party/date/number changes; preserve accepted history. (TXN-12, TXN-09)
- [ ] **PLAN-040** Complete list/detail search/status/overdue/sort/global summaries, quick settings, linked payment/return/source documents and history access. (TXN-10/11/12)
- [ ] **PLAN-041** Verify cancellation reasons, linked dependency handling, reversals and replay; record unsupported fiscal/closed-period behavior. (TXN-09, BIZ-04)
- [ ] **PLAN-042** Prepare printable/shareable document data and ensure totals/snapshots match the stored accepted invoice; actual render/delivery closes in step 11. (DOC-01, TXN-15)

#### Step 4 — Complete Payment In and Payment Out

- [ ] **PLAN-043** Research both payment forms/settings/lists/details and all modes, references, invoice selectors, date filters and settlement discount controls. (TXN-02, PAY-01)
- [ ] **PLAN-044** Verify unpaid/partial/full, split initial payments, multiple receipts, one payment across invoices, advances and excess amounts with existing APIs. (TXN-02)
- [ ] **PLAN-045** Implement payment-level and invoice-level settlement discounts/write-offs with explicit accounting and tax treatment, distinct from money received/paid. (TXN-02)
- [ ] **PLAN-046** Implement allocation reversal/unallocation/reallocation with immutable history, version/replay and cumulative entitlement checks. (TXN-02)
- [ ] **PLAN-047** Implement supported payment correction/edit/cancel behavior and reconcile linked invoices, party net balance and account history. (TXN-02, PAY-01)
- [ ] **PLAN-048** Finish cash/bank/UPI/cheque metadata, references and account mapping, including provider-pending/unknown states only when backed by a real integration. (BANK-01, PAY-01)
- [ ] **PLAN-049** Verify customer/supplier net balance versus invoice outstanding with an unallocated advance: allocating or unallocating it must not record money twice. (PART-05/10, TXN-02)
- [ ] **PLAN-050** Complete receipt/payment list/detail/filter/sort/totals and output data for print/share/export. (TXN-02, DOC-01)

#### Step 5 — Complete Sales Return, Purchase Return, Credit Note and Debit Note

- [ ] **PLAN-051** Research all four as separate workflows, including source linking, standalone entry, reason, tax/value-only versus goods-moving behavior and refund/credit choices. (TXN-03/16, NOTE-01, PAY-01)
- [ ] **PLAN-052** Verify existing linked partial/full Sales Return with original lines, prices, discounts, charges, rounding and cumulative return caps. (TXN-03)
- [ ] **PLAN-053** Verify existing linked Purchase Return with source entitlement and stock actually available after intervening sales/transfers/returns. (TXN-03)
- [ ] **PLAN-054** Implement supported standalone/unlinked Sales Return and Purchase Return with explicit price/tax, stock, party and settlement rules. (TXN-16)
- [ ] **PLAN-055** Implement standalone Credit Note lifecycle, source link/amount adjustments and separately specified stock/tax/settlement effects. (NOTE-01)
- [ ] **PLAN-056** Implement standalone Debit Note lifecycle, source link/amount adjustments and separately specified stock/tax/settlement effects. (NOTE-01)
- [ ] **PLAN-057** Implement return refund/customer credit/supplier credit settlement and original-tender/account references; bookkeeping is separate from executed provider refunds. (PAY-01)
- [ ] **PLAN-058** Finish damaged/quarantined/sellable disposition and warehouse/batch/serial/alternate-unit return routing when supported. (STOCK-01, Items INV-06)
- [ ] **PLAN-059** Complete edit/revision/duplicate/cancellation and dependent payment/note/return restrictions for each supported return/note type. (TXN-03/09/16, NOTE-01)
- [ ] **PLAN-060** Verify concurrent partial returns/refunds, same-key replay, source revisions, fully paid sources and reversal after later stock use. (TXN-03, PAY-01)
- [ ] **PLAN-061** Complete all four lists/details/status/date filters, source navigation, ledger/report tax signs and output data. (NOTE-01, TXN-03/16, PART-09)

#### Step 6 — Build Quotation / Estimate and Proforma Invoice

- [ ] **PLAN-062** Research and record separate saved lifecycle/conversion behavior, validity/payment terms, expiry and any advance controls for each document. (FLOW-01)
- [ ] **PLAN-063** Implement shared non-posting document/draft storage, numbers, snapshots, calculations, version/replay and source/target links. (FLOW-01, LINK-01)
- [ ] **PLAN-064** Implement Quotation create/preview/list/detail/edit/history/duplicate/Save & New and expiry/open/closed/cancel lifecycle. (FLOW-01)
- [ ] **PLAN-065** Implement Proforma create/preview/list/detail/edit/history/duplicate/Save & New and expiry/open/closed/cancel lifecycle. (FLOW-01)
- [ ] **PLAN-066** Implement supported conversion from each document to Sales Invoice, with correct pricing/snapshots, source status and atomic replay. (LINK-01)
- [ ] **PLAN-067** Verify partial/multiple conversion where supported, later source edits, expired/cancelled/consumed sources and concurrent conversion. (LINK-01)
- [ ] **PLAN-068** Verify no premature stock/debt; record a supported advance separately and transfer its allocation without recording money twice. (FLOW-01, TXN-02)
- [ ] **PLAN-069** Complete party history links, print/share/output data, permissions and source/target navigation for both types. (PART-09, DOC-01, FLOW-01)

#### Step 7 — Build Purchase Orders and verify Sales Order scope

- [ ] **PLAN-070** Research Purchase Order saved actions, validity, partial conversion, close/reopen, deposit and over-receipt behavior. (FLOW-01, LINK-01)
- [ ] **PLAN-071** Implement Purchase Order create/preview/list/detail/edit/history/duplicate/Save & New and open/partial/fulfilled/closed/cancelled states supported by the researched contract. (FLOW-01)
- [ ] **PLAN-072** Implement per-line ordered/received/pending quantities, units/prices/taxes and links to one or multiple purchases. (LINK-01)
- [ ] **PLAN-073** Implement partial/full purchase conversion, over-receipt policy, atomic remaining-quantity checks and replay. (LINK-01)
- [ ] **PLAN-074** Implement receipt cancellation/reversal/source edits and agreed reopening behavior; preserve fulfillment history. (LINK-01)
- [ ] **PLAN-075** Connect deposits/advances, supplier/item/godown records, output and receiving views without posting stock/debt twice. (FLOW-01, TXN-02)
- [ ] **PLAN-076** Research Sales Order availability across settings/plan/platform or other entry points; record evidence rather than declaring it absent from one menu. (FLOW-01, COVER-01)
- [ ] **PLAN-077** If Sales Orders are required, implement their create/edit/lifecycle, ordered/fulfilled/pending quantities, reservations/deposits and partial challan/invoice conversion. Otherwise retain the documented scope decision. (FLOW-01, LINK-01)

#### Step 8 — Build Delivery Challan and dispatch-to-invoice connections

- [ ] **PLAN-078** Research dispatch/return/non-sale cases, transport details, stock timing, pricing visibility, partial billing and saved actions. (FLOW-01, LINK-01)
- [ ] **PLAN-079** Implement challan create/preview/list/detail/edit/history/duplicate, numbering, party/ship-to/transport snapshots and output data. (FLOW-01, TXN-15)
- [ ] **PLAN-080** Implement researched dispatch stock effects with godown/batch/serial/alternate-unit allocation and optional order links. (LINK-01, Items INV-05/06)
- [ ] **PLAN-081** Implement partial/full challan-to-invoice conversion with a single stock effect and traceable source-line quantities. (LINK-01)
- [ ] **PLAN-082** Implement supported returns, cancellation, reopen and correction before/after partial invoicing; enforce dependencies. (FLOW-01, LINK-01)
- [ ] **PLAN-083** Verify concurrent/replayed conversion, unbilled quantities, cross-party/location restrictions and consistency in party/item reports. (LINK-01, PART-09/10)

#### Step 9 — Finish Inventory, Godowns, Item Settings and offers

- [ ] **PLAN-084** Finish structured godown address, enable/disable, Main/default restrictions, pre-existing stock migration and plan-limit decisions. (Items INV-04)
- [ ] **PLAN-085** Complete godown-wide stock lists/search, archived/empty-location lifecycle and source/destination validation. (Items INV-04/05)
- [ ] **PLAN-086** Complete stock opening/adjustment/date/history behavior for supported tracking modes; verify zero/negative/backdated policies. (Items INV-03/06)
- [ ] **PLAN-087** Implement transfer edit/reversal/cancellation and supported alternate-unit/batch/serial transfers with linked history/replay. (Items INV-05/06)
- [ ] **PLAN-088** Implement supported serial correction/reuse/status timeline and general batch adjustment/history; preserve source-document traceability. (Items INV-06)
- [ ] **PLAN-089** Research then implement physical counts, discrepancy reconciliation, stock-in-transit and damaged/quarantine handling when required. (STOCK-01)
- [ ] **PLAN-090** Implement scheduled offers CRUD/lifecycle, percentage/dates/items, overlap/replacement/timezone policy and price/discount precedence with historical snapshots. (ITEM-10)
- [ ] **PLAN-091** Implement MRP amount/display/discount consumers and barcode label data with researched limits. (ITEM-12, PRINT-02)
- [ ] **PLAN-092** Implement expiry lead-day notification jobs with timezone, deduplication, consent/access and delivery/retry state. (Items INV-08)
- [ ] **PLAN-093** Verify every Item Settings toggle/default/definition against its actual consumer; disabling must preserve issued documents and tracked history. (Items INV-08)
- [ ] **PLAN-094** Finish custom-definition rename/archive and item-value consumers; retain dummy media until the deferred storage work resumes. (Items INV-08, MEDIA-01)
- [ ] **PLAN-095** Research actual online-store publishing/visibility/stock behavior and keep it distinct from the implemented saved visibility preference. (Items INV-01/08, PART-13)
- [ ] **PLAN-096** Verify revised invoices, purchase receipts, returns and reversals still conserve stock and use the completed pricing/settings rules. (Items INV-02/05/06)

#### Step 10 — Complete all connected reports and summary APIs

- [ ] **PLAN-097** Research each named report independently: fields, date basis, filters, totals, gross/net/tax/discount/return/cancellation and cost/valuation formulas. Resolve the observed ₹90 report versus ₹81 invoice case. (Items INV-07, PART-10, SALES-03)
- [ ] **PLAN-098** Implement Rate List and Low Stock Summary with category/location filters, correct price/unit context and counts. (Items INV-07)
- [ ] **PLAN-099** Implement Stock Summary, Stock Detail and Godown-wise Stock with as-of/opening/closing movement reconciliation and all four valuation modes. (Items INV-07)
- [ ] **PLAN-100** Implement Batch and Serial Items reports including expiry/location/status/history and tracked totals. (Items INV-07)
- [ ] **PLAN-101** Implement Item Sales Summary and combined Item Sales and Purchase Summary with explicit quantity/amount bases. (Items INV-07)
- [ ] **PLAN-102** Implement Item Report By Party and Party Report By Item; both navigation directions must resolve the same source facts. (PART-10, Items INV-07)
- [ ] **PLAN-103** Implement Sales/Purchase Summary and Category-wise Sales with revised/cancelled/returned document handling. (Items INV-07, SALES-03)
- [ ] **PLAN-104** Verify existing statements, outstanding and ageing for openings, advances, both debt directions and historical dates across the report screens. The business-wide summary API is covered by PLAN-018. (PART-02/10)
- [ ] **PLAN-105** Implement Bill Wise Profit with finance-approved historical cost allocation and returns/revisions; do not use current catalogue cost blindly. (SALES-03)
- [ ] **PLAN-106** Implement required GST Sales/Purchase with HSN, HSN Sales Summary and GSTR-1/2/3b output only after supported tax rules/data are defined and verified. (FISCAL-01/05)
- [ ] **PLAN-107** Implement TDS/TCS Payable/Receivable after the corresponding fiscal calculations/posting/configuration exist. (FISCAL-02)
- [ ] **PLAN-108** Connect Daybook/Cash and Bank views to actual source events; full Balance Sheet/Profit And Loss remain dependent on broader accounting. (BANK-01, CASH-01)
- [ ] **PLAN-109** Verify report sorting/pages/global totals, large data, mixed units, drilldown, access and identical CSV/PDF figures before closure. (Items INV-07, PART-10/11)

#### Step 11 — Finish printing, sharing, imports and provider helpers

- [ ] **PLAN-110** Implement invoice/quotation/proforma/order/challan/return/note/payment PDF and printable layouts using immutable source snapshots and selected settings. (DOC-01/02)
- [ ] **PLAN-111** Implement thermal settings/rendering with pagination/repeating headers/footers, widths/margins and real printer acceptance when the deferred printing work resumes. (PRINT-01)
- [ ] **PLAN-112** Implement barcode label persistence/layout/output, scanner lookup and actual label/hardware acceptance. (PRINT-02, ITEM-11)
- [ ] **PLAN-113** Implement party ledger/outstanding/item/stock CSV/Excel/PDF exports, bulk document download and large-job status/access. (PART-11, Items INV-07, DOC-01)
- [ ] **PLAN-114** Implement authorized share links, expiry/revocation, email/CA delivery and failure/retry tracking without exposing private party/bank data. (PART-11/13, USERS-06)
- [ ] **PLAN-115** Implement item bulk create/import, product-library workflow and migration-file mapping with preview/row errors/duplicates/partial failures. (Items INV-08)
- [ ] **PLAN-116** Implement Bulk Edit Items/Edit GST Rates with review, versions, replay and explicit historical-price/tax behavior. (Items INV-08)
- [ ] **PLAN-117** Implement party bulk import/update with mapping, validation, duplicate/partial-error policy, job status and safe retry. (PART-12)
- [ ] **PLAN-118** Implement GST/pincode lookups with valid/invalid/not-found/outage cases, state mapping and safe form reconciliation. (PART-08, BIZ-01)
- [ ] **PLAN-119** Implement reminders/greetings, templates, consent/opt-out, scheduling, deduplication, delivery status and retry; verify controlled recipient delivery. (PART-07/11)
- [ ] **PLAN-120** Keep real item/business/signature/attachment uploads explicitly deferred; implement access-controlled storage only when the user resumes it. Dummy references never claim a real upload. (MEDIA-01)

#### Step 12 — Finish automation, remaining dependencies and final acceptance

- [ ] **PLAN-121** Implement recurring invoice schedules/timezones/rule snapshots, job retries/cancel and exactly one accepted posting per scheduled run. (SALES-01)
- [ ] **PLAN-122** Implement OCR/file/phone capture, incomplete-scan jobs, review/correction, existing/new master matching, duplicate bills and atomic posting. (SALES-02, PUR-01)
- [ ] **PLAN-123** Research then complete required SharedLedger links/invoice-to-purchase conversion, loyalty and collection dependencies; protect against duplicate imports and unauthorized sharing. (PART-13, BANK-01)
- [ ] **PLAN-124** Complete required fiscal integrations, financial-year locks, supported tax categories and foreign-currency dependencies with explicit provider/finance evidence. (FISCAL-01/02/03/04/05, BIZ-04)
- [ ] **PLAN-125** Resume granular role/data permissions only when agreed; then verify every route/report/export/sync path and denied case. Keep this open while deferred. (USERS-05/08, PART-14)
- [ ] **PLAN-126** Resume mobile/desktop offline bootstrap/push/outbox/device recovery and compatibility acceptance when agreed; preserve the browser offline-read-only boundary. (CLIENT-02, TXN-08, RECOVERY-01/02)
- [x] **PLAN-127** Verify the complete purchase → stock → sale → payment → return → remaining payment example below against every balance, ledger and stock projection. Completed 2026-11-30 in the working tree: the disposable-PostgreSQL integration example verifies stock 10 → 7 → 5 → 6, supplier/customer balances, settlement allocations, ledger/outstanding zero and replay without duplicate effects. This fixture is not exhaustive lifecycle or myBillBook parity verification. (COVER-01)
- [ ] **PLAN-128** Verify purchase order partial receipts/reversal, quote/proforma conversion and challan partial invoicing with replay and concurrent requests. (LINK-01, COVER-01)
- [ ] **PLAN-129** Verify fully paid/part-paid/unpaid/advance/overpayment/refund/opening and same-contact customer/supplier scenarios, including historical reports. (PAY-01, PART-05/10)
- [ ] **PLAN-130** Verify plain/service/batch/serial/alternate-unit fixtures, multiple godowns, master/settings changes, expiry and backdated revision/cancellation. (COVER-01)
- [ ] **PLAN-131** Verify fresh/upgrade migrations, append-only storage, FORCE RLS, race/fault rollback and normal-runner replay on disposable databases before applying approved rollout. (ROLLOUT-01, RELEASE-01)
- [ ] **PLAN-132** Verify shared contracts/client/calculations, full Swagger workflow/fields/examples/errors and affected consumers for every changed endpoint. (COVER-01)
- [ ] **PLAN-133** Complete real frontend/mobile/packaged-Windows acceptance with teammates; distinguish UI, backend, provider and offline acceptance instead of marking all complete from API tests. (CLIENT-01/02, INV-09, PART-16, NEON-04)
- [ ] **PLAN-134** Run the final reference discovery pass again after integrations: every previously captured screen/control/action and conditional branch is implemented/verified or remains explicitly open with evidence and reason. Do not close the whole module with unexplained gaps. (COVER-01)

#### Second-audit additions — run with the step named on each task

These checks are required before closing their linked work packages; they do
not wait until after step 12. Existing PLAN IDs are preserved. IDs identify tasks;
the step/dependency determines execution order.

- [ ] **PLAN-135** With steps 1–3: research and connect per-document Quick Settings, full Invoice Settings and Item Settings. Cover prefix switch, industry suggestions, PO/e-way/vehicle/custom fields, party fields, purchase-price entry, image/history switches and fixed/custom line columns; distinguish business persistence, local preview and per-document overrides. (VERIFY-02/03, TXN-10/15, DOC-02)
- [ ] **PLAN-136** With steps 2–8: verify custom prefix/sequence versus existing per-device financial-year series, per-document number scope, original supplier number, uniqueness, gaps/voids, exhausted series, concurrent devices, year rollover and device restore. Never silently replace an issued number. (TXN-09/15, FLOW-01, RECOVERY-02)
- [ ] **PLAN-137** With steps 1/3/6: test business, party, item, invoice and line custom definitions separately. Verify data type, label/ID, defaults/visibility/order, rename/archive/remove, existing saved values, source conversion and historical snapshots; an identical caption must not merge unrelated scopes. (PART-07, Items INV-08, Invoice Settings INV-05, TXN-15)
- [ ] **PLAN-138** With steps 1/11: research multiple item images and primary-image/order/remove/limits behavior. The current form advertises up to 5 PNG/JPEG images, each no more than 5 MB; POS currently has one placeholder image. Plan compatible dummy metadata as needed while retaining the real-storage deferral; do not label a single dummy image full multi-image parity. (MEDIA-01, Items INV-01/08, DOC-02)
- [ ] **PLAN-139** With steps 1/9/10: verify enable/remove low-stock warning and null/zero threshold; implement consistent Low Stock, Stock Value and Items Expiring summary cards, filters, warning thresholds and global/page/location scope. A scheduled notification and an on-screen count are separate consumers. (Items INV-03/07/08, INVENTORY-WEB-02)
- [ ] **PLAN-140** With steps 1/2/3/11: research Find HSN Code/search and the tax catalogue, including distinct None, Exempted and GST 0% identities plus combined GST/cess choices. Store supported tax classification where needed, propagate it to invoices/returns/HSN reports, and validate current applicable rules separately from vendor dropdown labels. (PART-08, BIZ-01, FISCAL-01/05, ITEM-12)
- [ ] **PLAN-141** With steps 1/2/3: test multi-step creation/recovery: item + multiple-godown dated opening; party + category/definitions/shipping/private bank; inline Add Item/Add Party during billing. On partial failure/reload/lost response, resume safely without duplicate masters/openings or fake all-or-nothing success. Decide server atomicity versus an explicit recoverable workflow. (PART-04/06/07, Items INV-03/04, TXN-11, UX-LOAD-01)
- [ ] **PLAN-142** With step 0 and every affected feature: audit every existing public input/output/query field and route against its shared schema, client, service and Swagger. Cover omitted/default/null/blank/zero/unknown fields, safe integers/decimal scaling, enums/date/time, nested bank/address/batch/serial/price/snapshot objects, replay/conflict/error shapes and old client compatibility. Existing implementation must pass regression, not just new endpoints. (COVER-01, RELEASE-01, TXN-05)
- [ ] **PLAN-143** With steps 0/10/12: reconcile existing/legacy party openings, ledger entries, transaction history and migration journals. Decide reviewed backfill/import/cutoff handling, preserve IDs and unmatched historical migration entries, and explain incomplete report scope until legacy reconciliation is proven. Never use shared Neon as destructive fixtures. (TXN-07, NEON-01, ROLLOUT-01)
- [ ] **PLAN-144** With steps 1/3/9: research and implement required product shortcodes/aliases separately from barcode/SKU and action commands, with normalization/scope precedence, collisions, permissions, deactivation, imports and versioned lookup. A scanner or alias must never bypass stock/price/authorization checks. (ALIAS-01, ITEM-11, COUNTER-01)
- [ ] **PLAN-145** With step 11: verify rendered document content individually: amount in words/language, HSN/SAC tax summary, document/copy labels, date/number/due date, bill-to/ship-to, custom columns, units/free quantities, notes/terms, charges/discount/rounding, bank/QR and signatures. Cover missing/long/multipage content and zero/mixed quantities; use accepted snapshots and shared formatting. (DOC-01/02, PRINT-01/02, VERIFY-06)
- [ ] **PLAN-146** With steps 1/3/6/7/12: coordinate online-store/Online Orders dependency on public item visibility/prices/stock, shopper versus merchant auth, shipping/delivery charges and online-origin quotations. Conversion must show quantity/price/tax changes for review, never silently truncate a line to zero, post only once, and reconcile COD/UPI via real Payment In/allocations. Merchant order, fulfillment, quotation and payment statuses remain distinct. (FLOW-01, LINK-01, PART-13, BANK-01)
- [ ] **PLAN-147** With steps 1/4/11: verify party contact person/DOB and all private bank fields/confirmation, supplier/customer bank versus seller payment account, GST/pincode/IFSC/UPI lookup clear/invalid/outage behavior, and stale async results. An untouched displayed DOB must not become a fabricated birthday; failed lookup must not silently overwrite user edits or assert verified ownership. (PART-06/07/08, VERIFY-01/04)
- [ ] **PLAN-148** With every backend handover and step 12: verify actual web/desktop/mobile adapters consume the correct route/contract and loading/empty/error/retry states. Keep unsupported actions honest, reconcile preview designer versus real settings, and test business/session changes, offline caches and protected purchase-price/private-bank display with teammates. Core backend code existing is not completed frontend integration. (INVENTORY-WEB-01/02, UX-LOAD-01, CLIENT-01/02, PART-16)
- [ ] **PLAN-149** With steps 0/12: prove large-catalogue/report/queue/storage performance, operational error visibility, backup/restore/device-replacement recovery and release/environment separation; document measured targets and production enrollment prerequisites. Replay/retention, secrets, provider callbacks, expired membership/offline grants and updates must not strand financial records. Deferred release dependencies remain unchecked. (PERF-01, RELEASE-01/02, NEON-03, AUTH-SIGNUP-02, RECOVERY-01/02)

### What the fresh myBillBook review confirmed

The signed-in `subham` test business was reviewed on November 29. Lists, blank
creation forms, report menus, Item Settings and existing synthetic records were
read. Drafts were exited/cancelled; no new document/offer/payment was submitted,
no setting was saved and Godowns were not enabled. The tab was returned to
Purchase Invoices. No new network capture was produced.

| Area                     | Visible evidence                                                                                                                                                                                                                                                                        | Still needs a focused research test                                                                                                                                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sales menu               | Sales Invoices, Quotation / Estimate, Payment In, Sales Return, Credit Note, Delivery Challan, Proforma Invoice. Lists/create forms inspected for the six non-invoice entries; earlier invoice research is retained in the transactions guide.                                          | Saved-document actions, all lifecycle transitions, conditional controls, conversion/error contracts and role/platform differences. Sales Orders were not visible; do not promise that reference feature from assumption.             |
| Purchase menu            | Purchase Invoices, Payment Out, Purchase Return, Debit Note, Purchase Orders; lists/create forms inspected.                                                                                                                                                                             | Supplier invoice duplicate rules, all edits/cancellations, order conversion/partial receiving and successful request/response contracts.                                                                                             |
| Document forms           | Quotation validity days/date; proforma terms/expiry; PO valid-till; separate internal purchase number and Original Invoice No.; return/note source-invoice selector; shared line discounts/tax/charges/rounding/notes/signature controls.                                               | Which values actually persist, validation/defaults, accounting/stock effects and output. Similar forms do not mean identical document semantics.                                                                                     |
| Purchase capture         | OCR panel, PDF/JPG/JPEG/PNG up to 5 MB, phone upload, incomplete scans; UI says New-tagged items/parties can be created.                                                                                                                                                                | Actual extraction, master matching, duplicate handling, atomic creation/rollback, upload privacy and limits. No file uploaded.                                                                                                       |
| Payment settlement       | Payment In/Out forms expose discounts and invoice settlement; receipt list distinguishes Amount Received/Paid from Total Amount Settled. Existing receipt 1: ₹1 received, ₹0 settled. Party ledger shows sale ₹81, receipt ₹1, balance ₹80 while invoice remains ₹81 unpaid.            | Edit/unallocate/reallocate/cancel rules and settlement discounts. This resolves the older UI uncertainty that the ₹1 receipt might have disappeared; server mutation semantics still need capture.                                   |
| Items / offers           | Manage Offer; name, percentage, start/end, selected items/category search, after-tax discounted-price preview. Intro states one active offer per item and replacement by a new offer.                                                                                                   | Overlap boundaries/timezone, historical snapshots, expiry, override precedence versus party/wholesale/default discounts, permissions and actual saves. Offers were missing from the earlier plan and are now ITEM-10.                |
| Item settings / godowns  | Four purchase/sales with/without-tax valuation choices, batching/expiry, serial label, MRP/discount, wholesale, party pricing and custom definitions. Godown screen has Enable Godown in this business.                                                                                 | Consumers of stored toggles, full dropdown limits and enabled-location behavior. Use earlier BARELLY warehouse research as scoped evidence; no current multi-godown write test ran.                                                  |
| Party / item connection  | Party Transactions/Profile/Ledger/Item Wise tabs; transaction filter includes all invoice/payment/quotation/challan/proforma/return/note types. Item Stock Details/Party Wise Report/Party Wise Prices.                                                                                 | Full detail navigation, archived references, all filters and consistent final-versus-historical projections.                                                                                                                         |
| Report calculation basis | Item-wise report and item Party Wise Report show ₹90 for the synthetic 1-unit sale, while invoice/ledger show ₹81 after discount.                                                                                                                                                       | Determine gross/net/tax/discount/charge/return allocation per report with controlled fixtures. Do not label ₹90 as a verified universal gross formula.                                                                               |
| Report catalogue         | Rate List, Stock Summary, Stock Detail, Low Stock, Batch, Serial, Godown-wise Stock, Item Sales/Purchase Summary, Item Report By Party, Party Report By Item, Category-wise Sales, Ledger, Outstanding, Ageing; also Sales/Purchase Summary, Bill Wise Profit, Daybook and GST reports. | Query/field/total/date/rounding/cancellation rules, export/email limits, valuation/cost basis and entitlements. Combined item summary and stock summary were opened; other catalogue entries were inventoried, not fully researched. |

Canonical source review: route registry, item/settings/pricing schemas and
services, transaction input/preview/revision services, financial report routes
and existing module guides, against main at `3948968`. Transaction kinds currently
cover sale, purchase, two linked return types and two payment types. There are no
quotation/order/challan/proforma/standalone-note contracts in that registry.
Catalogue list pagination, item mutation safety, edit-aware preview, report APIs
and the gaps below were checked in source, not inferred from screenshots.

### Second verification pass — what was checked and what remains open

On November 29 the selected Chrome business was BARELLY (the earlier pass used
subham). Read-only review covered a blank Sales Invoice and all three Quick
Settings tabs, the existing synthetic invoice 31 preview/shortcuts, Create Item
Basic/Stock/Pricing/Custom sections, tax choices, and Create Party contact/bank
sections. A synthetic unsaved item name and low-stock draft toggle were used to
reach dependent fields, then discarded with Leave. No master, invoice, payment,
setting, upload or provider action was submitted; the Online Orders page was
restored. No network contract/save behavior is claimed from this pass.

Source review inspected the live exported shared Zod shapes for item master,
Item Settings, godowns, party master/private-bank mutations, invoice lines,
posting/preview, returns, payments/allocations, revisions, financial report
queries and Invoice Settings. Their fields are assigned to PLAN-142 plus the
feature-specific tasks. This was a field/route source audit, not a rerun of
financial database tests or proof that all reference saves match our behavior.

| Finding                                                                                                                                                   | Plan coverage / acceptance still required                                                                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Three Quick Settings tabs; custom prefix/sequence, suggested PO/e-way/vehicle fields, party fields, purchase-price entry, images/history and line columns | PLAN-135/136/137; actual persistence, defaults and cross-document scope remain to verify.                                                                  |
| Multi-godown dated openings, low-stock enable/remove and multiple image inputs                                                                            | PLAN-138/139/141; source APIs already cover parts, but combined save/recovery and multiple-image parity are unverified.                                    |
| HSN lookup, None/Exempted/0% and compound tax entries                                                                                                     | PLAN-140; catalogue labels are observations, not legal-rate approval or proof of server tax-category behavior.                                             |
| Contact name/DOB and private bank account/confirmation, IFSC, holder, bank/branch, UPI                                                                    | PLAN-147; existing schemas cover much of this. Placeholder dates, clear/mismatch and async-provider paths still require regression/reference tests.        |
| Saved invoice includes a tax summary and amount in words; keyboard actions expose edit/delete/print/download                                              | PLAN-145 and existing lifecycle checks; a keyboard path must obey the same backend restrictions as the menu, and no destructive action was invoked.        |
| Separate Online Orders work depends on shared item/quotation/invoice/payment services                                                                     | PLAN-146 records the cross-module acceptance. Existing draft work was read and preserved; this pass did not change its design or create another plan file. |
| Older backlog also contains non-module production/settings/UI tasks                                                                                       | Reconciliation table below keeps those visible. They are not silently considered finished by these four-module tasks.                                      |

### The important connections — plain-language rules

| When this happens                   | What must change together                                                                                      | What must not happen                                                                                  |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Create/edit a party or item         | Master record, version/retry result and sync event. New document defaults can use it.                          | An old issued invoice must not change because its master was renamed/repriced.                        |
| Buy goods                           | Purchase snapshot, selected godown/batch/serial receipt and supplier payable; initial payment reduces payable. | Services must not create stock; a payment alone must not receive goods.                               |
| Sell goods                          | Sale snapshot, correct unit-converted stock deduction and customer receivable; initial payment reduces it.     | Do not subtract alternate-unit quantities as primary quantities or consume a serial twice.            |
| Receive/pay money                   | One payment fact and party balance effect; invoice allocations say which debt is settled.                      | Allocating an already recorded advance must not change the party balance a second time.               |
| Return goods                        | Original quantity/price/tax entitlement, opposite stock movement and correct party credit/debit.               | A credit note is not automatically proof that goods moved or money was refunded; establish each path. |
| Refund a paid return                | Customer/supplier balance and a separate, linked bookkeeping payment/refund; provider status if enabled later. | Do not treat cancellation or a return entry as an executed bank transfer.                             |
| Change/cancel a posted document     | Authorized append-only correction/reversal, dependency checks and matching report effects.                     | Do not erase history or reverse the same stock/balance twice.                                         |
| Convert quotation/proforma/order    | Traceable source/target, copied snapshot/default policy and remaining quantity/status.                         | Do not create debt/stock twice or consume the same source quantity concurrently.                      |
| Dispatch a challan, then invoice it | Decide the one stock event responsible for dispatch; invoice adds the financial effect and source link.        | Do not deduct the same dispatched stock again on invoicing.                                           |
| Read reports/export/print           | Resolve the same accepted facts/revisions with explicit date, scope, amounts and valuation rules.              | Do not let each report invent a different balance or mix gross sales with receipts.                   |

### Full feature coverage to complete

This matrix groups related controls to keep the plan readable. Before coding a
row, enumerate its individual fields, menus, defaults, actions and errors using
the feature acceptance template below. The referenced task IDs remain the source
of detailed work; Built portions are reused, not added to the queue again.

#### Items, Inventory and Godowns

| Feature group                            | Current backend                                                                                                              | Remaining work / research                                                                                                                                                    | Task IDs                                 |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Item identity and lifecycle              | Built product/service, category, SKU, HSN/unit, description, archive guard, master snapshots and paged catalogue search      | Archive/restore choices, duplicate/name/SKU/barcode rules, tracking mode changes and large business performance.                                                             | Items INV-01, INVENTORY-WEB-01, PLAN-009 |
| Write reliability                        | Built: live owner guard, tenant scoping, versioned PATCH/DELETE and atomic replay/sync                                       | Frontend adoption/release acceptance remains; scoped backend safeguards and denied/race/retry/rollback tests passed 2026-11-30 (PLAN-005).                                   | INVENTORY-WEB-03                         |
| Price/tax/discount defaults              | Built sale/purchase amounts, GST/cess, one item inclusivity flag, percentage/fixed discount and alternate unit               | Verify separate purchase/sale tax flags, nil/exempt categories, quantity precision, free quantities and line defaults. Changes need backward-compatible migration/snapshots. | Items INV-02, ITEM-12, DOC-02            |
| Wholesale, party price and price history | Built wholesale thresholds and party-price books consumed by preview                                                         | Repeated lines, tax/units/zero override, tracked items/services, changing party/quantity, inactive prices and last-five historical price queries.                            | Items INV-02, Invoice Settings INV-06    |
| Time-limited offers                      | Missing                                                                                                                      | Offer lifecycle, selected items, dates/percentage, overlaps/replacement, timezone, actual price/discount precedence and issued snapshots.                                    | ITEM-10                                  |
| MRP and barcode/aliases                  | Partial: settings flags/SKU, no MRP field or complete barcode mapping                                                        | MRP data/validation and discount display, barcode generation/multiple mappings/scanner lookup/labels; clarify SKU versus barcode versus serial.                              | ITEM-11/12, PRINT-02, ALIAS-01           |
| Batches and expiry                       | Built batch setup/prices/dates/opening, list/filter/location balances, transfer/archive/write-off, invoice/return allocation | General adjustments, tracking enable/disable/transition rules, expired-sale policy, warnings/alerts, history and all races.                                                  | Items INV-03/06/08                       |
| Serials / IMEI                           | Built setup/opening/availability and invoice/return/reversal effects                                                         | General movement/transfer/correction, duplicate/reuse rules and status timeline/report; test item/godown ownership and used identifiers.                                     | Items INV-06/07                          |
| Stock and units                          | Built ledger, openings, untracked adjustments/transfers and exact invoice conversion                                         | Transfer edit/reversal, physical counts, negative/backdated policy, tracked adjustments and reconciliation after changes.                                                    | Items INV-03/05, STOCK-01                |
| Godowns                                  | Built Main plus create/edit/archive/restore and location balances/routing                                                    | Structured address, enable/disable/existing stock migration, service/serial restrictions, location-wide lists, default/plan rules and source/destination races.              | Items INV-04/05                          |
| Custom fields and images                 | Built stable business definitions/item values and dummy image                                                                | Verify definition rename/archive/types/default visibility and document snapshot consumers; real uploads stay deferred.                                                       | Items INV-08, MEDIA-01                   |
| Item Settings behavior                   | Built persistence/catalog/validation                                                                                         | Connect each switch to its consumer: valuation, expiry jobs, MRP output, tracked entry and pricing. Toggle off must preserve historical data.                                | Items INV-08                             |
| Bulk/import/library                      | Missing production workflows                                                                                                 | Add Items, Bulk Edit, Edit GST Rates, spreadsheet mapping/preview/errors/retries, Product Library and migration from other software; distinguish import from opening stock.  | Items INV-08                             |
| Reports                                  | Basic balances/history/low-stock exist                                                                                       | Rate List, stock/detail/godown summary, batch/serial reports, sale/purchase quantities, item↔party reports, valuation and cost/profit rules, exports.                        | Items INV-07, SALES-03                   |

#### Parties

| Feature group                            | Current backend                                                                                                              | Remaining work / research                                                                                                                                                    | Task IDs                                 |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Customer/supplier/contact master    | Built CRUD/archive/restore, contact/tax fields, categories                                                 | Verify field-by-field format/clear/duplicate limits and Save & New; vendor/customer identity must not force balance direction.                                        | PART-03/15, BIZ-01    |
| Billing/shipping/bank/custom fields | Built stable addresses/default, private bank metadata, stable definitions/values                           | Provider validation, reference deletion/default/copy semantics, rename/archival and snapshot behavior; never expose bank data in general sync.                        | PART-04/06/07         |
| Balance lists and search            | Built active-party summaries, balance-direction filters, signed balance sorting and optional page balances | Large business performance and packaged Windows acceptance remain to be checked.                                                                                      | PART-02               |
| Opening and credit                  | Built dated initial/one-time opening, credit period/limit and sale enforcement                             | Corrections after history, explicit unlimited/zero policy, backdated/opening settlement, customer/supplier with both directions, edit/return/advance credit exposure. | PART-05, TXN-06       |
| Transactions and statements         | Built financial history, current/as-of balance, ledger, outstanding/ageing                                 | Include new nonfinancial document links without affecting balances; all types/status/date filters, source navigation and historical data reconciliation.              | PART-09/10, TXN-07    |
| Item-wise and category reports      | Missing richer reports                                                                                     | Item↔party sale/purchase quantities/amounts, category sales, return/cancellation/discount rules and exports.                                                          | PART-10, Items INV-07 |
| Provider/automation                 | Missing                                                                                                    | GST/pincode lookup/failure states, reminders and greetings with consent/schedule/deduplication/delivery tracking.                                                     | PART-07/08/11         |
| Bulk and sharing                    | Missing production workflows                                                                               | Party import/update/validation/partial failures; ledger CSV/PDF/share-link authorization/expiry and SharedLedger conversion.                                          | PART-11/12/13         |
| Adjacent features                   | Research                                                                                                   | Loyalty/collections/virtual accounts and SharedLedger invoice-to-purchase linking; avoid duplicate purchases and unsupported automatic success.                       | PART-13, BANK-01      |

#### Sales — every visible submodule

| Submodule                    | Current backend                                                                                                                       | Completion scope                                                                                                                                                                                                                                              | Task IDs                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Sales Invoices               | Built core post/preview/list/detail, payments, allocations, stock/credit checks, restricted unpaid revisions/history and cancellation | Edit-aware preview; explicit supported broader edits; duplicate/persistent drafts; full document metadata/terms/bank/QR/signature snapshots; search/summaries; all line modes and settings consumers; history/printing/sharing; provider/fiscal dependencies. | TXN-09/10/11/12/13/14/15, DOC-01/02 |
| Quotation / Estimate         | Manual quotation API missing. Web has a session-only demo.                                                                             | Create/preview/list/detail/edit/revision/duplicate, validity/expiry, open/closed/cancel behavior, share/print and conversion. Verify whether any advance is separate; draft quotation must not be treated as posted debt/stock.                               | FLOW-01, QUOTE-01–05                |
| Payment In                   | Built receipts/advances/initial split tenders and later allocations                                                                   | Payment/line settlement discounts, write-offs, unallocate/reallocate/correct/cancel, overpayment/negative party cases, receipt numbering/reference and print/share, account mapping and reconciliation.                                                       | TXN-02, PAY-01                      |
| Sales Return                 | Built original-linked partial/full returns and reversals                                                                              | Standalone/unlinked path if supported; paid/part-paid refund/credit, charges/rounding proration, used/revised source, alternate units/batches/serials, damaged stock policy, repeat/concurrent returns and cancellation.                                      | TXN-03/09/16, PAY-01, STOCK-01      |
| Credit Note                  | Missing distinct standalone workflow                                                                                                  | Research distinction from Sales Return, link/unlink and reason, amount/quantity adjustments, GST and stock effects, settlement/refund, lifecycle/history and reporting. Do not merely rename the existing linked-return API.                                  | TXN-03, NOTE-01                     |
| Delivery Challan             | Missing                                                                                                                               | Dispatch date/transport/party/address/items, godown/batch/serial handling, open/closed/partial-invoice lifecycle, return/cancel and invoice conversion with exactly one stock effect. Pricing/tax visibility and non-sale dispatch need research.             | FLOW-01, LINK-01                    |
| Proforma Invoice             | Missing                                                                                                                               | Number/date/terms/expiry, create/edit/duplicate/open/closed lifecycle, preview/share/print and invoice conversion. Confirm advance handling; a payment-looking field is not proof of posting.                                                                 | FLOW-01                             |
| Recurring / scanned invoices | Missing complete workflow                                                                                                             | Scheduling, dates/timezone, rule snapshots, failed-job retries/cancel, OCR review/item-party matching and attachment access; recurring jobs cannot duplicate invoices.                                                                                        | SALES-01/02                         |
| Sales Orders                 | Not visible in this business                                                                                                          | Verify other reference entry points/plan/platform first. If required, cover ordered/fulfilled/pending quantities, reservations, deposits and partial challan/invoice conversion.                                                                              | FLOW-01                             |

#### Purchases — every visible submodule

| Submodule                    | Current backend                                                                                                                       | Completion scope                                                                                                                                                                                                                                              | Task IDs                            |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Purchase Invoices               | Built posting/preview/list/detail, stock receipts, payments/allocations, linked returns and cancellation | Supplier Original Invoice No. distinct from our internal number; duplicate policy per supplier, original date if supported; purchase edit/revision preview/history; purchase-specific price/tax/default rules; due terms, totals, stock/cost snapshots and full list/detail/output. | PUR-01, TXN-12/15, Items INV-02/07 |
| Payment Out                     | Built outgoing payments/advances/allocations                                                             | Supplier settlement discount/write-off, unallocate/reallocate/correct/cancel, refunds/overpayments, cash/bank references and receipt history/output.                                                                                                                                | TXN-02, PAY-01                     |
| Purchase Return                 | Built original-linked partial/full returns/reversals                                                     | Standalone path, source-price/tax/quantity caps, already-consumed batch/serial stock, supplier credit/refund, new godown routing, edit/cancel/dependencies and output.                                                                                                              | TXN-03/09/16, PAY-01               |
| Debit Note                      | Missing distinct standalone workflow                                                                     | Research difference from Purchase Return, source linking, value/tax adjustments, stock movement and supplier-credit settlement; history/cancel/output.                                                                                                                              | TXN-03, NOTE-01                    |
| Purchase Orders                 | Missing                                                                                                  | Create/preview/list/detail/edit/version/duplicate, validity/open/closed/cancel, partial/multiple purchase conversions, ordered/received/pending/over-received policy, advances and source-price behavior.                                                                           | FLOW-01, LINK-01                   |
| Bill capture / incomplete scans | Missing complete workflow                                                                                | OCR/phone upload, scan job/review/retry, file limits, extracted supplier invoice identity, existing/new master matching, duplicate prevention, access-controlled attachments and atomic posting.                                                                                    | PUR-01, SALES-02, MEDIA-01         |
| Procurement extensions          | Research / scope decision                                                                                | Goods receipt separate from purchase bill, expenses/landed costs/ITC categories, foreign currency/TDS/TCS if the selected workflow exposes/requires them. They are not assumed features merely because another billing product has them.                                            | PUR-01, STOCK-01, FISCAL-01/02/04  |

#### Report coverage and boundaries

Track each report as its own acceptance case under Items INV-07, PART-10,
SALES-03 and the relevant fiscal/bank task. A common export button does not
prove the report data or permission scope.

| Report group                   | Named reports to cover                                                                                                                | Required dependencies / unresolved rules                                                                                                                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Item and location              | Rate List; Low Stock Summary; Stock Summary; Stock Detail Report; Stock Summary - Godown wise; Item Batch Report; Serial Items Report | Quantity units, category/location/batch/serial filters, opening/movements/as-of date, selected valuation mode, archived records, latest versus historical price and negative stock.                                    |
| Item/party sales and purchases | Item Sales Summary; Item Sales and Purchase Summary; Item Report By Party; Party Report By Item; Sales Summary - Category Wise        | Source line snapshots, quantities, gross/net/tax/discount/charge amounts, linked returns, corrections and cancelled documents. Verify each basis independently.                                                        |
| Party financial                | Party Statement (Ledger); Party Wise Outstanding; Receivable Ageing Report; business To Collect/To Pay/overdue                        | Opening and signed movement balance versus invoice outstanding, unapplied advances, due dates, payable direction, buckets, historical date and page/global totals. Existing ledger/outstanding/ageing APIs are reused. |
| Sales/purchase financial       | Sales Summary; Purchase Summary; Bill Wise Profit; related Daybook/Cash and Bank views                                                | Finance-approved cost basis, payment versus revenue, return/correction treatment and cash/bank module dependencies. Full Profit And Loss/Balance Sheet requires broader accounting, not just adding invoice totals.    |
| Tax                            | GSTR-1 (Sales); GSTR-2 (Purchase); GSTR-3b; GST Sales/Purchase (With HSN); HSN Wise Sales Summary; TDS/TCS Payable/Receivable         | Establish applicable tax-document/category rules, revisions/returns, output schemas and provider/finance validation. TDS/TCS is FISCAL-02; do not claim these reports from a GST amount calculation alone.             |

For each enabled report cover search/category/date, sort/page, totals, drilldown,
CSV/Excel/PDF/print and email/share if supported. File/large-job delivery,
CA sharing, permissions, data freshness and totals across mixed units must be
specified. Adjacent accounting reports stay explicitly dependent until their
source module is implemented.

### Explicit new gaps identified in this review

| ID       | Remaining work                                                                                                                                                                                                                                                                               |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ITEM-10  | Scheduled item offers and price/discount precedence. Research actual saves, replacement, time boundaries and reports before designing the shared contract.                                                                                                                                   |
| ITEM-11  | Distinct barcode identities/lookup/generation/mapping and MRP label integration. SKU alone is not every barcode; ALIAS-01 covers user aliases/actions.                                                                                                                                       |
| ITEM-12  | Independent purchase and sale tax defaults and MRP data are implemented in POS. Reference verification remains open. MRP display, label and discount behavior are tracked under PLAN-091.                                                                                                       |
| TXN-15   | Document metadata and immutable presentation snapshots: supplier original number, references/PO/vehicle/e-way fields when supported, terms/custom values, seller/payment identity and dummy media references. Inventory current fields first; free text `note` is not all document metadata. |
| TXN-16   | Standalone/unlinked Sales/Purchase Return workflow distinct from original-linked returns. Verify source-optional creation, limits, financial/stock effects, settlement and cancellation.                                                                                                     |
| NOTE-01  | Separate Credit Note and Debit Note lifecycle/semantics; establish which supported paths move goods, adjust value/tax or consume settlement entitlement.                                                                                                                                     |
| PAY-01   | Return refund/credit settlement and original-tender/account mapping. Distinguish recorded cash/bank bookkeeping from actual provider execution and never double-adjust party balance.                                                                                                        |
| LINK-01  | Common source→target document links and line quantities for quote/proforma/order/challan conversion. Atomic consumption, replay, partial conversion, cancel/reopen rules, snapshot selection and source status derived from accepted links.                                                  |
| COVER-01 | Field/action and conditional-branch coverage for all rows above, including documented policy differences, negative paths and provider/role/platform dependencies. Never close this solely from a visible menu.                                                                               |

### Mandatory checks for every feature, including already implemented ones

Use one acceptance record within the relevant task here: **feature/field/action;
myBillBook evidence/date/business; POS existing contract; desired behavior or
explicit difference; dependencies; test scenarios; API/Swagger/client coverage;
migration/rollout evidence; unresolved cases; final status**. Keep raw captures
private and temporary; preserve original supplied material and move durable
reference findings into the existing module guide. Do not create another TODO doc.

1. **List/read:** search modes, combined filters, sort, pages/global totals,
   empty/large results, dates, archived/cancelled records and direct detail links.
2. **Form/data:** every visible/conditional field and dropdown, units, null/zero/
   blank/omission/default, clear, duplicate and limit behavior; dependent flags.
3. **Lifecycle:** create, Save & New, draft/hold, duplicate, preview, edit/history,
   archive/delete/restore/cancel, convert/part-convert, retry and concurrent write.
   Mark an action Not applicable with a reason instead of silently skipping it.
4. **Financial correctness:** intra/inter GST, inclusive/exclusive, supported tax
   categories, mixed rates/cess, all discount timings, taxed charges, rounding,
   zero/large values, credit exposure, original-price returns and historical dates.
5. **Inventory correctness:** product versus service, primary/alternate units,
   decimal limits, every godown/batch/serial combination, expired/insufficient/
   negative stock, backdating and return/reversal after subsequent stock use.
6. **Payments/balances:** unpaid/part/fully paid, advances/overpayment, one payment
   across invoices, multiple payments, settlement discount versus cash, allocation
   changes, refund, same party buying and selling, openings and as-of statements.
7. **Connections:** same-transaction financial/stock/replay/sync commit, source
   document/line links, immutable issued snapshots, revisions/cancellation and
   report/export parity. Fault midway must leave no partial posted result.
8. **Security/recovery:** current-owner/member policy, tenant/ID isolation, stale
   versions, same-key replay, changed-payload conflict, lost responses, concurrent
   stock/return/credit use and sensitive bank/attachment visibility. Granular
   permissions remain visibly deferred until implemented, never implied complete.
9. **Handover:** shared portable contracts/calculations/client first, complete
   Swagger fields/examples/errors/workflows and existing guide updates. Use
   disposable DB/migration tests and backend integration fixtures. Teammates own
   screen integration; shared client tests do not prove Android/Windows behavior.
10. **Close honestly:** backend acceptance, reference parity, frontend integration,
    provider delivery and device/offline acceptance are separate statuses. An
    unverified/provider-blocked branch stays open with its exact next test.

### Connected acceptance examples

**Simple reconciliation fixture (no tax/discount/charges):** buy 10 units at ₹100
and pay supplier ₹400 → stock 10, supplier payable ₹600. Sell 3 at ₹150 and
receive ₹200 → stock 7, customer receivable ₹250. Return 2 to supplier → stock 5,
supplier payable ₹400. Customer returns 1 → stock 6, customer receivable ₹100.
Collect ₹100 and pay ₹400 → both party balances zero, stock still 6. Ledger,
invoices, allocations, item/party reports and godown movements must agree.

Also test these complete paths before claiming module completion:

- Purchase Order 10 → receive 6 then 4 through linked purchases → pending 4 then
  zero, never receive the same 10 twice. Cancel/reverse a linked receipt and
  verify the agreed remaining/order status rule.
- Quotation/Proforma → one invoice, retry conversion → same result. Try editing
  or converting an already consumed source; no duplicate sale/debt/stock.
- Dispatch 5 on challan → invoice 3 then 2 → total stock deduction remains 5.
  Check unbilled remainder, return before/after invoice and cancellation policy.
- Opening/advance payment → allocate later → no second balance deduction.
  Remove/reassign allocation → outstanding changes, money is not recorded twice.
- Fully paid sale → partial return → customer credit or explicit refund under
  the agreed policy; no invented bank transfer and no refundable amount overflow.
- Batch/serial/alternate-unit purchase → sale → partial return → correction or
  cancellation. All current/as-of stock, history and costs reconcile; used serials
  cannot simultaneously belong to two active stock positions.
- Same contact acts as customer and supplier; net balance and invoice-level
  receivable/payable ageing remain explainable. Do not merge debt directions
  merely to hide an unpaid invoice or erase an advance.
- Rename/reprice item or party, change settings, replay after connection loss,
  reopen old invoice and reprint: original legal snapshot is retained and only
  one accepted financial effect exists.

### Decisions that must stay visible

Document source links/stock timing, note versus return semantics, refund/credit
rules, supplier duplicate identity, report gross/net/cost basis and historical
setting snapshots need focused evidence before their respective implementation.
Retain the explicit deferrals: real media storage, detailed role permissions and
full mobile offline push are unfinished product scope. Financial-year locks,
fiscal/GST reporting, TDS/TCS, foreign currency, full bank/expenses and provider
settlement are connected dependencies under their existing IDs, not silently
included in a claim that these four modules are finished.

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

| ID       | Status                          | Remaining scope                                                                                                                                                               |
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
Manage User, Parties and Inventory now compose the shared directory, search
and detail cards. The Manage Users overview uses the shared filter toolbar.

| ID       | Remaining scope                                                                                                                                                                                                         |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| USERS-01 | Reference large lists and role/plan differences. Web combines independently paged members and invitations in one directory. Full-list pending invitation name search and sort need API support. |
| USERS-02 | Automatic invitation SMS/email delivery and successful reference invitation/acceptance capture; manual capability delivery already works.                                                                               |
| USERS-03 | Reference edit locks and global identity boundaries. Web supports joined member role edits and revocation, plus invitation renewal and cancellation. Edit User shows pending and expired invitation details with Save disabled. In-place invitation role updates need an API. Name/mobile stay locked in Web; member name/email editing remains API-only. The CA invite form accepts optional email. |
| USERS-04 | Ownership transfer/recovery policy and reference revoke/re-add checks; POS protected-owner handling and revoke/re-add exist.                                                                                            |
| USERS-05 | Deferred granular role/action/data visibility rules. Staff App link, location, order-taking and collections stay visible on Manage User with unavailable controls. Staff App permissions and workflows remain under STAFF-UI-03/04 and USERS-08. |
| USERS-06 | CA report consent, entitlement, report scope, scheduling and delivery. Web preserves the report settings and CA Details controls in read-only mode. Its Add Your CA shortcut opens the CA-only invitation form with optional email and manual link delivery. |
| USERS-07 | Cross-module financial/settings activity feed, missing full-list search/sort and audit producers. Management audit supports shared calendar presets, an applied custom range and date-synchronized card counts. |
| USERS-08 | Deferred cross-module authorization and denied-path tests, including reports/sync visibility. Item CRUD now enforces the current owner policy (PLAN-005); granular permissions and wider visibility checks remain open. |
| USERS-09 | Client/offline cache invalidation and in-flight access limits; next-request live membership/session-epoch revocation exists.                                                                                            |
| USERS-10 | Production verified enrollment and recovery; reuse AUTH-SIGNUP-02.                                                                                                                                                      |
| USERS-11 | Seat counting/plan-limit policy and enforcement; replay/version/audit/sync safety for management mutations already exists.                                                                                              |
| USERS-13 | Desktop/mobile adapters and platform acceptance remain open. Web uses the existing APIs for owner management, manual invitation delivery and recipient acceptance. Automated delivery remains under USERS-02. |

On 2026-12-03, live myBillBook Web 9.30.1 inspection verified the CA form's
Add User title, CA-only role and optional email, the current business's user-limit
gate, Staff/Partner edit UI, one sales-voucher Version History link, and the
separate CA Reports Sharing setup. Retained evidence is in the
[Manage Users guide](manage-users.md#live-web-inspection--2026-12-03).
Successful reference saves, inviting with a free seat, report delivery, and
permission enforcement remain open under USERS-01/02/03/05/06/11.

## Parties

| ID       | Status                          | Remaining scope                                                                                                                                                               |
| ------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PART-02 | Verification                      | PLAN-018 delivered business-wide summaries, balance-direction filtering and numeric sorting. Verify performance with a large business and smoke test the packaged Windows app.                                                                                                      |
| PART-03 | Reference verification            | Category duplicate/case/whitespace, archive/assignment/concurrency/platform behavior. POS category CRUD/counts and active-name uniqueness exist. Add Web archived-category restore controls over the existing API. |
| PART-04 | Reference verification            | Shipping address edit/remove/limits and copy-versus-link behavior; POS versioned address replacement/defaults and invoice snapshots already exist.                                                                                                                                  |
| PART-05 | Partial                           | Opening corrections/settlements after financial history. Opening create/one-time add, dated balance and sales credit enforcement exist. Reference month/week display conversion and edge cases still need acceptance.                                                               |
| PART-06 | Reference / provider verification | Bank clear/create failure semantics, IFSC/UPI validation/ownership if required. POS private bank metadata read/save/clear exists; metadata is not a verified account.                                                                                                               |
| PART-07 | Partial                           | Greeting scheduling/providers/consent/opt-out and reference custom-field limits/default visibility/rename wires. Stable POS definitions/values exist. Add Web archived-definition restore controls over the existing API. |
| PART-08 | Research then build               | GST/pincode provider lookup: valid, invalid, not-found, outage and shared state mapping. Reference pincode 200/400 was observed; full provider integration is absent.                                                                                                               |
| PART-09 | Adjacent workflows / verification | Web Transactions reads posted documents with date/type/status filters, sort and paging. Sales invoices have detail links. Remaining source links, nonfinancial document coverage and party shortcuts for Payment In, quotation, proforma, returns, notes, challans and orders need integration and acceptance. |
| PART-10 | Partial                           | Web Ledger and Outstanding/Ageing are connected. Build the item-by-party API and both report entry points. Ledger voucher number/payment mode/due metadata, myBillBook report parity (net balances, combined direction, due-tomorrow breakdown), and historical reconciliation remain open. Reuse TXN-05/07. |
| PART-11 | Pending                           | Party list/ledger/report CSV or Excel export, PDF/print, authorised sharing and email, report favourite persistence, plus reminders with delivery/retry/consent tracking. Web Export Parties currently displays unavailable. |
| PART-12 | Research then build               | Nonempty bulk import jobs, row validation, duplicates, partial errors, limits, retries and commit/status. Reference spreadsheet and pending-job Resume entry were observed. Nonempty commit remains unverified. |
| PART-13 | Adjacent / unverified             | SharedLedger portal/link authorization, loyalty and virtual-account/collection workflows.                                                                                                                                                                                           |
| PART-14 | Deferred / client verification    | Granular permissions, mobile offline synchronization and other-role/platform checks; coordinate USERS-05/08 and CLIENT-02.                                                                                                                                                          |
| PART-15 | Cleanup / verification            | Verify reference Save & New and lifecycle/server-error cases. POS Web now has browser coverage for Save & New, keyboard submission, and archive/restore after search. The main reference fixture was deleted earlier. Category, custom definition and reminder fixtures still require separately authorized cleanup. |
| PART-16 | Client acceptance                 | Desktop adapter is wired; packaged Windows/live API financial views and retry/error acceptance remain unverified.                                                                                                                                                                   |

See the [Web parity audit](parties.md#web-parity-audit-2026-12-02) for the
December 2 click checks and [Parties reference findings](parties.md#retained-mybillbook-reference-findings)
for confirmed vendor endpoints, report fields, sample exports and fixture status.

## Items, Inventory and Godowns

| ID (Items) | Status                 | Remaining scope                                                                                                                                                                                                                                                                                                                          |
| ---------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| INV-01     | Verification           | PLAN-009 delivered server search, filters and paging. Verify catalogue uniqueness and limits against remaining reference cases, measure production-scale performance and smoke test the packaged Windows app. Independent barcode mappings are tracked under ITEM-11.                                                                    |
| INV-02     | Partial / verification | Wider pricing precedence, manual override, historical price selection, tax-flag changes, repeated-line thresholds and precision. Alternate-unit voucher conversion, default discounts and wholesale/party preview selection already work. POS primary quantities have three decimals; do not silently accept finer reference quantities. |
| INV-03     | Partial / verification | General tracked-stock adjustment workflows, effective-date and negative-stock parity. Existing untracked openings/adjustments, batch opening/actions, serial opening and stock ledger are implemented.                                                                                                                                   |
| INV-04     | Partial / verification | Structured godown street/state/pincode/city versus current free-text address; enable/disable/legacy-stock policy and plan limits. Existing Main Godown, lifecycle checks and default behavior are implemented.                                                                                                                           |
| INV-05     | Partial / verification | Transfer edit/cancellation/reversal lifecycle, replay races, alternate-unit transfer workflow and negative-stock policy. Untracked multi-line transfers, batch transfers and invoice allocation/reversals exist. Do not copy an accepted reference negative-stock transfer as a universal POS rule.                                      |
| INV-06     | Partial / verification | General batch adjustments, serial transfer/adjustment, tracking-mode transitions, identifier reuse and expiry policy. Batch CRUD/archive/write-offs, prices/tax flags, location balances and serial invoice/return/cancel management exist.                                                                                              |
| INV-07     | Pending                | Item Sales, Party-wise Item Sales/Purchases, Rate List, Stock Summary/valuation, IMEI/Serial reports and report exports. Basic stock balance/history/low-stock reads exist. Verify purchase/sales with/without-tax valuation, negative stock, as-of reconciliation and profit cost basis.                                                |
| INV-08     | Partial                | Item Settings consumers: valuation, scheduled expiry alerts, MRP data/discount/barcode behavior; bulk item create/edit/GST import and platform/plan parity. Settings/custom-field APIs and wholesale/party-price preview consumers exist. Saving a toggle is not implementing its downstream feature.                                    |
| INV-09     | Client acceptance      | Packaged Windows/live fixture verification of catalogue, categories, settings, stock and godowns. Desktop offline inventory adapters are implemented in Phase 6; packaged acceptance, printing and unfinished reports remain open.                                                                                                       |

| ID       | Remaining scope                                                                                                                                                                                                         |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| INVENTORY-WEB-01 | Wire the existing item fields/typed client and error handling where not yet adopted; live form/search acceptance. Do not request new APIs for catalogue fields that already exist. Backend pagination/search is Items INV-01. |
| INVENTORY-WEB-02 | Tracked-item UI acceptance/adapters, report/bulk consumers, warehouse lists and multi-line transfer UI. Batch/serial setup and stock APIs exist; current screen limitations are not missing backend data management.          |

Reference observations and fixture provenance live in
[Inventory reference findings](inventory.md#retained-mybillbook-reference-findings).

December 2 POS Web check for INV-03/04/07/08 and INVENTORY-WEB-02: Stock Summary
opens a development message. Stock Value and Items Expiring cards show dashes.
Stock Details loads API movement pages, filters only the current page by date,
and leaves invoice number and closing stock blank. Report exports are disabled,
Party Wise Report has no data, Manage Offer is disabled, and the bulk menu is a
preview. The generic adjustment dialog opens for a batched item, but the API
rejects that tracking mode. The godown editor already shows separate address
inputs and stores them in one address string. No writes were submitted.

Follow-up for PLAN-098 and PLAN-139: POS Web's Low Stock card and Reports menu
now open the paged Low Stock Summary using the existing catalogue API. It lists
current stock and warning thresholds with an optional category filter.
Location-scoped low stock, report exports, stock valuation and business-wide
expiry counts remain open. The batch endpoint filters batches for a single item.
Synthetic browser checks covered both report links, pagination, category
filtering and a Web Items background refresh without a header indicator.

Items-only Web handoff, excluding report routes: batch reads and
save/transfer/archive actions, serial availability and opening stock,
serial setup edits, wholesale and party-pricing management, and exact SKU
lookup are wired to the existing APIs. The Web category restore entry and
archived items menu entry were removed. The scanner stays in the search field
following the reference icon check. The Web row menu omits stock conversion
after verification on a stocked myBillBook item. Its Edit Item form showed an
Enable Batching switch. The switch's save behavior was not tested. Stock Details shows known
batch numbers. Server-side date range, closing quantity and display document
numbers remain contract gaps for the item movement tab.
Eight mocked browser scenarios covered the Web integrations and existing Items
regressions. A physical barcode scanner and live database writes were outside
this verification.
The December 3 Add New Batch comparison found UI differences in field order,
tax controls and the godown picker. The reference form also showed a batch
custom value input, while the POS batch contract has no custom-value field.
Verify the reference opening-stock destination and custom-value persistence
before changing posting defaults or adding that field. See the inventory guide.

INV-06: The December 3 myBillBook Web check showed manual serial Add and Reduce,
Date Created and Invoice Number, and separate Sold and Reduced states. POS Web
already posts serial opening stock. The POS serial read contract still needs
dates, invoice references and removal reasons for those display states, and the
API still needs manual serial adjustment. Verify sold-serial edit persistence
and its effect on history before adapting the POS edit workflow.
INVENTORY-WEB-02: Create Item skips blank serial-entry rows when saving.
An item can be set up with serial tracking and zero opening stock.

INV-03 / INVENTORY-WEB-02: The Items row menu and item detail now disable
generic Adjust Stock for batched and serialized products and explain why.
Untracked product adjustments use the existing endpoint. A generic tracked-stock
adjustment workflow remains pending.
UX-LOAD-01: Replaced visible loading placeholders in the Web inventory,
party, invoice, expense, report and print-settings flows with shared skeletons
or spinners. The shared-code check flags direct JSX loading labels unless they
are screen-reader-only. Item detail keeps the adjustment reason in a tooltip.

## Sales, purchases and financial transactions

| ID       | Status                          | Remaining scope                                                                                                                                                               |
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

| ID       | Remaining scope                                                                                                                                                                                                         |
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
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AUTH-SIGNUP-01, WAUTH-04                  | Remaining signup/browser/accessibility acceptance. Mock development signup is implemented; stale Docker and migration blockers are removed. Broader Firefox/Safari and production enrollment are separate.                       |
| DAUTH-01, DAUTH-03                        | Packaged desktop signup/login/restore/logout and business-switch acceptance; online adapters exist.                                                                                                                              |
| DAUTH-02                                  | Offline workspace unlock and tenant-local state policy.                                                                                                                                                                          |
| WUI-AUTH-01, WUI-BIZ-01                   | Real API/populated-data visual acceptance of redesigned auth and business forms.                                                                                                                                                 |
| WBIZ-03                                   | Client gating for remaining capabilities, known-State clearing behavior and proper unsupported actions; backend work is linked under BIZ/FISCAL/MEDIA.                                                                           |
| DBIZ-01, DBIZ-02                          | Desktop profile/create/select, encrypted recovery, lost responses and reload acceptance.                                                                                                                                         |
| WUI-SURFACE-01, WUI-NAV-01, WUI-LAYOUT-01 | Narrow/mobile/laptop/wide populated-data layouts, switching/logout, mutation/error flows and packaged Windows. Earlier stubbed browser checks do not replace live acceptance.                                                    |
| UX-LOAD-01                                | Loading/empty/error/submit behavior as live modules are wired; preserve drafts and retries. Historical Docker denial is not an outstanding backend blocker.                                                                      |
| CLIENT-01                                 | Settings integration: selected-business tokens, defaults/null, catalogs, version conflicts and replay; teammates own these screens. Verify their current work before labelling it absent.                                        |
| CLIENT-02                                 | Tenant-isolated local state, bootstrap/sync materialization, mobile outbox/push and offline snapshots. Backend has bootstrap/download and upload/result APIs; desktop local module adapters are implemented. Desktop reviewed conflict correction is implemented; mobile adoption and packaged device acceptance remain open. Mobile billing reads local SQLite; web scope is offline reading. |

### Desktop offline migration

2026-12-06. The user requested a phase-wise implementation checklist for the
workflows already connected to desktop. Track its tasks in
[existing desktop migration](../apps/desktop/docs/existing_migration.md),
OFF-001 through OFF-045. Phase 1 (OFF-001–004) completed 2026-12-07 by source
review: all 19 Party and 33 Inventory bridge operations, connected profile
operations, local record requirements, permissions/dependencies and phase gates
are mapped in that guide. Phase 2 storage implementation (OFF-005–008/010)
landed locally on 2026-12-07; OFF-009 and the Windows runtime/restart exit gate
remain open. Phase 3 access (OFF-011–015) was implemented locally on 2026-12-07;
its Windows runtime gate remains open. Phase 4 downloads, Phase 5 upload infrastructure, Phase 6 desktop module adapters and Phase 7 conflict recovery are implemented at code level; Phase 8 remains under CLIENT-02,
DAUTH-02, RECOVERY-01/02, PART-16, Items INV-09 and NEON-04; storage/access tests
are not offline module acceptance.

Confirmed coverage is offline reads and writes for Parties, Items/Inventory,
Godowns and Business Settings, including required backend sync work. Offline
writes expire seven days after server-issued authorization; local reading and
unsynced data remain available for authorized access and recovery. The enrolled
POS account resumes under the same Windows user. Conflicting commands are kept
for authorized review and pause dependent uploads. Sync runs while the app is
open and resumes on its next launch. New desktop module integrations follow
this migration. Keep cross-module dependencies and deferred work in this backlog.

Phase 3 completion: persistent scoped device registration, signed Ed25519
seven-day grants, pinned verification, protected offline resume, expiry/clock
rollback, enrolled-business switching and logout/known-revocation locks retain
pending work. API checks live refresh proof and membership epoch; non-owners
receive reads only. No new database migration. Local root signing keys are
configured; API restart and rebuilt desktop must share the deployment pin.
See [auth integration](auth-development.md#desktop-offline-enrollment) and
the migration guide for contracts and setup. Twenty-one desktop tests and the
disposable database suite (166 tests, zero skips) passed. Shared Neon was not
modified. Signing examples use discarded synthetic keys; no raw capture or
temporary investigation report was retained. All 18 workspace typecheck/test
tasks, shared boundaries and API/web/desktop builds plus mobile three-platform
export passed. Ordinary API checks skipped 15 DB-dependent tests, verified by
the separate disposable run. Client artifact checks confirm the private signing
key is absent and desktop main pins the configured public key.

Remaining dependencies:

- CLIENT-02 / RECOVERY-02: bootstrap, complete historical downloads and durable
  upload/result lookup are implemented in Phases 4/5. Remaining work is local
  interactive conflict resolution, mobile
  adoption and measured large-history download performance.
- DAUTH-02 / RECOVERY-01, OFF-009/018/029/044: real Windows DPAPI/IPC and restart
  acceptance remains blocked by the recorded Application Control/runtime issue.
  Phase 4 completes bootstrap before grants enable local business use; Phase 6
  connects the trusted permission/commit gate to module adapters. Owner-only
  private bank hydration is implemented; local module recovery remains. General sync excludes
  private bank values; membership events are invalidations. Software-clock
  checks do not defeat full OS-state rollback; disconnected revocation is delayed
  until reconnect/lease expiry. Keep production key distribution/rotation in
  release setup; changing the pin requires desktop rebuild and online renewal.
- RECOVERY-02, OFF-028–039: Phase 5 preserves client Godown/category IDs, exact
  commands/dependencies and canonical acknowledgement/echo correlation. Module
  adapters produce valid partial Party/profile/bank/item/opening/definition steps
  and resource-version chains. Reviewed conflict recovery is implemented in Phase 7 below.
- PART-16 / Items INV-09, OFF-028–034: preserve current desktop scope. Advanced
  item-management panels are not enabled (`enableItemManagement=false`), although
  bridge capabilities exist; batch setup/conversion/Godown transfers are live.
  Serial definitions at create are not posted serial openings. Desktop Party
  financial/report screens, wholesale/party pricing panels, printing and other
  unconnected actions remain separate; accurate existing balance cards still
  require financial facts. Business media remains preview-only.
- NEON-04 / PART-16 / Items INV-09, OFF-040–045: actual offline, live API and
  packaged Windows verification remains open. No database rollout or runtime
  acceptance is established by Phase 1 documentation checks.

Phase 1 verification: operation coverage (19 Party / 33 Inventory), 62 local
links, completion flags and `git diff --check` passed. Shared boundaries and all
18 workspace typecheck/test tasks passed; 14 API database tests skipped without
a configured database, and desktop/mobile test scripts remain placeholders.
No runtime/build/packaged Windows verification, code/database change or temporary
capture/report/script file. Pre-existing root package/lockfile edits preserved.

Phase 2 implementation — 2026-12-07:

- OFF-005–008/010: scoped SQLite migration 1, WAL/FULL/FK durability, encrypted
  validated payloads, atomic pending intents/effects/dependencies, immutable
  integer stock/ledger facts, reserved grants/conflicts and sync state. Strict
  main-process IPC provides status, confirmed-record reads and owner-only native
  backup/restore/recovery export with live account/business authorization. No
  renderer SQL/file paths/business-write injection; no new HTTP endpoint or
  PostgreSQL migration. Existing live module adapters remain unchanged.
- RECOVERY-01/02: SQLite backups include WAL commits; upgrades retain snapshots;
  staged restore validates scope/schema/encryption/command effects, preserves the
  original and resets grants/bootstrap authorization. Current pending work blocks
  replacement. A flushed rename journal recovers interrupted replacement.
  Encrypted payloads require the same Windows secure-storage identity; cross-user/
  replacement-device portability remains a reviewed recovery dependency.
- OFF-009 / NEON-04: driver 13.2.0 ships native Node-API binaries, so keep
  `npmRebuild: false`, explicit ASAR unpacking and native/runtime package checks.
  The old generic postinstall rebuild failed without Python; replaced with an
  Electron native-load check. Windows Node loads SQLite, and package assembly
  reached the mandatory packaged persistence check, but Windows Application
  Control blocked `pos-desktop.exe`. Installed Electron also lacked executable/
  path metadata despite install retries. No policy bypass or global config
  change; actual Electron/DPAPI, installer/upgrade and Windows restart remain
  unverified. OFF-009 stays unchecked and Phase 2 cannot claim full acceptance.
- CLIENT-02 / RECOVERY-02 / PART-16 / Items INV-09: next phases still own device
  identity and signed offline grants, complete bootstrap/historical projections,
  worker/acknowledgement/replay reconciliation, indexed module queries and local
  screen writes. Pending intent format is local-only; Godown/category server-ID
  correlation and queued version chains still need the Phase 5 command contract.
  Recovery must gain protected receipt/conflict-state validation with Phase 5/7;
  Phase 2 rejects states it cannot interpret. No fake synchronization is enabled.

Phase 2 final verification: 12 storage tests, two new shared contract tests,
shared boundaries, all 18 workspace typecheck/test tasks (two cached), all four
app builds/exports and 70 local documentation links passed. Fourteen API DB
tests skipped without a configured test database. Mobile export passed after
disabling telemetry only for that command to avoid a restricted global cache.
Windows package assembly included native binaries but its required runtime
probe failed under Application Control; Electron/DPAPI, installed upgrades and
physical Windows restart remain OFF-009/044. Synthetic database fixtures and
the failed unpacked output were removed. Original artifacts, unrelated edits and
pre-existing package-manager changes were retained; no Neon/PG/commit/push change.

### Phase 4/5 review — 2026-12-08

OFF-016–027 have code-level implementations. Phase 4 retains consistent capture,
resumable encrypted staging and atomic publication, with an added final capture
authorization/expiry check. Phase 5 adds owner/device-bound POST /sync/push and
GET /sync/commands/{mutationId}, all supported module commands, atomic source/
replay/feed/receipt commits, no-expiry immutable receipts, dependency blocking,
result lookup after uncertainty, durable local backoff, protected acknowledgements
and canonical effect retirement after a covering download. Owner queue controls
provide status, guarded retry and recovery export.

Rollout requires generated 0032_workspace_commands and manual 0005, in addition
to Phase 4's 0031/manual0004. SQLite migration 3 adds attempt scheduling and
reconciliation. Godown/category creates accept optional client IDs. Existing
callers can omit those IDs. Shared Neon has not been migrated in this review.
At the end of Phase 5, screen repositories and interactive conflict correction
remained open, alongside OFF-009/044 packaged Windows/DPAPI/restart acceptance.

The built-app check found historical tracked renderer JavaScript shadowing
TypeScript sources. Desktop Vite now resolves TypeScript first and renderer
checks use noEmit; existing generated files were preserved. The rebuilt app
includes the current access banner and new sync controls.

Verification: 180 disposable PostgreSQL tests passed with zero skips; generated
and manual migrations applied and reran successfully, and the container was
removed. All 33 desktop tests, 22 workspace typecheck/test/build tasks and shared
boundaries passed. The built Electron app passed an isolated synthetic-IPC smoke
check for queue/conflict display, duplicate-click protection, retry, cancelled
recovery export and synchronized status. This does not verify real Windows DPAPI,
live-account offline screens or shared Neon rollout. Temporary smoke scripts and
their isolated profile were removed after recording these results. No commit or
push was made.

### Phase 6 desktop module integration — 2026-12-08

OFF-028–034 are implemented at code level. Party, Inventory/Godown and Business
Profile bridges now use grant-checked SQLite reads and atomic local saves both
online and offline. The portable planner/projector lives in @pos/api-client,
contracts in @pos/contracts and integer aggregation/outstanding calculations in
@pos/domain. Existing shared screens and availability remain; new module/advanced
panels/media integrations are outside this change. Current owner/private-bank
access and seven-day write expiry are enforced in main. Pending reads/recovery
survive expiry; saved commands/base versions and responses survive restart.

Complete facts drive balances, summaries and stock. Additive legacy-invoice
`itemIds` (requested with includeItemProvenance=true) preserve activity locks for zero-stock/service invoices; older
captures trigger full rehydration without rewriting original invoice fields.
SQLite migration 4 indexes pending overlays. Session/config resume, enrolled
business selection and module operations no longer await background network I/O.
Native scope notifications refresh existing query views and pending business names.

Verification: ten portable local-module scenarios and 36 desktop storage/access
tests, domain/shared checks, all 22 workspace typecheck/test/build tasks and 182
disposable PostgreSQL cases passed with zero database skips. The database suite
compares local/API dated financial cards/catalogue reads and uploads complete
locally planned module chains. Built Electron with real IPC/SQLite and synthetic
grant/encryption fixtures rendered all four included module surfaces offline,
then survived process relaunch with records and five pending commands retained.
Simulated eight-day expiry kept reads available and disabled editing controls.
Temporary host smoke scripts, synthetic keys/profile and captures were removed.

Rollout still needs Phase 4/5 API migrations and matching offline keys in the
root environment, API restart and desktop rebuild/enrollment/bootstrap. A build
without its public pin reports the missing configuration. Shared Neon and real
accounts were unchanged. Windows DPAPI/packaging/restart remain OFF-009/044;
interactive conflict correction is implemented in Phase 7 below. The current projector loads
the scoped dataset before paging; large-history performance/indexed-query work
must be measured under OFF-040–043 and preserve financial parity. Mobile adoption
remains CLIENT-02. No commit or push was made.

### Phase 7 desktop conflict recovery — 2026-12-08

OFF-035–039 are implemented at code level. Shared contracts/planning and reusable
review controls support owner inspection of original changes, downloaded values
and dependent branches. Explicit expiring preview/apply creates reviewed new
commands or keeps downloaded values. Replanning validates current versions,
archived references, tracked-stock availability and one-time opening eligibility;
duplicate additions can explicitly receive new record IDs. No original command,
receipt or financial effect is rewritten. Only the affected unaccepted branch is
resolved, while unrelated eligible uploads continue. Record badges distinguish
local pending/blocked/conflicting effects from accepted-awaiting-download facts.

Native live owner/device/result checks, write-grant checks, fingerprint/expiry
guards and protected atomic SQLite audit prevent silent replay/rebase. Migration
5 upgrades migration 4 without deleting intent. Restore refuses altered/missing
audits and old backups that would roll back decisions. Duplicate apply and
same-scope restart recover the recorded result. Different-device resubmission is
refused; original work remains available for authorized export/recovery.

Verification: five portable conflict cases, nine new native recovery cases (45
desktop tests total), shared boundaries, all 22 workspace typecheck/test/build
tasks and 183 disposable PostgreSQL tests passed with zero database skips. The
server test uploads/replays reviewed replacements and preserves the original
conflict receipt. Built Electron with real IPC/SQLite and synthetic grant,
encryption and HTTP fixtures passed edited preview/apply, resumed dependency
uploads and resolved history after an offline process relaunch; desktop and
narrow layouts were inspected. Temporary keys, profile, scripts, captures and
logs were removed after recording these results.

Remaining CLIENT-02 / RECOVERY-01/02 / DAUTH-02 / NEON-04 work: packaged Windows
DPAPI/install/upgrade/crash/long-outage/multidevice acceptance and physical device
replacement remain OFF-040–045. Recovery edits existing fields/array entries;
complex structural changes use existing module forms after explicit resolution.
Cross-device command reassignment and mobile adoption are not implemented.
Large-history performance remains to be measured. No new HTTP endpoint, server
migration, root environment change, shared Neon deployment, commit or push was
made for Phase 7. Prior Phase 4/5 API/key/bootstrap rollout is still required.

Desktop review fixes — 2026-12-08 (DAUTH-02 / CLIENT-02): stale enrollment/local
authorization completions are cancelled after logout, revocation or selection
changes; cancelled work cannot clear a later authorized unlock. Local Godown
and item-category edits preserve the archive flag when omitted, matching the
existing API; restoring still requires an explicit `archived:false`. Regression
tests reproduce the delayed-grant/late-read races and archived edit/restore
flows. All 18 workspace typecheck/test tasks and shared-code boundary checks
passed, including 50 desktop and 62 API-client tests. Desktop, web and API builds
and the mobile export passed. The ordinary API run skipped
17 database cases; database integration was not rerun for these client fixes.
These fixes do not close the remaining packaged Windows acceptance gates.

Desktop development runtime repair — 2026-12-08 (CLIENT-02): a dependency restore
with install scripts disabled left Electron 39.8.10 without its executable,
causing `pnpm run dev` to fail with `Electron uninstall`. Restored the cached
Windows runtime after matching its SHA-256 against the installed package's
checksums. The Electron native SQLite smoke passed and desktop dev reached
`starting electron app` without the missing-runtime error. This repairs local
dependencies; it does not establish packaged Windows acceptance or live sync.

### Phase 8 desktop acceptance — 2026-12-08

OFF-040–045 are closed for the current automated/host verification scope. On
2026-12-08 the user explicitly requested completion of this verification pass
and deferred the other-PC checks until later. Installed Windows/outage/two-PC
acceptance and production release remain deferred dependencies, not passed tests.
Two new regressions verify daily offline restarts through the exact exclusive
seven-day write cutoff and process exit before the outer local transaction
commits. Earlier saved commands/stock/ledger survive; interrupted effects roll
back, retry succeeds, and expired access retains pending reads until renewal.

All 52 desktop tests, 18 workspace typecheck/test tasks, shared boundaries and
four normal builds/exports passed. The disposable PostgreSQL suite applied and
reran migrations and passed 183 tests with zero skips; the ordinary API run's
17 database skips are covered by that separate run. Grant/download/upload
Swagger examples and shared schemas match the route/documented contracts.

An isolated host Electron run used actual built main/preload/renderer IPC,
Windows safeStorage and native SQLite with a real disposable API/database and
synthetic owner/business. Controlled disconnection saved Party, Item/opening
stock, Godown and business-name changes as five commands. Abrupt process exit,
offline relaunch, reconnect, upload and covering download all passed. A separate
HTTP client and tenant-scoped SQL saw exactly one Party; stock remained 1.250.
Separate Windows encryption probes passed graceful and post-window abrupt
process relaunch. These are host checks, not an installed executable/Web UI or
physical reboot/seven-day wall-clock soak. No real account/shared Neon data or
root environment was modified; both task-created PostgreSQL containers were removed.

The Windows archive now excludes Turbo logs and TypeScript build caches.
Artifact inspection checks root environment/scratch exclusion, the public pin
and absence of the configured server signing private key, JWT secret and DB URL.
Installer creation remains blocked by Code Integrity signing policy: event
3077 (also 3033) identifies Enterprise signing requirements for the packaged
`pos-desktop.exe`. The required after-pack SQLite probe is retained. A later
retry also encountered GitHub DNS failure. No installer/release is claimed.
The user selected another Windows PC; its build/install/restart/reconnect,
two-client conflict and prior-version upgrade steps are in the Phase 8 section
of `apps/desktop/docs/existing_migration.md`. Physical device recovery,
large-history performance, signing/distribution and target Phase 4/5 API rollout
remain dependencies. Temporary fixtures, profiles and failed package output were
removed after consolidation; no raw capture is retained. Original material and
unrelated working-tree changes were preserved. No commit or push was made.

## Infrastructure and production readiness

| ID       | Status                          | Remaining scope                                                                                                                                                               |
| -------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AUTH-SIGNUP-02 | Required before production signup | Choose verified enrollment/recovery/delivery. Static development code `123456` is not phone ownership verification. Password authentication may remain a production choice; the missing piece is trusted enrollment/recovery. |
| ROLLOUT-01     | Per-target release work           | Apply/check migrations and restricted roles on each new target, reconcile legacy data and retain recovery policy. Existing shared Neon rollout through 0023 is complete.                                                      |
| NEON-01        | Data decision                     | Decide whether historical local data needs a reviewed migration; preserve volumes and never reset shared data.                                                                                                                |
| NEON-02        | Team administration               | Individual teammate invitations and secure restricted runtime access; require actual authorized recipients. No owner credentials in clients.                                                                                  |
| NEON-03        | Before customer use               | Separate development/test/production lifecycle, backup/restore and release policy. A testing branch called production is not proof of production readiness.                                                                   |
| NEON-04        | Device verification               | Actual mobile/emulator and packaged desktop end-to-end verification with shared Neon, including local SQLite/client boundaries.                                                                                               |

Most recent backend verification (**2026-11-30**, current working tree):
148 PostgreSQL integration tests passed with zero failures/skips; the runner applied
existing migrations twice against its disposable database and removed the container.
All 22 workspace typecheck/test/build tasks passed (Turbo cache was used where valid),
including 49 contract, 28 API-client and 37 domain tests. The normal unit run skips
its 11 database suites; the separate integration run executes all of them.
Shared-code checks passed with the two existing legacy web tax-helper warnings.
No new schema or migration was needed, and this pass did not access shared Neon.
Completed safety IDs **INVENTORY-WEB-03** and **WAUTH-05** are retained here for
traceability and checked off as PLAN-005/006, rather than left as active gaps.

The earlier shared Neon rollout through migration 0023 is a separate recorded
result: 26 FORCE-RLS tables and append-only revision protection were checked; two
older unmatched database journal entries were preserved, not deleted. See the
[Neon guide](neon-development.md) and [transactions](transactions.md).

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

## Backlog reconciliation — nothing removed by the four-module checklist

Every earlier task remains in its existing section. The following groups were
not all explicitly named by the first checklist; this cross-reference states
where they fit. Completed historical IDs retain their earlier completion status.
A reference here is not a completion mark.

| Existing backlog work                                                                     | Where it belongs                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ALIAS-01; INVENTORY-WEB-01/02; TXN-05/07; UX-LOAD-01; PERF-01; RELEASE-02; NEON-01/03     | Explicit additions PLAN-142/143/144/148/149; related original feature tasks remain.                                                                                                                                                                |
| VERIFY-01/02/03/04/06                                                                     | Field/provider/quick-setting/output acceptance PLAN-135/137/145/147 and the existing verification section.                                                                                                                                         |
| BIZ-02/03/04; FISCAL-01/02/03/04/05                                                       | Required fiscal/year-close dependencies under PLAN-124 and tax/report tasks; configuration alone does not close real behavior.                                                                                                                     |
| AUTH-SIGNUP-01/02; WAUTH-04; DAUTH-01/02/03                                               | Existing auth/browser/desktop acceptance and production enrollment/recovery. PLAN-006/126/133/149 cover dependent safety/release work; the auth module tasks remain separately open.                                                               |
| BIZ-01/05/06/07/08/09; WBIZ-03; DBIZ-01/02; ACCT-01/02/03/04                              | Business/account validation, Tally, lifecycle/history, entitlements/support and client acceptance remain in their original sections. They are broader product work, not an unspoken claim of completion when Items/Parties/Sales/Purchases finish. |
| USERS-01/02/03/04/05/06/07/08/09/10/11/13                                                 | Existing staff reference/client/delivery/audit/seat/permission tasks remain open as scoped. PLAN-125/133/149 and reporting/sharing tasks consume those capabilities without replacing the Manage Users backlog.                                    |
| WUI-AUTH-01; WUI-BIZ-01; WUI-SURFACE-01; WUI-NAV-01; WUI-LAYOUT-01; CLIENT-01/02; NEON-04 | Teammate-owned visual/platform/adapter and offline acceptance. PLAN-126/133/148 links these; no UI work was implemented by this planning pass.                                                                                                     |
| NEON-02; ROLLOUT-01; RELEASE-01; RECOVERY-01/02                                           | Team access remains maintainer work with authorized recipient identities; rollout/compatibility/recovery remain explicit release gates, including PLAN-131/149.                                                                                    |
| MEDIA-01; PRINT-01/02; DOC-01/02; PART-15                                                 | Deferred media/printing/output and separately authorized reference-fixture cleanup remain visible. An unchecked deferred task is not completed parity.                                                                                             |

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

## Frontend branch reconciliation — 2026-11-30

The following local UI decisions and verification notes survived the backlog rename.
Completed rows are retained as completion references; open rows keep their IDs.
The current API guides and main backlog above supersede older API limitations.

## Workspace navigation

- NAV-05 — Implemented 2026-11-27: Create Sales Invoice split action uses white
  label/icons on green in normal, hover and pressed states to preserve contrast.

- NAV-04 — Implemented 2026-11-27: Inventory and Godown Management now share
  full-size panel framing, green workspace header and compact control/table
  density. Godown stock table scrolls within the remaining panel space.
  Browser visual verification pending; inventory operations unchanged.

- NAV-03 — Implemented 2026-11-27: all shared workspace module panels use the
  full content area without outer margins on desktop and mobile, including
  settings, lists, Online Orders and report document panels. Internal control
  spacing retained. Expanded from Parties at the user's clarification.

- NAV-02 — Implemented 2026-11-27: removed dropdown chevrons from horizontal
  primary navigation labels at user request; existing navigation behavior retained.

- NAV-01 — Implemented 2026-11-27: Create actions popover now explicitly scrolls
  within its viewport-constrained height. The global visible-overflow popover rule
  previously overrode the utility and pushed Purchase Transactions outside the
  menu. Purchase action availability/integration is unchanged. Browser visual
  verification remains pending.

## Online Orders

### Current integration plan — 2026-11-30

2026-12-01: User authorized the recommended implementation. Available API flows are now connected in shared UI/web adapters: versioned settings, paged catalogue/inbox, password shopper auth, COD/UPI quote/submission/known-order tracking, separate cancellation and source-linked invoice conversion. Backend remains read-only. See the current web integration section in the module guide. Full UI/reference parity remains open where contracts are missing.

User direction: assess first, then plan integration of the existing
`/app/home/vouchers/online_orders` UI. The current UI is the interaction baseline;
the confirmed shopper-auth exception is phone/password. Preserve controls and
report backend gaps instead of silently simplifying the design. Historical
UI-only notes below remain provenance; their statements that no backend exists
are superseded by the 13 implemented Online Store/Orders operations.

The current field/action mapping and exact contract differences are in
[Online Orders and Online Store](online-orders-plan.md#current-uiapi-integration-mapping--2026-11-30).
Live `/openapi.json` and `/health` returned 200; routes, shared contracts/client,
services and existing test source were reviewed. That assessment did not perform a checkout/conversion or change application source. The later implementation changed frontend/shared presentation and recovery code, with synthetic browser acceptance; it did not change API source, database data, credentials or global configuration.

| Status | ID / owner | Required work and exit criteria |
| ------ | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ ] | ONORD-08 — Backend contract | Support the UI's editable store phone override, branding/MRP preferences and public MRP display. Agree the 160/200-character tagline boundary and delivery amount/tax meaning. No silently dropped settings, business-phone overwrite or reset of hidden delivery tax. Existing wholesale/COD/UPI/stock/threshold APIs remain reusable. |
| [ ] | ONORD-09 — Backend + frontend | Close catalogue name+description search, global/filtered item counts and public-safe quantity-cap gaps. Current API is name-only, paged and boolean inStock. Wire server category/search/paging without treating one page as the whole catalogue or exposing private inventory. Preserve price/tier/tax metadata and revalidate withdrawn items at checkout. |
| [ ] | ONORD-10 — Backend + frontend | Add requested ascending/descending inbox sorting and truthful totals for existing page/count controls. Map search to q, pages to offset/limit with Previous recovery, and render actual string quotation number/status/payment/invoice link. No per-row detail fan-out or client sorting of only a page. |
| [x] | ONORD-11 — Frontend/shared | Preserve Cart → Delivery Address → Payment, with an agreed early estimate stage. Authoritative quote requires shopper auth plus full shipping and selected payment. Add city/PIN to the existing address dialog and review token/expiry/stale-terms handling. New pending schema must retain the exact live submission; do not reuse client-order-ID/expectedQuote preview payloads. Integrate COD and existing UPI instructions without recording money received. Implemented 2026-12-01 with labelled estimates, matching quote identity, expiry/stale-term review, checkout-only address and exact durable replay; synthetic browser tests passed. This does not complete account-saved addresses (ONORD-12). |
| [ ] | ONORD-12 — Backend + frontend | Live storefront password sign-in, local sign-out and one saved delivery profile per shopper per store are connected. Account and checkout use the same saved profile and retrieve the sign-in phone as read-only. Profile GET/PUT and migration 0026 were verified on isolated Neon as recorded in the Online Orders guide. Shopper password recovery and server-side session revocation remain open. |
| [ ] | ONORD-13 — Backend + frontend | Live web Past Orders shows paged summaries for the signed-in shopper in the published store, including cancelled orders. It opens each order on demand using the shopper detail endpoint, which supplies summary/status/UPI. Add full shopper-safe item and address snapshots and define any future merchant hide/remove semantics while retaining immutable facts. |
| [ ] | ONORD-14 — Backend/product + frontend | Resolve functional preview Delete/hide versus backend cancel-and-retain semantics and add authorized lifecycle/history reads for Edit History. Define eligibility for open/invoiced/cancelled records and shopper visibility. Keep Delete and History visible; never substitute cancellation or fabricate history without an agreed contract. Cancellation already has owner/version/reason/replay enforcement. |
| [x] | ONORD-15 — Frontend/shared | Build a source-linked conversion adapter around existing online-order preview/post and real Parties/inventory/device services. Seed original lines, price/tax/delivery/shipping into actual editable/live state; remove fake order-ID-as-party-ID. Show original/proposed comparison, real allocation issues and explicit review. Retain order version/review token/number/mutation body for replay. Never route posting through generic transaction create; initial payments must be empty, with later actual collection through Payment In/allocations. Guard repeated submits and retain source version, token, numbering and the exact reviewed draft after lost responses. Implemented 2026-12-01; synthetic conversion/reload/stale-review tests passed. Actual database races/stock/ledger were verified by the earlier backend suite, not rerun in this frontend pass. Unavailable original inventory items currently block conversion rather than being silently omitted. |
| [ ] | ONORD-16 — Frontend + future contracts | Preserve currently placeholder Edit/Duplicate/PDF/Print/Share actions and document capability boundaries. Quotation edit/duplicate/history/delivery contracts are absent; PDF/print can use an agreed renderer rather than necessarily requiring new endpoints. Do not advertise a protected merchant URL as a public customer document link. These are existing unfinished UI actions, not regressions caused by API integration. Original quotation HSN, batch/manufacture/expiry fields and policy snapshots are absent from the checkout API; do not backfill them from current inventory/settings as historical facts. Live policy is labelled current. |
| [x] | ONORD-17 — Frontend/shared | Introduce live DTO/view-model mappings and scoped adapters using existing typed client, shared schemas and merchant read coordination. Preserve preview contracts for demos with an explicit preview storefront route and storage namespace; /store/:slug must use live data. Remove hardcoded canWrite and focus-driven all-data reloads; enforce actual owner/manager capabilities and independent read failures. No live-error fallback to mocks, demo data migration, or cross-store/account cache/recovery contamination. Implemented 2026-12-01; live `/store` versus `/preview/store`, shopper/merchant token separation, role-aware actions and synthetic browser checks passed. Desktop platform source is unchanged. |
| [ ] | ONORD-18 — Acceptance | After contract gaps are resolved, run full designed UI against disposable fixtures: settings reload/conflict/slug collision/all fields; catalogue counts/search/pages/stock/wholesale; password signup/login/expiry/store isolation; address/Profile persistence; COD/UPI quotes/change/expiry and ambiguous retries; success/Past Orders/detail reload; delete/history visibility; conversion stock/party/charges/review/version/device/races, linked payment and reversal. Cover owner/manager/denied roles, disabled stores, revoked sessions and narrow/short layouts. Run shared/workspace checks and affected builds; do not use shared Neon for destructive fixtures. |
| [x] | ONORD-19 — Store sign-in layout | Fixed 2026-12-01 after the user's screenshot: generic Online Orders label rules applied column flex to outlined captions, putting required stars on a second line over input values. Exclude outlined captions without increasing selector specificity, reuse shared inline caption/42px field styling, compact the modal and account-switch action, and remove redundant session/recovery footer copy. Geometry tests reproduce the old defect and verify empty, focused, filled and invalid sign-in/registration at desktop, mobile and short heights. |
| [x] | ONORD-20 — Delivery address layout | Fixed 2026-12-01 after the user's second screenshot: fieldset overflow let address content paint beneath footer buttons. Put the hint/fieldset in a normal scroll container, constrain the flex form and keep Cancel/Use address in a separate footer. Preserve checkout-only address behavior and unsaved/validation guards. Add/edit, invalid PIN focus, complete textarea visibility after scrolling and reachable aligned actions verified at 1280×900, 390×620 and 684×410. |

Current partial work: ONORD-08 retains read-only business phone and unsupported branding/MRP feedback while preserving delivery tax; ONORD-09 has real server category/name search, paging and tiers but still lacks global counts/description search/exact availability; ONORD-10 has truthful list summaries/pages but lacks API sort/total support. ONORD-13 live Past Orders and on-demand summary/status/UPI are connected. A full shopper detail contract remains pending. ONORD-14 has a separate versioned owner cancellation, with Delete/history still unavailable. ONORD-16 preserves placeholders and labels the protected merchant share URL honestly.

2026-12-02 Past Orders verification passed all 26 Online Orders and preview
storefront browser cases. Against disposable PostgreSQL, the ordering shopper
could sign in from a fresh browser context, reload and open details. A separate
shopper in the same store saw an empty list. Synthetic cases covered paging,
retry and expiry. Shared checks, all 18 workspace tasks and web/desktop builds
passed. Full Online Orders acceptance remains tracked in ONORD-18.

Verification: 32 synthetic browser scenarios passed, including the 10 new Online Orders cases, existing invoice allocation/payment/return coverage and preview storefront address compatibility. Shared checks, all 18 workspace typecheck/test tasks and web/desktop builds passed. API DB cases skipped; Docker was unavailable, so no new database-backed UI acceptance is claimed. ONORD-18 remains open for the missing contracts and full disposable-DB/reference lifecycle checks. Narrow screenshots were visually reviewed. Task screenshots and Playwright outputs remain ignored under apps/web/test-results under the previously recorded execution-policy cleanup block; it was not retried through another mechanism. No API source/schema/migration or shared database writes, commit or push.

Remaining execution order:

1. Backend/product to close ONORD-08/09/10/12/13/14; backend source remains
   read-only in this frontend chat. The live UI currently uses the 160-character
   tagline limit and preserves delivery tax. The API also accepts a zero
   free-delivery threshold; the existing UI requires a positive enabled threshold.
2. Extend the connected settings, catalogue and inbox controls when those
   capabilities exist. Preserve independent errors and scoped recovery.
3. Extend shopper order detail with item and delivery address snapshots when the
   contract is available. Keep business-state prerequisites explicit.
4. Complete agreed Delete/history/document actions under ONORD-14/16.
5. Complete ONORD-18 disposable-DB/reference acceptance. Available API integration
   does not establish full UI parity while these capabilities remain missing.

### Earlier UI/reference evidence

2026-11-27 follow-up (ONORD-06/07): Customer Profile and Delivery Address now use
the common outlined fields with inline required markers, aligned Cancel/Save
actions and a State selector. State is required on new/edited forms and retained
in shopper/order snapshots; legacy profiles/orders without state remain readable.
The same formatter displays state in storefront, order details, quotation and
preview invoice addresses. This does not change tax calculations or add a backend.
Merchant-deleted preview orders are hidden from customer Past Orders and direct
customer detail reads. Open history/details react to same-tab or cross-tab local
storage notifications; no polling/API loop was added. Internal order facts,
deletion history and replay receipts remain intact. Desktop/mobile screenshots
were visually inspected. Synthetic state validation/reopen/reload/deletion test
source is retained; temporary screenshots/output are removed after verification. Production integration
and packaged desktop acceptance remain open under the existing IDs.

**Current scope — 2026-11-26: UI only, explicitly clarified by the user.**
2026-11-27: new merchant stores begin with Create Online Store and derive their
name and initial URL from the selected business. Duplicate business names use a
numeric URL suffix. Existing generated placeholder URLs are migrated; customized
URLs stay unchanged. Store names refresh from selected-business metadata. The
standalone demo remains pre-created; real provisioning/URL ownership is deferred.
Create Online Store now opens the reference three-step introduction before an
explicit guarded Create Store action. Uses shared Modal and existing green tokens;
illustrations use existing icons. No myBillBook legal-policy agreement is copied
because a POS policy destination has not been supplied.
Standing item integration requirement reaffirmed by the user: the real store
catalogue must include only active items with **Show in Online Store** enabled
in item creation/editing (`showInOnlineStore`). Current mock catalogue is allowed
for UI review. Future catalogue reads, cart refresh and checkout must recheck this
flag and handle an item becoming unpublished; do not expose every inventory item
or implement a separate, conflicting storefront visibility flag.

Follow-up UI: saved checkout addresses now show a selected address card with
Edit, using a compact add/edit dialog; cart-added feedback is temporary and clears
on navigation/removal. Merchant rows navigate to the quotation document view at
`/app/home/vouchers/quotation/view/:orderId`, including the three-dot action menu.
Convert to Invoice opens the existing shared invoice editor prefilled from the
local order. Its authenticated route is outside AppLayout, so the editor opens
full-screen without sidebar or workspace navigation; Exit returns to the quotation.
Saving/posting, PDF/print execution and quotation management actions
remain unconnected, explicitly represented as UI placeholders. Unknown HSN,
batch/serial dates and quotation expiry are not fabricated. Free delivery now
requires a positive minimum in the form, with side-by-side delivery/threshold
inputs. Persisted older demo settings remain readable.

Quotation UI follow-up: Delete now reuses `ConfirmationDialog` and the shared
submission guard. It records a persistent local soft-deletion marker and removes
the quotation from merchant lists without destroying the original customer order,
checkout replay record or snapshots. Edit History reuses the version-history
sidebar extracted from the existing Audit Voucher component. It shows the actual
local creation and deletion entries only; no edit versions or user identities are
fabricated. Version selection displays the retained quotation snapshot. These are
local preview operations, not backend delete/audit APIs. Edit/Duplicate/PDF/Print
remain placeholders; invoice Save/posting remains disabled.
2026-11-27: fixed confirmation-button hover contrast by keeping generic Online
Orders hover styles out of native dialogs and defining shared confirmation hover/
pressed states. This prevents a pale background retaining white Delete text.
Visual alignment: Online Orders/settings/storefront now reuse the existing green
theme tokens, Poppins headings/amounts, Inter body text, compact controls/table
rows, tinted section headers and shared workspace panel dimensions. The prior
purple palette was removed. Browser desktop review and web build passed; no
backend or API changes are included in this styling pass.
Online Orders, the three Store Settings tabs, public catalogue, cart, six-digit
demo OTP, delivery profile, COD selection, success and customer history now use
shared presentation and an injected local browser preview adapter. No Online
Orders API, database migration, SMS or payment execution is included. The API
and migration changes initially started in this pass were removed after the
scope correction; shared Neon was not changed.

Run `pnpm --filter web dev`. The normal module route is
`/app/home/vouchers/online_orders`; `/preview/online-orders` allows UI review
without merchant login. Open View for the locally saved store slug. A fresh
preview uses `/store/balaji_pos_barelly`. Mock OTP is `123456`; all order/profile
data is demo data stored on this browser/origin, not a verified customer account.
Core UI/forms/preview behavior live in `@pos/ui`, preview validation in
`@pos/contracts`, and quote arithmetic in `@pos/domain`. App adapters own storage.

Browser checks verified the 401500-paise example with 5911-paise GST, demo
checkout and success, cross-tab merchant visibility, customer history, invalid
negative settings and saved settings reload. Catalogue/account and settings
were visually checked at desktop and 360px widths. Shared boundaries, 44 contract,
26 domain and 12 shared UI tests, and the web build pass. The workspace-wide
typecheck still encounters the existing SalesInvoices `toSorted`/ES2022 error.
The shared UI check passes with ES2023 library definitions; the affected desktop
build also passes. Desktop source and runtime integration were not changed.
Further reference polish, UPI checkout, all setting branches and packaged desktop
acceptance remain open; the UI does not establish any backend or reference parity.

Cleanup limitation: automatic approval review rejected removal of the stopped,
ignored native PostgreSQL fixtures `private/native-pg-GXtwYi` and
`private/native-pg-5snq2R` under `docs/investigations/online-orders/`. Their cleanup
remains pending. They contain only this pass's synthetic local fixtures; no
original user attachments were deleted. Browser screenshots were inspected
inline and no screenshot files were authored.

Reference review 2026-11-26: user supplied 19 screenshots (original attachments
retained). Screens 1–5 cover merchant list/settings; 6–9 catalogue/cart controls;
10–15 cart, phone/OTP, delivery and COD selection; 16 success; 17–19 customer
profile/history/edit. These show UI states, not request/response contracts or
server enforcement. The user reports View opens a new tab at
`/store/balaji_pos_barelly?src=mbb` and placed orders appear in the merchant table.

| Status | ID       | Work and acceptance boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ ]    | ONORD-02 | Merchant view: store URL copy/View in new tab, settings and sharing entry points; search, date range, date sort; Date, Quotation Number, Party Name, Amount, Status, Mode of Payment columns. Screenshot shows Open/COD. Order detail actions, other statuses and conversion remain unverified. Preserve both requested reference route and existing navigation through an explicit route mapping.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| [ ]    | ONORD-03 | Store configuration: enabled state, editable unique slug, company phone/hide-phone, tagline, ordering policy, COD/UPI preferences, branding; MRP/wholesale display, minimum order, delivery charge/free-delivery threshold; stock-only ordering and hide-out-of-stock. Screenshot toggles do not prove save/reload rules, wholesale tiers or UPI collection. Define validation, owner writes, version/replay/sync and enforce applicable preferences at checkout. S3/media remains deferred.                                                                                                                                                                                                                                                                                                                                |
| [ ]    | ONORD-04 | Public storefront: business identity, search/categories/counts, item image fallback/name/unit/price, Add and quantity stepper, cart distinct-line count, added-item popover, company details/contact/policy footer. Show only published tenant items and public data. Handle disabled/missing stores, empty/search-no-result, archived items, loading/errors, narrow screens, slug changes and per-store cart isolation.                                                                                                                                                                                                                                                                                                                                                                                                    |
| [ ]    | ONORD-05 | Cart/quote: remove/update quantity, Back to shopping, Cart → Delivery Address → Payment steps. Example shows two distinct lines, quantities 2 and 1, total 401500 paise, taxable subtotal 395589 and GST 5911; GST is already included in this displayed total. Use shared integer calculations and authoritative server repricing. Test changed prices/settings, withdrawn items, exact money/quantity bounds, minimum order and delivery threshold boundaries. Tax breakdown by item/rate is unverified.                                                                                                                                                                                                                                                                                                                  |
| [ ]    | ONORD-06 | Customer authentication/profile: phone modal, six OTP digits, Edit phone, resend countdown, Verify and continue, saved delivery address selection/edit, profile name/address update with read-only phone, logout. Isolate shopper identity/session from merchant auth and tenant membership. Production SMS/provider decision remains open; a development mock must be labelled and rejected in production. Test wrong/expired/reused OTP, resend/attempt limits, session expiry, cart retention, and customer/store isolation. Do not send reference OTP/SMS without recipient authorization.                                                                                                                                                                                                                              |
| [ ]    | ONORD-07 | Order submission/history: select COD before Confirm Order; immutable order number, recipient/address/payment/line/price/tax snapshots; success with View Order/Back to shopping; own past orders and details. Screenshot success #6 is 401500 paise; screenshot merchant row #5 is 1500 paise, so these are different orders and do not establish a matching write. Require durable idempotent retry, duplicate-click protection, concurrent stock/setting checks, protected own-order reads and atomic merchant visibility. COD is unpaid; do not post invoice/ledger/stock or infer reservation semantics from these screenshots. Determine accounting/conversion/reservation rules separately. UPI verification, cancellation/refund/fulfilment actions, address-form fields and order-detail screens remain unverified. |

| Status | ID       | Work and evidence boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ ]    | ONORD-01 | Investigate reference `/app/home/vouchers/online_orders` and agree the backend/common contract before implementation. User supplied YouTube video `biCk01DC868` on 2026-11-26. Its Hindi auto-generated transcript describes generating/copying an online-store link and promoting it through WhatsApp Business profile website, Status, Quick Replies and Away Messages. This is tutorial evidence, not a verified current order API or order lifecycle. Inspect storefront checkout, order details/status actions and invoice/stock/payment effects separately. Existing item `showInOnlineStore` is a visibility preference, not store publishing. Local navigation currently points to `/app/online-orders`. No implementation or external messaging was performed in this review. |

## Web API performance

2026-11-27. The user requested a complete audit of current web API calls and a
retained backend handoff. [Web API performance](web-api-performance.md) is the
canonical report, with endpoint coverage, request counts and freshness/access
limitations. No backend contracts or shared Neon data were changed; unrelated
teammate edits were preserved.

| Status | ID | Work |
| ------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [x] | WAPI-01 | **Frontend audit and implementation.** Current live routes, auth lifecycle and preview-only routes traced. Shared focus/freshness/retry policy; same-scope read batching without identity caching; response-based category/godown updates; targeted inventory/financial invalidation; shared invoice/barcode/settings caches; lazy Party definitions; balance ID-set reuse; definition/profile cache separation; in-flight-only unit activity reuse. Fast responses are delivered before slow batch siblings, while the lock waits for all work. |
| [ ] | WAPI-02 | **Acceptance and latency.** Synthetic browser and shared unit checks cover request counts, stale focus, sorting, saves, cache reuse, retry, keyboard/draft behavior and scope/failure handling. Live backend latency/load, all screen-reader/device cases and packaged Windows remain unverified. Full workspace typecheck retains unrelated OnlineOrderQuotation optional selectedId and SalesInvoices ES2022/toSorted failures. Backend database tests skip without an explicit test database. |
| [x] | WAPI-03 | **Page-row balances integrated during conflict resolution.** The incoming includeBalance=true Parties list contract replaces per-row balance fan-out while preserving shared freshness/scope checks. Business-wide summaries remain PART-02. |
| [ ] | WAPI-04 | **BE warehouse stock.** GET /inventory/balances and /inventory/batches are per item. Design a paged warehouse-stock read to replace catalogue-wide fan-out; preserve batches, snapshots and RLS. |
| [ ] | WAPI-05 | **BE catalogue scale.** GET /inventory/items has no paging/search/projection contract. Add bounded query semantics and inspect real database plans before choosing optimizations. |
| [ ] | WAPI-06 | **Remaining item retry lookup.** Incoming owner enforcement, actor-bound replay and delete-version checks are implemented (PLAN-005). GET /items/{id} and multi-step setup status lookup remain useful; preserve existing retry identity and partial item/batch/opening recovery. |
| [ ] | WAPI-07 | **BE verified response scope.** Evaluate response/session metadata that can safely eliminate a separate /account/me preflight. Do not weaken live membership or session-epoch enforcement. |
| [ ] | WAPI-08 | **BE timing and cache policy.** Instrument request/DB cost for catalogue, warehouse and financial reads; review private version/ETag and sensitive inventory/items cache directives. No production bottleneck/index claim is verified. Evaluate existing /sync/pull before proposing new polling APIs. |
| [x] | WAPI-09 | **Second pass over mutation paths.** The first audit missed normal Party edit-save invalidating detail/bank/all balances. Save commands now return confirmed snapshots and bank/opening flags; plain edits hydrate editor/detail caches and revalidate only list/filter membership. Consecutive edits use the returned version. Definition writes update cache from confirmed responses, multi-field saves share a scope check, archive/restore stop blind detail/bank invalidation, and cancelling an item editor no longer refetches the invoice catalogue. Bank/opening/version and incomplete-save recovery reads remain. Report rewritten in simple Hinglish. |
| [ ] | WAPI-10 | **BE bank acknowledgement.** Evaluate adding confirmed updatedAt alongside version to the sanitized PATCH /parties/{id}/bank-details acknowledgement so known profile/input state can be updated without extra reads. Preserve private-bank replay/sync restrictions. |
| [x] | WAPI-11 | **Current Swagger/web audit, 2026-12-01.** Read all 114 operation summaries/descriptions, all 496 distinct documentation descriptions, request/query/success envelopes and Session/Error references; trace shared client to actual web/shared-UI callers. Inventory identifies 74 reachable operations and 40 without web callers, with partial-capability limits. Findings consolidated in docs/web-api-performance.md. This is source/contract review plus synthetic regression, not 114 live API executions or exhaustive nested-field certification. |
| [ ] | WAPI-12 | **Existing financial API adapters.** Connect Party ledger/as-of balance and invoice-scoped outstanding/ageing with correct pagination, as-of dates and server summaries. Current reports use workspace party rows; do not treat a page as a complete report or combine posted-invoice outstanding with original opening balances. Reuse TXN/PART/report tasks. |
| [ ] | WAPI-13 | **Invoice revision UI and stale capability copy.** GET/POST transactions/{id}/revisions already exist. Web edit still claims API editing unavailable. Connect restricted owner/device/version revision/history workflow under TXN-12; preserve original facts and checkout shipping. Do not recommend cancellation merely because the web revision adapter is missing. |
| [ ] | WAPI-14 | **Existing master/settings APIs without web adapters.** Invoice Settings (3), bank metadata mutation/detail/QR (6), advanced item pricing (4), Party category/custom-field restore (2) and serial opening POST exist. Manage Users is wired on Web. Respect teammate settings ownership and existing module tasks; distinguish these integration gaps from genuine missing bank-ledger/accounting/provider contracts. |
| [ ] | WAPI-15 | **Partial transaction capability.** Existing web uses sales posting, sales returns and invoice-linked Payment In. API support for purchases, Payment Out, standalone advances and advance allocations does not mean those UI flows are integrated. Complete using the existing module plan and original mutation/device/stock rules. |
| [ ] | WAPI-16 | **Backend Swagger refinements/docs follow-up.** Generated party creditLimitPaise advertises signed safe minimum although shared validator rejects negative input; catalogue/voucher bounds remain PLAN-008/142. Inventory movement description mentions dates but query has itemId/godownId/limit/offset only. Backend owner should reconcile descriptions/generated bounds/refinements without silently narrowing client contracts. Backend left unchanged in frontend audit. |
| [ ] | WAPI-17 | **Remaining online-store capability mapping.** Merchant status filtering exists without an inbox control; delivery GST is preserved read-only; explicit null slug release needs a deliberate UI action. Live web uses the store-scoped shopper profile and Past Orders list. Full shopper order detail, account recovery and server-side sign-out remain open. See ONORD-12 and ONORD-13. |
| [ ] | WAPI-18 | **Audit acceptance boundary.** Shared checks, all 18 workspace typecheck/test tasks and web build pass. 24 online/storefront browser cases passed, including two delayed-response skeleton regressions; the subsequent 15 API/navigation/inventory cases completed with passed last-run marker and zero failed test IDs (process output handle expired before final collection). These are synthetic fixtures, not shared Neon writes or backend tenant/concurrency acceptance. Exhaustive nested-field/lifecycle/role tests remain PLAN-142 and module acceptance work. |

2026-12-02 merge verification used commit `9b896cc`. Shared checks, all 18
workspace tasks, web/desktop builds and 157 disposable PostgreSQL tests passed.
The browser run passed 59 of 60 cases, including source-linked invoice
conversion with paged item selection. The inventory editor reopen timed out
once. All six inventory cases passed in the isolated rerun.

Final checks: 15 API/navigation browser scenarios and three storefront scenarios
passed, including profile/bank concurrency, consecutive Party edits, selected-party
invoice navigation/reload, definition saves and editor cancellation. 35 API-client,
46 contracts and 17 UI tests passed. API-client types, web production
build, shared boundaries and diff whitespace passed. The workspace command still
fails on the recorded unrelated UI errors after 15 tasks. No live backend speed
percentage or exhaustive accessibility claim is made.

The requested audit is retained as a user deliverable. Temporary Playwright
diagnostics and last-run output are removed after consolidation. Original user
screenshots and private investigation artifacts are preserved. No commit, push,
deployment or teammate message was performed.

Merge integration verification (2026-11-28): Resolved all four main-pull conflicts while retaining storefront preview exports, invoice pricing/draft exports, inventory notes and both backlog updates. Fixed the existing optional selectedId prop typing in OnlineOrderQuotation without changing selection behavior. All 18 workspace typecheck/test tasks and all 18 browser regression scenarios passed; shared boundary checks passed. API database tests remain skipped without a configured disposable test database; no migrations or shared database changes were run. Temporary browser screenshots and last-run output were removed. Merge commit remains pending user action.

### Staff Management navigation — 2026-11-28

- [x] STAFF-NAV-01: Group Attendance & Payroll and Manage Users under Staff Management in shared navigation. Web Manage Users opens at /app/manage-users and remains available at /app/settings/users through the retained Settings tab, as clarified by the user. Legacy settings/user-management links preserve query/hash.
- [ ] STAFF-NAV-02: Web Attendance reads and writes staff and attendance. The
      Payroll controls and reference Activity screen still need live integration;
      see STAFF-UI-02..05.

### Staff attendance and payroll backend

- [x] STAFF-API-01: Owner-only tenant APIs for the roster, enrollment,
      attendance, business attendance settings, and Manage Users staff
      membership sync. Migration 0028 and 0029 were applied; see
      [Staff API](staff-payroll-research.md) and the Neon rollout notes.
- [x] STAFF-API-02: Completed 2026-12-03. Attendance accepts duration-only
      legacy overtime, fixed amounts, owner-entered hourly rates and salary
      multipliers. Saves the calculated paise amount and pricing inputs on the
      versioned attendance day. Migration 0030 is on shared Neon. All 160
      disposable PostgreSQL tests, overtime domain tests, typechecks, Swagger
      validation and Neon checks passed. A clone-only Staff HTTP run stalled and
      was not counted as evidence; the temporary clone was removed. UI wiring
      and payroll consumption remain open.
- [ ] STAFF-API-03: Implement and verify payroll salary accrual/proration, pay
      cycles, previous-cycle dues, and salary preview against the researched
      reference rules. Do not infer the complete formula from the one ₹9,000
      monthly fixture.
- [ ] STAFF-API-04: Research and implement staff payments/collections, account
      mapping, expense or ledger effects, corrections/reversals, history and
      idempotency. No payment API or accounting entries exist yet.
- [ ] STAFF-API-05: Decide and implement attendance time-history semantics,
      pre-enrollment corrections, overnight shifts, automatic Present/Weekly Off
      generation and precedence after prospective reference checks.

### Staff attendance and payroll UI — 2026-11-28

See [Staff attendance UI](staff-attendance.md) for the current routes, connections
and screenshot provenance.

- [x] STAFF-UI-01: Shared first-visit empty state, zero summaries, Add Staff form,
      populated/filtered lists, staff details/edit/deactivation, attendance codes,
      same-day check-in/out, overtime draft, settings and payment draft/history.
      Web route is connected; Manage Users remains in Settings too.
      Shared schemas infer draft types and shared domain helpers handle paise.
      Add to attendance uses the default Staff type at enrollment.
- [x] STAFF-UI-02: Web uses the existing owner-scoped API for staff profiles,
      enrollment, manual attendance and supported settings. Manage Users linked
      staff appear in the live roster and the existing editor supports initial
      `pay: null` setup. Daily totals and CSV use saved marks. Payroll and payment
      posting remain under STAFF-UI-03. Web Manage Users can invite staff and
      link them to the roster after acceptance.
- [ ] STAFF-UI-03: Payroll salary accrual/proration, last-month dues, cycle rules,
      overtime pay, expense posting, payment corrections and permissions remain
      unimplemented. Web preserves the existing Payroll, Clear Dues, Make/Collect
      Payment and Transactions surfaces. Live drafts validate, with posting
      unavailable. Live payroll balances and payment history remain unavailable.
- [ ] STAFF-UI-04: Staff app invitations/link delivery, reminders, geo-location,
      payslips and the reference Activity module need contracts and verified behavior.
      Session activity and Get Staff App link were removed at the user's request on
      2026-11-30. No reference financial
      writes or payroll rules were verified from the supplied screenshots.
- [ ] STAFF-UI-05: Desktop route integration and packaged Windows/device parity
      remain with their owners. Shared presentation is available without app-specific
      imports. Overnight shifts and all reference salary payout/cycle variants remain
      unverified.
- [x] STAFF-UI-06: Styling aligned with the existing workspace after user feedback:
      shared full-width panel and green header rules, existing primary/status tokens,
      compact cards/controls, divided table cells, shared persistent outlined captions
      and matching modal dimensions/actions. Purple accents and the separate inset
      card treatment were removed.

Verification: all 18 workspace typecheck/test tasks and shared-boundary checks passed. The web production build and 21 synthetic browser scenarios passed, including the three new staff workflows; the final three staff scenarios passed again after guarding rapid staff deactivation. Browser checks cover empty onboarding, invalid fields/focus, time ordering, payment precision and duplicate Save, settings/defaults, filters, prior-day restrictions, fresh drafts, inactive history, reload reset and narrow/short viewport unsaved-change actions. Desktop consumer build passed; packaged/native behavior and live payroll remain unverified. API database tests skipped without a disposable database; no backend or shared database writes were performed. Temporary task screenshots and Playwright last-run output were removed; original user screenshots remain.

- [x] STAFF-UI-07 (2026-11-30): Staff row/name opens a full split detail view, with staff switching, monthly attendance and date-specific time/overtime dialogs, Payroll/Transactions/Details tabs, payment, edit and deactivate actions. Uses existing theme; backend/session-preview limits remain. Download and additional reference payment actions remain unverified and are not fabricated.

Staff detail verification: shared-boundary check, UI/web typechecks and web production build passed. Three staff browser scenarios passed with the new full-detail flow, month navigation, tab switching and payment history checks; desktop screenshot was visually reviewed. Temporary screenshots and last-run output were deleted after consolidation. Original user image retained. No backend writes or reference payroll parity claimed.

- [x] STAFF-UI-08 (2026-11-30): Header split payment/collection menu, selected-month
      attendance CSV download, locked payout/cycle/opening fields in Edit Staff, and
      confirmation-based soft deletion in the staff menu. Collections update signed
      preview balances and transaction history; deletion retains underlying preview
      facts and hides the staff record. No API, membership, expense or ledger writes.
- [ ] STAFF-UI-09: Reference collection fields/accounting, download file format/
      payslip contents, deletion eligibility/restoration and edit restrictions beyond
      supplied screenshots remain unverified. Current CSV is attendance-only. Live
      payroll integration must establish these contracts before financial use.
- [x] STAFF-UI-10 (2026-11-30): User requested a mock table row. The session preview
      now seeds Demo Staff with synthetic contact, ₹8,000 monthly salary and zero
      opening balance; no API write. Reset/reload recreates the mock. Deleting all
      visible staff exposes the original empty onboarding state.

Header/mock verification: all four staff browser scenarios passed after adding the mock, including locked editing, collection balance/history, selected-month CSV download, deletion cancel/confirm, empty onboarding after mock removal and reset on reload. Web production build and shared checks passed; all 18 workspace checks passed before the mock-only seed change. API database cases skipped without a disposable fixture. Temporary screenshots/last-run output removed; user images retained.

- [x] STAFF-UI-11 (2026-11-30): Compacted staff detail tabs, month/content gaps, summary cards and attendance rows to expose more dates. Desktop rows target 36px instead of 45px; month controls, sticky headers and internal scrolling retained. No zoom or transforms used.
      Compact layout verification: production assets built, all four staff browser scenarios passed, and the desktop detail screenshot was visually checked. Temporary screenshots and last-run output were removed.

- [x] STAFF-UI-12 (2026-11-30): Reference-aligned compact Details cards for staff/salary/app-access, transaction date/type filters with distinct filtered empty state, and monthly Payroll totals/breakdown with collapsible attendance categories. Real session payments/collections are summed through shared integer helpers. Earnings, previous-month payroll balance, loan and app access remain explicitly unavailable; no inferred salary accrual or fabricated Active app-access badges. Custom range requires a nonempty ordered range through today.
      Tab layout verification: UI typecheck, web production build and shared-boundary checks passed. Four staff browser scenarios passed, including filtered transactions, grouped detail cards and expandable payroll rows. Desktop Details/Payroll screenshots were visually reviewed and then deleted along with task screenshots and last-run output; original user screenshots retained. Financial/API limitations unchanged.

- [x] STAFF-UI-13 (2026-12-03): Make the roster header, staff detail sidebar,
      roster rows and detail panels explicit components. Use the shared tabs,
      back navigation and filter controls documented in
      [Web and desktop UI](desktop-shared-ui.md#compose-workspace-controls).
      Staff Attendance and Manage Users compose their headings and actions
      with the shared `WorkspaceHeader`.
      Keep the existing layout, Payroll, Clear Dues and payment draft flows.
      Verification: 66 browser scenarios passed across Staff, Parties, Inventory,
      Online Orders, Cash & Bank and Expenses. Staff checks covered keyboard tabs,
      sidebar selection, opening Add Staff and retaining a transaction filter
      between tabs. Shared checks, all 18 workspace tasks and Web/desktop builds
      passed. The header and sidebar were visually reviewed and the temporary
      browser captures and runner output were deleted.

Live Web verification (2026-12-03): Seven browser scenarios passed against
disposable PostgreSQL. They covered reload persistence, lifecycle actions,
defaults and manual clears, CSV navigation, linked staff salary setup, duplicate
submit, a lost write response, stale-version recovery, business switching and the
preserved payment drafts. A focused rerun verified stale recovery for a staff
record with an international mobile number. The desktop-width Payroll panel
and narrow enrollment dialog were visually reviewed. Temporary review
screenshots and runner output were deleted.

### Shared workspace component coverage

- [x] UI-SHARED-01 (2026-12-03): Migrate matching headers, tabs, back actions,
      forms, tables, filters and buttons across live and preview Web and desktop
      screens, including Cash & Bank. Module styling and submission rules stay
      with the caller. The shared-boundary check used by CI catches direct markup
      that bypasses the common components.
      Verification: 127 of 129 browser scenarios passed on the main run.
      Two stale auth selectors were updated to the current Settings button and
      switching status. Both scenarios passed on rerun, along with a new Print
      and Invoice Settings tab test. All 18 workspace tasks, shared checks and
      Web/desktop builds passed. Cash & Bank was visually checked at desktop
      and narrow widths. Temporary browser captures and results were removed.

### Web invoice handoff carried across the merge

Local TXN-13..18 handoff IDs overlapped the incoming transaction plan. They are
now explicitly WEB-TXN-13..18; incoming TXN-13/14 keep their existing meanings.
TXN-10 web filters/summaries and TXN-11 preview/post, device registration, durable
actor/business attempt recovery, Payment In and linked credit-note UI are already
implemented. Live financial, fiscal/printing and platform acceptance remain open.
TXN-12 remains frontend integration of the incoming restricted revision APIs; the
older statement that posted invoice updates have no API is superseded.

| Status                            | ID         | Remaining scope                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pending backend contract          | WEB-TXN-13 | Device/financial-year sequence metadata/recovery read: counter exists but trusted next sequence is absent. Web asks for an unused manual sequence instead of guessing from a page; retain device-assigned numbering across sale/purchase/returns.                                                                                                             |
| Pending backend contract          | WEB-TXN-14 | Returnable-lines and return-preview API: GET transaction has original quantities, not remaining quantities/serials/allocations after earlier returns. Web sends source-linked quantities and backend revalidates; exact refund is confirmed only after save.                                                                                                  |
| Pending backend contract          | WEB-TXN-15 | Per-document terms/display bank/QR/signature and line-text overrides are absent from transaction preview/post payloads. Existing controls explain their limitation; do not silently discard editable content. A reviewed snapshot contract is required if supported.                                                                                          |
| Pending backend contract          | WEB-TXN-16 | Linked invoice settlement history: initial components and aggregate settlement are available, but complete subsequent payment/allocation/return/cancellation detail is not. Request a bounded source-linked read instead of fetching all party transactions.                                                                                                  |
| Pending backend contract          | WEB-TXN-17 | Actor-bound mutation-result/status lookup would improve ambiguous online-save recovery. Current web stores and explicitly replays the identical request; a later permission failure does not erase an earlier unconfirmed attempt. Storage is browser-local, so clearing browser data loses recovery assistance.                                              |
| Pending frontend / separate scope | WEB-TXN-18 | Advance-selection/allocation UI can use the existing allocations API; do not report it as a missing backend API. Quick-settings persistence, full settlement presentation, standalone credit notes, exports/printing/fiscal flows and desktop/mobile adapters remain separate. Backend handoff with current endpoints and reasons is in docs/transactions.md. |

INVENTORY-WEB-04: request batching, scope checks, response-driven category/godown
cache updates and targeted invalidation remain implemented; live load/freshness
and packaged desktop acceptance are still open. PLAN-005 supersedes the older
INVENTORY-WEB-03 statement that owner enforcement and replay are missing.

### Merge reconciliation verification — 2026-11-30

Resolved four shared-code conflicts by combining existing read batching,
independent read failures/session-lock ordering, targeted inventory invalidation,
response-driven category/godown caches and Party draft/version reuse with incoming
item mutation metadata/delete versions and includeBalance list responses. Party
list balances now avoid per-row financial reads; the browser fixture checks a
nonzero returned balance, sort refresh, zero balance fan-out and stale-tab policy.
Incoming item setup recovery and delete replay/error tests are retained alongside
local batching/owner/scope tests. No API source, schema or migration was changed by
this resolution; incoming staged backend work remains intact.

The settings backlog deletion was resolved in favor of the canonical project
backlog. Local navigation, storefront, Staff/UI, API audit and invoice handoff
findings were consolidated here; old backlog links were updated. Overlapping
local invoice handoff identifiers are explicitly aliased as WEB-TXN-13..18 so the
incoming TXN-13/14 plans retain their meanings. Current safe-item and list-balance
contracts supersede older missing-backend claims.

Validation: all 18 workspace typecheck/test tasks, shared-boundary checks, web
and desktop builds, and 22 synthetic browser regression scenarios passed. API
DB cases skipped without an explicitly configured disposable database; this is
not deployed-RLS or live financial acceptance. No shared database writes,
commit or push were performed. Task-generated browser screenshots and last-run
output were removed after consolidation; original user-supplied images remain.

- [x] PARTY-UI-01 (2026-11-30): Fixed Party detail Create Sales Invoice split-action layout. The chevron used the 252px full-label class and rendered as a blank second button; it now uses a 36px trigger joined to the main action. Existing menu, keyboard opening/Escape and selected-party invoice navigation preserved. Vite build, shared checks and focused browser regression passed, including trigger-width assertion. No API changes.

## Expenses UI — 2026-11-30

See [Expenses UI preview](expenses.md) for routes, read-only reference provenance
and the current session boundary. Existing BANK-01 still owns real expense/ledger
accounting; this UI work does not complete it.

- [x] EXP-UI-01: Shared list/empty state, search/date/category/sort controls,
      create/edit/detail, item catalog/picker/create/edit, category management,
      quick settings, keyboard hint and transaction/category report presentation.
      Existing green theme, compact fields/table, local soft-delete confirmation,
      shared validation and duplicate-submit guard reused. No reference mutations.
- [ ] EXP-UI-02: Backend expense/item/category/numbering/settings contracts and
      durable scoped expense adapters. Existing Parties and bank metadata selectors
      are now connected for reads (EXP-UI-07); expense posting remains a preview.
      Current records/settings/items are React-memory preview only. Number uniqueness,
      financial-year sequences, permission/replay/concurrency and restoration need
      reviewed contracts. No stock or accounting events are written.
- [ ] EXP-UI-03: Verify GST/jurisdiction, inclusive price, discount ordering,
      charge taxation, ITC, product/service and staff payroll interactions before
      posting integration. Current shared POS calculator preview uses same-state
      tax, after-tax discount and no automatic round-off; it is not reference parity.
- [ ] EXP-UI-04: Remaining reference conditional branches, populated report
      export/print, destructive-action restrictions, optional/required fields,
      date presets across fiscal/calendar boundaries, role/plan/device behavior,
      production data scale and packaged desktop route wiring remain unverified.
      Unknown Delete controls were not clicked under the user's no-submit/post rule.

Expenses UI verification: all 18 workspace typecheck/test tasks passed; affected
UI typecheck, shared-boundary and formatting checks passed after final changes.
Web and desktop consumer builds passed. Twenty-two browser regression scenarios
passed across Expenses, Staff, Inventory and the API/navigation audit. All three
Expenses scenarios passed again after reusing the existing shared item GST-rate
preset catalog. The shared preview calculation test verifies exact ₹240 output
for two ₹100 items at 18% GST, a ₹10 untaxed charge and ₹6 after-tax discount;
invalid dates, quantity precision and overdiscounting are rejected. Rapid triple
Save Preview creates one record; edit/report/filter/delete, settings/category
validation, dirty discard and 390px layout are covered. The save/discard navigation
guard was corrected before the final pass. Desktop/mobile screenshots were
visually reviewed and deleted, along with task diagnostics and last-run output.
Reference observations remain in docs/expenses.md; no raw captures were saved.
API DB cases skipped without a disposable test database. No reference mutation,
API/schema/migration change, shared database write, commit or push was performed.

- [x] EXP-UI-05 (2026-11-30): Fixed Expenses Reports header overlap. Its text trigger now has an explicit full-label button class instead of ActionMenu's default square icon-button width; icon/text spacing and adjacent settings actions remain separate.
      Reports spacing follow-up: production assets built and all three Expenses browser scenarios passed. Task screenshots and last-run output were removed.

- [x] EXP-UI-06 (2026-11-30): Removed the two user-specified Expenses list/save preview messages. Empty status markup no longer adds a gap. Session data behavior is unchanged.

- [x] EXP-UI-07 Completed 2026-11-30: user requested field/dependency recheck. Replace free party text with a scoped/paged searchable selector backed by existing Parties API and retain selected party ID/name snapshot; remove the invented Optional caption. Add Payment Made From backed by active bank metadata for UPI/Card/Netbanking/Bank Transfer/Cheque, preserve leading-zero IDs, clear stale selection on payment-mode changes. No expense posting or accounting integration.

- [x] EXP-UI-08 Completed 2026-11-30: add missing Raw Material/Rent Expense preview categories; restore Select payment-mode placeholder and custom prefix/sequence toggle from reference. Fresh read-only GST/non-GST/party/payment/settings inspection 2026-11-30; no reference Save was submitted. Required-party enforcement, bank requirements, successful writes, jurisdiction/ITC rules and complete hidden-field parity remain EXP-UI-03/04.

Expense field follow-up verification: all four expense browser scenarios passed, including active API party pagination/phone search, error/Retry, party ID/name and bank selection retained through save/detail/edit, cash-mode clearing, missing category options and numbering settings. Existing shared schema/client and scoped read coordination are reused. No expense/reference write or database migration. UI screenshots were reviewed and removed.

## Cash & Bank UI — 2026-11-30

- [x] CASH-UI-01 Completed 2026-11-30: shared split account list, cash/unlinked/bank selection, balances, transaction table/detail and empty state, all observed date presets/custom range and statement export. Reference URL: https://mybillbook.in/app/home/cash-bank/; selected-business read-only UI inspection on 2026-11-30. Account/transaction writes were not submitted.
- [x] CASH-UI-02 Completed 2026-11-30: reusable account create/view/edit with optional bank details, confirmation number, opening/date, UPI; copy/share details; delete confirmation. Reference Delete Account was not clicked because deletion eligibility/recovery is unknown. POS uses recoverable preview removal and immutable opening facts; reference edit exposed opening fields.
- [x] CASH-UI-03 Completed 2026-11-30: Add/Reduce Money and Transfer Money, account selectors/date/amount/remarks, exact preview balances, duplicate-save and unsaved-draft guards. Session-only synthetic data; no financial execution or ledger writes.
- [ ] CASH-UI-04 Live integration remains separate: existing bank metadata APIs can be reused, but bank running statements/cash adjustments/transfers/opening correction/reconciliation need reviewed contracts (BANK-01). Do not infer bank balances from party balances or count opening entries twice.
- [ ] CASH-UI-05 Exhaustive parity remains unverified: successful create/edit/delete/adjust/transfer read-back, validations/server limits, final Share delivery/recipient controls, statement file contents, custom date calendar, other roles/plans/devices, conditional transaction actions and packaged desktop. Reference statement download triggered a Chrome download; file contents not inspected. No reference financial mutation authorized by screen-inspection request.

Cash & Bank verification: all 29 synthetic browser regressions passed across Cash & Bank, Expenses, Staff, Inventory, storefront and the API/navigation audit. All 18 workspace typecheck/test tasks, shared-boundary checks and web/desktop builds passed; the final bank-form compatibility adjustment passed UI typecheck. Three Cash & Bank scenarios cover empty/create/view/edit/copy/delete/restore/reset, exact transfer/reduction totals, amount validation, CSV export, date ranges and narrow/short unsaved-save behavior. Desktop/narrow screenshots were visually reviewed; temporary test screenshots and last-run output removed. API database cases skipped without a configured disposable database. No API implementation/database schema/migration, shared database write, commit or push. Cash & Bank itself remains session-only; no financial/reference parity claim.

- [ ] CASH-UI-06 Cleanup blocked: one reference statement PDF downloaded during this inspection remains in Chrome Downloads. Chrome identified it as a cash/bank PDF; its contents were not read. Explorer access was not approved, so file cleanup could not proceed. No other Downloads were touched. The temporary Downloads tab was closed and the Cash & Bank reference tab restored. Do not confuse this download with user-supplied original materials.

- [x] CASH-UI-07 (2026-11-30): Fixed user-reported oversized Add Bank Details checkbox and wrapped label. Cash/Bank text-field selectors now exclude checkboxes; the existing shared compact switch styling is extracted and reused by Cash/Bank and Online Orders. The label stays on one line and the switch stays compact. Web build/shared checks passed; the desktop modal screenshot was visually reviewed. No data or accounting changes.

Switch follow-up verification: all three Cash & Bank browser scenarios passed, including a regression bound on switch dimensions, and the screenshot showed the compact off state with a single-line label. Temporary screenshot/last-run cleanup was attempted but rejected by execution policy; those files remain under apps/web/test-results. Original user screenshots were preserved.

- [x] CASH-UI-08 Completed 2026-11-30: user clarified that the supplied Adjust Balance screenshot is the table-row detail. Make the entire row clickable while preserving keyboard activation through its Type button; show a reference-shaped Adjust Balance detail for opening/Add/Reduce entries, with selected account, selected Add/Reduce pills, current balance, recorded date/amount, balance after the entry and remarks. Keep recorded facts read-only and transfers on their existing source/destination detail. Use the stored row balance without adding the opening a second time.

Row-detail verification: web production build, shared checks and all 18 workspace typecheck/test tasks passed. All three Cash & Bank browser scenarios passed; opening detail is opened through the date cell, account/amount/remarks and selected Add Money state are checked, input is read-only and no Save is exposed. Transfer details remain covered. The generated desktop detail screenshot was visually reviewed. Test screenshots/last-run output remain under the previously recorded execution-policy cleanup block; no alternative deletion mechanism was used. No API/database writes or financial rule changes.

- [x] ONORD-21 — Storefront visual refresh (2026-12-01): user selected white + emerald. Shared public header, footer, cards, category navigation, checkout steps and empty state restyled. Shared checks, 18 workspace tasks and web build pass. Eighteen browser scenarios passed; the catalogue case timed out during concurrent asset rebuilding, then passed alone against the completed build. Desktop catalogue screenshot reviewed. Further broad visual refinement and empty/mobile catalogue review remain follow-up scope; existing API/recovery behavior is preserved.

- [x] ONORD-22 — Store details card (2026-12-01): emerald store icon, clearer identity/tagline, minimum-order badge with No minimum for zero, expandable labelled contact/policy sections and chevron. Web build/shared checks and desktop/mobile populated + empty catalogue browser checks pass; screenshots visually reviewed. Existing test-artifact cleanup restriction retained.

- [x] ONORD-23 — Compact store card (2026-12-01): user requested a sleeker density. Reduced card padding, icon size, heading/tagline sizes, badge padding and expanded-detail gaps while preserving all details/actions.
      Compact-card verification: web build/shared checks and both desktop/mobile catalogue/detail browser checks passed; mobile screenshot reviewed. Temporary screenshots remain under the previously recorded ignored test-output cleanup restriction.

- [x] ONORD-24 — URL settings false rejection (2026-12-01): normalize business-phone display/comparison with the same shared helper as form validation, preventing unchanged local-format phone from being mistaken for a store override. Unsupported preferences now have field-specific errors. Regression confirms a URL-only save sends only slug, with no phone/branding/MRP fields. Shared UI tests and boundary checks pass.

- [x] UI-FOCUS-01 (2026-12-01): user's global single-border policy implemented in shared theme. Native fields use one 1px emerald focus border, with duplicate outlines/rings/shadows suppressed; compound bordered controls own their outer boundary and suppress the child's duplicate edge. Keyboard actions use one inset 1px green indicator; forced-colors keeps a system focus indicator. Shared checks, 18 workspace tasks, web/desktop builds and 37 synthetic browser cases passed across regression/focused runs. The initial focus assertion inspected unused outline width even when outline-style was none; corrected it to check rendered outline style. Search screenshot visually reviewed. Ignored screenshot output remains under the existing cleanup restriction.

- [x] ONORD-25 (2026-12-01): replace visible Loading Orders/Quotation/settings/store/account/order sentences with existing shared ContentSkeleton/LoadingSpinner; background prices/catalogue use RefreshIndicator. Accessible loading labels and error/retry controls remain. Two browser regressions hold list/detail API responses, assert shared skeleton plus screen-reader-only label, release the response and assert loaded content. All 24 online/storefront browser scenarios, web build, 18 workspace checks and shared checks pass. No backend/database changes. Existing ignored test-output cleanup restriction remains; no new investigation captures/scripts were authored.

- [x] ONORD-26 (2026-12-03) — Duplicate merchant reads on initial load. Before the fix, production Web fixtures recorded two identical order-list or order-detail GETs and two store-settings GETs per screen. Web now keeps the inbox and quotation adapters stable as profile data arrives, reads the business phone only where shown, and shares matching pending merchant reads within each adapter. Request counts and manual refresh passed in two Vite development and 24 production-build browser scenarios, including pagination. All 18 workspace tasks, the shared check, and Web/Desktop builds passed. Disposable PostgreSQL, synthetic traces and generated browser artifacts were removed.

## Shared UI centralization

- [x] UI-01 — Inventory and pilot baseline. The pre-pilot Web and shared UI source scan found 504 direct button tags, 27 PendingButton usages, 254 inputs, 96 selects, 18 textareas and 40 tables. These are source occurrences, including internals of shared components. Existing Modal (49), Drawer (7), ActionMenu (20), SearchSelect (9) and ContentSkeleton (22) usages provide starting points for reuse.
- [x] UI-02 — Declare plain stylesheet imports in the shared UI project and enable side-effect import checking. Use a shared Button for Cash & Bank's three toolbar actions and IconButton for statement download. PendingButton delegates to Button with its existing loading markup and styles. The toolbar's compact neutral and primary styles use shared theme values. Dialog, filter layout and responsive overrides remain local; the CSS wildcard requires a build to catch misspelled CSS paths.
- [x] UI-03 — Establish shared field and error presentation. OutlinedField owns captions, required marks and accessible error associations for Cash & Bank and the existing Expenses preview fields. It preserves the two existing appearances and supports native inputs, selects and textareas. Bank metadata uses the shared Switch with existing switch CSS. Regular radio/checkbox groups and other field families (for example PartyField and invoice designer controls) keep their current markup pending module rollout under UI-06.
- [x] UI-04 — Modal and Drawer share the native dialog surface, Escape handling and the shared icon button. ActionMenu and SearchSelect share the positioned popover panel; the existing dropdown hook still owns positioning, Escape and outside dismissal. Keep other popover consumers with the module rollout under UI-06.
- [x] UI-05 — Cash & Bank and Expenses share TableRegion for the scrolling layout and DateRangeFilter for preset/custom inputs. Existing labels, preset availability, date constraints, table columns, sorting, row actions and sticky rules stay with each module. Both inventory stock history views share Previous/Next controls with the existing offset behavior. Other table, filter and layout families remain in the module rollout under UI-06.
- [ ] UI-06 — Continue module rollout. The remaining Web/shared UI scan found 416 native button tags, including the shared native implementation and controls with local variants. Prioritize grouping equivalent visual variants in Inventory, Parties and reports. Coordinate active Online Orders/Storefront and Sales files and teammate-owned settings before their rollout. Party field and invoice designer variants, specialized native choice groups and the remaining table families still need coverage.
- [x] UI-06A — Migrate 82 native button tags across Cash & Bank, Expenses and Staff to the shared Button. Existing CSS classes and behavior are preserved, including icon-like and row actions. Staff attendance/history uses TableRegion; shared description/multi-select, staff download, category filters and workspace navigation use PopoverPanel. The existing shared check rejects reintroduced native buttons in the three migrated workspaces, direct native dialogs outside their shared surface, literal manual popovers outside the named owners, and raw divs with migrated table wrapper classes. Toaster uses a separate notification lifecycle and InvoiceAssetSelect remains a settings-owned exception.
- [ ] UI-06-F1 — Existing workspace split action returns focus to the adjacent Create Sales Invoice button when Escape closes More create actions. The rollout preserves that baseline. Confirm the intended focus target before changing it.
- [x] UI-07 — Compose numbered, offset and Load more controls from shared pagination components. Use shared spinner and skeleton primitives across web and desktop, including pending buttons, table rows and the invoice preview. Use the shared native spinner in mobile login. Screens retain request state and layout. The repository instructions require component composition and the shared check covers common inline pagination and loading markup.
- [ ] UI-07-F1 — Two existing auth browser assertions fail on both the pre-change and updated web builds. Signup expects a Manage Business shortcut and rapid business switching expects visible text with an ellipsis. Review the assertions against the current sidebar and announced spinner label in the auth workstream.
- [x] UI-08 — Migrate native inputs, radio and checkbox inputs, basic dropdowns and textareas to `FormInput`, `FormSelect` and `FormTextarea` across the shared web and desktop UI. Use `FilePicker` for the three logo and signature selectors and `NativeTextInput` for mobile entry fields. Preserve labels, refs, native form behavior, existing style variants and local image-preview policies. The shared check rejects raw form controls in consumers and direct file input use outside `FilePicker`.
- [x] UI-09 — Reuse `ActionMenu` in Inventory rows, live and preview batch rows, preview serial rows, inventory reports and bulk actions, and Online Orders quotation actions and sharing. Manual and Online Orders quotations share the four document actions. Existing Sales, Parties, Expenses, Staff, Reports and Manage Users menus use the same control. Keep form popovers and workspace navigation on their existing components.

Pilot verification: all three synthetic Cash & Bank browser scenarios passed before and after the change, including keyboard activation, rapid saves, dirty dialogs and CSV download. The desktop-width, 390×600, bank form and adjustment detail screenshots were byte-identical. All 21 synthetic Online Orders/Storefront regression cases passed. Web and Desktop builds, all 18 workspace typecheck/test tasks, shared boundary checks and the shared UI TypeScript 6 check passed. Task screenshots and test output were removed after comparison. Desktop packaging and live database checks were outside pilot verification.

UI-03 verification: all seven synthetic Cash & Bank and Expenses scenarios passed before and after migration. Updated checks cover Space key activation of the switch and the account number field's accessible error description. Seven screenshot pairs were byte-identical, including narrow layouts. Shared checks, 18 workspace tasks and Web/Desktop builds passed. Windows packaging and live database verification were outside this batch. Expense screenshots now use per-run output paths. The task screenshots and test output were removed after comparison.

UI-04 verification: ten synthetic browser scenarios passed on the baseline and updated build. Coverage includes desktop drawer backdrop dismissal and trigger focus, narrow drawer Escape, draft retention and discard, action menu Escape/outside dismissal and focus return, and Cash & Bank/Expenses workflows. Seven screenshot pairs were byte-identical. Both login drawer captures had backdrop shading differences consistent with capture timing during the existing backdrop transition, and the connected expense form differed by ten pixels near the lower left edge of the form. Side-by-side review found matching controls and layout. Shared checks, 18 workspace tasks and Web/Desktop builds passed. Packaged Windows execution was not run.

- [ ] UI-04-F1 — Existing login focus behavior: baseline desktop-width testing found the password field does not regain focus after choosing Stay in the nested credential discard prompt. The password value is retained. Decide the intended return target before changing it; the refactor preserves dismissal behavior.

UI-05 verification: seven Cash & Bank/Expenses baseline scenarios and the stock history offset baseline passed. All nine updated synthetic browser scenarios passed. The added checks cover sticky table headers, narrow horizontal table scrolling, expense date constraints and leaving/returning to the first stock history page with the expected disabled states. The two narrow captures were byte-identical; five desktop captures had 21–593 differing pixels each at the same dimensions, with matching layout on side-by-side review. Web and Desktop builds, shared checks and all 18 workspace tasks passed. Temporary screenshots and test output were removed. Packaged Windows execution and live database behavior were outside this verification.

UI-06A verification: 28 synthetic baseline cases and 31 updated cases passed. Thirteen screenshot pairs were compared; seven were byte-identical and six differed by 10–510 pixels. The reviewed desktop and narrow examples retained their layouts. Web and Desktop builds, 18 workspace tasks and the shared check passed. Eight in-memory positive/negative AST cases exercised the new rules and explicit exceptions. Staff screenshots now use per-run output paths. Temporary screenshots and test output were removed. Packaged Windows execution and live database behavior were outside this verification.

UI-07 verification (2026-12-02): All six targeted pre-change browser cases
passed. The updated browser run passed 88 of 90 cases, including paging and
loading flows tested with synthetic responses and disposable PostgreSQL. Both
auth failures in UI-07-F1 reproduced on a separately built pre-change frontend.
At 1280 px and 390 px, spinner and invoice skeleton screenshots were byte-identical.
The Parties pagination captures had identical dimensions and differed by 58
pixels within the Next label in each comparison. The shared check, eight AST
guard cases, all 18 workspace typecheck/test tasks and web, desktop and mobile
builds passed. Native device and packaged Windows runtime checks remain part of
platform acceptance.

UI-08 visual verification (2026-12-02): Compared focused Sales Invoice status
select, search text input and checked filter at 1280 px and 390 px. Five of six
captures were byte-identical. The 1280 px select retained its 133 × 41 px size
with 11 changed pixels at the top edge. All ten form-control guard cases passed.
Shared checks, 18 workspace typecheck/test tasks and web, desktop and mobile
builds passed. The browser run passed 112 of 114 cases. The two Business Settings
cases passed on rerun after correcting their starting page and selected business.
The two known auth assertions in UI-07-F1 were excluded from the browser run.
The new file-picker test covered logo and signature triggers, preview and removal,
and selecting the same file again. Browser tests used disposable PostgreSQL and
synthetic responses. Native device runtime was outside this verification.

## Manual Quotations on Web

Reference inspected on 2026-12-04 in the authenticated myBillBook web workspace.
The list default was Open and Last 365 Days. The status menu offered All, Open
and Closed. Search modes used quotation number/party name or mobile number.
Rows showed Date, Quotation Number, Party Name, Due In, Amount and Status.
The row and detail menus showed Edit, Edit History, Duplicate and Delete.
Edit History opened a document with a Version History sidebar.

The create and update editor had Edit/Preview modes, Bill To and Ship To,
quotation number/date, optional validity days/date, catalogue and barcode item
entry, description, HSN, batch/manufacture/expiry, quantity, rate, line discount,
tax and amount. It exposed notes, terms, bank account, payment QR, taxable
charges, quotation discount, round-off and signature. Add Due Date started at
30 days in the inspected blank editor. Selecting a party with a 7-day credit
term changed it to 7 days. The detail offered PDF download, PDF/thermal print,
WhatsApp, SMS, Copy Link, and a theme browser. Convert to Invoice opened a
prefilled sales invoice editor. One tracked item could not carry over its
quantity without stock selection. The reference editor and conversion draft
were exited before saving. No reference record was edited, deleted or converted,
and no message was sent. Reference wire, closed-record mutations, and any
accounting effect of payment-looking fields remain unverified.

| ID | Status | Scope |
| -------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| QUOTE-01 | Web demo implemented | Sales → Quotation / Estimate, quick-create and Alt+Q use the web route. Search, date/status filters, sorting, draft/preview, sample parties/catalogue, exact pricing, revision snapshots, duplicate, delete and the editable conversion draft use shared UI. Demo records reset with reload or workspace change. Manual routes use a separate segment from online-order voucher links. |
| QUOTE-02 | Backend pending | Define tenant-scoped numbering, replay, permissions, source and revision snapshots, deletion/restore policy and sync. Integrate real parties/items, shipping choices and settings once the contract is implemented. Quotations should remain non-posting. |
| QUOTE-03 | Backend pending | Link a quoted source to one successfully posted invoice atomically. Define expiry, closed and cancellation behavior, stock tracking, revised prices, quantity handling, and any advance/settlement policy. Saving the current draft closes the quotation and links one session-only demo invoice. |
| QUOTE-04 | Partial web demo | Direct A4 PDF download, separate browser print and 80 mm option, and text/device sharing. Bank and UPI QR selections read active accounts through the existing API. Signature can be a local session image or an empty box. Persistent media, live templates, WhatsApp/SMS delivery and customer-accessible links still need live quotation/output integration. |
| QUOTE-05 | Reference verification pending | Confirm successful saves, duplicate/delete results, closed and expired behavior, payment-looking fields, sharing delivery, print output, role differences and wire contracts with authorized disposable fixtures. |

Public reference: [myBillBook Quotation / Estimate](https://mybillbook.in/s/features/quotation/).

Web verification used the production build and disposable PostgreSQL for the
existing session and invoice APIs. Both quotation browser scenarios passed,
including narrow layout, item creation, barcode lookup, exact totals, PDF
print rendering, duplicate-submit prevention, revisions and demo conversion.
The selected live Sales Invoice and Online Orders conversion regressions
passed. The shared boundary check and all 16 non-desktop Turbo tasks passed.
Desktop's current script returned TS5096. Its renderer typechecked with the
repository's previous no-emit invocation. No reference captures were saved.

The web editors now share the voucher layout, header, keyboard-accessible
Edit/Preview tabs, address and document-detail layout, and item actions.
The quotation validity and save flow still use demo records. Invoice preview,
payments, inventory allocation, and posting continue through their existing
handlers. All eight follow-up browser checks passed directly in Playwright with
mocked API responses and no database. The shared boundary check, 28 shared UI
tests, and the Web and shared UI typechecks passed.

The supplied saved-record screenshot shows the separate Download PDF, Print
PDF, Share and Convert to Invoice actions above an independently scrolling
document. Reopening the supplied edit link confirmed the visible item/date
columns, the HSN finder, paired discount amounts and percentages, add/subtract
round-off, separate bank and UPI QR pickers, and the image/empty signature box
choices. Change Shipping Address opened the party address editor. Quick
Settings showed document, party and item-table sections. The inspection used
the selected record without saving changes, sending messages or keeping
reference screenshots in the repository.

The web demo displays these editor fields, draft-level numbering/custom-field
and column preferences, shipping selection, document bank/QR, local signature,
calculated balance and a dedicated PDF toolbar. Editing a line total adjusts
the unit rate only when the result is exactly representable in paise. The HSN
finder searches the loaded catalogue. Purchase-price history, global custom
settings and full party master-data editing are separate from this demo.
Downloaded PDFs render snapshots as images; browser printing is also available.

The production Web build, shared boundary check, 46 domain tests, 60 contract
tests and 28 shared UI tests passed. Eight browser scenarios passed with mocked
API responses, including quotation workflow and Sales Invoice, Credit Note and
Online Orders regression checks. All three quotation scenarios passed again
after the final PDF layout update. Poppler rendered the single-page and two-page
A4 samples for visual review. Temporary PDF and PNG outputs were removed.

The shared invoice and quotation item picker now uses the outer search field
border as its focus indicator. Browser verification covers autofocus, Tab and
Shift+Tab on a narrow viewport. The Sales Invoice preview flow also passed.

Quotation Create/Edit Party uses the same form as Parties and Sales Invoice.
The quotation demo keeps the editable party profile in its own session. Saved
quotations retain the display fields used by the document. Signature and the
smaller quotation dialogs use the shared centered modal layout. Quotation and
Sales Invoice share their add-charge, round-off and amount-summary components.
The web production build, shared boundaries, 16 non-desktop checks and 10
mocked browser scenarios passed without Docker. Browser checks covered centered
dialogs, Escape focus restoration, party profile retention and manual round-off
values when toggling auto rounding. Desktop's normal script still reports
TS5096. The renderer passed with `--noEmit --composite false`.

The Quotation / Estimate list gear now opens Quick Settings over the list.
List settings control the suggested prefix/sequence, custom field defaults,
party phone display and item tracking columns for new demo quotations in the
current workspace session. The editor applies its settings to the open draft.
Quotation and Sales Invoice use the same settings navigation and controls.
The shared action menu aligns icons beside labels and fits the standard four
quotation actions without scrolling where the viewport has room.

On 2026-12-07, clicking Convert to Invoice on the supplied open reference
quotation #4 loaded the quotation create route with `convert_from_show=true`.
The screen was titled Create Sales Invoice and prefilled Bill To, Ship To and
editable lines. It also displayed invoice numbering/date, payment terms, due
date, zero received amount, split payment, and Save and Save & New. The
reference invoice was left unsaved. No reference captures were retained.

POS manual conversion now opens an editable Create Sales Invoice draft using
the shared voucher controls. It copies the source document data and uses the
party's credit period to calculate a due date from the invoice date. Saving
retains the invoice's edited snapshot separately and closes the source. The
manual route continues to use its own segment alongside online-order conversion.
Stock, ledger, payment collection and live numbering remain in QUOTE-03.

The Web build, shared checks and 16 non-desktop typecheck/test tasks passed.
Eleven mocked browser checks passed without Docker, including list and editor
settings, Save/Cancel and validation on narrow viewports, and icon alignment
and full action visibility on the quotation list and detail. Temporary browser
test output was removed.

The 2026-12-04 follow-up opened all three Quick Settings tabs on both the
reference Sales Invoices and Quotation list pages. Their numbering card uses
the document-specific prefix and sequence. In Quotation, expanding the card
showed the next suggested number. Both show industry suggestions, party custom
field definitions, item images, price history, fixed quantity/rate columns,
item custom field controls and batch/expiry/manufacture switches. Purchase price
visibility and the out-of-stock restriction were shown only on Sales Invoices.
The quotation settings draft was cancelled. No reference settings were saved
or captures retained.

POS uses the same Quick Settings dialog in both lists and editors. Quotation
party fields remain in the demo workspace, and item columns store line values in
the quotation snapshot and display them in the document. QUOTE-02 still tracks
live quotation settings and persistence. Sales Invoice Quick Settings remains a
preview, with device numbering and stock validation governed by the existing
posting flow. Image rendering and price history remain unavailable in this dialog.

The Web production build, shared checks, 16 non-desktop typecheck/test tasks and
the Desktop renderer typecheck passed. All 19 mocked browser scenarios passed
on the final build, covering both Quick Settings entry points, saved quotation
columns, inventory actions and disabled reasons, batch transfers, quotation
sharing, and Escape focus. Two earlier route startup timeouts passed in the
final run. Docker and the shared database were outside verification. Temporary
browser test output was removed.

The Quotation / Estimate and Sales Invoice editors use the same Bill To tile,
billing settings gear, party search results and selected-party presentation.
The shared picker supports Arrow keys, Enter and Escape. Quotation searches and
edits its session contacts. Sales Invoice uses the existing Parties reads,
write permissions and profile handling. The existing shipping and validity
rules follow their respective document types.

The Web production build, shared checks, 16 non-desktop typecheck/test tasks
and Desktop renderer typecheck passed. Thirteen mocked Chromium scenarios passed
across the final build, covering matching Bill To appearance, keyboard focus,
billing settings, quotation editing, invoice validation, returns and order
conversion. Temporary browser test output was removed. Docker was not used.

The conversion follow-up passed the Web build, shared boundaries, 16
non-desktop typecheck/test tasks and Desktop renderer typecheck. Six mocked
Chromium scenarios passed on the final build, covering prefilled conversion
fields, Quick Settings, discarding edits, saving an edited invoice once,
Save & New, and the separate online-order conversion. Temporary browser outputs
were removed. Docker was not used.

## Payment In and Sales Return on Web

On 2026-12-07, the signed-in reference showed Payment In under
`/app/home/vouchers/payment_in` and Sales Return under
`/app/home/vouchers/credit_note`. Sales Return was the selected Sales menu
entry at that URL. The separate Credit Note menu entry was outside this pass.
Payment In showed the Payment Received tab, date and search controls, received
and settled totals, payment mode, Edit and Delete. Its draft exposed party
selection, amount, discount, date, mode, number, notes, invoice settlement
search and dates, and separate prefix/sequence settings. The receipt displayed
payment details and the allocations table with a TDS column. Observed modes
were Cash, UPI, Card, Netbanking, Bank Transfer and Cheque.

Sales Return showed date and amount sorting, source invoice, status,
Edit, Edit History, Duplicate and Delete. A draft could open party and invoice
pickers. Selecting an invoice populated the original item rows, left quantity
and removal editable, and locked source pricing. The draft also exposed edit
and preview modes, Save & New, barcode and item selection, notes, terms,
charges, discount, rounding and signature. Detail showed PDF, print, share
and fiscal generation entry points. The reference drafts were discarded
without saving. No reference capture was written to the repository.

| ID | Status | Work |
| ------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WEB-PAYIN-01 | Web demo implemented | Sales navigation, quick-create and Alt+I lead to the list/editor. Includes filters, invoice settlement and discounts, advance, receipt, edit/delete, and demo numbering settings. The voucher list and settlement toolbar use the shared workspace search and date range filters, including custom dates. The supplied edit screenshot shows a fixed party and pending amounts under Invoice Amount beside a sortable Due Date column. The demo follows that layout and keeps party selection and clearing inside the create picker. Payment mode can be chosen before entering an amount. Uses synthetic parties and invoices in the workspace session. |
| WEB-PAYIN-02 | Deferred | Wire live reads and payment posting by a separate request. Establish payment discount and TDS behavior, non-cash account/reference requirements, correction, reversal, document delivery and integration with party history. See TXN-02 and PAY-01. |
| WEB-RETURN-01 | Web demo implemented | Sales navigation, quick-create and Alt+C lead to the list/editor. Includes linked and unlinked returns, an amount-only entry, edit/preview, draft settings, refund fields, version history, supported duplication, delete, paper layout choices and demo PDF, print and share. Uses existing bill-to, catalogue, pricing and document controls. The previously integrated invoice-to-credit-note route has its own path. |
| WEB-RETURN-02 | Deferred | Verify reference amount-only posting, linked settlement/refund semantics, linked duplication limits, return-to-stock disposition, reference share and template options, and exact fiscal dialogs. Fiscal actions in this demo show the connection requirements. Live adapters and the separate Credit Note workflow remain under TXN-03, TXN-09, PAY-01 and NOTE-01. |

The Web production build, shared-code check, 16 non-Desktop workspace checks
and nine synthetic browser scenarios passed. The browser checks include the
existing Quotation regression suite, voucher validation and repeated submits,
linked settlement, narrow layouts and PDF download. The original full workspace
run stopped at Desktop's existing `allowImportingTsExtensions` configuration
error. Database integration cases were skipped without a test database.

The Payment In and Sales Return shortcut drawers use the workspace shortcut
catalogue. The Sales Return editor also shows F7 for adding selected items.
Settled rows on demo Payment In receipts open the shared Sales Invoice detail
with payment history and links back to demo receipts. The demo route reads the
same session allocations and keeps amounts received distinct from discounts
and return credits.


## Purchase Invoices on Web — 2026-12-09

Reference UI inspected at `/app/home/vouchers/purchase_record`. All Invoices
offers Total Purchases, Paid and Unpaid filters, with Partially Paid included
under Unpaid, date presets, invoice or party search and mobile search. The
row menu shows Edit, Edit History, Duplicate, Issue Debit Note and Delete.
The editor opens with a dismissible bill-capture panel, Bill From, internal
and supplier invoice numbers, due terms, catalogue at purchase price, godown
quantity selection, barcode entry, pricing and payment controls, and edit and
preview tabs. The detail exposes PDF output, sharing and Record Payment Out.
The reference purchase account was inspected without saving or deleting a
posted document. The debit-note action returned to the list on the tested
record. No raw captures were retained. A 390 px editor check found the audit
report's footer selector leaking into shared voucher editors. The report
footer now uses its own class, and the browser regression checks the
mobile footer grid and Auto Round Off label. Purchase listing filters and
page survive navigation within the tenant's workspace. Edit Mode uses the
current line inputs for estimates and displays the resolved preview amounts
when available. Full-payment preview reuses resolved pricing and checks that
payment covers the final total. The thermal print table fits the receipt width.
The user requested removal of the bill-autofill panel from the editor.

| ID | Status | Work and remaining dependency |
| --- | --- | --- |
| PUR-WEB-01 | Implemented | Web routes, shared lists, due labels, number/name or phone search, date/filter controls, pagination and settlement totals. Mobile search uses the party's current number. Paid totals include linked returns because the transactions summary exposes settlement. See PLAN-030. |
| PUR-WEB-02 | Partial | Shared editor posts and previews purchases, using the existing browser numbering series, request recovery, purchase prices, charge/discount/round-off controls, due dates and initial payments. Existing batches and serial IDs can be selected for receipt. Creating batch or serial identities inside the editor and storing Original Invoice No. require additional contracts. Duplicate carries item quantities, prices and due terms, with serials selected again and invoice adjustments/payments entered afresh. See PLAN-024 through PLAN-029. |
| PUR-WEB-03 | Partial | Shared detail supports PDF download, print, browser sharing, original creation history, connected Payment Out and a linked return through Issue Debit Note. Purchase edit opens a read-only view. Delete leads to the existing cancellation workflow with a reason. Purchase revisions, payment discounts, and itemized Payment Out history need API support. See TXN-09, TXN-12 and TXN-15. |
| PUR-WEB-04 | Pending backend | Incomplete Scans, local file selection and phone-upload entry points are present. OCR, scan persistence, phone handoff and scan review require the scan service. GSTR-2 and DayBook open the web report placeholder. Reference success states for purchase writes, sharing channel variants and debit-note completion remain unverified. See PLAN-122 and FISCAL-01/02. |
