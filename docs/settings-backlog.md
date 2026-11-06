# Project module backlog — remaining work

Updated: **2026-11-05, Asia/Kolkata**.

## Web authentication integration

Resolved 2026-11-05: local root `WEB_API_URL` had been set to the absolute API
origin, bypassing Vite's working proxy and producing browser CORS failures. Restored
`WEB_API_URL=/api` and recreated only web; API code/service left unchanged. Keep
this public URL distinction in auth-development.md when configuring new machines.

User approved auth-first implementation after planning. Password login is the
current mode; preserve future OTP support. Login must survive browser restart.

| Open | ID | Remaining work / acceptance boundary |
| --- | --- | --- |
| [x] | WAUTH-01 | **Password web flow implemented/Chromium verified.** Shared schemas/client/UI; no account-existence lookup. Shared password/confirmation validation; OTP UI is server-mode driven without demo fallback. OTP UI transport is stubbed in the browser test, not proof of SMS delivery. Recovery/QR and production enrollment remain backend dependencies; desktop mock auth is preserved. |
| [x] | WAUTH-02 | **Persistent session implemented/Chromium verified.** One localStorage envelope, same-origin Web Locks and durable rotation journal. Browser relaunch, two-tab refresh/logout and page termination after committed rotation tested. Ambiguous rotation requires fresh login instead of old-token replay. Browser-readable storage remains distinct from HttpOnly cookies. |
| [ ] | WAUTH-03 | **Auth and sidebar switching integrated; product business creation deferred.** Standalone setup page removed; legacy URL redirects to existing Business Settings. Original Create Business modal restored. User authorized the backend optional-state correction: create accepts omitted stateCode, stores null, returns null in profile/sync; migration 0008 preserves existing values. No State field/default/automatic onboarding added. Modal save remains blocked for unfinished classification/profile integration. Business Type/Industry/Incorporation metadata mapping and partial-failure recovery remain open. Existing sidebar business-name dropdown is approved and uses real memberships/API switching with dirty-navigation guard. |
| [ ] | WAUTH-04 | **Chromium acceptance complete; broader coverage open.** All 14 updated Chromium scenarios pass against production frontend assets and an unmodified API/disposable PostgreSQL. Covers signup/login, deferred creation modal, dirty switching/discard, switch failure/retry, rapid selection, narrow-screen keyboard selection, pending SPA Back, multi-tab rotation/logout, browser relaunch, interrupted response, denied storage, offline retry, OTP UI focus/countdown and 360x520 layout. Narrow login error screenshot inspected; artifacts/profiles removed after recording findings. Firefox/Safari, assistive-technology/manual accessibility and production enrollment/provider behavior remain unverified. Current authorized optional-state correction passes 88 disposable-database integration tests with zero skips, 35 contract tests and 15 client tests. Migration 0008 applied to configured development DB; live OpenAPI requires only id/name. Full Turbo rerun is blocked by pnpm registry fetch failure. |
| [ ] | WAUTH-05 | **Backend-owner dependency; frontend task edit reverted.** On 2026-11-04 an unhandled Connection terminated unexpectedly pool event crashed Node while its container stayed up/unhealthy. The user required all API-side task changes reverted on 2026-11-05, including the pool listener, extra auth integration test and API test-runner refactor. `apps/api` is read-only for this web task. Backend owner handles connection resilience; web exposes retry/reauthentication without changing backend semantics. |
| [x] | WAUTH-06 | **Review fixes verified.** Portable client retains created-membership persistence and explicit reload; shared tests cover lost responses/storage failures. Earlier standalone-onboarding UI was removed after the user rejected that design. Current browser coverage verifies sidebar switching/discard, session persistence and retry; product creation is deferred under WAUTH-03. API-side test edits were reverted at the user's request. |
| [x] | WAUTH-07 | **Web auth refinement implemented; creation remains WAUTH-03.** Separate business/role from missing account profile and legacy roles; disable unconnected writes/exports; explicit coalesced auth lifecycle; shared form validation; user-approved auth-only Stay/Discard; injected platform/UI throttle; verified domestic state catalog preserving wire contracts; lazy routes and web browser tests. Mobile/desktop source has no diff; API changes are limited to the user-authorized optional-state correction. Test infrastructure launches the unmodified API and injects network faults in a frontend-only proxy. Largest shared UI chunk remains about 443 KB uncompressed; route splitting alone does not establish an end-user latency improvement. |

Live planning checks also verified unauthenticated account/me returns 401 and
empty login/register bodies return validation_failed 400. No account/business
records were changed on shared Neon. Local API/web images were rebuilt and both
services became healthy; web auth proxy and transformed session module returned
200. Browser screenshots, generated profiles and failure contexts from the web
verification were temporary; findings are retained above and raw artifacts are
removed. No original user-supplied evidence was deleted.

Current focus: **Manage Users backend implementation; granular permissions deferred
by the user on 2026-11-03**. The module now implements fourteen operations covering
membership reads, role assignment, invitation lifecycle, soft revocation/re-add,
management activity, shared client/OpenAPI and live online membership/session
checks. Owner-only management is the interim guard. Subscription enforcement,
automatic delivery/CA reports, financial activity producers, production enrollment
and client integration remain open. Print Settings remains deferred. See the
[canonical API and reference guide](manage-users.md).

This is the **single backlog for all current and future modules**. Its initial
inventory covers Business Settings and Invoice Settings. Add new module sections
here as work expands; do not create another unfinished-work document per module.
It reflects the current repository, including the pending Invoice
Settings and bank-account implementation. Source implementation is not proof of
deployment, client integration or complete myBillBook parity. Use the current module contracts linked below; superseded investigation proposals
and generated evidence were removed after useful findings were consolidated.

Unchecked items remain open. **Missing** means no complete backend feature exists;
**dependent** means preferences exist but the consuming workflow is unfinished;
**unverified** means reference behavior still needs evidence. An observed field
name alone is not a specification for financial behavior.

## Standing workflow for every module

1. Read this document and the current source before starting or resuming work.
2. Add/update the module's section with stable item IDs. Record every remaining
   feature, dependency, deferred item, discovered bug and unverified behavior;
   include its status, next action and completion criteria. Reuse shared items
   by ID instead of copying the same dependency into competing backlogs.
3. Keep completed work clearly distinguished. Mark an item complete only with
   implementation/verification evidence; preserve its ID and concise result.
4. Before finishing, summarize useful investigation findings, decisions and
   limitations here, and update the finalized API/integration guide as needed.
5. Remove that task's temporary analysis notes, duplicate investigation reports,
   raw captures, intermediate screenshots, scratch scripts and logs after
   consolidation. Use ignored scratch directories inside the repository during
   work. Validate remaining links and note when original capture bytes were
   deleted; provenance alone is not a retained recording.

This cleanup instruction applies going forward. Preserve code, tests, migrations,
canonical API guides, explicit deliverables and original user-supplied material.
Keep one current integration guide per implemented module, practical setup guides
and this backlog. Update those files instead of adding permanent per-pass reports,
status snapshots, evidence manifests or duplicate coverage ledgers. Temporary
analysis files must be removed once useful findings are consolidated.

## Already implemented — reuse these

- Business Profile GET/PATCH, business catalogs, contact/address/registration
  metadata, classifications and additional label/value fields. Business creation
  and switching already exist. Owner writes, versions, replay and sync are present.
- Invoice Settings GET/PATCH and catalogs: general preferences, invoice/party
  custom fields, built-in/custom item columns, nine built-in theme IDs and colors,
  ten document-specific terms overrides and signature display preferences.
- Bank-account metadata APIs, optional immutable opening entry, archive/restore,
  tenant-validated independent bank/QR selections and local static UPI QR generation.
  **Bank/QR selection is implemented; it is not a remaining settings API.**
- Shared contracts, validated API client methods, generated OpenAPI and database
  integration tests for the implemented features. These do not implement client
  screens, a mobile sync loop or invoice rendering.

Current contracts: [Business Profile](business-profile.md),
[Invoice Settings](invoice-settings.md), [bank accounts and QR](bank-accounts.md).

Other core workflows remain unimplemented: customer/supplier management,
sales/purchases, payments/receipts, returns/credit/debit notes, stock/ledger posting,
expenses, reports/dashboard aggregation, import/export and subscription billing.
Existing schemas/calculation helpers are foundations, not those workflows. Complete
sync push/device snapshots and platform adoption alongside the relevant modules.

## Shared media — explicitly deferred

- [ ] **MEDIA-01 — Business logo and seller signature assets. Missing; deferred by
  the user until AWS S3.** Replace dummy previews with tenant-owned asset records,
  authorized upload/finalization/read/remove operations, validated image types,
  sizes and dimensions, and the appropriate profile/document references. Define
  asset replacement/removal, cleanup and sync behavior. Inspect the reference
  logo/signature flow first; its advertised limits are not verified server rules.
  Keep credentials in the API. Do not treat dummy URLs as uploaded assets. This
  item serves both modules and should be implemented once. Signature modes and
  receiver-signature preferences already exist; actual signature media does not.

## Business Settings backend

| Open | ID | Work remaining | Completion evidence / dependency |
| --- | --- | --- | --- |
| [ ] | BIZ-01 | **Registration/address rules: partly implemented, reference validation unverified.** Existing GSTIN/PAN checks validate format and registration-state consistency. Decide whether stricter GSTIN checksum, state/PAN agreement or provider verification is required; inspect the GST-registered UI branch. Establish canonical state/territory mapping before expanding beyond the current numeric stateCode contract. | Recorded conditional fields/errors and agreed shared validation rules. External lookup/ownership verification is a requirement decision, not a confirmed reference feature. Preserve compatible existing profiles. |
| [ ] | BIZ-02 | **e-Invoicing configuration and integration: missing.** Investigate enablement, registration/eligibility, provider setup, credentials and returned status. Implement the owning fiscal module before exposing a working enable switch. | See FISCAL-01 below; disabled reference controls do not establish the reason or required plan. |
| [ ] | BIZ-03 | **TDS/TCS settings and actual behavior: missing.** Establish supported cases, effective rules, configuration, invoice/payment effects and reporting. | See FISCAL-02. Storing booleans alone is insufficient. |
| [ ] | BIZ-04 | **Close Financial Year: missing.** Investigate the workflow, date boundaries, locks, carry-forward behavior, access and retry/recovery rules. | An agreed specification and tests proving historical transactions/numbering are preserved. This is an adjacent financial workflow, not another profile PATCH field. |
| [ ] | BIZ-05 | **Data Export to Tally: missing.** Establish supported data, date ranges, mappings, file format, permissions and export lifecycle. | Representative files verified against the target import workflow; depends on completed transaction/accounting modules. |
| [ ] | BIZ-06 | **Business deletion/lifecycle controls: missing.** Investigate what the reference removes and what retention/recovery the POS product requires. Specify owner access, active-device behavior and cancellation/recovery. | Approved lifecycle/retention contract. Preserve append-only financial records; do not copy a permanent-delete button into unrestricted destructive SQL. Business creation/switching already exist. |
| [ ] | BIZ-07 | **Staff workflows implemented; detailed permissions deferred.** Invite/accept/update/revoke/re-add, immutable management audit and next-request online revocation are built. See USERS-01..13 for granular permissions, clients and reference gaps. | Management owner guards and session lifecycle tested. Complete cross-module permission enforcement and client adoption separately; teammate mock UI is not integration proof. |
| [ ] | BIZ-08 | **Plan/entitlement enforcement: missing; adjacent dependency.** Determine which settings, business counts and staff limits are part of our product plans. Keep entitlement checks distinct from permissions. | Product decision plus verified allow/deny behavior. Premium access in one reference test account is not a plan matrix. Subscription purchase/payment processing is a separate module. |
| [ ] | BIZ-09 | **Settings change-history API: requirement decision.** Current updatedAt/updatedBy, replay records and append-only sync events are present, but there is no complete user-facing immutable audit-history API. | Inspect the reference audit/history requirement, then define retention, access and query semantics if required. Do not label current attribution as complete audit history. |

## Invoice Settings backend

| Open | ID | Work remaining | Completion evidence / dependency |
| --- | --- | --- | --- |
| [ ] | INV-01 | **Custom theme creation/editing: missing.** Inspect the Create Custom Theme entry and any external-editor protocol. Define theme documents, ownership, revisions, save/select/reset operations, defaults and sync. | A captured edit/save/reload flow and a working renderer. Nine stored built-in theme IDs do not implement a custom editor or those theme layouts. |
| [ ] | INV-02 | **Overlays and theme store: missing.** Investigate festival/brand/logo selections, asset/catalog source, expiry behavior, selection persistence and auto-application during sharing. | Resolve overlay_prefs.auto_apply_deselected, expiry_overlay_selected and non_expiry_overlay_selected from actual behavior. Ordinary saves invoked CSS/overlay endpoints, but their full contract is unknown. Reuse MEDIA-01 where assets are involved. |
| [ ] | INV-03 | **AI invoice styling: missing.** Investigate prompt, image attachment, selector, suggested edits, generation result, undo/revert, limits/credits, errors and saved output. | A defined provider/service contract, authorization and usage controls, bounded safe styling representation and preview/save/reload tests. Do not execute arbitrary generated HTML/CSS or claim that saving preferences implements AI. |
| [ ] | INV-04 | **Advanced/layout/serialization controls: unverified and not represented as complete features.** Establish is_advanced_invoice and serialisation_description behavior before adding their contracts. Investigate whether custom and built-in columns can interleave. | Evidence for the control, data type, allowed values and output effects. Current built-in and custom column arrays preserve their own order, with no combined interleaving. |
| [ ] | INV-05 | **Reference custom-field distinctions: unverified.** Determine how invoice, party and business additional settings differ, including visibility/default values, limits, rename/delete and ordering. | Recorded nonempty field CRUD and reloads. Current invoice/party fields and profile custom fields already work under POS policy; business_additional_settings is not proven equivalent to our profile.customFields. Extend existing shared models only where evidence requires it. |
| [ ] | INV-06 | **Price-history retrieval and application: dependent.** The enablePriceHistory preference is stored; no history query or price-selection workflow exists. | Define party/item/document scoping, permissions, ordering and how choosing a historical price affects a new invoice. Do not equate Price History with show_purchase_price without evidence. |
| [ ] | INV-07 | **Signature/logo rendering: dependent.** Consume existing signature modes, receiver field and future media references in document output. | MEDIA-01 plus DOC-01. The signature display settings themselves are implemented. |
| [ ] | INV-08 | **Sharing behavior: dependent.** Implement actual theme/image sharing and overlay application. Existing sharingTheme, autoApplyLuxuryForSharing and shareAsImage are only stored preferences. | Verified output and platform sharing/export adapters; DOC-01 and INV-02. Separate provider messaging services from local sharing. |

## Settings consumers and separate print modules

These tasks are required for visible end-to-end behavior, but they are not all
missing Invoice Settings CRUD endpoints.

Print Settings is deferred by the user. Do not resume it automatically while
investigating Manage Users.

| Open | ID | Work remaining | Completion evidence / dependency |
| --- | --- | --- | --- |
| [ ] | DOC-01 | **Invoice preview, rendering and PDF/export: missing.** Implement the nine built-in layouts and saved colors; apply contact details, custom fields/columns, terms, bank details, QR and signature preferences. | Verified outputs for supported document types, with escaping and pagination. Snapshot seller/payment identity and resolved terms on issued documents so later edits cannot rewrite old invoices. Invoice creation/numbering/accounting remain their own workflows. |
| [ ] | DOC-02 | **Preference-dependent data/domain support: missing or incomplete.** Supply real party balances, free quantity, alternate-unit conversion, item images, purchase prices and batch/expiry/manufacturing data. Verify timestamp/date/timezone conditions. | Tests of actual invoicing/item/party/stock behavior using @pos/domain where calculations are needed. Stored visibility flags do not create those capabilities. |
| [ ] | PRINT-01 | **Thermal print settings APIs and renderer: missing, separate module.** Inspect Compact/Advanced/Simple/Classic themes, 2-inch/3-inch widths, page size, thermal mode, logo/document flags and persistence. | Full named control inventory, captured saves/reloads, shared contracts and real sample output. Thermal hardware selection/printing belongs to platform adapters. |
| [ ] | PRINT-02 | **Barcode print settings APIs and renderer: missing, separate module.** Inspect A4/Label modes, size catalog, columns per row, fields, font sizes, bold and visibility rules. | Verified save/reload, exact label geometry, encoded barcode and sample printing. Observed UI examples are not universal defaults or validated ranges. |

### Saved print/barcode findings — for PRINT-01/02

Read-only myBillBook UI/network inspection on2026-11-02 established the following;
no print/barcode setting was saved and Don't Save was chosen when leaving.

| Area | Retained observation / remaining boundary |
| --- | --- |
| Thermal themes/paper | Compact, Advanced, Simple, Classic;2-inch/3-inch widths. Theme wire codes and exact output unverified. |
| Thermal payload | company_settings.print.page_size and thermal_theme were strings; thermal_on a boolean. Full logo/document flag inventory and semantics unverified. |
| Barcode printer | A4/Label UI; barcode.printer_type string. No working printer integration established. |
| Label layout | Example50×25mm,two per row; UI says up to six columns. barcode.label_size string; full size catalog, geometry and limits unverified. |
| Barcode fields | Business Name, Item Code, Item Name, MRP, Selling Price. Captured barcode_fields array with key/type strings, bold/visible booleans and numeric font_size. Exact codes/ranges unknown. |
| Font controls | Size/bold/visibility visible; one size was22, not a proven default/range. Hardware printing, saved outputs and platform parity untested. |

### Other observed settings for future module research

The2026-10-29 broad company PUT also carried the following non-invoice keys.
These are sample shapes only, **not implemented settings, accepted enums or
financial rules**. They are retained here to avoid losing useful leads when the
raw/generated investigations are removed. Re-investigate their UI/write behavior
when selecting that module; do not implement calculations from field names.
Invoice keys are consolidated in the Invoice Settings guide; print/barcode is above.

| Group under company_settings | Observed key:type |
| --- | --- |
| item | mrp_info:boolean, godown_enabled:boolean, wholesale_info:boolean, default_sort_key:string, barcode_generation:boolean, inventory_batching:boolean, party_item_pricing:boolean, show_price_history:boolean, additional_settings:array, discount_on_mrp_info:boolean, notify_days_before_expiry:integer |
| party | birthday_reminder.enabled:boolean, birthday_reminder.template_id:string, invoice_milestone.enabled:boolean, invoice_milestone.template_id:string, additional_settings:array, prior_service_reminder:boolean, prior_birthday_reminder:boolean, view_counter_party_ledger:boolean, share_ledger_with_counter_party:boolean |
| loyalty | enabled:boolean, burn_rate:integer, earn_rate:integer |
| online_store | terms:string, tagline:string, enable_mrp:boolean, description:string, is_store_open:boolean, delivery_charge:string, payment_methods.bank_account:string, payment_methods.cash_on_delivery:boolean, catalogue_uri_name:string, show_selling_price:boolean, minimum_order_value:string, hide_low_stock_items:boolean, show_wholesale_price:boolean, show_flobooks_branding:boolean, allow_ordering_on_current_stock:boolean, minimum_order_value_for_free_delivery:string, remove_mobile_number_from_online_store:boolean, enable_free_delivery_over_minimum_amount:boolean |
| reports | ca_name:string, ca_email:string, ca_sharables:array, ca_mobile_number:string, ca_share_enabled:boolean, audit_trail_enable:boolean, stock_value_evaluation:string |
| mbb_pay | mbb_pay_enabled:boolean, mbb_open_qr_code:boolean, show_sc_bank_details:boolean |
| serialisation | enabled:boolean, description:string |
| cpp | enable_cpp:boolean, portal_link:string |
| godown_enabled_date | string (submitted automatically; not a verified user control) |

Historical item.additional_settings entries were
`{key:string,value:string,default:string,hide_column:boolean}`; party's array was
empty in this sample. Neither observed length nor a sample rate/string establishes
a valid range, money scale, fee calculation or complete server contract.

## Manage Users — investigation and implementation backlog

This section expands BIZ-07; it is the same work, not a second module to build
twice. The user subsequently authorized the complete API module while deferring
granular permissions. Implementation status is recorded in the table below.

### Reference baseline retained for later work

The observed read contracts, account/seat/CA distinctions, exact154/142 Admin/
Partner permission keys and complete76-row role matrix are retained once in
[Manage Users](manage-users.md#reference-findings-needed-for-later-permissions).
Successful reference writes, other-role enforcement and Android/Windows behavior
remain unverified. Preserve the original user-supplied HAR ignored/private.
Duplicate investigation narratives and generated evidence files were removed.

### Implementation and remaining coverage

Backend implementation does not close unverified reference behavior or client work.

| Open | ID | Current result and remaining work | Completion boundary |
| --- | --- | --- | --- |
| [ ] | USERS-01 | **Partial.** Live list/read baseline captured; POS search, status/role filters, sorting, counts and bounded pagination implemented. Reference large lists/other plans remain unverified. | Real plan/platform evidence; frontend integration remains USERS-13. |
| [ ] | USERS-02 | **Backend implemented.** Seven-day manual invitations, duplicate prevention, expiry/resend rotation/cancellation, phone-account acceptance, safe replay and concurrency. | Automatic SMS/email delivery and successful reference add/accept semantics remain unverified. No recipient messages sent. |
| [ ] | USERS-03 | **Backend implemented.** Versioned business-local displayName/email/assigned-role PATCH. Global phone/name/credentials unchanged. Owner role never assignable; current owner required. | Reference locks name/mobile; local display-name editing is our explicit contract. Verify reference writes and integrate clients. |
| [ ] | USERS-04 | **Backend implemented.** Soft revoke, re-invite/re-add using old membership ID, preserved history/other businesses, owner/self protection. | Ownership transfer/recovery deliberately separate; reference delete/re-add semantics unverified. |
| [ ] | USERS-05 | **Deferred by user.** Shared fixed role catalog implemented, including two Salesperson variants, Delivery, Stock, Partner and Accountant plus existing owner/manager/staff. | Implement shared granular permissions/mappings after this module. No per-user overrides/custom roles. Role labels currently do not restrict items/reports/sync beyond existing coarse guards. |
| [ ] | USERS-06 | **Partial.** Accountant/CA role uses the normal invitation API. Summary explicitly reports caReportDelivery=false. | Decide CA entitlement, consent, report scope/schedules and email/WhatsApp providers; no automated reports or separate free-seat assumption. |
| [ ] | USERS-07 | **Partial.** Immutable management audit feed/stats with stable actor IDs, snapshots, action/actor/time filters and pagination; atomic producers for this module. | Financial/settings events need their real modules and audit integration. Existing UI transaction-type filters, amount/reference/voucher links, free-text activity search and ascending history sort are unsupported by the current management feed; document/disable these rather than locally filtering only a page. This is not the full reference voucher activity feed. Reference custom ranges/page2 and historical actor behavior remain unverified. |
| [ ] | USERS-08 | **Deferred by user.** Existing owner-only settings checks preserved; this module's management routes enforce current owner. | Add detailed permissions across item writes/reads, sensitive data and sync; complete allow/deny tests before claiming role-based data restriction. |
| [ ] | USERS-09 | **Online backend implemented.** Every tenant request resolves active membership/current role/session version. Revoke invalidates business refresh tokens and increments epoch; old sessions stay invalid after re-add. | Client handling of membership_revoked and offline cache/device visibility remain. Offline data and in-flight requests cannot be retroactively erased. |
| [ ] | USERS-10 | **Development integration implemented.** Invitee signs in with their own password account, or self-registers in development then accepts; owner cannot claim/reset credentials. | Existing production verified enrollment/phone recovery/OTP-provider decision is still required. Invitations do not establish phone ownership or enable production self-registration. |
| [ ] | USERS-11 | **Mutation safety implemented; entitlements open.** Serialized transitions, expected versions, actor/operation/request replay, atomic audit/sync and concurrent duplicate prevention. Summary reports seats.enforced=false/limit=null/source=unconfigured. | Build subscription/seat limits and counting policy, including CA/pending reservations. Do not hard-code the reference account's three-seat entitlement. Delivery/resend abuse controls remain with notification provider integration. |
| [x] | USERS-12 | **Implemented.** Fourteen shared-contract/client/OpenAPI operations, scoped system membership queries, FORCE-RLS invitations/audit and forward migrations0007/manual0003. Signed invitation capability scopes account acceptance. | Source and real HTTP/Postgres integration verified; deployment results recorded in canonical guide. |
| [ ] | USERS-13 | **Backend tests implemented; clients open.** Shared client exercised against real HTTP; isolation, ownership protection, revocation/re-add, mutation collisions/races, immutable history and rollback tested. | UI→API adapter map and label/ID, pending-state, error/retry and unsupported-control guidance are now in docs/manage-users.md#frontend-integration-with-the-existing-ui. Teammates integrate real auth/client dependencies and web/desktop UI; mobile/offline adoption and actual Android/Windows/role/plan parity still unverified. Preserve their screens. |

Reference write verification still requires permitted seat capacity and a named
disposable identity/exact access change before live myBillBook mutations. Preserve
the original user-supplied HAR ignored/private. No new reference mutations were
performed during this implementation; no temporary research derivatives retained.

## Fiscal controls seen in captured settings

These remain outside the implemented profile/presentation PATCH contracts. The
same underlying fiscal feature may appear on both reference settings screens;
implement its shared domain/backend once rather than adding duplicate toggles.

| Open | ID | Recorded keys / unfinished feature | Required next step |
| --- | --- | --- | --- |
| [ ] | FISCAL-01 | einvoice_settings: einvoice, show_qrn_irn, export_details, reverse_charge, ecommerce_gstin; gsp_register_gstin; eway_gsp_registered | Investigate e-invoice/e-way provider workflows and output. Separate showing an e-way number (already configurable) from government registration/generation and IRN/QR handling. |
| [ ] | FISCAL-02 | source_tax.tcs_enable, source_tax.tds_enable, tcs_applicable_at | Establish TDS/TCS rules and supported transactions before adding shared calculations, posting, reporting and settings enforcement. |
| [ ] | FISCAL-03 | add_kerela_cess | Establish the reference feature's meaning, applicability and effective-date behavior; do not implement a calculation from the key name. |
| [ ] | FISCAL-04 | foreign_currency, foreign_currency_conversion_rate | Define supported currencies, exact scaling, rates, source/effective date, snapshots and accounting. No floating-point money arithmetic. |
| [ ] | FISCAL-05 | new_calculation_used, invoice_level_discount_applied | Establish reference calculation/version/discount behavior and its relationship to existing POS domain functions. Do not silently replace current tax or discount semantics. |

## Reference verification still outstanding

- [ ] **VERIFY-01 — Business Profile validation and conditional branches.** Test
  required/normalized/rejected inputs, GST-registered controls, state/territory
  mapping and custom-field limits. City save/restore was verified; it does not
  prove all profile-field behavior. Government lookup is not an established requirement.
- [ ] **VERIFY-02 — Invoice field and theme writes.** Capture isolated changes
  for the other toggles, custom-field CRUD, column visibility/labels/order,
  theme/color variants and signature modes. Timestamp persistence was verified;
  most control-to-payload mappings remain inferred from names/UI.
- [ ] **VERIFY-03 — Terms behavior.** POS supports all ten document IDs, default
  inheritance and explicit empty overrides. Reference save/clear was recorded
  only for sales_invoice. Its empty entry persisted, but the final preview pane
  was entirely blank, so rendering/fallback is unverified. Check the other nine
  types, whitespace/formatting, limits and generated documents. Do not rebuild
  existing terms APIs merely because reference parity is incomplete.
- [ ] **VERIFY-04 — Bank/QR reference writes.** Capture create/edit/archive or
  delete, nonempty list/detail responses, selection clearing and QR output. The
  form and UPI prerequisite were observed; saved GET evidence contains an empty
  account list only. Live write recording was blocked by disabled browser use.
  Our backend implementation is tested independently of this evidence gap.
- [ ] **VERIFY-05 — Roles, plans and platforms.** Verify allowed/denied paths
  across relevant staff roles and plans, Android, web and Windows. One admin-like
  premium session and build success do not establish role or device parity.
- [ ] **VERIFY-06 — Real output.** Test actual PDF/thermal/barcode output and
  payment-app QR scanning when those adapters are available. Local QR decoder
  tests already pass; generation/scanning must never be treated as payment confirmation.

## Client integration and rollout

- [ ] **CLIENT-01 — Business/Invoice Settings UI integration.** Other team members
  own Business Settings UI and integration. Verify their work against real APIs,
  token selection, null/default handling, catalogs, 409 reconciliation and safe
  retry behavior. Do not assume this is unfinished UI solely because this chat
  has not verified it; coordinate before changing their screens.
- [ ] **CLIENT-02 — Offline settings consumption.** Implement tenant-isolated
  local profile/settings/bank storage, bootstrap and sync-event materialization,
  mobile outbox/push behavior where needed, and device snapshot strategy. Billing
  must read local state rather than wait on HTTP. The backend sync log already
  emits these entities; client consumption and the full sync loop remain absent.
- [ ] **ROLLOUT-01 — Intended environment migrations.** Confirm migrations through
  0007 and all manual migrations are applied to each target database; run the existing explicit-tenant
  legacy profile publication script where needed. The requested shared Neon
  production branch has all eight generated migrations through 0007 and three
  manual security migrations applied as of 2026-11-03. Other targets and legacy
  profile publication still need their own checks.
- [x] **ROLLOUT-02 — Fresh API/web Docker image build.** Verified on 2026-11-03:
  clean API/migration/web image builds succeeded, migration job exited successfully,
  API and web became healthy, and web → API → Neon returned 200. Container-side
  checks verified TLS, restricted role and all fourteen FORCE-RLS tables. The
  earlier registry metadata stall is resolved. Rebuild/release clients when they
  adopt shared changes; native mobile execution remains NEON-04/CLIENT-02 work.

## Shared Neon database

Implemented on 2026-11-03: existing POS project linked to the requested production
branch; Postgres services deployed; restricted SQL role configured; pooled API
and direct migration URLs stored only in the API env; default Compose no longer
starts a database. The initial setup passed 68 integration tests; the Manage Users
upgrade now passes all87 with zero skips on disposable local PostgreSQL and a
temporary Neon clone, which was deleted afterwards. Shared-branch checks verify
TLS, restricted role, sixteen FORCE-RLS tables and rolled-back read/write. Initial
API/web proxy readiness was checked separately. Full build and all eighteen typecheck/test tasks passed. See
[setup and exact verification output](neon-development.md).

| Open | ID | Remaining work | Completion evidence / boundary |
| --- | --- | --- | --- |
| [ ] | NEON-01 | **Historical local data.** Decide whether any old local records need copying to shared Neon. | No records were transferred in setup. Preserve existing volumes; use an explicit reviewed data migration if needed. Do not reset shared data or run test fixtures against production. |
| [ ] | NEON-02 | **Individual team access.** A maintainer must invite the actual teammate identities to the Neon project and securely supply restricted runtime URLs. | Each teammate can inspect the intended project with their own login and run the backend. No invitations were sent by this task; never share owner login/credentials with clients. |
| [ ] | NEON-03 | **Environment lifecycle.** Establish separate long-lived development/test/production branches and release/backup policies before real customer use. | The user explicitly selected the branch named production for current testing; its name does not make development authentication production-ready. Temporary verification used an isolated branch. |
| [ ] | NEON-04 | **Native and client integration.** Verify React Native on an actual device/emulator and complete existing web/desktop API adapters under their owners. | All-platform export and API/web proxy checks passed; native runtime, hosted SQLite/COOP/COEP and screen-level API adoption were not verified. Keep mobile offline SQLite and CLIENT-02 sync work. |

Bank transfers, statements, payment execution/provider confirmation, opening
correction/reversal and a complete bank ledger remain separate banking-module
work. They are not missing bank/QR selection endpoints. Do not mark them complete
because metadata, an immutable opening fact and a scannable QR exist.

## Suggested implementation order

Current user choice overrides the earlier ordering below: build Manage
Users APIs now, defer detailed permissions and leave PRINT-01/02 for later.

1. Resolve the reference evidence needed for the next selected item; record its
   field/control contract and acceptance criteria first.
2. Build document creation/snapshots and rendering (DOC-01/DOC-02) so existing
   preferences have visible effects. Integrate clients alongside the relevant owner.
3. Implement thermal/barcode settings and their platform adapters as separate modules.
4. Add custom themes/overlays, then AI styling once rendering and revision semantics exist.
5. Implement the fiscal, financial-year, export, staff and lifecycle modules under
   their own agreed specifications. Schedule MEDIA-01 when the user resumes S3.

This ordering is a proposal, not authorization to start every item. The user can
choose a different next module.

## Rules for future implementation

For each item, keep its ID and update this document when implemented or verified.
Record changed endpoints/contracts, evidence, tests and residual gaps. Search
packages first: contracts/validators/catalogs in @pos/contracts, calculations in
@pos/domain, transport in @pos/api-client and portable QR presentation in
@pos/payments. Keep secrets and persistence in the API. Preserve tenant isolation,
owner/role checks, versions, actor-bound replay and same-transaction sync. Add
explicit migrations and consumer compatibility checks; retain append-only records.

Close a backend item only after shared schemas/client/OpenAPI, persistence,
permissions, sync and meaningful tests are complete. Close a dependent behavior
only after output/adapters are verified. Close a reference-verification item only
with evidence for the tested role/platform; never infer full parity from a test count.

## Current guides

- [Business Profile and retained reference boundaries](business-profile.md)
- [Invoice Settings and retained field mappings](invoice-settings.md)
- [Bank metadata and payment QR](bank-accounts.md)
- [Manage Users API and existing-UI integration](manage-users.md)
- [Authentication](auth-development.md)
- [Run selected apps with Docker](docker-development.md)
- [Shared Neon setup](neon-development.md)
- [Shared-code responsibilities](shared-code.md)

## Shared root environment

Implemented by user request: one root .env and .env.example, common tooling
loader/projections, Docker and host commands, migration/provisioning scripts and
client builds. Legacy files are migrated and removed. Existing credentials/JWT
are preserved; API and admin credentials never reach client processes/bundles.
Rebuild/restart after root config changes. See Docker/Neon guides for usage.
Native Android/iOS and packaged Windows execution remain NEON-04/USERS-13 work.

## Documentation cleanup —2026-11-03

Superseded business/invoice/bank investigation proposals, duplicate coverage
reports, generated HAR derivatives, manifests, REA exports, screenshots, scratch
scripts and old check logs were removed. Useful field/endpoint findings and their
verification limits now live in the module guides above; print findings and
remaining work are here. Deleted captures are no longer retained evidence.
The user's original Manage Users HAR remains private/ignored. Application code,
tests, database migrations, teammate docs and the useful example response remain.
