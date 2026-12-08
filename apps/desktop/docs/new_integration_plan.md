# Desktop parity with Web — phased checklist

## Summary

Use Web’s current behavior as the reference, with these agreed choices:

- Include all implemented Web screens.
- Reproduce session-only demos in desktop first; complete their APIs later.
- Make live operational workflows offline-capable, including issuing numbered invoices offline.
- Keep account/security management and live Online Store actions online.

Record this checklist in [docs/project-backlog.md](D:/Others/pos/docs/project-backlog.md) under **Desktop Web Parity**, using the stable `DWP` IDs below. Keep the existing offline migration checklist as the completed foundation.

### What the source comparison found

| Area | Current Web status | Desktop gap |
|---|---|---|
| Parties, basic Items, Godowns, Business Profile | Live APIs | Already integrated locally/offline; preserve existing work |
| Account Settings, Manage Users | Live APIs | Screens exist, but live adapters are missing |
| Advanced Inventory | Live API-backed panels | Desktop leaves these panels disabled |
| Barcode Printing and Print Settings | Live item reads; browser-local preferences | Routes, preferences and print integration missing |
| Sales Invoices | Live create, preview, listing, detail, restricted revisions, cancellation, linked payments/returns | Desktop screens and financial write integration missing |
| Party Transactions, Ledger, Outstanding, Ageing, Low Stock | Live financial/inventory reads | Desktop adapters and report routes missing |
| Staff Attendance | Live profiles, attendance and settings | Desktop route and integration missing; full payroll is unavailable in Web too |
| Online Orders and Store Settings | Live merchant APIs and reviewed invoice conversion | Desktop routes and integration missing |
| Manual Quotations, standalone Payment In/Sales Return | Session demos; some supporting API reads | Desktop demos missing; durable workflow integration remains separate |
| Cash & Bank, Expenses | Session previews; Expenses reads real parties/bank metadata | Desktop screens missing; full posting APIs remain incomplete |
| Invoice Designer/Customization | Preview UI; authenticated saves are unavailable | Desktop routes missing; existing settings API is not fully connected to this designer |
| Dashboard, Tally Export, several reports | Shared previews or unavailable features | Do not treat these as completed live Web integrations |

## Phased checklist

### Phase 1 — Shared navigation and integration foundations

- [ ] **DWP-001** Record the feature matrix above, identifying each screen as live, preview, unavailable or already integrated.
- [ ] **DWP-002** Add desktop routes matching Web’s implemented destinations. Preserve existing desktop URLs through aliases and replace empty route results with explicit availability states.
- [ ] **DWP-003** Move reusable Web-only workflow logic into common packages and update Web consumers. Keep route wrappers, persistence and native operations in their respective apps.
- [ ] **DWP-004** Extend validated Electron IPC for the required modules. Keep tokens, authorization and database access in main; use scoped operations rather than arbitrary HTTP paths or renderer-supplied SQL.

**Exit:** Every planned destination has an identified shared screen, data source and desktop adapter boundary.

### Phase 2 — Bring the existing Web demos to desktop

These features retain Web’s current session-only behavior during this phase.

- [ ] **DWP-005** Add manual Quotation list, editor, preview, detail, history, duplicate and demo conversion flows.
- [ ] **DWP-006** Add standalone Payment In and Sales Return demo routes, editors, details, history and supported shortcuts.
- [ ] **DWP-007** Add Cash & Bank’s preview accounts, movements, transfers, statements and dialogs.
- [ ] **DWP-008** Add Expenses list/editor/detail, categories, items, settings and report presentation. Preserve its real Party/bank selector integrations.
- [ ] **DWP-009** Add Invoice Settings and Customization preview routes, preserving Web’s current save restrictions and media placeholders.

**Exit:** Demo behavior matches Web, resets correctly on account/business changes, and stays separate from real commands and financial totals.

### Phase 3 — Connect account and business-access management

- [ ] **DWP-010** Connect Account Settings to the existing account-profile GET/PATCH operations.
- [ ] **DWP-011** Connect Manage Users membership, directory, roles, invitations, summaries and activity APIs. Preserve current-owner restrictions and protected-owner behavior.
- [ ] **DWP-012** Add CA Reports Sharing navigation with Web’s existing capability boundaries. Use the existing Web invitation-acceptance flow and refresh desktop memberships afterward.
- [ ] **DWP-013** Add a public Web-origin setting for invitation/storefront links. Keep it in the root environment’s public projection; provide an actionable state when missing.

**Exit:** Desktop account/user operations persist through the same APIs as Web and require live authorization.

### Phase 4 — Complete Inventory and barcode parity

- [ ] **DWP-014** Enable Web-equivalent advanced inventory panels after verifying their existing desktop local operations.
- [ ] **DWP-015** Verify wholesale/party pricing, batch maintenance and serial workflows through the existing shared contracts and offline queue.
- [ ] **DWP-016** Add Barcode Printing and Print Settings using shared layouts, scoped device-local preferences and Windows system printing.
- [ ] **DWP-017** Connect Low Stock reporting and inventory-related navigation to local projections.

**Exit:** Supported Web inventory controls work locally and synchronize without rebuilding the already-completed basic inventory module.

### Phase 5 — Extend offline storage and synchronization for financial workflows

Complete this before enabling offline invoice posting.

- [ ] **DWP-018** Add shared financial command contracts, local planners and required SQLite migrations for the live invoice/payment/return actions exposed by Web.
- [ ] **DWP-019** Extend bootstrap, grants and upload capabilities for the additional records, including required bank metadata and settings. Negotiate capabilities so existing clients keep their supported payloads.
- [ ] **DWP-020** Persist the registered device series and financial-year sequence allocation atomically with invoice saves. Preserve numbers and command identities through retry, restart and recovery.
- [ ] **DWP-021** Implement offline preview and validation using shared domain calculations and complete local facts. Preserve issued snapshots, exact money/quantities and original numbers.
- [ ] **DWP-022** Extend upload receipts, dependency handling and conflict recovery for financial commands. Revalidate on the server and reconcile echoes without double-counting stock or balances.

**Exit:** An offline invoice can be issued durably, then accepted or explicitly reviewed after reconnecting. Rejections never silently renumber or rewrite issued documents.

### Phase 6 — Connect live Sales and Party financial screens

- [ ] **DWP-023** Add Sales Invoice list, detail, filters, totals, history and linked navigation over local data.
- [ ] **DWP-024** Connect create, preview, duplicate and Save & New. Support only the revision/edit cases allowed by the current backend.
- [ ] **DWP-025** Connect invoice-linked payments and returns to durable local commands, preserving allocation and source-entitlement rules.
- [ ] **DWP-026** Connect supported cancellation/reversal flows with append-only history and dependent-command handling.
- [ ] **DWP-027** Connect Party Transactions, Ledger, Outstanding and Ageing, including dates, pagination and clearly identified pending effects.
- [ ] **DWP-028** Add supported PDF/print actions through platform adapters, rendering the selected issued snapshot and its synchronization state.

**Exit:** Offline billing updates local stock and Party balances correctly; reconnecting makes accepted records available through the API, database and Web.

### Phase 7 — Integrate Staff Attendance

- [ ] **DWP-029** Add Staff routes and shared roster/detail/settings screens using existing APIs.
- [ ] **DWP-030** Add scoped local records, attendance/settings commands and synchronization for eligible offline actions.
- [ ] **DWP-031** Preserve linked-membership rules and current owner access. Keep payroll balances, collections and payments unavailable where Web also lacks live support.

**Exit:** Supported Staff profiles, marks, resets and settings survive restart and synchronize with correct conflict handling.

### Phase 8 — Integrate merchant Online Orders

- [ ] **DWP-032** Add merchant order lists/details, settings and existing quotation/history destinations.
- [ ] **DWP-033** Reuse the existing online review-token conversion flow and registered-device numbering. Preserve exact uncertain requests for recovery.
- [ ] **DWP-034** Open the public storefront through its configured Web URL. Keep live publication, cancellation and source-order conversion online; label any cached reads appropriately.

**Exit:** Desktop supports Web’s existing merchant capabilities without routing order conversion through generic invoice creation.

### Phase 9 — Verify the desktop parity milestone

- [ ] **DWP-035** Test routes, navigation, shortcuts, dialogs, loading/error states and shared layouts across Web and desktop.
- [ ] **DWP-036** Test offline issuance, seven-day expiry, restart/crash recovery, duplicate numbering, lost responses, conflicting stock/credit changes and cross-business isolation.
- [ ] **DWP-037** Run shared boundaries, workspace checks, affected builds and disposable-database integration tests. Verify API documentation and examples in every changed API phase.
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
- This is a source-based comparison and implementation roadmap. No files were changed during this planning turn.
