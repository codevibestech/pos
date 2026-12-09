# Desktop parity with Web — phased checklist

## Summary

Use Web’s current behavior as the reference, with these agreed choices:

- Include all implemented Web screens.
- Reproduce session-only demos in desktop first; complete their APIs later.
- Make live operational workflows offline-capable, including issuing numbered invoices offline.
- Keep account/security management and live Online Store actions online.

Record this checklist in [docs/project-backlog.md](../../../docs/project-backlog.md#desktop-web-parity--2026-12-08) under **Desktop Web Parity**, using the stable `DWP` IDs below. Reuse the existing offline migration foundation; retain its documented packaged-Windows acceptance limitations.

### What the source comparison found

| Area | Current Web status | Desktop gap |
|---|---|---|
| Parties, basic Items, Godowns, Business Profile | Live APIs | Already local/offline; preserve existing work |
| Account Settings, Manage Users | Live APIs | Live online adapters already exist; membership refresh/link setup completed in this pass |
| Advanced Inventory | Live API-backed panels | Advanced controls are enabled and use existing local operations |
| Barcode Printing and Print Settings | Live item reads; browser-local preferences | Shared routes/local reads/printing exist; corrected cache shape and account scoping; physical printing unverified |
| Sales Invoices | Live create, preview, listing, detail, restricted revisions, cancellation, linked payments/returns | Local saved-detail reads and offline financial foundation exist; full invoice workflow wiring remains |
| Party Transactions, Ledger, Outstanding, Ageing, Low Stock | Live financial/inventory reads | Low Stock and Party financial reads now use local projections; full invoice workflow remains |
| Staff Attendance | Live profiles, attendance and settings | Shared Staff route uses online APIs; offline adapter missing; full payroll unavailable in both |
| Online Orders and Store Settings | Live merchant APIs and reviewed invoice conversion | Desktop routes and integration missing |
| Manual Quotations, standalone Payment In/Sales Return | Session demos; some supporting API reads | Shared session demos already routed; durable workflow integration remains separate |
| Cash & Bank, Expenses | Session previews; Expenses reads real parties/bank metadata | Shared previews already routed; Expenses business-bank reads still require online metadata |
| Invoice Designer/Customization | Preview UI; authenticated saves are unavailable | Preview routes already exist; scope reset fixed; designer persistence still restricted |
| Dashboard, Tally Export, several reports | Shared previews or unavailable features | Do not treat these as completed live Web integrations |


## Implementation audit — 8 December 2026

Phases **3, 4 and 5 are implemented at code level**. Phase 2 has its session-demo
screens, but Expenses still needs offline business-bank selector data. Phases 1,
6 and 7 are partial. Phase 6 live financial screen integration, Phase 8 merchant
integration and later release/API milestones remain open. A route or
online API adapter alone does not establish offline implementation.

This pass implements DWP-027 local financial reads, repairs canonical Party
routes while preserving legacy query parameters, and fixes the desktop query
client so operating-system/Chromium offline status cannot pause SQLite reads or
local saves. It also fixes the barcode catalogue cache shape, isolates desktop
print preferences by account/business, resets invoice-preview drafts on scope
changes, validates invitation links before issuing/renewing them and adds explicit
online membership refresh after Web invitation acceptance.

**Approved financial conflict policy:** the user selected explicit owner review
before financial-write implementation. Preserve issued numbers and original
commands; pause only affected descendants; retain issued documents and rejected
intent for review after reconnecting. No silent renumbering, overwrite or loss of
financial history. Stock/credit/payment/return eligibility must be revalidated on
upload. This policy is approved and implemented by DWP-018–022; Phase 6 production screen wiring remains required.
Staff profile/attendance/settings conflicts and linked-membership changes must be
reviewed before adding DWP-030 writes; they are currently online only.

Verification and remaining rollout/acceptance are consolidated in the
[Desktop Web Parity backlog](../../../docs/project-backlog.md#desktop-web-parity--2026-12-08).
Source baseline: cc7b023. No shared database, real account or historical financial
record was changed by this audit.

## Phased checklist

### Phase 1 — Shared navigation and integration foundations

- [x] **DWP-001** Record the feature matrix above, identifying each screen as live, preview, unavailable or already integrated. Source matrix refreshed on 2026-12-08 against cc7b023 and the current adapters; live, demo and unavailable behavior are distinguished.
- [ ] **DWP-002** Add desktop routes matching Web’s implemented destinations. Preserve existing desktop URLs through aliases and replace empty route results with explicit availability states. Partial: demo/account/inventory/Staff/report/detail routes and aliases exist. Full live Sales and merchant destinations are still missing; current fallback is explicit.
- [x] **DWP-003** Move reusable Web-only workflow logic into common packages and update Web consumers. Keep route wrappers, persistence and native operations in their respective apps. Existing shared demo models/screens, printing controls and named clients are reused. New financial read contracts/projectors are shared; Web invitation preflight uses the same helper.
- [ ] **DWP-004** Extend validated Electron IPC for the required modules. Keep tokens, authorization and database access in main; use scoped operations rather than arbitrary HTTP paths or renderer-supplied SQL. Partial: scoped named account/users/Staff/bank/store operations and financial read/preview/issue/history IPC exist. Financial contracts are implemented in DWP-018–022; offline Staff remains DWP-030.

**Exit:** Every planned destination has an identified shared screen, data source and desktop adapter boundary.

### Phase 2 — Bring the existing Web demos to desktop

These features retain Web’s current session-only behavior during this phase.

- [x] **DWP-005** Add manual Quotation list, editor, preview, detail, history, duplicate and demo conversion flows. Shared QuotationPage/provider supplies list/editor/detail/history/duplicate and demo conversion. Session data resets with account/business scope and never enters the real queue.
- [x] **DWP-006** Add standalone Payment In and Sales Return demo routes, editors, details, history and supported shortcuts. Shared SalesVoucherPage/provider supplies standalone payment/return demo routes and supported shortcuts; scope reset follows the enclosing demo provider.
- [x] **DWP-007** Add Cash & Bank’s preview accounts, movements, transfers, statements and dialogs. Shared CashBankView supplies the preview accounts/movements/transfers/dialogs and resets with the selected account/business.
- [ ] **DWP-008** Add Expenses list/editor/detail, categories, items, settings and report presentation. Preserve its real Party/bank selector integrations. Partial: shared Expenses demo and local Party selector exist; business bank selectors still call the API. DWP-019 now hydrates offline metadata; this demo selector adapter still needs local wiring.
- [x] **DWP-009** Add Invoice Settings and Customization preview routes, preserving Web’s current save restrictions and media placeholders. Shared designer/customization previews are routed; desktop now remounts their draft on account/business changes. Authenticated save and media restrictions remain.

**Exit:** Demo behavior matches Web, resets correctly on account/business changes, and stays separate from real commands and financial totals.

### Phase 3 — Connect account and business-access management

- [x] **DWP-010** Connect Account Settings to the existing account-profile GET/PATCH operations. ConnectedAccountSettings uses account-profile GET/PATCH through main-process withAccount. This account-management exception intentionally requires a connection.
- [x] **DWP-011** Connect Manage Users membership, directory, roles, invitations, summaries and activity APIs. Preserve current-owner restrictions and protected-owner behavior. ManageUsersView uses named scoped main-process operations with live owner/protected-owner checks at the existing API; detailed role permissions remain deferred.
- [x] **DWP-012** Add CA Reports Sharing navigation with Web’s existing capability boundaries. Use the existing Web invitation-acceptance flow and refresh desktop memberships afterward. CA navigation retains unavailable report-delivery controls. Existing Web invitation acceptance is reused; Refresh business access rotates the session and reloads memberships through main.
- [x] **DWP-013** Add a public Web-origin setting for invitation/storefront links. Keep it in the root environment’s public projection; provide an actionable state when missing. DESKTOP_WEB_ORIGIN already exists in root public projection. Invitation issue/renewal now validates its link configuration before any write and shows the variable/setup instruction when absent.

**Exit:** Desktop account/user operations persist through the same APIs as Web and require live authorization.

### Phase 4 — Complete Inventory and barcode parity

- [x] **DWP-014** Enable Web-equivalent advanced inventory panels after verifying their existing desktop local operations. Desktop enables existing shared item management; its pricing, batch and serial operations already use the durable local planner/queue.
- [x] **DWP-015** Verify wholesale/party pricing, batch maintenance and serial workflows through the existing shared contracts and offline queue. Existing local and API upload tests cover wholesale/party price version chains, batch maintenance/conversion/transfers and serial opening/status; no second inventory engine was added.
- [x] **DWP-016** Add Barcode Printing and Print Settings using shared layouts, scoped device-local preferences and Windows system printing. Shared barcode/settings screens use local item/settings reads and local printing. Corrected a catalogue cache-shape collision and scoped desktop preferences by account/business/device storage. Physical Windows printing remains DWP-038.
- [x] **DWP-017** Connect Low Stock reporting and inventory-related navigation to local projections. Low Stock Summary reads local search/stock projections and is reachable through report navigation. Local queries now run when Chromium reports offline.

**Exit:** Supported Web inventory controls work locally and synchronize without rebuilding the already-completed basic inventory module.

### Phase 5 — Extend offline storage and synchronization for financial workflows

Implemented at code level. Phase 6 still connects production Sales actions and snapshot output. See the backlog for verification and packaged-Windows acceptance limits.

- [x] **DWP-018** Add shared financial command contracts, local planners and required SQLite migrations for the live invoice/payment/return actions exposed by Web. Implemented: six shared financial commands, common invoice/default/return preparation used by API and local planners, trusted intention-only native issuance, and SQLite migration 6 for immutable issued history.
- [x] **DWP-019** Extend bootstrap, grants and upload capabilities for the additional records, including required bank metadata and settings. Negotiate capabilities so existing clients keep their supported payloads. Implemented: opt-in financialVersion:1 grants with signed counterCode and includeFinancials:true captures for bank accounts, invoice settings, registered-device series and accepted issued snapshots; legacy clients retain their old payloads and cursor upgrades require bootstrap.
- [x] **DWP-020** Persist the registered device series and financial-year sequence allocation atomically with invoice saves. Preserve numbers and command identities through retry, restart and recovery. Implemented: exclusive SQLite issuance takes the downloaded/local high-water maximum, commits number/snapshot/command/effects together, returns exact retries, preserves fiscal-year sequences across restart/crashes and rejects recovery that rolls back consumed numbers.
- [x] **DWP-021** Implement offline preview and validation using shared domain calculations and complete local facts. Preserve issued snapshots, exact money/quantities and original numbers. Implemented: local preview resolves shared catalogue defaults and exact domain calculations over complete facts; bank, stock/batch/serial, credit, chronology and linked eligibility are validated while immutable issued snapshots retain original numbers.
- [x] **DWP-022** Extend upload receipts, dependency handling and conflict recovery for financial commands. Revalidate on the server and reconcile echoes without double-counting stock or balances. Implemented: registered-device upload uses existing transaction services with exact snapshot/metadata validation, stable allocation IDs, atomic receipts/effects/events, dependency blocking, lost-result recovery and echo suppression. Explicit owner review retries unchanged snapshots or voids an entirely unaccepted local branch while retaining all history; accepted documents require append-only cancellation.

**Exit:** An offline invoice can be issued durably, then accepted or explicitly reviewed after reconnecting. Rejections never silently renumber or rewrite issued documents.

### Phase 6 — Connect live Sales and Party financial screens

- [ ] **DWP-023** Add Sales Invoice list, detail, filters, totals, history and linked navigation over local data. Partial: saved Sales Invoice detail links now read local snapshots. Full list/history/revision surfaces remain.
- [ ] **DWP-024** Connect create, preview, duplicate and Save & New. Support only the revision/edit cases allowed by the current backend.
- [ ] **DWP-025** Connect invoice-linked payments and returns to durable local commands, preserving allocation and source-entitlement rules.
- [ ] **DWP-026** Connect supported cancellation/reversal flows with append-only history and dependent-command handling.
- [x] **DWP-027** Connect Party Transactions, Ledger, Outstanding and Ageing, including dates, pagination and clearly identified pending effects. Added native-authorized local Transactions, Ledger, Outstanding and Ageing adapters, dates/filtering/paging/global summaries and saved invoice links. Downloaded history and pending opening effects are labelled; all money uses domain helpers.
- [ ] **DWP-028** Add supported PDF/print actions through platform adapters, rendering the selected issued snapshot and its synchronization state.

**Exit:** Offline billing updates local stock and Party balances correctly; reconnecting makes accepted records available through the API, database and Web.

### Phase 7 — Integrate Staff Attendance

- [x] **DWP-029** Add Staff routes and shared roster/detail/settings screens using existing APIs. Shared Staff roster/detail/settings routes and named API adapters already exist. They currently require a connection; DWP-030 is still open, so Phase 7 is incomplete.
- [ ] **DWP-030** Add scoped local records, attendance/settings commands and synchronization for eligible offline actions. Pending: Staff currently calls online APIs; local records, grants, commands, sync and conflict handling are absent.
- [ ] **DWP-031** Preserve linked-membership rules and current owner access. Keep payroll balances, collections and payments unavailable where Web also lacks live support. Partial: online APIs preserve owner/linked-membership restrictions and unavailable payroll controls. Offline enforcement awaits DWP-030.

**Exit:** Supported Staff profiles, marks, resets and settings survive restart and synchronize with correct conflict handling.

### Phase 8 — Integrate merchant Online Orders

- [ ] **DWP-032** Add merchant order lists/details, settings and existing quotation/history destinations.
- [ ] **DWP-033** Reuse the existing online review-token conversion flow and registered-device numbering. Preserve exact uncertain requests for recovery.
- [ ] **DWP-034** Open the public storefront through its configured Web URL. Keep live publication, cancellation and source-order conversion online; label any cached reads appropriately.

**Exit:** Desktop supports Web’s existing merchant capabilities without routing order conversion through generic invoice creation.

### Phase 9 — Verify the desktop parity milestone

- [ ] **DWP-035** Test routes, navigation, shortcuts, dialogs, loading/error states and shared layouts across Web and desktop. Partial: source audit and scoped regression/runtime checks cover this change; full parity acceptance remains.
- [ ] **DWP-036** Test offline issuance, seven-day expiry, restart/crash recovery, duplicate numbering, lost responses, conflicting stock/credit changes and cross-business isolation.
- [ ] **DWP-037** Run shared boundaries, workspace checks, affected builds and disposable-database integration tests. Verify API documentation and examples in every changed API phase. Partial: current checks are recorded below; this gate must also cover later financial/Staff/store/API phases.
- [ ] **DWP-038** Record other-PC installation, printing, upgrade and physical-restart acceptance when you resume those checks. Retain the previously recorded signing-policy limitation until verified elsewhere.

**Exit:** Live features and demos match their explicitly documented Web capabilities; deferred release checks remain identifiable.

### Phase 10 — Later: replace demo persistence with real APIs

This follows the desktop-demo milestone, as requested.

- [ ] **DWP-039** Complete durable Quotation lifecycle and conversion contracts, then connect Web and desktop with appropriate offline support.
- [ ] **DWP-040** Complete Cash & Bank running statements, adjustments, transfers and opening-correction contracts, reusing existing bank metadata APIs.
- [ ] **DWP-041** Complete Expenses posting, categories, items, numbering and settings after resolving the existing accounting/tax dependencies.
- [ ] **DWP-042** Complete standalone Payment In/Sales Return integration. Resolve unsupported discount/TDS, correction, unlinked-return and settlement behavior before enabling those actions.
- [ ] **DWP-043** Map supported Invoice Designer controls to the existing settings API, extending contracts only for reviewed gaps. Connect both clients and preserve historical document snapshots.

## API and implementation rules

- Reuse existing APIs first. Financial offline support requires extending shared command/download/grant contracts and server handlers—not replacing the transaction engine.
- Keep schemas/types in `@pos/contracts`, calculations in `@pos/domain`, portable coordination in `@pos/api-client`, and reusable presentation in `@pos/ui`.
- Every new tenant table requires RLS; financial facts remain append-only; mutation effects, replay and sync events commit atomically.
- Keep the existing seven-day authorization policy and current coarse permissions. Detailed role permissions remain separately deferred.
- Keep S3/media uploads, payment execution, fiscal integrations and direct USB/ESC-POS support outside this parity milestone.

## Acceptance defaults

- Offline billing issues numbers immediately using the existing registered-device format.
- Account/user management requires a connection.
- Public shopper checkout stays in the Web storefront.
- Demo screens remain session-only until Phase 10; they do not enter the production synchronization queue.
- Full payroll, purchase screens absent from Web, and unfinished Web report/fiscal features retain their existing backlog dependencies.
- This checklist now records the source audit and current implementation; unchecked/partial items remain required. No live financial-posting capability is inferred from local financial reads.
