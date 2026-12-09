# Desktop parity with Web — phased checklist

## Summary

Use Web’s current behavior as the reference, with these agreed choices:

- Include all implemented Web screens.
- Reproduce session-only demos in desktop first; complete their APIs later.
- Make live operational workflows offline-capable, including issuing numbered invoices offline.
- Keep account/security management and live Online Store actions online.

Record this checklist in [docs/project-backlog.md](../../../docs/project-backlog.md#desktop-web-parity--2026-12-08) under **Desktop Web Parity**, using the stable `DWP` IDs below. Reuse the existing offline migration foundation; retain its documented packaged-Windows acceptance limitations.

### What the source comparison found

| Area                                                       | Current Web status                                                                                 | Desktop gap                                                                                                                      |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Parties, basic Items, Godowns, Business Profile            | Live APIs                                                                                          | Already local/offline; preserve existing work                                                                                    |
| Account Settings, Manage Users                             | Live APIs                                                                                          | Live online adapters already exist; membership refresh/link setup completed in this pass                                         |
| Advanced Inventory                                         | Live API-backed panels                                                                             | Advanced controls are enabled and use existing local operations                                                                  |
| Barcode Printing and Print Settings                        | Live item reads; browser-local preferences                                                         | Shared routes/local reads/printing exist; corrected cache shape and account scoping; physical printing unverified                |
| Sales Invoices                                             | Live create, preview, listing, detail, restricted revisions, cancellation, linked payments/returns | Local list, create/revise/duplicate, payments, credit notes, cancellation, history and PDF/print are wired (Phase 6)             |
| Party Transactions, Ledger, Outstanding, Ageing, Low Stock | Live financial/inventory reads                                                                     | Low Stock and Party financial reads now use local projections; full invoice workflow remains                                     |
| Staff Attendance                                           | Live profiles, attendance and settings                                                             | Shared Staff screens read/write the local workspace and sync (Phase 7); full payroll unavailable in both                         |
| Online Orders and Store Settings                           | Live merchant APIs and reviewed invoice conversion                                                 | Shared screens over the desktop online-store bridge; last read cached offline; conversion online with this PC's series (Phase 8) |
| Manual Quotations, standalone Payment In/Sales Return      | Session demos; some supporting API reads                                                           | Shared session demos already routed; durable workflow integration remains separate                                               |
| Cash & Bank, Expenses                                      | Session previews; Expenses reads real parties/bank metadata                                        | Shared previews already routed; Expenses business-bank reads use local metadata                                                 |
| Invoice Designer/Customization                             | Preview UI; authenticated saves are unavailable                                                    | Preview routes already exist; scope reset fixed; designer persistence still restricted                                           |
| Dashboard, Tally Export, several reports                   | Shared previews or unavailable features                                                            | Do not treat these as completed live Web integrations                                                                            |

## Implementation audit — 8 December 2026

Phases **3, 4, 5, 6, 7 and 8 are implemented at code level**. Phases 1 and 2 are complete
(Expenses bank selectors read local metadata since 2026-12-09). Later release/API milestones remain open. A route or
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
upload. This policy is approved and implemented by DWP-018–022, and Phase 6 wires the production Sales screens to it.
Staff profile/attendance/settings conflicts and linked-membership changes must be
reviewed before adding DWP-030 writes. Reviewed 2026-12-09: all Staff writes offline, owner review for stale versions, offline enrollment kept (today back 7 days), linked staff marks + first pay only. Implemented by DWP-030/031.

Verification and remaining rollout/acceptance are consolidated in the
[Desktop Web Parity backlog](../../../docs/project-backlog.md#desktop-web-parity--2026-12-08).
Source baseline: cc7b023. No shared database, real account or historical financial
record was changed by this audit.

## Phased checklist

### Phase 1 — Shared navigation and integration foundations

- [x] **DWP-001** Record the feature matrix above, identifying each screen as live, preview, unavailable or already integrated. Source matrix refreshed on 2026-12-08 against cc7b023 and the current adapters; live, demo and unavailable behavior are distinguished.
- [x] **DWP-002** Add desktop routes matching Web’s implemented destinations. Preserve existing desktop URLs through aliases and replace empty route results with explicit availability states. Done 2026-12-09: demo/account/inventory/Staff/report/detail, live Sales and (Phase 8) merchant destinations are routed; `route-parity.test.ts` passes with only the documented Web-only exceptions.
- [x] **DWP-003** Move reusable Web-only workflow logic into common packages and update Web consumers. Keep route wrappers, persistence and native operations in their respective apps. Existing shared demo models/screens, printing controls and named clients are reused. New financial read contracts/projectors are shared; Web invitation preflight uses the same helper.
- [x] **DWP-004** Extend validated Electron IPC for the required modules. Keep tokens, authorization and database access in main; use scoped operations rather than arbitrary HTTP paths or renderer-supplied SQL. Scoped named account/users/bank/store operations, financial read/preview/issue/history IPC (DWP-018–022) and the local `staffRequest` IPC (DWP-030) exist.

**Exit:** Every planned destination has an identified shared screen, data source and desktop adapter boundary.

### Phase 2 — Bring the existing Web demos to desktop

These features retain Web’s current session-only behavior during this phase.

- [x] **DWP-005** Add manual Quotation list, editor, preview, detail, history, duplicate and demo conversion flows. Shared QuotationPage/provider supplies list/editor/detail/history/duplicate and demo conversion. Session data resets with account/business scope and never enters the real queue.
- [x] **DWP-006** Add standalone Payment In and Sales Return demo routes, editors, details, history and supported shortcuts. Shared SalesVoucherPage/provider supplies standalone payment/return demo routes and supported shortcuts; scope reset follows the enclosing demo provider.
- [x] **DWP-007** Add Cash & Bank’s preview accounts, movements, transfers, statements and dialogs. Shared CashBankView supplies the preview accounts/movements/transfers/dialogs and resets with the selected account/business.
- [x] **DWP-008** Add Expenses list/editor/detail, categories, items, settings and report presentation. Preserve its real Party/bank selector integrations. Done 2026-12-09: shared Expenses demo uses the local Party selector and the local business bank metadata hydrated by DWP-019 (`desktopFinancial(scope).banks()`), so both selectors work offline.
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

- [x] **DWP-023** Add Sales Invoice list, detail, filters, totals, history and linked navigation over local data. Reviewed 2026-12-09 against 484778b: local list (filters, sort, totals, pagination) with per-row sync markers (shared `localChangeResources`); detail with revision/issue history and Party/credit-note/duplicate links.
- [x] **DWP-024** Connect create, preview, duplicate and Save & New. Support only the revision/edit cases allowed by the current backend. Local preview/issue, duplicate and Save & New; revisions use the shared editor and local planner rules; cancelled invoices are refused before the editor opens.
- [x] **DWP-025** Connect invoice-linked payments and returns to durable local commands, preserving allocation and source-entitlement rules. Detail-page payment and credit-note editors issue `payment.issue` and `return.issue` through native issuance.
- [x] **DWP-026** Connect supported cancellation/reversal flows with append-only history and dependent-command handling. List and detail issue `transaction.cancel`; linked returns/payments must be cancelled first; dependent uploads use the DWP-022 blocking and review.
- [x] **DWP-027** Connect Party Transactions, Ledger, Outstanding and Ageing, including dates, pagination and clearly identified pending effects. Added native-authorized local Transactions, Ledger, Outstanding and Ageing adapters, dates/filtering/paging/global summaries and saved invoice links. Downloaded history and pending opening effects are labelled; all money uses domain helpers.
- [x] **DWP-028** Add supported PDF/print actions through platform adapters, rendering the selected issued snapshot and its synchronization state. Main-process sandboxed rendering for PDF save and system print; physical printer acceptance remains DWP-038.

**Exit:** Offline billing updates local stock and Party balances correctly; reconnecting makes accepted records available through the API, database and Web.

### Phase 7 — Integrate Staff Attendance

- [x] **DWP-029** Add Staff routes and shared roster/detail/settings screens using existing APIs. Shared Staff roster/detail/settings routes exist; since DWP-030 they read and write the local workspace.
- [x] **DWP-030** Add scoped local records, attendance/settings commands and synchronization for eligible offline actions. Implemented 2026-12-09: opt-in staff-v1 grants (`staffVersion`) and downloads (`includeStaff`); owner-only `staff`, `staff-attendance` (`staffId/date`) and `staff-settings` records; `staff.create/update/attendance/settings` commands planned locally with the shared `staff-rules.ts` and revalidated on upload by the same Staff service; invalidation-only Staff sync events; stale versions go to owner review. Desktop Staff now uses the local client (`createStaffWorkspaceClient`). See [the sync guide](../../../docs/sync.md#offline-staff-desktop-web-parity-phase-7).
- [x] **DWP-031** Preserve linked-membership rules and current owner access. Keep payroll balances, collections and payments unavailable where Web also lacks live support. Owner-only grants, downloads and uploads; linked Manage Users staff keep mobile/status read-only offline while marks and first pay setup work; offline enrollment is limited to today back 7 days; payroll balances, payments and collections stay unavailable as on Web.

**Exit:** Supported Staff profiles, marks, resets and settings survive restart and synchronize with correct conflict handling.

### Phase 8 — Integrate merchant Online Orders

- [x] **DWP-032** Add merchant order lists/details, settings and existing quotation/history destinations. Implemented 2026-12-09: desktop routes render the shared list, store settings, quotation view/history and conversion screens through the `onlineStoreRequest` bridge; last-read lists, quotations, settings and bank accounts are cached encrypted per business and labelled when shown offline. See [the Online Orders guide](../../../docs/online-orders-plan.md#desktop-integration--2026-12-09-dwp-032034).
- [x] **DWP-033** Reuse the existing online review-token conversion flow and registered-device numbering. Preserve exact uncertain requests for recovery. Implemented 2026-12-09: Web's review-token conversion with this PC's device-series number held for the order (offline issuance skips it; release frees it or keeps a skipped number); settings, cancellations and conversions keep their exact request for "Retry original action".
- [x] **DWP-034** Open the public storefront through its configured Web URL. Keep live publication, cancellation and source-order conversion online; label any cached reads appropriately. Implemented 2026-12-09: View/Copy link use `DESKTOP_WEB_ORIGIN` + `/store/<slug>` in the default browser ("Store web address not configured" otherwise); publication, cancellation and conversion stay online.

**Exit:** Desktop supports Web’s existing merchant capabilities without routing order conversion through generic invoice creation.

### Phase 9 — Verify the desktop parity milestone

- [x] **DWP-035** Test routes, navigation, shortcuts, dialogs, loading/error states and shared layouts across Web and desktop. Done 2026-12-09: `src/renderer/src/platform/route-parity.test.ts` (in `pnpm turbo run test`) fails when Web gains a route or shared navigation link desktop does not route, unless it is listed with a reason in `WEB_ONLY` (public/preview storefront, invitation acceptance). Desktop gained the missing `/app/setup` redirect. `pnpm --filter desktop test:app` signs in to the built Electron app and renders all 52 static desktop routes online and offline with no crash or page error.
- [x] **DWP-036** Test offline issuance, seven-day expiry, restart/crash recovery, duplicate numbering, lost responses, conflicting stock/credit changes and cross-business isolation. Done 2026-12-09 in `pnpm --filter desktop test:app` (built app, real IPC/SQLite/DPAPI, unmodified API on disposable PostgreSQL, per-run test signing keys, a proxy that goes offline or drops responses): offline invoices 0001–0003 survive a whole-process-tree kill and restart, continue the series, and upload exactly once after a dropped `/sync/push` reply; another device's stock or credit-limit change sends the offline sale to owner review with the issued number kept; a second account on the same PC cannot read, write or check status of the first account's business. The fixed seven-day cutoff cannot be shortened in a built app, so it stays covered by `src/main/storage/offline.test.ts` (exact exclusive cutoff, expiry keeps commands, renewal). Finding: on a brand-new profile Chromium writes the safeStorage key (`Local State`) ~10 s after first launch; a hard kill before that makes the saved session unreadable. Real first sign-ins take longer, so the suite waits for the file; physical confirmation is DWP-038 step 4.2.
- [x] **DWP-037** Run shared boundaries, workspace checks, affected builds and disposable-database integration tests. Verify API documentation and examples in every changed API phase. Done 2026-12-09 after Phases 6–8: `pnpm check:shared`, lint, all 22 `turbo run typecheck test build` tasks, the API disposable-PostgreSQL suite (189/189, 0 skipped) and the desktop Electron suite passed. Phase 7 upload/download/offline-grant OpenAPI examples are asserted by their tests; Phases 8–9 changed no endpoint.
- [ ] **DWP-038** Record other-PC installation, printing, upgrade and physical-restart acceptance when you resume those checks. Retain the previously recorded signing-policy limitation until verified elsewhere. Checklist with result columns: [dwp-038-acceptance.md](dwp-038-acceptance.md) (install, print, upgrade, power-off, two-PC conflict). Open until every row is recorded.

**Exit:** Live features and demos match their explicitly documented Web capabilities; deferred release checks remain identifiable.

### Phase 10 — Later: replace demo persistence with real APIs

This follows the desktop-demo milestone, as requested.

- [x] **DWP-039** Complete durable Quotation lifecycle and conversion contracts, then connect Web and desktop with appropriate offline support. Done 2026-12-09. Decided 2026-12-09: own registered-device series `QTN/<counter>/<FY>/<serial>`, one-shot conversion to one Sales Invoice, full desktop offline. Slice 1 done 2026-12-09: contracts, `quotations`/append-only `quotation_versions` tables with RLS (migration 0033), `/quotations` endpoints with Swagger, shared `quotation-rules.ts`, `quotation.*` upload commands, opt-in `quotationVersion`/`includeQuotations` capabilities and integration tests ([Quotations](../../../docs/quotations.md)). Slice 2 done 2026-12-09: shared local planner (`workspace-local-quotations.ts`), device numbers issued in main from the signed grant inside the exclusive SQLite transaction, `quotationRequest` IPC with `createQuotationWorkspaceClient`, quotation-v1 grant/download requested by desktop, Electron acceptance `tests/app/quotations.spec.ts`. Slice 3 done 2026-12-09: `ConnectedQuotationPage` over the API (Web) and local workspace (desktop), conversion prefilled in the Sales invoice editor (`quotationInvoicePrefill`) then linked with `convert`; Electron acceptance covers list → convert → godown allocation → save → server link.
- [x] **DWP-040** Complete Cash & Bank running statements, adjustments, transfers and opening-correction contracts, reusing existing bank metadata APIs. Done 2026-12-09. Decided: reversal rows for cancellations, dated opening corrections, one Cash in hand opening entry, full desktop offline. Server: `cash_bank_entries` (append-only, RLS, migration 0034), `/cash-bank/summary|statement|entries` with Swagger, shared `cash-bank-rules.ts` + `@pos/domain` `cashBankStatement`, opt-in `cashBankVersion`/`includeCashBank`, integration tests. Desktop: `cashBankRequest` IPC, `createCashBankWorkspaceClient`, local planner `workspace-local-cash-bank.ts`. UI: `ConnectedCashBankView` replaces the session preview on both apps. Electron acceptance `tests/app/cash-bank.spec.ts` ([Cash & Bank](../../../docs/cash-bank.md)).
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
