# Project module backlog — remaining work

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

| Status | ID | Work and acceptance boundary |
| --- | --- | --- |
| [ ] | ONORD-02 | Merchant view: store URL copy/View in new tab, settings and sharing entry points; search, date range, date sort; Date, Quotation Number, Party Name, Amount, Status, Mode of Payment columns. Screenshot shows Open/COD. Order detail actions, other statuses and conversion remain unverified. Preserve both requested reference route and existing navigation through an explicit route mapping. |
| [ ] | ONORD-03 | Store configuration: enabled state, editable unique slug, company phone/hide-phone, tagline, ordering policy, COD/UPI preferences, branding; MRP/wholesale display, minimum order, delivery charge/free-delivery threshold; stock-only ordering and hide-out-of-stock. Screenshot toggles do not prove save/reload rules, wholesale tiers or UPI collection. Define validation, owner writes, version/replay/sync and enforce applicable preferences at checkout. S3/media remains deferred. |
| [ ] | ONORD-04 | Public storefront: business identity, search/categories/counts, item image fallback/name/unit/price, Add and quantity stepper, cart distinct-line count, added-item popover, company details/contact/policy footer. Show only published tenant items and public data. Handle disabled/missing stores, empty/search-no-result, archived items, loading/errors, narrow screens, slug changes and per-store cart isolation. |
| [ ] | ONORD-05 | Cart/quote: remove/update quantity, Back to shopping, Cart → Delivery Address → Payment steps. Example shows two distinct lines, quantities 2 and 1, total 401500 paise, taxable subtotal 395589 and GST 5911; GST is already included in this displayed total. Use shared integer calculations and authoritative server repricing. Test changed prices/settings, withdrawn items, exact money/quantity bounds, minimum order and delivery threshold boundaries. Tax breakdown by item/rate is unverified. |
| [ ] | ONORD-06 | Customer authentication/profile: phone modal, six OTP digits, Edit phone, resend countdown, Verify and continue, saved delivery address selection/edit, profile name/address update with read-only phone, logout. Isolate shopper identity/session from merchant auth and tenant membership. Production SMS/provider decision remains open; a development mock must be labelled and rejected in production. Test wrong/expired/reused OTP, resend/attempt limits, session expiry, cart retention, and customer/store isolation. Do not send reference OTP/SMS without recipient authorization. |
| [ ] | ONORD-07 | Order submission/history: select COD before Confirm Order; immutable order number, recipient/address/payment/line/price/tax snapshots; success with View Order/Back to shopping; own past orders and details. Screenshot success #6 is 401500 paise; screenshot merchant row #5 is 1500 paise, so these are different orders and do not establish a matching write. Require durable idempotent retry, duplicate-click protection, concurrent stock/setting checks, protected own-order reads and atomic merchant visibility. COD is unpaid; do not post invoice/ledger/stock or infer reservation semantics from these screenshots. Determine accounting/conversion/reservation rules separately. UPI verification, cancellation/refund/fulfilment actions, address-form fields and order-detail screens remain unverified. |

| Status | ID | Work and evidence boundary |
| --- | --- | --- |
| [ ] | ONORD-01 | Investigate reference `/app/home/vouchers/online_orders` and agree the backend/common contract before implementation. User supplied YouTube video `biCk01DC868` on 2026-11-26. Its Hindi auto-generated transcript describes generating/copying an online-store link and promoting it through WhatsApp Business profile website, Status, Quick Replies and Away Messages. This is tutorial evidence, not a verified current order API or order lifecycle. Inspect storefront checkout, order details/status actions and invoice/stock/payment effects separately. Existing item `showInOnlineStore` is a visibility preference, not store publishing. Local navigation currently points to `/app/online-orders`. No implementation or external messaging was performed in this review. |

Updated: **2026-11-10, Asia/Kolkata**.

## Development password signup

| Open | ID             | Remaining work / acceptance boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [ ]  | AUTH-SIGNUP-01 | **Mock signup and first business implemented.** Password signup requests a five-minute mock challenge, then submits the code, an 8–128 character password and the existing business-create fields. Account, owner membership, first business, default selection and session commit together. Shared clients, web/mobile signup and OpenAPI use the new contract. The generated contract, production mock guard, shared checks and all 22 Turbo tasks passed. Disposable PostgreSQL and browser acceptance are pending because Docker was unavailable. Apply migration `0010_registration_default_business` to the intended database before serving the new API. See [development auth](auth-development.md). |
| [ ]  | AUTH-SIGNUP-02 | **Production enrollment remains open.** Signup challenge uses static code `123456` in development/test and has no SMS delivery or verified phone ownership. Select and implement a production enrollment, recovery and delivery policy before enabling signup in production.                                                                                                                                                                                                                                                                                                                                                                                                                                 |

## Desktop authentication integration

| Open | ID       | Remaining work / acceptance boundary                                                                                                                                                                                                                                                                                                                                                                                   |
| ---- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ ]  | DAUTH-01 | **Desktop auth is wired to the backend.** Web and desktop use the shared login, signup, session gate and auth lifecycle. Electron keeps tokens and rotation state in OS-encrypted main-process storage. Desktop and web builds, shared typechecks and shared boundaries passed. Manual desktop acceptance is pending for mock signup, password login, session restore and logout against an API with migration `0010`. |
| [ ]  | DAUTH-02 | **Offline workspace unlock remains open.** Desktop's online profile and account-only business creation integration is tracked under DBIZ-01 and DBIZ-02.                                                                                                                                                                                                                                                               |
| [ ]  | DAUTH-03 | **Desktop business switching wired.** The shared sidebar selector requests the switch through Electron's main process. Desktop reloads the account context after switching and opens the dashboard on success. Manual acceptance is pending at the user's request.                                                                                                                                                     |

## Web authentication integration

| Open | ID          | Remaining work / acceptance boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [ ]  | WUI-AUTH-01 | **Web auth redesign ready for visual review.** Centered login dialog, updated registration layout, fixed field labels and right-aligned submit actions reuse the existing shared auth flow. Web typecheck, test, build and shared boundaries passed. Chrome smoke checks with stubbed auth configuration passed at 1280×800 and 360×520. The database-backed browser suite is pending because the Docker engine was unavailable. Manage Business and sidebar follow the Auth review. |

Client validation (2026-11-10): shared login validation rejects mixed-character
input and accepts plain ten-digit Indian numbers or international numbers with
a country code. Business and party forms reuse shared contact and PAN rules.
Editable phone fields reject typed or pasted letters and allow a leading plus
where a country code can be entered. PAN errors identify the field. Form errors appear after a submit attempt and
update as users edit. Manual browser and native UI acceptance for
these changes remains open.

Merge resolution (2026-11-06): retained deployed `0008_parties` unchanged and
sequenced optional business state as `0009_optional_business_state`, with a combined
snapshot. The SQL only drops NOT NULL and can safely run after the earlier local
optional-state migration. Drizzle orders migrations by journal timestamp; the new
entry follows Parties, so databases with either branch history receive the missing
changes. No shared/development database was changed as part of this merge resolution.
Verification: journal/snapshot chain and shared-boundary checks passed; all 96
API integration tests passed with zero skips on disposable PostgreSQL, and the
container was removed. Full workspace typecheck/test was blocked by pnpm registry
fetch failures; it is not verified by this pass.

Resolved 2026-11-05: local root `WEB_API_URL` had been set to the absolute API
origin, bypassing Vite's working proxy and producing browser CORS failures. Restored
`WEB_API_URL=/api` and recreated only web; API code/service left unchanged. Keep
this public URL distinction in auth-development.md when configuring new machines.

User approved auth-first implementation after planning. Password login is the
current mode; preserve future OTP support. Login must survive browser restart.

| Open | ID       | Remaining work / acceptance boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [x]  | WAUTH-01 | **Password web flow implemented/Chromium verified.** Shared schemas/client/UI; no account-existence lookup. Shared password/confirmation validation; OTP UI is server-mode driven without demo fallback. OTP UI transport is stubbed in the browser test, not proof of SMS delivery. Recovery/QR and production enrollment remain backend dependencies; desktop mock auth is preserved.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [x]  | WAUTH-02 | **Persistent session implemented/Chromium verified.** One localStorage envelope, same-origin Web Locks and durable rotation journal. Browser relaunch, two-tab refresh/logout and page termination after committed rotation tested. Ambiguous rotation requires fresh login instead of old-token replay. Browser-readable storage remains distinct from HttpOnly cookies.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| [x]  | WAUTH-03 | **Web business profile and creation integrated.** Original Manage Business screen/modal use shared schemas/client and existing APIs. Creation omits State, persists classification through profile PATCH, retains the current business or selects the first, and recovers partial writes with an account-bound checkpoint. GST choice is explicit before profile save. See WBIZ-01..03 and business-profile.md. Backend source/wire contracts unchanged in this frontend delivery.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| [ ]  | WAUTH-04 | **Chromium acceptance complete; broader coverage open.** All 21 current Chromium scenarios pass against production frontend assets and an unmodified API/disposable PostgreSQL. Covers signup/login, integrated first/additional business creation, real profile saves, GST choice, mutation replay, partial-creation recovery, non-owner reads, dirty switching/discard, switch failure/retry, rapid selection, narrow-screen keyboard selection, pending SPA Back, multi-tab rotation/logout, browser relaunch, interrupted response, denied storage, offline retry, OTP UI focus/countdown and 360x520 layout. Narrow login error screenshot inspected; artifacts/profiles removed after recording findings. Firefox/Safari, assistive-technology/manual accessibility and production enrollment/provider behavior remain unverified. Current authorized optional-state correction passes 88 disposable-database integration tests with zero skips, 35 contract tests and 15 client tests. The original optional-state migration 0008 was applied to the configured development DB before the merge; it is now sequenced as 0009 after Parties. Target databases still need the merged migration runner applied; live OpenAPI requires only id/name. Full Turbo rerun is blocked by pnpm registry fetch failure. |
| [ ]  | WAUTH-05 | **Backend-owner dependency; frontend task edit reverted.** On 2026-11-04 an unhandled Connection terminated unexpectedly pool event crashed Node while its container stayed up/unhealthy. The user required all API-side task changes reverted on 2026-11-05, including the pool listener, extra auth integration test and API test-runner refactor. `apps/api` is read-only for this web task. Backend owner handles connection resilience; web exposes retry/reauthentication without changing backend semantics.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| [x]  | WAUTH-06 | **Review fixes verified.** Portable client retains created-membership persistence and explicit reload; shared tests cover lost responses/storage failures. Earlier standalone-onboarding UI was removed after the user rejected that design. Current browser coverage verifies sidebar switching/discard, session persistence and retry; product creation is deferred under WAUTH-03. API-side test edits were reverted at the user's request.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| [x]  | WAUTH-07 | **Web auth refinement implemented; creation remains WAUTH-03.** Separate business/role from missing account profile and legacy roles; disable unconnected writes/exports; explicit coalesced auth lifecycle; shared form validation; user-approved auth-only Stay/Discard; injected platform/UI throttle; verified domestic state catalog preserving wire contracts; lazy routes and web browser tests. Mobile/desktop source has no diff; API changes are limited to the user-authorized optional-state correction. Test infrastructure launches the unmodified API and injects network faults in a frontend-only proxy. Largest shared UI chunk remains about 443 KB uncompressed; route splitting alone does not establish an end-user latency improvement.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

Live planning checks also verified unauthenticated account/me returns 401 and
empty login/register bodies return validation_failed 400. No account/business
records were changed on shared Neon. Local API/web images were rebuilt and both
services became healthy; web auth proxy and transformed session module returned 200. Browser screenshots, generated profiles and failure contexts from the web
verification were temporary; findings are retained above and raw artifacts are
removed. No original user-supplied evidence was deleted.

Current focus: **Parties backend implemented; client adapters and remaining parity work open**.
Shared contracts/client, APIs and migration 0008 are implemented; see [the Parties guide](parties.md).
Reference coverage and unresolved branches remain in the Parties section below.
Manage Users has fourteen implemented operations; detailed permissions remain
deferred. Web authentication integration status is retained above. Print Settings
remains deferred.

This is the **single backlog for all current and future modules**. Its initial
inventory covers Business Settings and Invoice Settings. Add new module sections
here as work expands; do not create another unfinished-work document per module.
It reflects the current repository, including implemented Invoice Settings and
bank-account APIs and their remaining dependent workflows. Source implementation is not proof of
deployment, client integration or complete myBillBook parity. Use the current module contracts linked below; superseded investigation proposals
and generated evidence were removed after useful findings were consolidated.

Unchecked items remain open. **Missing** means no complete backend feature exists;
**dependent** means preferences exist but the consuming workflow is unfinished;
**unverified** means reference behavior still needs evidence. An observed field
name alone is not a specification for financial behavior.

## Web Manage Business integration

The shared sidebar uses a scrollable business switcher with the current selection
marked and a footer action that opens the existing Create Business dialog.
The dashboard header links to Manage Business. Settings pages use a light
business header without the gear. Full database-backed browser verification of
the new switcher remains pending.

User approved implementation on 2026-11-06. Existing business remains selected
after another is created; the first business is selected when none is selected.
Explicit GST Yes/No is required before profile Save. Existing design is retained.

| Status | ID         | Integration and remaining boundary                                                                                                                                                                                                                                                                                                                                                                           |
| ------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [x]    | WBIZ-01    | Profile/catalog reads, owner-only versioned save, shared validation/diffing, optional clearing, UUID details, current-business scoping and server-baseline updates implemented. Unknown GST is not fabricated. A 409 retains the draft until explicit discard/reload.                                                                                                                                        |
| [x]    | WBIZ-02    | Original create modal uses existing create/switch/profile APIs. Temporary tenant tokens never enter the UI. Existing selection is restored; first creation selects the new business. Checkpoints retain account, IDs, exact metadata request and phase, preventing duplicate creation on metadata retry. Ambiguous rotation requires reauthentication.                                                       |
| [ ]    | WUI-BIZ-01 | **Manage Business redesign ready for visual review.** Web uses responsive cards, visible field captions and a persistent Cancel / Save Changes footer. Chrome checks at 1440×900 and 360×520 verified the layout and a single versioned PATCH through the footer with a stubbed API. Real API browser acceptance is pending because the Docker engine was unavailable. Sidebar redesign follows this review. |
| [ ]    | WBIZ-03    | Deferred backend/product capabilities remain: known-State clearing, media upload/rendering, TDS/TCS, e-invoicing, financial-year close, Tally, deletion and support delivery. Local logo/signature previews are labelled and excluded from API saves. No new backend endpoints or fabricated success. Broader browsers/assistive-technology remain unverified.                                               |
| [ ]    | DBIZ-01    | Desktop uses the shared Manage Business screen for catalogs, selected profile reads and owner-only versioned saves through Electron. Manual acceptance is pending.                                                                                                                                                                                                                                           |
| [ ]    | DBIZ-02    | The existing desktop Create Business modal uses the shared create/select/profile flow with encrypted, account-bound recovery storage. First-business selection, retention of the current business after additional creation, and retry after partial failure await manual acceptance.                                                                                                                        |

Verification (2026-11-06): 21/21 browser scenarios pass on production web assets
against the unchanged API and disposable PostgreSQL. Subsequent creation refinements
passed targeted first/additional/recovery tests. Shared contracts: 38 tests; shared
client: 22; shared UI: 6. Web/shared and affected desktop/mobile consumer typechecks,
web production build and shared-boundary checks pass. Full Turbo remains blocked
by pnpm registry fetch failure. The 360x520 create modal was visually inspected;
footer actions/fields were reachable. Temporary screenshots/profiles/contexts and
fixture containers were removed after recording findings. Backend/mobile/desktop
source is unchanged. No fixture data was written to shared Neon.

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

| Open | ID     | Work remaining                                                                                                                                                                                                                                                                                                                                                                                                         | Completion evidence / dependency                                                                                                                                                                                   |
| ---- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [ ]  | BIZ-01 | **Registration/address rules: partly implemented, reference validation unverified.** Existing GSTIN/PAN checks validate format and registration-state consistency. Decide whether stricter GSTIN checksum, state/PAN agreement or provider verification is required; inspect the GST-registered UI branch. Establish canonical state/territory mapping before expanding beyond the current numeric stateCode contract. | Recorded conditional fields/errors and agreed shared validation rules. External lookup/ownership verification is a requirement decision, not a confirmed reference feature. Preserve compatible existing profiles. |
| [ ]  | BIZ-02 | **e-Invoicing configuration and integration: missing.** Investigate enablement, registration/eligibility, provider setup, credentials and returned status. Implement the owning fiscal module before exposing a working enable switch.                                                                                                                                                                                 | See FISCAL-01 below; disabled reference controls do not establish the reason or required plan.                                                                                                                     |
| [ ]  | BIZ-03 | **TDS/TCS settings and actual behavior: missing.** Establish supported cases, effective rules, configuration, invoice/payment effects and reporting.                                                                                                                                                                                                                                                                   | See FISCAL-02. Storing booleans alone is insufficient.                                                                                                                                                             |
| [ ]  | BIZ-04 | **Close Financial Year: missing.** Investigate the workflow, date boundaries, locks, carry-forward behavior, access and retry/recovery rules.                                                                                                                                                                                                                                                                          | An agreed specification and tests proving historical transactions/numbering are preserved. This is an adjacent financial workflow, not another profile PATCH field.                                                |
| [ ]  | BIZ-05 | **Data Export to Tally: missing.** Establish supported data, date ranges, mappings, file format, permissions and export lifecycle.                                                                                                                                                                                                                                                                                     | Representative files verified against the target import workflow; depends on completed transaction/accounting modules.                                                                                             |
| [ ]  | BIZ-06 | **Business deletion/lifecycle controls: missing.** Investigate what the reference removes and what retention/recovery the POS product requires. Specify owner access, active-device behavior and cancellation/recovery.                                                                                                                                                                                                | Approved lifecycle/retention contract. Preserve append-only financial records; do not copy a permanent-delete button into unrestricted destructive SQL. Business creation/switching already exist.                 |
| [ ]  | BIZ-07 | **Staff workflows implemented; detailed permissions deferred.** Invite/accept/update/revoke/re-add, immutable management audit and next-request online revocation are built. See USERS-01..13 for granular permissions, clients and reference gaps.                                                                                                                                                                    | Management owner guards and session lifecycle tested. Complete cross-module permission enforcement and client adoption separately; teammate mock UI is not integration proof.                                      |
| [ ]  | BIZ-08 | **Plan/entitlement enforcement: missing; adjacent dependency.** Determine which settings, business counts and staff limits are part of our product plans. Keep entitlement checks distinct from permissions.                                                                                                                                                                                                           | Product decision plus verified allow/deny behavior. Premium access in one reference test account is not a plan matrix. Subscription purchase/payment processing is a separate module.                              |
| [ ]  | BIZ-09 | **Settings change-history API: requirement decision.** Current updatedAt/updatedBy, replay records and append-only sync events are present, but there is no complete user-facing immutable audit-history API.                                                                                                                                                                                                          | Inspect the reference audit/history requirement, then define retention, access and query semantics if required. Do not label current attribution as complete audit history.                                        |

## Invoice Settings backend

| Open | ID     | Work remaining                                                                                                                                                                                                                                                       | Completion evidence / dependency                                                                                                                                                                                                                                                  |
| ---- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ ]  | INV-01 | **Custom theme creation/editing: missing.** Inspect the Create Custom Theme entry and any external-editor protocol. Define theme documents, ownership, revisions, save/select/reset operations, defaults and sync.                                                   | A captured edit/save/reload flow and a working renderer. Nine stored built-in theme IDs do not implement a custom editor or those theme layouts.                                                                                                                                  |
| [ ]  | INV-02 | **Overlays and theme store: missing.** Investigate festival/brand/logo selections, asset/catalog source, expiry behavior, selection persistence and auto-application during sharing.                                                                                 | Resolve overlay_prefs.auto_apply_deselected, expiry_overlay_selected and non_expiry_overlay_selected from actual behavior. Ordinary saves invoked CSS/overlay endpoints, but their full contract is unknown. Reuse MEDIA-01 where assets are involved.                            |
| [ ]  | INV-03 | **AI invoice styling: missing.** Investigate prompt, image attachment, selector, suggested edits, generation result, undo/revert, limits/credits, errors and saved output.                                                                                           | A defined provider/service contract, authorization and usage controls, bounded safe styling representation and preview/save/reload tests. Do not execute arbitrary generated HTML/CSS or claim that saving preferences implements AI.                                             |
| [ ]  | INV-04 | **Advanced/layout/serialization controls: unverified and not represented as complete features.** Establish is_advanced_invoice and serialisation_description behavior before adding their contracts. Investigate whether custom and built-in columns can interleave. | Evidence for the control, data type, allowed values and output effects. Current built-in and custom column arrays preserve their own order, with no combined interleaving.                                                                                                        |
| [ ]  | INV-05 | **Reference custom-field distinctions: unverified.** Determine how invoice, party and business additional settings differ, including visibility/default values, limits, rename/delete and ordering.                                                                  | Recorded nonempty field CRUD and reloads. Current invoice/party fields and profile custom fields already work under POS policy; business_additional_settings is not proven equivalent to our profile.customFields. Extend existing shared models only where evidence requires it. |
| [ ]  | INV-06 | **Price-history retrieval and application: dependent.** The enablePriceHistory preference is stored; no history query or price-selection workflow exists.                                                                                                            | Define party/item/document scoping, permissions, ordering and how choosing a historical price affects a new invoice. Do not equate Price History with show_purchase_price without evidence.                                                                                       |
| [ ]  | INV-07 | **Signature/logo rendering: dependent.** Consume existing signature modes, receiver field and future media references in document output.                                                                                                                            | MEDIA-01 plus DOC-01. The signature display settings themselves are implemented.                                                                                                                                                                                                  |
| [ ]  | INV-08 | **Sharing behavior: dependent.** Implement actual theme/image sharing and overlay application. Existing sharingTheme, autoApplyLuxuryForSharing and shareAsImage are only stored preferences.                                                                        | Verified output and platform sharing/export adapters; DOC-01 and INV-02. Separate provider messaging services from local sharing.                                                                                                                                                 |

## Settings consumers and separate print modules

These tasks are required for visible end-to-end behavior, but they are not all
missing Invoice Settings CRUD endpoints.

Barcode Print is in scope for web. Thermal invoice print settings remain deferred.

| Open | ID       | Work remaining                                                                                                                                                                                                                                          | Completion evidence / dependency                                                                                                                                                                                                                                   |
| ---- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [ ]  | DOC-01   | **Invoice preview, rendering and PDF/export: missing.** Implement the nine built-in layouts and saved colors; apply contact details, custom fields/columns, terms, bank details, QR and signature preferences.                                          | Verified outputs for supported document types, with escaping and pagination. Snapshot seller/payment identity and resolved terms on issued documents so later edits cannot rewrite old invoices. Invoice creation/numbering/accounting remain their own workflows. |
| [ ]  | DOC-02   | **Preference-dependent data/domain support: missing or incomplete.** Supply real party balances, free quantity, alternate-unit conversion, item images, purchase prices and batch/expiry/manufacturing data. Verify timestamp/date/timezone conditions. | Tests of actual invoicing/item/party/stock behavior using @pos/domain where calculations are needed. Stored visibility flags do not create those capabilities.                                                                                                     |
| [ ]  | PRINT-01 | **Thermal print settings APIs and renderer: missing, separate module.** Inspect Compact/Advanced/Simple/Classic themes, 2-inch/3-inch widths, page size, thermal mode, logo/document flags and persistence.                                             | Full named control inventory, captured saves/reloads, shared contracts and real sample output. Thermal hardware selection/printing belongs to platform adapters.                                                                                                   |
| [ ]  | PRINT-02 | **Barcode settings and printing work on web.** A4 and roll layouts, fixed and custom fields, visibility, font size and bold save per business in the current browser. The settings preview and Inventory print queue render the same Code 128 label.    | Database persistence, item MRP, physical alignment, scanner verification and native printing remain open.                                                                                                                                                          |

### Saved print/barcode findings — for PRINT-01/02

Read-only myBillBook UI/network inspection on2026-11-02 established the following;
no print/barcode setting was saved and Don't Save was chosen when leaving.

| Area                 | Retained observation / remaining boundary                                                                                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thermal themes/paper | Compact, Advanced, Simple, Classic;2-inch/3-inch widths. Theme wire codes and exact output unverified.                                                                                                     |
| Thermal payload      | company_settings.print.page_size and thermal_theme were strings; thermal_on a boolean. Full logo/document flag inventory and semantics unverified.                                                         |
| Barcode printer      | A4/Label UI; barcode.printer_type string. No working printer integration established.                                                                                                                      |
| Label layout         | Chrome showed 50 × 25 mm and 38 × 25 mm with two labels per row, and 100 × 50 mm with one label per row. The UI allows up to six text fields. Reference A4 geometry and hardware output remain unverified. |
| Barcode fields       | Business Name, Item Code, Item Name, MRP, Selling Price. Captured barcode_fields array with key/type strings, bold/visible booleans and numeric font_size. Exact codes/ranges unknown.                     |
| Font controls        | Size/bold/visibility visible; one size was22, not a proven default/range. Hardware printing, saved outputs and platform parity untested.                                                                   |

### Other observed settings for future module research

The2026-10-29 broad company PUT also carried the following non-invoice keys.
These are sample shapes only, **not implemented settings, accepted enums or
financial rules**. They are retained here to avoid losing useful leads when the
raw/generated investigations are removed. Re-investigate their UI/write behavior
when selecting that module; do not implement calculations from field names.
Invoice keys are consolidated in the Invoice Settings guide; print/barcode is above.

| Group under company_settings | Observed key:type                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| item                         | mrp_info:boolean, godown_enabled:boolean, wholesale_info:boolean, default_sort_key:string, barcode_generation:boolean, inventory_batching:boolean, party_item_pricing:boolean, show_price_history:boolean, additional_settings:array, discount_on_mrp_info:boolean, notify_days_before_expiry:integer                                                                                                                                                                                                                                                                      |
| party                        | birthday_reminder.enabled:boolean, birthday_reminder.template_id:string, invoice_milestone.enabled:boolean, invoice_milestone.template_id:string, additional_settings:array, prior_service_reminder:boolean, prior_birthday_reminder:boolean, view_counter_party_ledger:boolean, share_ledger_with_counter_party:boolean                                                                                                                                                                                                                                                   |
| loyalty                      | enabled:boolean, burn_rate:integer, earn_rate:integer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| online_store                 | terms:string, tagline:string, enable_mrp:boolean, description:string, is_store_open:boolean, delivery_charge:string, payment_methods.bank_account:string, payment_methods.cash_on_delivery:boolean, catalogue_uri_name:string, show_selling_price:boolean, minimum_order_value:string, hide_low_stock_items:boolean, show_wholesale_price:boolean, show_flobooks_branding:boolean, allow_ordering_on_current_stock:boolean, minimum_order_value_for_free_delivery:string, remove_mobile_number_from_online_store:boolean, enable_free_delivery_over_minimum_amount:boolean |
| reports                      | ca_name:string, ca_email:string, ca_sharables:array, ca_mobile_number:string, ca_share_enabled:boolean, audit_trail_enable:boolean, stock_value_evaluation:string                                                                                                                                                                                                                                                                                                                                                                                                          |
| mbb_pay                      | mbb_pay_enabled:boolean, mbb_open_qr_code:boolean, show_sc_bank_details:boolean                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| serialisation                | enabled:boolean, description:string                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| cpp                          | enable_cpp:boolean, portal_link:string                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| godown_enabled_date          | string (submitted automatically; not a verified user control)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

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

| Open | ID       | Current result and remaining work                                                                                                                                                                                                                          | Completion boundary                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ ]  | USERS-01 | **Partial.** Live list/read baseline captured; POS search, status/role filters, sorting, counts and bounded pagination implemented. Reference large lists/other plans remain unverified.                                                                   | Real plan/platform evidence; frontend integration remains USERS-13.                                                                                                                                                                                                                                                                                                                                                                                        |
| [ ]  | USERS-02 | **Backend implemented.** Seven-day manual invitations, duplicate prevention, expiry/resend rotation/cancellation, phone-account acceptance, safe replay and concurrency.                                                                                   | Automatic SMS/email delivery and successful reference add/accept semantics remain unverified. No recipient messages sent.                                                                                                                                                                                                                                                                                                                                  |
| [ ]  | USERS-03 | **Backend implemented.** Versioned business-local displayName/email/assigned-role PATCH. Global phone/name/credentials unchanged. Owner role never assignable; current owner required.                                                                     | Reference locks name/mobile; local display-name editing is our explicit contract. Verify reference writes and integrate clients.                                                                                                                                                                                                                                                                                                                           |
| [ ]  | USERS-04 | **Backend implemented.** Soft revoke, re-invite/re-add using old membership ID, preserved history/other businesses, owner/self protection.                                                                                                                 | Ownership transfer/recovery deliberately separate; reference delete/re-add semantics unverified.                                                                                                                                                                                                                                                                                                                                                           |
| [ ]  | USERS-05 | **Deferred by user.** Shared fixed role catalog implemented, including two Salesperson variants, Delivery, Stock, Partner and Accountant plus existing owner/manager/staff.                                                                                | Implement shared granular permissions/mappings after this module. No per-user overrides/custom roles. Role labels currently do not restrict items/reports/sync beyond existing coarse guards.                                                                                                                                                                                                                                                              |
| [ ]  | USERS-06 | **Partial.** Accountant/CA role uses the normal invitation API. Summary explicitly reports caReportDelivery=false.                                                                                                                                         | Decide CA entitlement, consent, report scope/schedules and email/WhatsApp providers; no automated reports or separate free-seat assumption.                                                                                                                                                                                                                                                                                                                |
| [ ]  | USERS-07 | **Partial.** Immutable management audit feed/stats with stable actor IDs, snapshots, action/actor/time filters and pagination; atomic producers for this module.                                                                                           | Financial/settings events need their real modules and audit integration. Existing UI transaction-type filters, amount/reference/voucher links, free-text activity search and ascending history sort are unsupported by the current management feed; document/disable these rather than locally filtering only a page. This is not the full reference voucher activity feed. Reference custom ranges/page2 and historical actor behavior remain unverified. |
| [ ]  | USERS-08 | **Deferred by user.** Existing owner-only settings checks preserved; this module's management routes enforce current owner.                                                                                                                                | Add detailed permissions across item writes/reads, sensitive data and sync; complete allow/deny tests before claiming role-based data restriction.                                                                                                                                                                                                                                                                                                         |
| [ ]  | USERS-09 | **Online backend implemented.** Every tenant request resolves active membership/current role/session version. Revoke invalidates business refresh tokens and increments epoch; old sessions stay invalid after re-add.                                     | Client handling of membership_revoked and offline cache/device visibility remain. Offline data and in-flight requests cannot be retroactively erased.                                                                                                                                                                                                                                                                                                      |
| [ ]  | USERS-10 | **Development integration implemented.** Invitee signs in with their own password account, or self-registers in development then accepts; owner cannot claim/reset credentials.                                                                            | Existing production verified enrollment/phone recovery/OTP-provider decision is still required. Invitations do not establish phone ownership or enable production self-registration.                                                                                                                                                                                                                                                                       |
| [ ]  | USERS-11 | **Mutation safety implemented; entitlements open.** Serialized transitions, expected versions, actor/operation/request replay, atomic audit/sync and concurrent duplicate prevention. Summary reports seats.enforced=false/limit=null/source=unconfigured. | Build subscription/seat limits and counting policy, including CA/pending reservations. Do not hard-code the reference account's three-seat entitlement. Delivery/resend abuse controls remain with notification provider integration.                                                                                                                                                                                                                      |
| [x]  | USERS-12 | **Implemented.** Fourteen shared-contract/client/OpenAPI operations, scoped system membership queries, FORCE-RLS invitations/audit and forward migrations0007/manual0003. Signed invitation capability scopes account acceptance.                          | Source and real HTTP/Postgres integration verified; deployment results recorded in canonical guide.                                                                                                                                                                                                                                                                                                                                                        |
| [ ]  | USERS-13 | **Backend tests implemented; clients open.** Shared client exercised against real HTTP; isolation, ownership protection, revocation/re-add, mutation collisions/races, immutable history and rollback tested.                                              | UI→API adapter map and label/ID, pending-state, error/retry and unsupported-control guidance are now in docs/manage-users.md#frontend-integration-with-the-existing-ui. Teammates integrate real auth/client dependencies and web/desktop UI; mobile/offline adoption and actual Android/Windows/role/plan parity still unverified. Preserve their screens.                                                                                                |

Reference write verification still requires permitted seat capacity and a named
disposable identity/exact access change before live myBillBook mutations. Preserve
the original user-supplied HAR ignored/private. No new reference mutations were
performed during this implementation; no temporary research derivatives retained.

## Parties — research before API implementation

The live Parties editor now saves dated opening balances on create and can add
one opening entry to an active existing party before accounting activity.
Existing entries are read-only. Shared client retries retain the original
mutation IDs. Live browser verification remains pending.

The Parties list and detail sidebar now read as-of balances from the per-party
API for the loaded page and refresh them after opening-entry saves. Business-wide
To Collect and To Pay cards still need an aggregate of current party balances.

Party and item form rows share outlined captions and aligned control heights
for text fields, category selectors and radio groups. Visual acceptance of the
alignment on narrow screens remains pending.

### Verified reference scope —2026-11-04

Reference: the user's signed-in Chrome tab at
`https://mybillbook.in/app/home/parties`, in the currently selected test business.
This is web/account-specific evidence, not Android/Windows or other-role parity.
No POS API, database migration or teammate UI was changed during this research.

The user explicitly approved one synthetic party, **REA Parties Test 20261104**,
with no real phone/email and zero opening balance. Create succeeded as Customer;
edit changed it to Supplier, credit period from 7 to 14 days and custom value v1 to
v2. The profile and a fresh GET after reload retained the edits. Billing address,
one default shipping address and synthetic contact name persisted. DOB was null:
the displayed example date in the untouched date control was not a saved default.
Follow-up research added Warehouse B, restored Warehouse A as default, and saved
clearly synthetic bank metadata (blank IFSC/UPI). Two shipping addresses and the
test bank metadata remain; no payment or bank verification was attempted.
The test record remains for cleanup, ID `24bcdbe9-cdd4-46c1-aeb8-77ec39c713b1`.
Do not delete it without the required approval; no existing party was edited,
no balance/payment/invoice was posted and no reminder/greeting was sent.

The user completed the sanitized HAR export. Original user-supplied file is
retained ignored/private with mode 0600 at
`docs/investigations/parties/private/parties.har` (19,219,754 bytes, 156 records,
SHA-256 `25a52faa23729fa1099e2864c428e5dbc4935b5788afc178b09cd3d7a69d420a`).
REA decoded all records and selected 32 records across two evidence sets for
focused inspection. HAR is historical producer evidence, not a live execution
trace; request stacks include an extension wrapper. No cookies/tokens were replayed.
No generated analysis reports or duplicate capture derivatives were retained.
Browser access was restored on2026-11-04. Follow-up UI save/reload checks below
were performed after restoration; their new requests have not been exported or
analysed with REA. The original HAR covers only the earlier pass.

### UI feature inventory and observed behavior

| Area                                   | Observed controls/behavior                                                                                                                                                                                                            | Verification boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List and summary                       | All Parties count; To Collect and To Pay totals/tabs; party name, category, mobile, Customer/Supplier type, signed balance indication; name/balance sort controls.                                                                    | Both balance tabs loaded; customers can appear in To Pay. Party type must not determine the balance direction. Sort controls observed, all orderings/page transitions not exercised.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Search/categories                      | Search by phone or name; category selection with counts; create-category dialog; existing-category action icon. Unmatched name and combined name/category returned an empty state.                                                    | Name and combined filtering verified. Phone search returned three matching parties across Customer/Supplier types. Approved REA Parties Test Category creation, rename to REA Parties Test Category Renamed and assignment to the synthetic party survived reload. Delete/duplicate rules remain unverified. Existing repeated names/phones are not proof that every duplicate create is accepted.                                                                                                                                                                                                                                                        |
| Basic form                             | Customer/Supplier radio; category; required party name; optional mobile, GSTIN, PAN, email; opening amount and independent To Collect/To Pay direction. Save, Save & New, Cancel and discard-unsaved confirmation.                    | Customer create and zero-balance Supplier edit verified. Invalid mobile/GSTIN/PAN/email showed field errors. Save remained enabled on that invalid draft; server rejection was not tested. Save & New and nonzero opening balances untested.                                                                                                                                                                                                                                                                                                                                                                                                              |
| Billing address                        | Street, pincode, state selector and city; note advertising pincode auto-population. GSTIN advertises party-detail auto-population.                                                                                                    | Synthetic street/city persisted. Actual GST/pincode lookups, state mapping and lookup failure states untested; format validation is not provider verification.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Shipping addresses                     | Named address with required shipping name/street, pincode/state/city; Same as Billing Address; add, default radio selection and Manage Shipping Addresses.                                                                            | Empty name/street errors, copy-billing behavior and one persisted default address verified. Copy disabled street/pincode/city inputs. It saved separate address records with is_shipping_same_as_billing=false; persistent linking is not established. A second synthetic shipping address saved, became default and survived reload. Switching back to Warehouse A also persisted after reload. Address edit/remove persistence remains unverified.                                                                                                                                                                                                      |
| Credit                                 | Credit period default 30; Days/Weeks/Months menu; optional credit limit.                                                                                                                                                              | 7 then 14 days and explicit zero limit saved. Saving2 Weeks reloaded as14 Days in both profile and editor; wire conversion remains uncaptured. Months and whether null versus zero means unlimited require verification. No invoice credit blocking tested.                                                                                                                                                                                                                                                                                                                                                                                               |
| Contact                                | Contact person name and DOB picker.                                                                                                                                                                                                   | Synthetic name persisted and untouched DOB remained null. DOB limits/timezone/birthday execution untested.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Party bank                             | Account number and repeat number marked required in that section; IFSC, holder, bank, branch and UPI. Profile has an add-bank entry point.                                                                                            | Synthetic account number/holder/bank/branch saved and reloaded with blank IFSC/UPI. A mismatched repeat number showed an error; Delete Account appears after saving. Nonempty wire shape, IFSC/UPI rules, clearing and ownership/provider verification remain unknown. Do not confuse a party's bank metadata with the response's virtual_account collection-provider object.                                                                                                                                                                                                                                                                             |
| Party custom fields                    | Business-wide definitions in Party Settings; individual party values in Create/Edit; link between the two.                                                                                                                            | Existing definition accepted v1 then v2 and reloaded. Approved synthetic definition REA Test Field saved, and its party value REA retained value survived reload. After definition rename to REA Test Field Renamed, the editor was blank and a fresh profile showed a dash. On2026-11-05, restoring the original definition name and reloading recovered REA retained value without saving a replacement party value. This demonstrates name-sensitive lookup/display in this tested flow; exact storage semantics remain uncaptured. Remove/limits/default behavior remains unverified. These are separate from Invoice Settings' party display fields. |
| Party Settings                         | Smart Greetings: invoice milestones 10/25/50/100 and birthday WhatsApp template previews; enabled toggles; Custom Fields tab.                                                                                                         | Selected business had both disabled. No settings were saved and no greetings enabled. Complete template catalog and delivery semantics unknown.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Profile                                | General, credit, business/address, bank, contact and custom-field groups; Manage Shipping Addresses opens Edit Party.                                                                                                                 | Customer and Supplier profiles inspected. Header create action switched from Sales Invoice to Purchase Invoice after type edit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Transactions                           | Paginated date/type/number/amount/status table; date and amount sort controls; document navigation; create-document dropdown.                                                                                                         | Existing sales/purchase rows and empty test-party state observed. Creation/payment/cancellation belongs to owning transaction modules and was not submitted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Transaction filters                    | Sales, Purchase, Payment In, Payment Out, Quotation, Delivery Challan, Proforma Invoice, Sales Return, Purchase Return, Credit Note, Debit Note, All Transactions. Status: All/Paid/Unpaid/Overdue/Cancelled.                         | Choices inventoried; All and fiscal-year reads captured. Each non-All type/status request and row inclusion rule remains unverified.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Dates                                  | Today, Yesterday, This Week, Last Week, Last 7 days, This Month, Previous Month, Last 30 Days, This Quarter, Previous Quarter, Current/Previous Fiscal Year, Last 365 Days, Custom Date Range.                                        | Current fiscal year produced Apr 1–Mar 31. Custom-range validation, inclusive boundaries and timezone behavior unverified.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Ledger/statement                       | Receivable/payable, overdue, sales and received cards; opening/closing rows; voucher/date/serial/payment mode/credit/debit/running balance/due-date columns. Excel download, Print PDF and SMS/WhatsApp share menu.                   | Nonempty customer and supplier reports inspected. Supplier payable ran negative; no accounting writes. Exports/print/share delivery and TDS/reference variants unverified.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Item Wise Report                       | Item name/code, sales/purchase quantities and amounts, date range, PDF/Excel download menu and Print.                                                                                                                                 | One customer result with sales and zero purchase quantity observed. Output artifacts/returns/unit conversions/large reports unverified.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Report shortcuts                       | Partywise Outstanding, Item Report By Party, Receivable Ageing Report. Outstanding has category, as-of date, All/To Collect/To Pay, Email Excel/Download Excel/Print PDF and a note that GSTIN/address/custom fields appear in Excel. | Outstanding rows, item-report empty state and ageing rows inspected. Ageing shortcut initially landed at Reports dashboard; opening there worked.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Ageing                                 | Party search; Not yet due: By Tomorrow, Upcoming, T. Due; Overdue: 1–15, 16–30, 30+ days, T. Overdue; total amount and total row; Excel/email/PDF.                                                                                    | Existing balances all fell in 30+ days; bucket labels/data keys observed. Other bucket boundaries, allocations/partial payments and exports untested.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Lifecycle/reminders                    | Edit/Delete overflow and keyboard-shortcut help; customer with balance has Send Reminder.                                                                                                                                             | Edit verified on the synthetic party. Delete semantics/recovery/transaction restrictions and reminder scheduling/delivery not tested. No actual send action authorized.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Bulk add                               | Excel-based Bulk Add Parties; Reset, Clear All Parties, Add Parties, How to Use; saved-for-later Pending Actions/Resume.                                                                                                              | Existing sheet retrieval returned 200, but embedded spreadsheet and help content were blank. No reset/clear/upload/import performed. Permissions, validation, duplicates, progress/error/cancel behavior remain unverified.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| SharedLedger and extra response fields | SharedLedger navigation/portal; contacts include linked_status, loyalty, virtual_account, reminders and latest-transaction metadata.                                                                                                  | SharedLedger page loaded a view-only counterparty ledger with date filters, Download Ledger and Convert to Purchase actions. Help advertises shared running balances and real-time updates; live synchronization was not tested. Portal dialog exposes a business-specific URL and Share Link action; no link was shared or conversion submitted. Loyalty/provider/collections behavior remains unknown.                                                                                                                                                                                                                                                  |

### Confirmed reference requests and wire boundaries

These are **myBillBook reference endpoints**, not routes already present in POS.
All listed selected requests returned 200. No DELETE/category/settings/bank save
request was captured; do not invent those methods or paths from UI labels.

| Reference request                           | Retained contract facts                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/web/contacts`                     | List query page/per_page; name and ledger_category_id combination; is_receivable=true/false; sort_order. Checkpoint reads use last_checkpoint with per_page=500. Response total_count/page_no/balance_info/has_contacts/checkpoint/contacts. A checkpoint response is a delta, not a complete list: row count and total_count differed.                                            |
| `GET /api/web/contacts/balances_info`       | to_collect, to_pay, overdue_collect, overdue_pay; both collection and payable summaries were recorded.                                                                                                                                                                                                                                                                             |
| `GET /api/web/contacts/{id}`                | Identity/type, tax/contact, opening/current/closing balance, credit, custom values, selected shipping/billing address, category, reminder/provider and latest-transaction metadata. List/detail shapes differ (e.g. loyalty/is_deleted versus send_reminders/contact_person_dob).                                                                                                  |
| `POST /api/web/contacts`                    | Successful synthetic Customer create. Request name/mobile_number/email/company_contact_type/gst_number/gst_reg_type/pan_number/opening_balance/is_receivable/credit_period/credit_limit/contact_person_name/contact_person_dob/billing_address/shipping_address/is_shipping_same_as_billing/additional_fields/user_id. No category or nonempty bank values in this tested request. |
| `PUT /api/web/contacts/{id}`                | Successful Supplier edit sent the same fields plus id; full form shape rather than proven PATCH semantics. It changed type, credit and custom value. Existing shipping ID survived; billing ID changed even with the same address values. POS must specify its own stable address identity semantics.                                                                              |
| `GET /api/web/contacts/{id}/address`        | address_types[]=shipping, sort_order=asc. Array includes id/customer_name/street_address/city/state/pincode/type/owner/timestamps/deleted_at/is_default. A null deleted_at in one row does not establish a restore workflow.                                                                                                                                                       |
| `GET /api/web/ledger_category`              | category_type=party. Response total_count and ledger_categories with id/ledger_category_name/total_ledgers/ledger_category_type.                                                                                                                                                                                                                                                   |
| `GET /api/web/vouchers`                     | contact_id/start_date/end_date/voucher_type/page/per_page/sort_by/sort_order/include_cancelled=true. Response total_count/page_no/vouchers; amounts/status/remaining amount/due date/payment metadata/edit-cancel flags and document links. Non-All status wire filtering not captured.                                                                                            |
| `GET /api/web/reports/`                     | report_type=party_ledgers with contact/date range; item_report_by_party with/without contact; all_party_balance with end_date; ageing_report. Common data/meta/params envelope; see fields below.                                                                                                                                                                                  |
| `GET /api/web/bulk_upload/status`           | Existing party-upload record, lifecycle timestamps and spreadsheet metadata; no successful import evidence.                                                                                                                                                                                                                                                                        |
| `POST /api/web/bulk_upload/get_sheet`       | upload_type=party,is_new=false,blank_sheet=false,start=0,user_id; returned sheet/upload metadata. This POST occurred on opening the existing bulk workflow; it was not a party import. Treat returned sheet URLs/permission identifiers as private.                                                                                                                                |
| `GET /api/web/templates/reminder_templates` | Selected id[] values returned template id/category/is_active/template/template_name/category_id/image_url/template_type/example for birthday and milestone WhatsApp previews. Only the two selected templates were fetched.                                                                                                                                                        |

Amounts are inconsistent across reference resources: contacts/detail money and
ledger rows use decimal strings; summary/report totals can be JSON numbers.
POS will retain integer paise and scaled quantities through shared domain rules,
not copy float transport/calculations. Tested blank mobile was null, email/GST/PAN
were empty strings, DOB null, zero balances/limit returned "0.0". Omission, null,
empty and zero must receive explicit POS contracts; one successful form does not
establish universal server limits, duplicate rules or clear-field semantics.

Selected-business `GET /api/web/companies` includes company_settings.party:
birthday_reminder and invoice_milestone each have enabled/template_id;
additional_settings has key/value/default/hide_column definitions; flags include
prior_service_reminder, prior_birthday_reminder, view_counter_party_ledger and
share_ledger_with_counter_party. Our selected business has both greetings disabled
and one custom definition. Individual contacts send additional_fields=[{key,value}].
These are distinct from company_settings.invoice.party_additional_settings.
No Party Settings write contract is verified by this capture.

Report fields worth preserving for implementation:

- party_ledgers data includes voucher_type, serial_number, voucher_date, amount,
  running_balance, credit_amount, debit_amount and document references. Meta has
  opening/closing, debit/credit/sales/received/overdue totals and optional TDS/reference
  display flags. Row variants and due-date/payment fields need broader examples.
- item_report_by_party data has item_name, party_name, item_code, sales_quantity,
  purchase_quantity, sales_amount, purchase_amount; meta has total sales/purchase
  and exceeding_threshold. No assumption of one unit or unlimited report size.
- all_party_balance rows include contact/category identity, contact number,
  GSTIN/address/state/pincode and signed closing balance; meta includes to_collect,
  to_pay, custom_fields and exceeding_threshold.
- ageing_report rows include name/id/total_amount, due_tomorrow/due_upcoming/total_due,
  overdue_by_15_days/overdue_by_30_days/overdue_by_30_plus_days/total_overdue.
  Numeric keys and labels alone do not establish bucket cutoffs or rounding rules.

### Latest synthetic category/custom-field checks

The user explicitly approved creating/renaming one test category and one custom
definition, with values assigned only to the synthetic party. Category creation
showed success, rename and assignment survived reload. The custom definition
created successfully and its party value persisted before rename. After renaming
the definition, the refreshed editor and profile displayed no value for the new
name. The old value's storage/rename-back behavior is unknown; do not claim it was
deleted. Existing gh definition/value and greeting toggles were preserved.
These are UI observations; newer save payloads are not in the original HAR.
On2026-11-05, Chrome access was restored. Renaming the definition back to
REA Test Field initially left the open editor blank, but a fresh reload recovered
REA retained value without submitting any replacement party value. Thus the
rename hid the value in this tested flow; it did not delete it. The test definition
is now restored to its original name; the renamed test category remains assigned.
POS design recommendation: stable field IDs independent of display labels, with
explicit migration/rename semantics. Exact reference storage/write payloads still
need capture; do not infer permanent data loss or universal name-key behavior.

### Follow-up checks — 2026-11-05

UI verification added the following, without creating financial transactions or
sending messages:

- Credit period 1 Month saved/reloaded as 30 Days; 2 Weeks previously became
  14 Days. The test party was restored to 14 Days. Longer/calendar-month semantics
  and credit-limit enforcement remain unknown.
- Name sorting toggles ascending/descending. Balance-arrow sorting yielded
  ascending displayed amounts (zeros first) and descending amounts (12000, 9816,
  6525, 5236, 4296, 2500, 1000, 150, 115, 105, zeros). These are displayed absolute
  amounts; do not infer signed financial order. Scrolling loaded all 23 records
  from the initial 15; the URL still showed page=1&per_page=15. Stable tie ordering,
  larger datasets and request pagination remain unverified.
- To Pay returned five parties, including customers and a supplier; To Collect
  returned five customers. Classification and balance direction are independent.
- On the existing unpaid sales invoice, Paid/Cancelled yielded empty results;
  Unpaid/Overdue returned the invoice. UI URL status values are paid, unpaid,
  overdue, cancelled and all; Sales maps to transaction_type=sales_invoice in
  the UI URL. These URL values are not newly verified API query mappings.
- Custom range 1–5 November 2026 applied and persisted between Transactions,
  Ledger and Item Wise Report tabs. No transactions fell inside that range;
  ledger opening/closing still carried 12000 from earlier history, while sales,
  received and overdue period totals were zero. Reversed-date validation and
  individual transaction-type fixtures remain unverified.
- Ledger Download Excel actually produced CSV, with company/party/date metadata,
  opening/closing, debit/credit/balance/due-date/payment-status columns. Print PDF
  produced a one-page Chrome preview with matching balances; no physical print.
  Item report Excel also produced CSV; its PDF was downloaded and visually checked:
  the existing row had quantity 2 PCS, sales 12000, purchases zero and matching
  totals. This verifies these samples only, not large reports/custom fields.

A temporary follow-up HAR was saved and decoded by REA: 41 records, 5824454 bytes,
SHA256 98a536ea5124bb1e7d3f939d753c3bb15f417a1e4d7bdce3f99df1775f36a5a4.
Zero-based records 23/24/26–28/32/33/37–39 establish:

- GET /contacts/{id} has a separate bank_account object, distinct from
  virtual_account: bank_account_id, account_number, ifsc_code, bank_name,
  branch_name, account_holder_name, upi_name, alias_name, bank_account_type,
  created_at and bank_logo_link. Both additional_fields entries remained intact.
- Bank edits trigger PUT /contacts/{id}, then a separate
  PUT /contacts/{id}/update_bank_account. The latter sends bank_account_id,
  account_number, ifsc_code, bank_name, branch_name, account_holder_name, upi_name,
  bank_logo_link and user_id; returns bank metadata plus active=true. Synthetic
  branch update, GET verification, restoration and fresh GET all returned 200.
  Repeat-account confirmation is absent from this request. Separate requests mean
  atomicity cannot be assumed. Initial account creation/clear/delete are unverified.
- GET /contacts/{id}/address?address_types[]=shipping&sort_order=asc returned two
  addresses with stable distinct IDs and is_default=true/false; state could be
  empty string or null. Warehouse A was default. Later default-switch/restore
  succeeded in UI, but occurred after this HAR export and has no saved wire proof.
- GET /pincodes/110001/district_state returned 200 with
  {district: "Central Delhi", pincode: "110001", state: "Delhi"}.
  GET /pincodes/000000/district_state returned 400 with error_code=null,
  error="Pincode is not valid." and errors containing that message. The form
  retained the preceding city/state; address edits were discarded without saving.
  A short three-digit input separately showed local validation. Provider outage,
  GST lookup and save-time invalid-pincode enforcement remain unverified.

The synthetic category was renamed temporarily and restored to
REA Parties Test Category Renamed, with success toasts. Those requests and the
later shipping switch are outside the exported HAR. Custom-field rename capture
was attempted: a later native inspection showed unsaved REA Test Field Captured
text in the first row (previously gh), with REA Test Field still in the second row.
The attempted locator therefore targeted the wrong field; no Save succeeded.
Browser access then became disabled. No settings save succeeded;
last verified persisted definition remains REA Test Field. On resuming, discard
that open editor before further work. The next retry could read Chrome but page
control reported Debugger unattached; native Cancel/Escape had no observed effect,
then native clicking reported noWindowsAvailable. User asked to unlock/foreground
Chrome and cancel the open form; this recovery is pending. Existing gh and greeting toggles were not
changed. Synthetic bank branch and default shipping were restored.

Temporary follow-up HAR, downloaded sample reports and rendered scratch image
were removed after consolidation, following the standing cleanup instruction.
The original user-supplied parties.har is preserved privately; the follow-up digest
above records provenance, not a still-available capture. A synthetic-profile proof
screenshot is retained as the user-facing deliverable.

### Resumed verification and current blockers — 2026-11-05

Chrome control recovered after the user unlocked/foregrounded it and cancelled
Party Settings. Reopening verified original gh and REA Test Field definitions.
Using explicit DOM input IDs fields-0/fields-1 avoided the previous wrong-row
selection. Renaming only fields-1 to REA Test Field Captured saved successfully,
reopening showed the new label, restoration saved successfully and a fresh party
profile showed both original labels and values. Both greeting toggles stayed off.
This closes the interrupted UI save test, not its missing request/response capture.

Additional tested behavior:

- Invalid phone 123/email invalid plus Save retained the edit form and showed
  validation messages. Empty name disabled Save. No server rejection contract is
  established by form blocking. A synthetic 15-character GST value with state 99
  showed no immediate error on blur; it was cleared without saving. Do not infer
  GST validity, lookup success or server acceptance.
- Credit period/limit inputs stripped a negative sign: entering -1 displayed 1.
  Restored 14/0 and discarded the form. This is local input handling, not permission
  for negative financial data or evidence of credit-limit enforcement.
- Renaming the synthetic category to existing hii was rejected with
  “Party Category already exists with the same name”. Cancel/reopen confirmed the
  original synthetic label and hii remained. Case/whitespace handling remains open.
- The import iframe remained blank, but opening its observed Google Sheets URL in
  a separate tab revealed the actual template. It advertises a maximum of 4000
  parties per run and 15 columns: Party Name (mandatory), Mobile Number, GST number,
  Shipping Address/pincode/city/state, Billing Address/pincode/city/state, Party
  Type, Opening balance, Credit Period and Email ID. The visible rows were blank.
  Add Parties on this empty sheet showed uploading/in-progress, then a successful
  job with no party-count increase (23 before deletion). Nonempty imports, row
  rejection/duplicate/partial-commit semantics and reset/clear remain unverified.
- Outstanding Download Excel produced CSV with Name, GST, Address, State, Pincode,
  Mob No., Bal., Party Category, Gh and Rea Test Field headers. Metadata included
  date range and to-pay/to-collect totals. To Pay matched the five negative balances.
  Selecting the empty synthetic category showed “No transactions available to
  generate report” and removed export controls.
- User explicitly approved final deletion of REA Parties Test 20261104 after the
  product warned entries cannot be recovered. Submission showed Party deleted
  successfully; fresh list count became 22, to-collect/to-pay totals unchanged.
  This verifies the zero-balance/no-transactions deletion UI only. No recovery,
  associated-address/bank cascade or transaction-linked deletion rule was proved.
  The synthetic category now has count 0; it and the custom definition remain.

Recording limitation: a fresh DevTools export opened Save but Save stayed disabled.
After cancelling, DevTools showed an empty filtered log; switching control/attachment
had not retained these latest requests. No new HAR was saved. Category/settings/
import/delete wire contracts are still not verified; no successful UI result should
be described as captured API evidence. Temporary downloaded outstanding CSV was
removed after its useful headers/results were consolidated. Original user HAR stays.

The remaining research requires more than this owner web session: another staff
role, Android/Windows access, a valid authorized GST fixture, a test message
recipient and controlled accounting fixtures for opening corrections, returns,
allocation and credit enforcement. User was asked which role/device/recipient
fixtures are available; answer pending. Other unverified owner flows still include
nonempty import/error cases, individual shipping edit/remove, bank clear/delete,
custom-definition/category deletion, default/visibility behavior and report limits.
Do not mark these complete or replace runtime verification with an assumed design.

### Reminder recipient setup — 2026-11-05

The user supplied their own phone number specifically for the reminder test.
Created REA Reminder Test 20261105, id 6450fbef-3ea3-46c8-befd-d216e8ec1389,
as Customer with that number (ending 3998), zero opening balance, no transactions,
no bank/address/tax/email details and no custom-field values. Profile verified the
recipient and zero balance; credit defaults displayed 30 Days and no limit.
No Send Reminder control appeared on this zero-balance customer. No reminder
was sent. Exact eligibility rule is not proved by one missing-control example.
The user approved a synthetic ₹1 opening receivable and one labelled test
reminder. Saving 1 To Collect made Send Reminder available. Ledger showed
receivable/opening/closing/debit 1 and sales/received/overdue 0. The first click
showed no confirmation and the user reported receiving nothing. A direct click
in a fresh Chrome session opened Share on WhatsApp for the approved recipient.
The page displayed a generated draft with the balance, business name and short
ledger URL. Continue to WhatsApp Web opened the same prefilled draft in the
recipient's self chat. A TEST ONLY label was added and Send clicked once.
WhatsApp displayed exactly one outgoing test message with status Read.
This verifies the manual WhatsApp handoff and send. SMS, scheduled reminders,
provider delivery tracking, ledger URL lifecycle and the wire contract remain
unverified. The ₹1 synthetic balance and test party remain. Keep the full
recipient number and short ledger URL out of tracked files.

### Implementation and remaining verification

The Parties master-data API is implemented with shared contracts, a typed
client, Swagger, migration 0008, owner mutations, actor-bound replay and atomic
sync. See [the Parties API guide](parties.md) for the current contract. Existing
web/desktop preview UI remains available for team integration. Reference UI
observations and POS tests have separate scopes.

| Open | ID      | Work remaining                                                                                                                                                                                                | Completion boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [x]  | PART-01 | **Core profile APIs implemented and tested.** Create/read/update/list/archive/restore with customer/supplier classification, contact and tax metadata.                                                        | Shared contracts/client/Swagger, migration 0008, FORCE RLS, owner writes, version/replay and sync verified on disposable PostgreSQL. Names and phones can repeat. Nullable fields clear with null.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| [ ]  | PART-02 | **POS list search, category/type filtering, sorting, pagination and counts implemented.** Balance filtering, sorting and summaries depend on the ledger.                                                      | Phone search, both name/balance sort directions and loading 23 rows are UI-tested; verify larger pagination, stable ties and filter interactions; keep derived summaries separate from editable master data. Define POS cursor/snapshot behavior alongside CLIENT-02. Web/desktop shared adapter now loads categories independently from the list, defers custom-field definitions until create/edit/settings needs them, uses list `totalCount` when unfiltered, uses a separate unfiltered count only with active filters, and applies short React Query stale windows with targeted invalidation. List rendering does not wait for per-party balances; unavailable balance cells remain `—` until those requests resolve. Verify route revisit, focus refresh, slow/failing definition and balance requests, and filtered count semantics in browser acceptance. |
| [ ]  | PART-03 | **POS category create/rename/archive/restore, assignment and counts implemented.** Active names are unique ignoring case. Archive requires clearing active assignments.                                       | Capture the newly tested create/rename/assignment requests; determine case/duplicate rules, removal with assigned parties, concurrency and sync. No destructive changes to existing categories.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| [ ]  | PART-04 | **POS billing and shipping implemented.** Versioned shipping replacement supports edits, removals and one default, preserving supplied IDs.                                                                   | Add-second and default-switch/reload verified in UI; capture their requests and address edit/remove on approved test party; specify stable identity, copy/link behavior, max limits and historical document snapshots.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| [ ]  | PART-05 | **POS immutable opening at creation and credit settings implemented.** Dated balances and sales credit enforcement are implemented.                                                                           | Define append-only opening corrections and settlement against openings. Wire the preview Days/Weeks/Months control to normalized days.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| [ ]  | PART-06 | **POS owner-only bank metadata read/save/clear implemented.** Bank details stay out of the general profile, sync feed and replay response.                                                                    | Reference synthetic save/reload/mismatch UI and separate update_bank_account request verified. Reference initial create and IFSC/UPI/clear behavior remain. distinguish provider virtual accounts and seller bank module. Never imply bank or UPI ownership verification from format validation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| [ ]  | PART-07 | **POS custom definitions and values implemented with stable IDs.** Automated greetings and additional definition policies remain.                                                                             | Capture save/rename wire payloads; investigate why the renamed field is blank while its old-name value previously persisted. Original-name restoration plus fresh reload recovered the previous value; no data loss observed in this test. Use stable custom-field IDs in POS so label changes retain values. Remove/default/visibility rules and full template catalog remain unknown. Explicit consent/provider/scheduler/delivery/opt-out/idempotency needed before real automated WhatsApp. No greeting toggle enabled in this pass.                                                                                                                                                                                                                                                                                                                            |
| [ ]  | PART-08 | **GST/pincode lookup and validation incomplete.**                                                                                                                                                             | Capture valid/invalid/not-found/provider-unavailable paths and shared state mappings (BIZ-01); reference errors do not prove checksum/provider identity. Preserve portable validation in contracts.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| [ ]  | PART-09 | **Party transactions/history missing.**                                                                                                                                                                       | Integrate actual sales/purchase/payment/return/note workflows; verify each type/status/date/sort/page filter and historical party snapshots. No fabricated voucher or amount responses.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [ ]  | PART-10 | **Party ledger and posted-invoice outstanding/ageing implemented.** Item reports and historical backfill remain.                                                                                              | Shared financial rules, opening/reversal/payment allocation/returns/overdue/date boundaries, correct supplier/customer signs, real transaction producers and aggregate tests. Depends on PART-05/09 and accounting modules; retain report threshold behavior explicitly.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| [ ]  | PART-11 | **Sample CSV/PDF output and manual WhatsApp reminder verified; POS output and messaging missing.**                                                                                                            | Ledger CSV/print preview and item CSV/PDF checked; verify other reports, custom fields, large output and physical printing; specify authorized recipients/providers and safe retries. Requires reports/rendering (DOC-01); sending is separately authorized.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| [ ]  | PART-12 | **Bulk template and empty job UI verified; nonempty import/API contract missing.**                                                                                                                            | Template has 15 columns and advertises 4000 rows; empty job succeeds. Verify row validation/duplicates, preview/commit atomicity, jobs/status/errors/retry/cancel/reset and resume; no broad clear/import on existing data.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| [ ]  | PART-13 | **SharedLedger/provider/loyalty adjacent features unverified.**                                                                                                                                               | Inspect portal/sharing/link lifecycle, authorization/consent, loyalty and virtual-account/collections scope before deciding what belongs to Parties versus separate modules. A field/control is not a complete requirement.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| [ ]  | PART-14 | **Role/platform/client integration unverified.**                                                                                                                                                              | Add granular enforcement when USERS-05/08 resumes and preserve owner/tenant guards now. Desktop adapter acceptance is tracked in PART-16. Mobile offline read/write/sync and platform role/plan checks remain open.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| [ ]  | PART-15 | **Synthetic party deleted with explicit approval; category/definition cleanup pending.** Renamed test category (0 parties), original-name test custom definition and the separate ₹1 reminder fixture remain. | Zero-balance party deletion UI verified (23→22 parties); category/definition deletion still needs exact-action approval and verification. Save & New/duplicate failures/lifecycle restrictions and server error contracts still need test coverage.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| [ ]  | PART-16 | **Desktop core Parties adapter wired.** Web and desktop share the live list, details, editor, definition and retry logic. Electron scopes each bridged operation to the current actor and business.           | User manual acceptance is pending for reads, owner writes, profile/bank retries and business isolation. Financial views remain under PART-05/09/10.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

2026-11-27, PART-02 request optimization: source inspection identified default
focus refetch, immediately stale page balances and per-party balance fan-out,
with a coordinated `/account/me` check per query group. Shared Parties queries
now disable focus refetch and use 30-second freshness; mutation invalidations,
stale mount/reconnect reads and scope checks remain. Returning to a tab no longer
discovers external changes automatically; reload for fresh data. Per-party balance
calls remain an existing API limitation; batch/aggregate endpoint decisions are
deferred to backend owners. Added stale-tab-return browser regression coverage.
Its run could not start the disposable PostgreSQL fixture because the local
Docker Linux engine is unavailable; live browser/packaged desktop acceptance
remains pending. No traffic captures or temporary evidence were created.
Shared boundary checks passed. Workspace checks completed 15 tasks before
failing on unrelated existing UI type errors in OnlineOrderQuotation
(`selectedId` optional typing) and SalesInvoices (ES2022 `toSorted`). The browser
runner's Vite production bundle built successfully before fixture startup failed.
The separate web production build (`tsc -b` and Vite) also passed.

Web integration update (2026-11-06, PART-02..07/14): existing Parties views now
have an opt-in web API adapter, owner writes/member reads, server list controls,
direct full-profile reads, categories/custom definitions, stable shipping/custom
IDs, credit settings, bank save/clear recovery and party archive/restore. Desktop
preview behavior and backend source are preserved. No shared Neon fixtures were
used. Exact paise input formatting lives in `@pos/domain`; form mappings and
retry workflows reuse shared contracts/client/UI. Current integration and retry
limitations are in [parties.md](parties.md).

Web verification: full browser regression 28/28, followed by a passing new
list-failure/retry scenario and pagination recheck; 90 Node tests and affected
consumer typechecks passed. Production web build/shared boundaries passed.
Local pnpm launchers failed registry access; equivalent installed tools ran
directly. Narrow 360×520 form actions were browser-tested and visually reviewed.
Temporary browser outputs/screenshots were deleted; original user/reference
captures remain untouched. This does not verify deferred financial behavior.

Remaining web dependencies: PART-05 opening date and Months conversion await the
user's backend clarification. PART-09..13 financial/messaging/import/provider
features stay unavailable, not simulated. Archived category/custom-definition
restore UI is still deferred despite available API endpoints. Full-form editing
can require explicit correction of legacy-invalid contacts; field-by-field legacy
patch UX remains unfinished. Cross-reload recovery of ambiguous party creation is
not implemented; retry state is deliberately memory-only and contains private
bank input. Custom-definition multi-write recovery is not transactional. Existing
reference-app fixtures/cleanup permissions above are unchanged.

Next implementation work is the ledger and document dependency for party balances,
credit enforcement and reports, along with client integration. The remaining
reference checks stay open for controlled fixtures and the appropriate platforms.

### Invoice and payment dependency review — 2026-11-08

Source review covered API routing, shared contracts/client/domain, invoice and
ledger schemas, manual append-only/RLS policies, and mobile SQLite/QuickBill.
Invoice/line/stock/ledger tables, tax calculations, series formatting and local
number allocation exist. There are no production invoice/payment/ledger write
services, invoice/payment routes or party financial report routes in this checkout.
The current ledger is a signed party-entry foundation. Its comment mentioning
double entry does not establish a balanced general ledger with account postings.
Mobile QuickBill calculates totals but does not persist or sync a completed sale.

Live Chrome inspection confirmed party transaction types, an existing paid sales
invoice, a party ledger with opening/closing and payment totals, invoice creation
fields, initial/split payments, and the Payment In allocation form. A Customer
profile had both sales and a purchase and a payable closing balance. Financial
signs must follow transaction direction, independently of profile classification.
Payment In shows a current balance, invoice pending amounts/due dates, per-invoice
allocation and payment discounts. An existing receipt list also showed money
received with zero amount settled. Unallocated receipts need explicit semantics.
Both inspection forms were left without saving, and Chrome returned to Parties.
These UI observations do not verify successful write requests or accounting rules.

REA re-read original HAR records 41/50/51/55/67/89. Retained evidence
`ev_7ec6ff7e168cca7c483dfdd814d7b7cf8591fd143f8689cf81d689b034d652c5`
confirms historical voucher/report reads, with detailed voucher/ledger body views
under `ev_5518d154de1f70b8a118fbeb878ec4ba5ce4ce5697f49557964ecc26acf48bd3`.
The original user-supplied HAR remains private. No fresh network recording was
made in this review. Save/edit/cancel/reversal, allocation, overpayment, discounts,
credit enforcement and ageing boundaries still need controlled write evidence.

PART-05/09/10 depend on transaction creation with server-calculated totals,
immutable document snapshots, due dates, payment records/allocations, explicit
reversals, stock effects, retry handling and atomic sync. Include original party
opening facts exactly once in derived balances. Then implement balance/history,
ledger, outstanding/ageing and item-report queries. Extend contracts, domain and
client in their common packages. Financial workflow tests must cover mixed
sales/purchases, partial/full/advance payments, cancellations, concurrency and
legacy openings. The user authorized Transactions and running balances implementation on 2026-11-08.

### Transactions and running balances implementation — 2026-11-08

Verified with 109 database integration tests, zero skips, using the actual
migration runner twice on disposable PostgreSQL. Shared-boundary checks and all
22 workspace typecheck/test/build tasks passed. Migrations were tested locally.
Temporary task logs were removed after these results were recorded. No new
reference-app write recording was made.

The API contract and integration guide is [Transactions](transactions.md).
This records POS behavior separately from the reference observations above.

| Status | ID | Scope and remaining work |
| --- | --- | --- |
| Implemented and tested | TXN-01 | Sales/purchase posting with shared totals, original snapshots, optional due dates and split initial payments. Registered device series retained. |
| Implemented and tested | TXN-02 | Payment In/Out, advance balances and immutable later allocations. Payment cancellation deactivates its allocations. Payment discounts/write-offs remain unimplemented. |
| Implemented and tested | TXN-03 | Original-linked partial/full sales and purchase returns, original tax proration, quantity caps and stock effects. Standalone credit/debit notes and exchange workflows remain. |
| Implemented and tested | TXN-04 | Append-only cancellation facts and opposite stock/party-ledger effects. Source invoice cancellation requires reversing linked active returns and allocated payments first. No provider transfer/refund execution. |
| Implemented and tested | TXN-05 | Party history, as-of balance and paged statement with running balances. Includes original opening once and legacy ledger entries. Outstanding and ageing cover posted invoices. Item reports remain. |
| Implemented and tested | TXN-06 | One-time opening for existing active parties without accounting history, version/replay and sync. Opening corrections remain separately scoped. |
| Rollout verified | TXN-07 | Shared Neon has migrations 0011–0013 and 21 FORCE-RLS tables. Legacy accounting backfill still requires explicit review. |
| Pending | TXN-08 | Mobile offline save/outbox/snapshot/push, web/desktop API adapters and physical device verification. No platform UI changed in this backend implementation. |
| Pending | TXN-09 | Verify myBillBook successful financial save/cancel/allocation/return wires and limits with controlled fixtures. Current POS rules, original-price returns and invoice series are explicit design decisions. |
| In progress | TXN-10 | Web Sales Invoices sends debounced search, status/overdue, date, sort and page controls to the server and uses full-match summary cards. Sample rows, toggle and sample detail/editor fallbacks are removed; empty results stay empty. Settled includes returns and is labelled accordingly. Mobile adapters, reports, bulk download and quick-settings persistence remain pending. |
| In progress | TXN-11 | Web Create/Duplicate integrates server preview and posting, exact numeric validation, discounts/charges/rounding, split payments, services, godown/batch/serial selection and alternative units. Selected-party navigation remains. Save/Save & New/F7 share a draft guard; confirmed response populates detail. Manual device-series sequence entry, explicit browser registration and durable actor/business-scoped online-attempt recovery preserve numbering and retry identity. Record Payment In and linked partial credit notes are integrated. Live database/fiscal/print verification, advanced actions and the handoff items below remain open. See docs/transactions.md. |
| Pending | TXN-12 | After a successful posted sales invoice update, return to the same invoice detail and show a success toast. The transaction API has no posted invoice update operation. Invoice detail has a loading skeleton. |
| Pending backend contract | TXN-13 | Device/financial-year sequence metadata/recovery read: counter exists but trusted next sequence is absent. Web asks for an unused manual sequence instead of guessing from a page; retain device-assigned numbering across sale/purchase/returns. |
| Pending backend contract | TXN-14 | Returnable-lines and return-preview API: GET transaction has original quantities, not remaining quantities/serials/allocations after earlier returns. Web sends source-linked quantities and backend revalidates; exact refund is confirmed only after save. |
| Pending backend contract | TXN-15 | Per-document terms/display bank/QR/signature and line-text overrides are absent from transaction preview/post payloads. Existing controls explain their limitation; do not silently discard editable content. A reviewed snapshot contract is required if supported. |
| Pending backend contract | TXN-16 | Linked invoice settlement history: initial components and aggregate settlement are available, but complete subsequent payment/allocation/return/cancellation detail is not. Request a bounded source-linked read instead of fetching all party transactions. |
| Pending backend contract | TXN-17 | Actor-bound mutation-result/status lookup would improve ambiguous online-save recovery. Current web stores and explicitly replays the identical request; a later permission failure does not erase an earlier unconfirmed attempt. Storage is browser-local, so clearing browser data loses recovery assistance. |
| Pending frontend / separate scope | TXN-18 | Advance-selection/allocation UI can use the existing allocations API; do not report it as a missing backend API. Quick-settings persistence, full settlement presentation, standalone credit notes, exports/printing/fiscal flows and desktop/mobile adapters remain separate. Backend handoff with current endpoints and reasons is in docs/transactions.md. |

2026-11-28 web integration verification: 36 synthetic browser scenarios passed;
the final locations/availability batching change passed four affected product,
batch, serial and alternate-unit cases with a one-scope-check request budget.
All 18 workspace typecheck/test tasks, web production build and shared boundaries
passed. Browser layouts were inspected at 1280px and 390px. Live financial writes,
database integration, complete screen-reader coverage and physical printing were
not verified. No backend code/migrations, commit or push were made. Temporary
Playwright screenshots and last-run diagnostics were removed after consolidation.

Credit-note UI restoration: removed the separate simplified presentation. The
existing CreateSalesInvoiceView credit-note mode now receives the return controller,
preserving Bill To/Ship To, full columns, invoice link, edit/preview controls and
footer. Notes, quantities, original allocation/serial choices, validation,
idempotent save and recovery remain integrated. Original amounts are labelled;
exact remaining return/refund preview is still TXN-14. Five targeted browser
checks (including partial saves at 1280px/390px), all 18 workspace checks, shared
boundaries and web build passed. Temporary screenshots were inspected and removed.

Invoice layout follow-up: number/date controls now align at the same fixed height,
with the device prefix inside the number field. Footer labels stack above inputs;
discount, rounding, charges and payment rows use responsive grids instead of
stretching/wrapping inline labels. Single payments use Amount received / Payment
method; Payment 1/2 headings appear only for multiple splits. Geometry, labels and
lazy account reads passed three browser checks at 1280px/390px. Screenshots were
visually reviewed and removed. All 18 workspace checks and web build passed.

PART-05/09 now have posting and read APIs for these transaction types. PART-10
has a signed party statement and posted-invoice outstanding and ageing reports.
Broader report requirements and reference verification remain open. Tests and rollout status
must be read alongside the implemented behavior. Backend tests and reference
verification have separate evidence boundaries.

### Outstanding, ageing and credit enforcement

The backend now reports posted invoice outstanding amounts and ageing per party
as of a selected date, with separate unallocated payment totals. Opening-entry
settlement, legacy invoice backfill, item reports and report exports remain open.
Credit checks serialize sales against the current signed balance and allow fully
paid sales. The reference app's exact policies still need verification.

All 113 local database tests, 16 financial HTTP tests on the isolated Neon branch
and 22 workspace tasks passed. The isolated branch was removed. Shared Neon migrations
0011–0013 passed checksum and tenant checks. Authenticated transaction and report
reads returned HTTP 200 against shared Neon.

## Fiscal controls seen in captured settings

These remain outside the implemented profile/presentation PATCH contracts. The
same underlying fiscal feature may appear on both reference settings screens;
implement its shared domain/backend once rather than adding duplicate toggles.

| Open | ID        | Recorded keys / unfinished feature                                                                                                  | Required next step                                                                                                                                                                                  |
| ---- | --------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ ]  | FISCAL-01 | einvoice_settings: einvoice, show_qrn_irn, export_details, reverse_charge, ecommerce_gstin; gsp_register_gstin; eway_gsp_registered | Investigate e-invoice/e-way provider workflows and output. Separate showing an e-way number (already configurable) from government registration/generation and IRN/QR handling.                     |
| [ ]  | FISCAL-02 | source_tax.tcs_enable, source_tax.tds_enable, tcs_applicable_at                                                                     | Establish TDS/TCS rules and supported transactions before adding shared calculations, posting, reporting and settings enforcement.                                                                  |
| [ ]  | FISCAL-03 | add_kerela_cess                                                                                                                     | Establish the reference feature's meaning, applicability and effective-date behavior; do not implement a calculation from the key name.                                                             |
| [ ]  | FISCAL-04 | foreign_currency, foreign_currency_conversion_rate                                                                                  | Define supported currencies, exact scaling, rates, source/effective date, snapshots and accounting. No floating-point money arithmetic.                                                             |
| [ ]  | FISCAL-05 | new_calculation_used, invoice_level_discount_applied                                                                                | Invoice-level discounts/charges now use versioned POS pricing snapshots (see 2026-11-26 notes below). Captured legacy flag semantics and wider reference rounding/version parity remain unverified. |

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
      0008 and all manual migrations are applied to each target database; run the existing explicit-tenant
      legacy profile publication script where needed. Migration 0008 was applied to
      shared Neon production on 2026-11-05, and all three manual security migrations
      passed checksum verification. Other targets and legacy profile publication
      still need their own checks.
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

| Open | ID      | Remaining work                                                                                                                                         | Completion evidence / boundary                                                                                                                                                                    |
| ---- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ ]  | NEON-01 | **Historical local data.** Decide whether any old local records need copying to shared Neon.                                                           | No records were transferred in setup. Preserve existing volumes; use an explicit reviewed data migration if needed. Do not reset shared data or run test fixtures against production.             |
| [ ]  | NEON-02 | **Individual team access.** A maintainer must invite the actual teammate identities to the Neon project and securely supply restricted runtime URLs.   | Each teammate can inspect the intended project with their own login and run the backend. No invitations were sent by this task; never share owner login/credentials with clients.                 |
| [ ]  | NEON-03 | **Environment lifecycle.** Establish separate long-lived development/test/production branches and release/backup policies before real customer use.    | The user explicitly selected the branch named production for current testing; its name does not make development authentication production-ready. Temporary verification used an isolated branch. |
| [ ]  | NEON-04 | **Native and client integration.** Verify React Native on an actual device/emulator and complete existing web/desktop API adapters under their owners. | All-platform export and API/web proxy checks passed; native runtime, hosted SQLite/COOP/COEP and screen-level API adoption were not verified. Keep mobile offline SQLite and CLIENT-02 sync work. |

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
- [Parties API and client integration](parties.md)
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

## Items, Inventory and Godowns

Web Godown Management reads location balances and batch rows through existing
inventory endpoints. It supports create, edit, archive/restore and atomic
transfers for selected untracked stock and single-batch transfers. Main location
changes, multi-batch transfers and stock valuation remain pending. Address fields use the
existing text address contract.

Research pass 2026-11-08. The live web checks used the signed-in premium test
business. The initial pass inspected navigation and unsaved forms; saved synthetic
fixture checks and their limits are recorded below.

| ID     | Scope                                 | Evidence and work remaining                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| INV-01 | Item catalog                          | Live inventory lists stock and prices, with category and low-stock controls. Search modes cover name, HSN, SKU, IMEI, batch, serial and custom fields. Create distinguishes product and service, with category, item name, online-store visibility, sales price, GST and unit. Stock fields include code, barcode generation, HSN lookup, description and images. Verify save/edit/delete, uniqueness and limits on fixtures.                                                                                            |
| INV-02 | Units and pricing                     | Live alternate-unit form shows one primary-to-secondary conversion. Pricing shows tax-inclusive controls, sales/purchase prices and sales discount. Party-wise prices require a saved item. Official guides document primary-unit locking after use, wholesale minimums and price history. Verify conversion precision, pricing precedence, tax switches and invoice snapshots.                                                                                                                                          |
| INV-03 | Stock ledger                          | Live product detail shows stock quantity/value, low-stock settings, stock details, party reports and a Godown tab. Manual adjustment has effective date, required location, add/reduce, quantity/unit, remarks and calculation preview. Create has location and dated opening stock. Verify stock timeline fields, effective dates, zero/negative behavior and reversal semantics.                                                                                                                                       |
| INV-04 | Godown lifecycle                      | Live page shows Main Godown, location selector, name/code search and item/batch stock and price columns, with a serialized-item exclusion banner. Create form requires name and shows street, state, pincode and city. Vendor documents automatic main-location setup for pre-existing stock, plan limits, service exclusion and empty-location deletion. Verify enable/disable, archive/delete restrictions, default-location changes and legacy migration.                                                             |
| INV-05 | Transfers and voucher routing         | Live transfer action required at least two godowns after selecting a stock row. Vendor documents alternate-unit and batch transfers, edit/delete from timeline, and selecting godowns on sale, purchase, return and note vouchers. Verify actual two-location transfer UI, per-line split allocation, insufficiency, cancellation, replay and reversals. For POS, model an atomic pair of signed movements under one transfer ID.                                                                                        |
| INV-06 | Batches and serialized units          | Vendor documents batch/manufacture/expiry tracking, batch selection and distinct serial/IMEI stock identities. These modes are mutually exclusive per item. Godown docs distinguish batch-by-location from serial stock linked to Main Location. Verify transitions, expiry rules, uniqueness/reuse, returns, transfers and stock availability.                                                                                                                                                                          |
| INV-07 | Reports and valuation                 | Live reports menu offers Rate List, Stock Summary, Low Stock Summary, Item Sales Summary and IMEI/Serial No Report. Stock Summary shows batch, code, purchase/selling price, quantity and value, category search, Excel download/email and PDF printing. Vendor documents purchase/sales price with/without tax modes. Verify formulas, effective-date valuation, negative stock, filters, reconciliation and export contents.                                                                                           |
| INV-08 | Settings, imports and platform parity | Live Bulk Actions shows Add Items, Bulk Edit Items and Edit GST Rates. Custom fields are managed in Item Settings. REA re-read the historical companies HAR record 0 (evidence ev_5da7f4eb729156bd3168aa4a5be67026f89a835ba1503b3325f8d40699bdff2a), confirming settings keys for godown, batching, MRP, wholesale, barcode, sort, party pricing, price history, custom fields, MRP display discount and expiry notice. Verify writes, XLSX validation/commit, permissions, plan tiers and Android/iOS/Windows behavior. |

Current POS has basic item list/create/update/soft-delete with name, HSN, one unit,
sale/purchase prices, GST/cess, one tax-inclusive flag and a low-stock threshold.
Sales, purchases, returns and cancellations already append signed stock
movements. Stock movements are item-scoped today. The catalog and stock foundation
needs godown-aware movements, openings, adjustments, transfer history and
availability queries before advanced pricing, batches, serials and reports.

Reference sources for follow-up:

- [Godown behavior and restrictions](https://mybillbook.in/s/features/godown-management/)
- [Inventory workflows](https://knowledge.mybillbook.in/articles/4381436-how-to-add-and-manage-inventory-in-mybillbook)
- [Primary and alternate units](https://knowledge.mybillbook.in/articles/5396207-how-to-add-or-edit-units-of-an-item-in)
- [Batching](https://knowledge.mybillbook.in/en/help/articles/4727101-how-to-use-batching-in-mybillbook)
- [Serials and IMEI](https://knowledge.mybillbook.in/articles/1667710-how-to-add-imei-and-serial-number-details-to-items)
- [Valuation modes](https://knowledge.mybillbook.in/en/articles/0497559-how-to-choose-stock-value-with-or-without-tax-in)
- [Negative stock in Web POS](https://knowledge.mybillbook.in/en/help/articles/3017267-how-to-manage-stockout-items-in-pos-billing)
- [Sales item discount](https://knowledge.mybillbook.in/en/help/articles/1254355-how-to-set-default-item-level-discount-in-mybillbook)
- [Bulk item upload](https://knowledge.mybillbook.in/en/articles/0441947-how-to-add-items-in-bulk-using-mybillbook)

### Live inventory fixture checks — 2026-11-08

- INV-03/04. Created a second godown with its name alone and saved a plain
  product with code REA-INV-QA-01 and 10 opening units in that godown. The
  opening form offered adding stock to another godown once two were available.
  Added 3 and reduced 2 through Adjust Stock. The resulting 11 units and
  the separate opening, add and reduce rows appeared in Stock Details.
- INV-05. The per-item Godown tab exposed a transfer date, source, source stock,
  quantity/unit and destination. Transferring 12 from a source with 11 was
  accepted. After reloading, main held 12 and the source held -1, while total
  stock stayed 11. Stock Details showed a transfer row with quantity 12 and
  closing stock 11. A compensating transfer of 12 back restored main to 0 and
  the test warehouse to 11 after reload. These are UI-verified stock effects
  for a plain product. Multi-item, batch and alternate-unit transfers, transfer
  edit/delete, and voucher location selection still need controlled verification.
- INV-01/06. The unsaved Service form exposed service name and code, category
  and measuring unit. A separate serialised product saved with one manually
  entered serial and showed 1 PCS. Godown Management returned no matches for
  that item and displayed its serialized-item exclusion banner. The form also
  offered scanning and pasting serials from a spreadsheet. Serial removal,
  duplicate handling, voucher assignment and batch/expiry behavior remain open.
- INV-08. Bulk Edit Items opened a range picker and proceeded to a worksheet
  with an Update Items action. The worksheet remained at Loading during the
  inspection. No bulk update was submitted. The import and update contracts
  remain open.

The labelled warehouse and three labelled products remain as research fixtures.
No network recording was made for these writes. Permissions, plan/platform
parity, valuation, stock-report exports and other open cases remain under
INV-01 through INV-08.

### Additional godown and voucher checks — 2026-11-08

- INV-05. Created REA Inventory QA Product B (REA-INV-QA-02) with 8 opening
  PCS in the test warehouse. Selected it and REA-INV-QA-01 (11 PCS) together
  in Godown Management. Bulk Transfer Godown exposes date, source and destination,
  with no per-item quantity inputs. Selecting the source as destination returned
  “Transfer from and Transfer to Godowns can not be the same”. Choosing main
  succeeded. Reload showed 11 and 8 PCS respectively in main. This bulk action
  moved the full selected stock, unlike the quantity-based single-item action.
- INV-05. A sales invoice draft offered Add Item by Godown. Initially it showed
  main with 11 PCS; View All Godowns revealed the empty test warehouse. Selecting
  one unit from each displayed “Insufficient Stock” on the empty location but
  allowed adding the allocations to the draft. The draft was discarded. This
  verifies selection/warning behavior only, not posting, cancellation or reversal.
- INV-05. A purchase invoice draft also offered Add Item by Godown and View All
  Godowns, including the zero-stock location. No purchase was saved. Purchase
  Return opens a distinct Select Returnable Item dialog with godown quantities;
  remaining return selection and posting checks are still open.

Current synthetic plain-product totals are 11 and 8 PCS, observed in main after
bulk transfer; the serial fixture has 1 PCS. No sales or purchase voucher was
posted in these checks. No fresh network recording accompanies these writes.

### Transfer correction, units and batches — 2026-11-08

- INV-05. Stock Details → View Details → Edit Transfer Stock permits editing a
  bulk-created transfer's item quantity. Changed the original product's 11-unit
  transfer to 10: after reload main held 10 and source held 1, total 11. Restored
  11 and reloaded: main 11, source 0. This verifies correction effects; concurrent
  edits, replay and deletion remain unverified. The bulk-created timeline/detail
  renders its unit as `null` (11 null), unlike single-item transfers displaying
  PCS. Treat this as a reference UI defect, not a required POS behavior.
- INV-02. Clicking the primary unit on a product with stock adjustments showed
  “Unit cannot be changed after item has been added to an invoice or its stock
  has been changed.” Secondary-unit addition remained available. Saved
  1 PCS = 2 UNT on REA-INV-QA-01. A 0.5 UNT transfer from main to the test
  warehouse persisted as main 10.75 PCS and warehouse 0.25 PCS; total stayed 11.
  Higher precision, conversion edits after alternate-unit usage and price scaling
  remain open. This supersedes the earlier plain-product allocation totals above.
- INV-06/08. Enabled Item Batching & Expiry in the test business; this was
  previously off. Its existing expiry alert was on and enabling batching displayed
  30 Days. Serial-number support stayed enabled. Saved REA Inventory QA Batch
  (REA-INV-QA-BATCH) with REA-QA-BATCH-01, 4 PCS opening in the test warehouse.
  Additional batch creation has separate prices/tax flags, location-based opening
  stock, opening date, expiry and manufacturing dates. Duplicate batch name was
  rejected with “Batch No. already exists. Please use a different batch no.”
- INV-06. Saved a second batch REA-QA-BATCH-EXPIRED, expiry 7 Nov 2026, opening
  2 PCS in the test warehouse, sale price 20 and purchase price 10. Transferred
  1 PCS of the first batch to main. Reload showed first batch main 1 / warehouse
  3, while expired batch stayed main 0 / warehouse 2. This verifies batch-specific
  warehouse quantities without contaminating another batch.
- INV-06. Sales picker displayed “Expired 1 Day ago” for that expired batch,
  allowed selecting 1 PCS from its warehouse and adding it to the sales draft
  at 20. The draft was discarded. Therefore the inspected draft flow warns rather
  than blocks expired selection; posting enforcement and return behavior are
  not yet established. Do not infer a universal expiry prohibition from marketing.

Four labelled products now remain (two plain, one serialised, one batched).
Batching is enabled for these research checks; original business valuation
selection was Purchase Price Without Tax. No valuation preference was changed.

### Additional reference rules and serial checks — 2026-11-08

- INV-02/08. Vendor [party-wise pricing guide](https://knowledge.mybillbook.in/articles/3297679-how-to-use-party-wise-item-prices)
  says batching and party-wise pricing cannot be enabled together; without a
  matching party price, default selling price applies. This is source-documented,
  not a verified precedence test against wholesale/discount/alternate units.
  The live batch-enabled Create Item form no longer showed the Party Wise Prices
  tab previously seen before enabling batching.
- INV-02. Vendor [quantity precision guide](https://knowledge.mybillbook.in/articles/5514286-add-precise-quantities-with-up-to-4-decimal-places)
  documents four-decimal invoice quantities. The transfer test above establishes
  only the specific 0.5 UNT / 0.25 PCS case, not the full precision boundary.
- INV-06. Serial adjustment explicitly says all serialised items are added to the
  main location. Reduce mode requires entering quantity and choosing a matching
  available serial; at zero quantity its checkbox was disabled, at quantity 1
  it became selectable, and Save remained disabled until selected. Reducing
  REA-QA-SERIAL-01 succeeded and reloaded with status Reduced; a subsequent add
  dialog showed current stock 0. Added fresh REA-QA-SERIAL-02 to restore one
  active unit. Reload showed serial 02 active and serial 01 Reduced.
- INV-06. Attempting to add an already active REA-QA-SERIAL-01 stalled with Save
  disabled and no explicit error. Some subsequent UI snapshots showed duplicate
  serial rows while reload initially showed one. Do not classify uniqueness as
  established or copy this inconsistent behavior. Network outcome and exact
  serial identity/count reconciliation remain open.

### Saved sales voucher check

- INV-05. The standalone Purchase Return picker accepted selecting 1 PCS
  from the empty test warehouse after View All Godowns. The draft was
  discarded before posting. Linked return allocations remain unverified.
- INV-05/06. Saved Sales Invoice #25 for the contact-free synthetic party
  REA Inventory QA Party. The invoice used 1 PCS from REA-QA-BATCH-EXPIRED
  in the test warehouse at the batch sales price of ₹20. The save succeeded
  and the preview retained the batch number and expiry date. This establishes
  that expiry did not block posting in the tested configuration. The invoice
  remains unpaid at ₹20. Chrome access was disabled before warehouse stock
  and cancellation could be checked. Reconcile the expired batch's previous
  warehouse quantity of 2 PCS against the posted sale and verify cancellation
  restores the quantity and clears the synthetic receivable.

### Research priorities before the first inventory implementation

- INV-03/05/06. Live check on 2026-11-09 confirmed that Sales Invoice #25
  reduced REA-QA-BATCH-EXPIRED in the test warehouse from 2 to 1 PCS.
  Main remained at 0 and total item stock fell from 6 to 5. The invoice
  list still showed ₹20 unpaid. Its Cancel Invoice action requires a reason
  and warns that cancellation is irreversible. Wrong entry was selected
  for review. Cancellation and the resulting stock and balance remain open.
- INV-04/05. Prioritize one purchase posting and one linked return to check
  where incoming stock lands and whether linked returns reuse the original
  allocation. Confirm how existing stock maps to Main Godown. The vendor
  documents that mapping. The live legacy transition remains unverified.
- First implementation scope: default and additional godowns, opening
  balances, stock adjustments, transfers, stock history and on-hand balances
  per warehouse. Integrate the verified allocation rules with voucher posting
  and reversals. Preserve original movement history.
- Later research and implementation: batch and serial lifecycle beyond
  existing findings, advanced pricing and units, barcode and catalog edge
  cases, valuation and exports, bulk operations, staff/plan/platform parity,
  and remaining network evidence. Retain INV-01 through INV-08 as the
  source of individual open checks.

### Inventory foundation implementation

INV-03 and INV-04 now have a first backend implementation. See the
[Inventory API guide](inventory.md) for godown management, opening balances,
adjustments, transfers, movement history, and stock by location. INV-05
supports atomic single-item and multi-item transfers with explicit quantities.
Legacy and current voucher movements map to Main Godown. Multi-location voucher
allocations, transfer edits/reversals, and the pending myBillBook cancellation
and linked-return checks remain under INV-05. All other INV research and
implementation gaps above remain open.

Verification used disposable PostgreSQL with a restricted role. The normal
migration runner passed twice and all 114 integration tests passed. A separate
0013-to-0014 upgrade preserved two pre-existing movement rows and their net
3,250 milli-units in Main Godown. The shared-code check and all 22 workspace
typecheck, test and build tasks passed. On 2026-11-09, migration 0014 was
validated on a temporary clone and applied to shared Neon. Its checksum appears
once and all prior migration journal entries remain. The shared database passed
TLS and 22 FORCE RLS checks. API health and the OpenAPI document returned 200,
with all eight inventory operations present.

### Inventory list first slice

INV-01 and INV-03 now have a shared Inventory list API that returns active
items, ledger-derived stock quantities and low-stock status and count.
See the [Inventory API guide](inventory.md). Web exposes a shared Inventory
preview at /app/home/items with synthetic rows, name/code search, category and
low-stock filters, sorting and selection. The selection toolbar, per-item action
menu, import empty state, stock-value explanation and Item Settings tabs are
preview UI, along with the Create Item dialog and Bulk Actions menu. Item
saving and bulk workflows remain open. Metric cards navigate to the report URLs while the toolbar Low
Stock control filters the table. Category CRUD is in-memory for the preview.
The Edit Item preview updates name, category, prices and one batch
number with optional expiry and manufacturing dates in memory. Batch opening
stock and persistence remain open under INV-06. Item Details shows searchable
batch and serial preview tables with expiry/status filters and list badges.
Serial numbers can be renamed in memory with per-item duplicate validation.
Batch creation and editing work in memory for added rows. Transfers show a
form but require a second godown. Stock Details shows session movements.
Live tracking, transfers, downloads and serial adjustments remain open. Adjust Stock
shows the signed change and updates preview quantities for Main Godown. The
live stock write and warehouse balances adapter remain open. View Barcode
shows an illustrative label. Clicking a preview item row opens a split detail
view with item, stock, party report and godown tabs. The detail view uses
in-memory navigation and data. Godown displays Main Godown with name or batch
search and a transfer preview. Party Wise Report displays a dated sample row.
Live detail routes, warehouse balances, movements and reports remain
open. Row deletion removes only in-memory preview
items after confirmation. Barcode generation, printing and API deletion remain open. Report
screens and item category persistence remain open. Printing, edits,
deletion, imports and settings persistence remain
open. Desktop routing and authenticated
adapters remain open, along with real catalog search and pagination, codes and
categories, valuation, expiry, item creation, bulk actions and reports under
INV-01, INV-06, INV-07 and INV-08 above.

## Web sidebar redesign

Shared screen density is tracked by WUI-SURFACE-01.

| Open | ID             | Remaining work / acceptance boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ ]  | WUI-SURFACE-01 | **Shared module density applied; visual review pending.** Account, Print Settings, Manage Users, Invoice Settings, Parties, Items and Sales use shared panel dimensions, compact headers and consistent gutters. Stubbed Chrome checks at 1440×900 and 360×520 verified all seven panel bounds and absence of page-level horizontal overflow. Temporary screenshots were inspected and deleted. Live populated-data, mutations and packaged Windows acceptance remain separate checks. Full workspace typecheck retains the existing SalesInvoices ES2022/toSorted failure. |

| Open | ID            | Remaining work / acceptance boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ ]  | WUI-NAV-01    | **Hybrid web navigation implemented, client review pending.** Shared HybridWorkspace places Dashboard, Parties, Items, Sales and Purchases in the top bar. Active module and Settings links use a context row. Tools stay in the collapsible sidebar with Settings and business selection at the bottom. Web persists collapse preference with a storage-denied fallback. Shared Create actions retain capability gating. Stubbed Chrome checks at 1440 and 360 px verified collapse/reload, picker width, drawer navigation and Settings sizing. Keyboard tooltips and dirty Manage Business navigation were also verified. All nine workspace test tasks, web typecheck/build, Windows build and shared boundaries passed. Database cases skip without a test database. Live switching/logout and packaged Windows acceptance remain pending. The full workspace typecheck encounters existing SalesInvoices ES2022/toSorted errors; the UI check passes when run with ES2023 libs. Temporary synthetic screenshots were inspected and deleted. |
| [ ]  | WUI-LAYOUT-01 | **Shared module layout pass.** Account, Manage Business, Invoice Settings, Print Settings, Manage Users, Parties, Items and Sales now share the responsive workspace shell on web and desktop. Content insets and viewport sizing are normalized; dense tables and editors retain their own scroll regions. A user screenshot exposed Barcode Printing's stale -16px sidebar compensation clipping its queue. Removed old sidebar offsets from barcode, print, invoice, account, company, users, Parties, Tally Export and audit voucher frames; shell sizing covers barcode jobs, Tally Export and audit vouchers. Build checks pass. Visual acceptance at narrow/mobile, laptop and wide desktop sizes remains open, especially invoice customization, party detail, inventory tables and user activity; packaged Windows review is also open.                                                                                                                                                                                                  |

The desktop inventory acceptance and preview implementation status are recorded
under INV-09 below.

## Workspace loading and feedback

| Status | ID         | Work                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ ]    | UX-LOAD-01 | **High priority.** Apply the shared loading, empty, error and submit patterns to each module as its live UI is connected. Mocked Chrome checks covered session startup and expiry, Party Details pending/missing, and a failed login submit with a retained draft. The disposable-database browser suite remains pending because Docker access was denied. Inventory now uses the shared states. Sales and Purchases previews still need live adapters. |

## Inventory web integration gaps

The 2026-11-27 complete web audit supersedes the earlier broad-invalidation
limitation below: item/stock/godown refreshes are now targeted. See WAPI-01..08
and [the retained audit and backend handoff](web-api-performance.md).

2026-11-27 request optimization: shared workspace freshness/focus policy now
covers Inventory and Parties. Inventory reads started in the same turn share one
live actor/business check through the web transport; batches never retain cached
identity, wait for all read results under the session lock and isolate failed
reads. Writes keep their own checks. Category writes now update the returned
category in cache without invalidating the full inventory prefix. Initial
inventory data costs four requests, plus separate auth restore on page startup;
category save costs two. A synthetic browser regression passed initial counts,
stale tab return (zero extra calls), and category creation/selection (no follow-up
reads). All 31 API-client and 15 UI tests passed, including scope mismatch,
read failure, write ordering and focus/invalidation coverage. API-client types,
web production build and shared boundaries passed. Workspace checks still fail
on the existing OnlineOrderQuotation optional selectedId typing and SalesInvoices
ES2022/toSorted errors. Database tests skipped without a test database. Live API,
other inventory mutations' broad invalidation, external-change notifications and
packaged desktop acceptance remain open. No production data was changed.
Temporary Playwright output, including failed-fixture diagnostics, was removed
after recording these results; the regression test source is retained.

| Status | ID | Work |
| --- | --- | --- |
| [ ] | INVENTORY-WEB-01 | **Item form and search.** The existing Items layout and fields are the UI contract. The item API needs SKU/item code, categories, product/service distinction, images, descriptions, alternate units, barcode settings and custom fields. Keep unsupported controls visible while adapting the API. The live screen searches name/HSN and edits supported catalog fields. |
| [ ] | INVENTORY-WEB-02 | **Stock and reports.** Batch, expiry, serial/IMEI, stock valuation, party-wise reports, bulk actions and warehouse-wide item lists need matching APIs. The Items editor exposes mutually exclusive batching and serialisation drafts with spreadsheet paste and keyboard scanner entry. Tracked item saves are blocked until API support is available. Opening stock is a separate API call. The transfer API accepts multiple lines while this screen submits one item. Godown address is free text. |
| [ ] | INVENTORY-WEB-03 | **Item mutation safeguards.** Item PATCH has optimistic version checks but no replay key. Item DELETE has no base version. Item CRUD is authenticated and tenant-scoped, but lacks the owner guard used by inventory stock and godown writes. Web restricts its write controls to the owner. Align backend policy and replay before broader rollout. |
| [ ] | INVENTORY-WEB-04 | **Request optimization partially verified.** Focus control, scope-check batching, response-cache updates and targeted item/stock/godown invalidation are implemented (2026-11-27). See WAPI-01/02 and the web API audit. Live API, external-change freshness and packaged desktop acceptance remain open. |

### Linked voucher allocation research — 2026-11-09

- INV-05. Created a Sales Return draft for REA Inventory QA Party and linked
  Sales Invoice #25 through the invoice picker. The source batch, expiry,
  original quantity 1 PCS and rate 20 were filled automatically. Price,
  discount, description and additional-charge controls were disabled.
- INV-05. Clicking the linked line quantity opened Select Returnable Item.
  It showed only REA Inventory QA Warehouse, which the source sale used.
  The displayed Stock: 0 PCS did not match the previously verified current
  batch balance of 1 PCS. Its exact meaning remains unresolved.
- INV-05. Saved Sales Return #1 for 0.25 PCS at rate 20, total 5. After navigating
  back to the item, total batch-product stock was 5.25 PCS. For the expired
  batch, main stayed 0 and the test warehouse rose from 1 to 1.25 PCS.
  Party search showed its receivable fell from 20 to 15. This verifies a
  partial linked sales return restores the original warehouse and batch.
- INV-05. Quantity 0.5 was accepted in the draft and calculated total 10.
  Native input during a later attempted upper-bound check resulted in 0.25
  being shown. The actual submitted return was reviewed as 0.25 / total 5.
  No conclusion about an upper return limit follows from that input attempt.
- INV-05. Started Purchase Invoice #9 as an unsaved draft for the same
  contact-free synthetic party. The plain Product B selector showed main
  stock 8 and View All Godowns. The Mac locked before choosing the empty
  test warehouse. No purchase invoice was submitted in this pass.
  Resume this draft to test incoming allocation and its linked purchase return.
- Sales Invoice #25 remains active. Its irreversible cancellation still
  requires action-time confirmation. A linked partial return now exists,
  so inspect cancellation dependencies before proceeding. All findings in this
  pass came from UI observation. Fresh request/response recording remains open.

### Purchase and split-sale verification — 2026-11-09

- INV-05. Saved Purchase Invoice #9 for REA Inventory QA Party, plain Product B,
  quantity 2 PCS at rate 10, total 20, unpaid. Selected the previously empty
  test warehouse through View All Godowns. After posting, Main remained 8 PCS
  and the test warehouse became 2 PCS. The party's previous net receivable 15
  became a payable of 5.
- INV-05. Created linked Purchase Return #1 from invoice #9. The item quantity
  and rate were inherited. Quantity selection showed only the original test
  warehouse with stock 2. Entering 3 and choosing Save left the dialog open
  without an explicit error in the snapshot. Entering 1 allowed closing it.
  This is a UI observation of this case, not a verified general return ceiling.
  Saved 1 PCS at rate 10, total 10. Product B then had Main 8 / warehouse 1,
  total 9. Party history showed purchase #9 partial with 10 unpaid, sale #25
  partial with 15 unpaid, and net balance 5.
- INV-05. Saved Sales Invoice #26 for the same synthetic party and Product B,
  2 PCS at rate 10, total 20, split as 1 PCS Main and 1 PCS test warehouse.
  Reloaded item stock showed Main 7 and warehouse 0.
- INV-05. Linked Sales Return #2 inherited invoice #26 as one line. The return
  quantity dialog retained both source allocations, each with quantity 1.
  Saved the full 2 PCS / total 20 return. Reload showed Main restored to 8
  and the test warehouse restored to 1. Thus the tested split sale and full
  linked return preserved the original location distribution.
- Current reference fixtures include active unpaid sales #25 and #26, purchase
  #9, Sales Returns #1 and #2, and Purchase Return #1. These are bookkeeping
  records in the test business with a contact-free synthetic party.
  Cancellation and cancellation dependencies remain unverified. Sales #25
  and #26 both now have linked returns, so dependency checks must precede any
  irreversible cancellation test.
- Next implementation can use saved per-line warehouse allocations, required
  sum equality against line quantity, original location/batch lineage for linked
  returns, and atomic stock and party ledger posting. These are implementation
  requirements informed by the successful cases, not verified vendor behavior
  for every invalid input or race. Capture exact request/response contracts
  separately if needed. Current findings have UI provenance.

### Saved item tracking controls

- INV-06. Opened Edit Item on the existing batched and serialised test
  products. Both tracking toggles and the Service option were disabled in
  each form. This verifies the edit UI locks tracking mode for these saved
  tracked items. Conversion of a saved untracked product remains unverified.
- Core batch evidence covers opening stock, duplicate batch numbers on the
  tested item, warehouse transfers, expired batch sales and partial linked
  sales returns. Serial evidence covers stock addition and reduction, with
  addition directed to Main. Exact duplicate scope, serial allocation on
  purchases, sales, returns and transfers, tracked purchase returns and
  cancellation reversals remain open. These are live UI observations.

### Batch detail actions from the supplied screenshots

- INV-06. The batch list shows creation date, batch number, sales and purchase
  prices, on-hand stock, expiry and manufacturing dates. It exposes search, a
  Show All filter, Add New Batch, Edit Batch, Transfer Batch and Delete Batch.
  The screenshots show the filter control with Show All selected.
- INV-06. Create New Batch shows separate sales and purchase prices with tax
  treatment and an opening stock as-of date. POS stores batch numbers,
  manufacture and expiry dates, and opening allocations. Batch pricing, tax
  treatment, creation timestamps and the opening date remain open.
- INV-06. Transfer Batch takes a date, source godown, quantity and destination
  godown for the selected batch. Batch-specific transfer and on-hand reporting
  remain open in POS. The reference delete warning says the batch and its stock
  quantity are removed permanently. The screenshot establishes the warning;
  the effect on posted vouchers and stock history remains unverified. Design
  the POS removal flow to preserve ledger history.

## Account Settings

UI inspection 2026-11-09 at /app/settings/account. No account changes submitted.

| ID      | Scope                        | Status and evidence                                                                                                                                                                                                                                                                                                                                                                                    |
| ------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ACCT-01 | Personal account profile     | Backend and web form implemented. GET and PATCH /account/profile cover name, optional contact email and read-only login phone. Account identity comes from the signed token and is shared across businesses. Both operations are in Swagger and the typed client. Migration 0015 is applied on shared Neon. Desktop integration, live browser verification, and reference request capture remain open. |
| ACCT-02 | Subscription and referrals   | Deferred. Page shows current plan, expiry, Upgrade Plan, referral code and Apply. POS subscription/referral APIs are absent. Payment and entitlement behavior remain unverified.                                                                                                                                                                                                                       |
| ACCT-03 | Billing history and receipts | Deferred. Page lists billing date, plan, reference, payment status, amount and Download Receipt. POS account billing history and receipt APIs are absent. Download/auth ownership rules need verification.                                                                                                                                                                                             |
| ACCT-04 | Support and suggestions      | Deferred. Page exposes Chat Support and Share Suggestion. Destination and submission behavior remain unverified.                                                                                                                                                                                                                                                                                       |

Read with `client.account.profile()`. To update, call
`client.account.updateProfile({ mutationId, baseVersion, changes })`, using
the version from the last read. Omit a field to preserve it and send
`email: null` to clear it. Existing accounts can return a null name until
they set one. Successful writes return the updated profile. Reusing the same
mutation ID and payload returns the original response. A stale version or
reuse with a different payload returns 409. Contact email is unverified and
account profile writes stay outside business sync feeds. The reference page
exposed no account deletion action.

### Item catalogue API implementation

- Web item form now saves catalogue metadata, assigns existing categories,
  and configures serials or an initial batch on creation. Dated batch opening
  stock posts through the batch mutation endpoint. If the second write is
  interrupted, the open editor can retry with the same mutation ID. The
  searchable category picker supports owner create, rename, and archive.
  Archiving requires active items to be unassigned first. Editing existing tracked records and resuming a partial batch
  creation after closing the editor remain open. Browser acceptance is pending.
- Web Stock Details supports dated opening quantities per active godown for
  new untracked products. The item is created first and each opening write
  reuses its mutation ID on retry. Saved opening stock stays read-only in the
  editor. The image-upload card remains disabled pending upload support.

- INV-01. Added Product/Service, item categories, SKU, description and the
  online-store visibility preference to item persistence and API contracts.
  Existing items default to Product. SKU uniqueness is scoped to active items
  in the current business. Service voucher lines affect the party ledger and
  skip stock movements. Category writes are owner-only and versioned.
- The catalogue and category APIs are in Swagger and the typed client. Frontend
  field integration remains pending. Migration 0016 is applied on shared Neon.
- INV-02. Alternate-unit and sales-discount catalogue fields implemented in
  migration 0017 and the shared item contracts. Pending: draft discount defaults,
  fixed amount behavior on multi-quantity lines, alternate-unit quantity and price
  conversion in vouchers and stock operations, and client integration.
- INV-06/08. Migration 0018 and item contracts implement batch and serial setup,
  per-item custom field values, and a dummy image marker. Migration 0019 and
  the batch API implement batch pricing, tax flags, dated opening, live
  balances, search, filters, godown transfers, and archive with explicit
  append-only write-offs. Pending: tracked voucher allocations and reversals,
  general batch adjustments, serial stock posting, shared custom-field
  definitions, actual image storage, and frontend integration.
  Store publishing is separate
  from saving the item's visibility preference.
- The prior reference UI inspection informed these fields. Live Chrome access
  was disabled during this implementation pass, so new validation rules are
  POS rules and have no newly captured myBillBook contract.

### Business-wide Item Settings API

- INV-08. Live Chrome inspection on 2026-11-10 confirmed four valuation choices
  (purchase/sales, each with/without tax), expiry presets 30/60/90 and a numeric
  input, the serial field label, MRP discount preview, wholesale and party-wise
  price toggles. The Custom Field tab showed three locked batch fields and a
  name input for new definitions. Closed without saving reference changes.
- Migration 0020 adds tenant-scoped Item Settings persistence, version checks,
  replay, sync and shared field definitions. POS accepts a 1–365 day expiry lead
  time and up to 100 stored definitions. Reference input limits and write rules
  remain unverified.
- Migration 0020 was applied on shared Neon on 2026-11-10 after clone testing.
- Web Item Settings now loads and saves the business preferences in the existing
  modal. Owners can add, rename and archive custom definitions. Browser
  verification remains pending.
- The web item editor uses active business definitions for per-item values,
  opens Item Settings directly to Custom Field, and retains its draft while
  the user manages definitions or opens Invoice Settings.
- Pending: enforce feature toggles in dependent flows,
  implement valuation reports, expiry notifications and pricing behavior.

### Desktop Inventory, Items and Godowns

| Status | ID     | Work                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ ]    | INV-09 | **Desktop inventory acceptance.** Desktop hash routes now render the shared Inventory and Godown Management views, including catalogue, categories, Item Settings, location balances, stock history and transfers. The main process binds inventory operations to the current account and business and checks the current owner role for writes. Verify against a disposable API fixture on packaged Windows. Offline inventory, barcode printing, Print Settings and unfinished inventory reports remain separate. |

2026-11-12. The built macOS Electron app passed a smoke test with an isolated
profile and a mock API. It covered item and godown creation, Item Settings save,
stock transfer and both location balances, stale business scope and member
write rejection. Shared client tests covered retry after an unconfirmed opening
stock response. Web and desktop builds passed. The default shared UI typecheck
still hits the existing Sales Invoices `toSorted` call under ES2022. It passed
with ES2023 library definitions. The temporary smoke fixture was deleted.

### Sales Invoice coverage — 2026-11-10

| Workflow                           | Evidence and remaining verification                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List and discovery                 | Chrome confirmed Total Sales, Paid, Unpaid and Cancelled views, date filtering, search, Reports and Bulk Download. Check filter combinations, report menu, sorting, export formats and totals reconciliation.                                                                                                                                         |
| Draft                              | Chrome confirmed Edit/Preview, Save/Save & New, party picker and inline creation, editable invoice number, date and optional due date, item picker and barcode scan, HSN/batch/expiry/manufacturing columns, notes, terms, bank account, payment QR and signature. Verify address/GST selection, numbering collisions, draft defaults and validation. |
| Pricing and payments               | Chrome confirmed additional charges, invoice-level percentage and rupee discount with Before Tax / After Tax, automatic and manual round-off, amount received, payment method, Mark as fully paid and Split Payment. Verify formulas with mixed tax rates, overrides, advances, partial payments, and the posted payload and ledger.                  |
| Recurrence and import              | Chrome confirmed repeat interval in days/weeks/months/years, start/end dates, payment terms and automatic numbering, plus Mira AI upload accepting PDF/JPG/JPEG/PNG up to 5 MB. Verify schedule creation and lifecycle, and OCR review/matching with synthetic files.                                                                                 |
| Inventory and reversals            | Earlier saved fixtures verified batch depletion, split godown depletion and restoration on linked sales returns. Verify serial selection and movement, alternate units, insufficient stock rules, linked return caps, and cancellation with and without dependencies.                                                                                 |
| Issued invoice and fiscal features | Inspect details and action menus for edit, duplicate, print, PDF, sharing, payment collection and cancellation. Verify quote/challan conversion, e-invoice/e-way workflows, and other conditional tax fields separately. Confirm permissions and desktop/mobile differences.                                                                          |

The initial draft-only pass did not submit an invoice or capture new network
payloads. Subsequent posted fixtures and POS inventory/pricing implementation
are recorded below. POS covers TXN-01 through TXN-05, godown/batch/serial
allocations, alternate units, purchase receipts and invoice discounts/charges.
Reference parity gaps remain separate from this implemented scope. Recurrence,
OCR, document output, fiscal integrations and client adapters remain unfinished.

- Issued invoice #25 showed Partially Paid, total ₹20, Paid Amount ₹5 and
  Balance Amount ₹15. Payment History identified the ₹5 as Sales Return #1
  and included it in Total Amount Received. This verifies the displayed
  return reconciliation; it does not establish a cash receipt. The normal
  preview included the original batch number and expiry date; the observed
  thermal preview showed the item code without those batch columns.
  Download PDF, Print PDF, Profit Details, Record Payment In, Generate
  E-way Bill and Generate e-Invoice were visible. This pass did not invoke
  those actions, submit a new invoice or record fresh network traffic.
- Posted synthetic Sales Invoice #27 for REA Inventory QA Party on 2026-11-10.
  Allocated 1 PCS of REA-QA-BATCH-EXPIRED from the QA warehouse, where the
  picker showed 1.25 PCS before posting. The invoice retained the batch
  and expiry, and posted as Unpaid for ₹20. Recorded a synthetic ₹5 cash
  receipt through Record Payment In. The modal defaulted to the outstanding
  amount and exposed a separate Payment In Discount field. The issued invoice
  then showed Partially Paid and Payment In #3 (Cash ₹5), with ₹15 outstanding.
  Post-payment warehouse stock, combined split-godown allocation on this
  fixture, cancellation dependencies, and network payload capture remain open.
- Rechecked #27 after Payment In #3. Batched item total was 4.25 PCS.
  The expired batch showed 0 in Main and 0.25 PCS in the QA warehouse,
  consistent with the sale of 1 PCS from 1.25 PCS and no net stock effect
  from payment. No intermediate post-sale/pre-payment stock read was taken.
- The issued #27 menu exposed Edit, Edit History, Duplicate, Issue Credit
  Note, Cancel Invoice and Delete. Cancellation offered Order Cancelled,
  Duplicate entry, Wrong entry and Other. Selecting Wrong entry enabled
  confirmation despite linked Payment In #3. The dialog warned that linked
  payments would be removed and party balance could change. Closed without
  submitting. Whether payment is unallocated, cancelled or otherwise
  retained and how stock reverses remain unverified. Thermal settings
  exposed separate left and right margins in millimetres.

#### Issued Sales Invoice #27 follow-up

- Live. Edit is blocked while Payment In #3 is linked. The menu explains that
  the payment must be deleted or unlinked before editing. Edit History opens
  the voucher audit view and shows version 1.0 with the creator and timestamp.
- Live. Duplicate opened an editable draft numbered 28 with the same party,
  batch and ₹20 total. Initial receipt was zero and the full ₹20 was due.
  The draft was discarded. Issuing a credit note from #27 likewise opened
  a draft linked to #27 with the original batch, quantity and rate. Price,
  discount, charges, round-off and payment controls were locked in that
  draft. Discarded without submitting.
- Live. Profit Details showed ₹20 sales excluding additional charges, ₹10
  cost, ₹0 tax payable and ₹10 profit for this batch sale. Download menu
  offers duplicate, triplicate and all copies; print menu also offers
  thermal. PDF contents, delivery and physical printing were not tested.
- Reference [cancellation guide](https://knowledge.mybillbook.in/en/help/articles/5125143-how-to-cancel-an-invoice-in-mybillbook)
  documents stock reversal on unpaid cancellations, preserved invoice
  numbers and a cancelled PDF watermark. Its linked-payment section describes
  both deallocation and a block while an active Payment In exists. The live
  confirmation button enabled on #27, but that does not establish the submit
  result. Keep paid cancellation, active returns and provider dependencies
  open until verified separately.
- Vendor-documented flows for [quotation conversion](https://knowledge.mybillbook.in/articles/3570742-how-to-convert-a-quotation-to-a-sales-invoice-in),
  [serialized items](https://knowledge.mybillbook.in/en/articles/1667710-how-to-add-imei-and-serial-number-details-to-items),
  [alternate units on an invoice](https://knowledge.mybillbook.in/en/help/articles/2512045-how-to-change-item-prices-and-units-on-an-invoice),
  [additional charges](https://knowledge.mybillbook.in/articles/9890177-how-to-add-delivery-charges-and-other-charges-to-an),
  [automated bills](https://knowledge.mybillbook.in/articles/9974967-how-to-create-automated-bills-on-mybillbook)
  and [fiscal actions](https://knowledge.mybillbook.in/en/help/articles/9141249-how-to-use-the-new-e-way-bill-and-e)
  establish UI entry points. Posted serial movements, alternate-unit precision,
  mixed-tax discount and charge arithmetic, converted-document effects,
  recurrence generation and provider responses still require controlled tests.

#### Serial posting and split-batch draft

- Posted synthetic Sales Invoice #28 for REA Inventory QA Party, unpaid
  ₹10, with one selected serial REA-QA-SERIAL-02. The picker required a
  serial selection, offered search, and displayed a Main Godown notice.
  The issued invoice printed that serial on its item line. Inventory
  changed from 1 PCS to 0 PCS and the serial status became Sold. The item
  list and detail subsequently showed ₹10 sales price, versus ₹0 in the
  picker before entering the ₹10 invoice rate. Broader price-update rules
  remain unverified. #28 is now an unpaid cancellation fixture.
- A separate draft accepted two allocations on one REA-QA-BATCH-01 line.
  The location picker showed 1 PCS in Main and 3 PCS in QA Warehouse.
  Entering 2 from Main and 1 from QA produced a 3 PCS invoice draft
  despite the Main overdraw. Draft discarded. Server acceptance, exact
  location deductions and reversal behavior were not tested.
- Additional Charges opens a name, amount and tax selection per charge
  with an add-another action. In the tested empty draft the tax dropdown
  exposed only No Tax Applicable. This does not establish the options or
  arithmetic on a GST invoice.

#### Alternate-unit and discount draft checks

- The QA product configured with 1 PCS = 2 UNT exposed both units on the
  sales line after selecting Main Godown. At quantity 1 and a manually
  entered rate of ₹10 per UNT, switching to PCS kept the displayed quantity
  at 1 and recalculated the rate and line total to ₹20. Actual stock
  deduction in the alternate unit still needs a posted check.
- With one tax-inclusive ₹20 line at 3% GST, a 10% after-tax discount
  reduced the total to ₹18 while retaining taxable value ₹19.42 and
  CGST/SGST ₹0.29 each. The same before-tax discount showed ₹1.94 discount,
  taxable value ₹17.48 and CGST/SGST ₹0.26 each, also totalling ₹18.
  This is a single-rate draft observation. Mixed rates, taxable charges
  and posted rounding remain open. The draft was discarded.

#### Posted split batch and alternate unit

- Sales Invoice #29 posted unpaid ₹20 for the synthetic QA party, with one
  REA-QA-BATCH-01 line of 2 PCS at ₹10 per PCS. Allocated 1 PCS from Main and
  1 PCS from QA Warehouse. Reloaded Godown view for the same batch showed
  Main 1 → 0 PCS and QA Warehouse 3 → 2 PCS. This establishes actual
  split-batch deduction on one line. The earlier overdraw was draft-only.
- Sales Invoice #30 posted unpaid ₹10 for the QA party. The issued invoice
  retained 1 UNT on the QA product whose conversion is 1 PCS = 2 UNT.
  Main fell from 10.75 to 10.25 PCS and QA Warehouse stayed at 0.25 PCS.
  This verifies the ledger effect of a fractional primary-unit deduction
  for this conversion. Both test invoices remain posted; no new network
  capture, payment or cancellation was performed.

- POS first integration: sales lines now post explicit godown and batch
  allocations, linked returns enforce the remaining original allocation, and
  cancellations reverse the stored pairs. POS rejects explicit overdraws
  while the reference server rule is unverified. Batch archive is blocked
  after posted sales history. Reference cancellation and API captures,
  serial and alternate-unit posting in POS, purchase allocations, pricing
  and broader parity checks remain open.

- Alternate-unit product sales implemented with immutable primary-unit
  conversion snapshots, exact primary stock quantities, original-unit
  linked returns and saved allocation reversals. Shared domain rejects
  conversions requiring finer than three decimal places in the primary
  unit. This precision rule is a POS design decision. Frontend unit/rate
  selection and allocated purchases remain pending.

- Verification for alternate-unit sales on 2026-11-26: 25 domain tests,
  shared-code checks and all 22 workspace tasks passed. Corrected the existing
  ES2022 sales-list sorting incompatibility using a copied array and sort.
  The new HTTP regression test is pending execution because Docker Desktop
  failed startup twice and restart timed out. It covers saved conversion
  after item edits, partial returns, reversal and precision rejection.

- Sales allocation verification on 2026-11-26 completed after Docker recovered.
  All 122 API integration tests passed, including alternate-unit sale replay,
  quantity precision rejection, returns using the original conversion after
  an item edit, and cancellation restoring primary stock. All 22 workspace
  tasks passed. Generated Swagger was inspected for sellingUnit, original
  stock allocations, primary unit, conversion and stock quantity snapshots.
  This supersedes the earlier Docker verification blocker.

- Serial sales implementation adds migration 0021 for serial identifiers on
  stock movements, serial opening and availability endpoints, original
  serial snapshots on sales, selected linked returns and serial-aware
  reversal. Concurrent sales serialize under the existing business lock.
  Item edits retain existing serial identities after stock posting.
  Migration 0021 is applied on shared Neon. Pending: frontend wiring, serial
  transfers and adjustments, and reference verification
  of linked serial returns and cancellation.
- Serial sales verification passed with 123 API integration tests and 22
  workspace tasks. Tests cover opening replay, tenant isolation, simultaneous
  sale attempts, original serial snapshots, invalid return identities,
  partial multi-serial returns, wrong-godown rejection, resale dependencies
  and stock reversal. Generated Swagger includes serial inventory endpoints
  and invoice selection and snapshot fields. Migration 0021 was applied
  and rerun on disposable PostgreSQL. Shared Neon rollout was verified on 2026-11-26.

- Purchase stock integration implemented using existing transaction endpoints
  and immutable allocations. Receipts support godowns, configured batches,
  serial identities and alternate units. Batch metadata and default prices
  are snapshotted. Linked supplier returns use original conversions and
  locations, and stock deductions enforce available quantities. Cancellation
  retains active dependency checks. POS rejects backdated allocations before
  their latest movement; reference purchase validation and reversal parity
  remain open. Frontend receipt integration remains pending.

- Purchase integration verification passed with 125 API integration tests
  and 22 workspace tasks. Tests cover receipt replay, the 10 received / 3
  sold / 2 returned / 5 remaining cycle, conversion snapshots, supplier
  balances, immutable batch snapshots after batch edits, duplicate serial
  receipts, unavailable serial returns, and cancellation stock restoration.
  Swagger exposes purchase allocations and batch snapshots. No database
  migration is required; frontend wiring remains pending.

#### Invoice pricing integration — 2026-11-26

- Implemented invoice-level percentage/fixed discounts before or after tax,
  named additional charges with GST/cess, and mutually exclusive automatic or
  signed manual rounding. Portable calculations live in `@pos/domain`; strict
  contracts, typed existing client methods, Swagger and `docs/transactions.md`
  expose the inputs and immutable pricing snapshots. Sales/purchases, payments,
  credit limits, balances and financial reports use the resulting total.
- Linked returns refund saved charge/tax/discount/rounding allocations rather
  than current catalogue amounts. Partial returns conserve original paise and
  cancellation retains the append-only dependency checks. POS decisions:
  before-tax invoice discounts require zero explicit item discounts, manual
  rounding is limited to ±99 paise, charge shares use item amounts (quantity
  fallback for free items), and charges are proportionally refunded automatically.
  Exact reference behavior for these boundaries and linked refunds remains open.
- Fresh Chrome UI research: two ₹100 taxable lines at 5% and 18% showed ₹223.
  A 10% after-tax discount showed ₹22.30, unchanged ₹200 taxable/₹23 GST and
  ₹200.70 due. Before-tax mode disabled item discounts, set ₹10 on each line
  and produced ₹180 taxable/₹20.70 GST and ₹200.70. Changing the before-tax
  discount to ₹30 distributed ₹15 per line and produced ₹189.55.
- A named ₹20 charge exposed No Tax Applicable and GST @18% in this business.
  Selecting 18% added ₹20 taxable and ₹3.60 GST without reducing the charge by
  the before-tax item discount. After-tax 10% included charges and their tax in
  its base: ₹246.60 less ₹24.66 = ₹221.94; automatic rounding added ₹0.06.
- Saved and reread synthetic Sales Invoice #31, UUID
  `bc70335c-a40e-4484-b497-4be23148c2a7`, for REA Inventory QA Party.
  Its issued invoice shows Delivery ₹20 excl 18%, taxable ₹220, GST ₹26.60,
  discount ₹24.66, rounding ₹0.06 and unpaid ₹222. No payment or reminder was
  sent. It remains posted for later cleanup; its two synthetic products each
  have a 1 PCS sale. The separate pre-existing unsaved user draft was preserved.
  This is UI/save evidence, not a captured request/response contract. Saving the
  screenshot directly was blocked by filesystem access; no retained image or
  fresh network recording is claimed.
- Pending: frontend/mobile draft adapters and offline persistence; exact
  reference rounding across unequal mixed-rate bases and tiny values; charge
  editing/limits, purchase UI pricing parity, profit/cost treatment, optional
  retention of delivery charges on returns, cancellation and wire verification.
  No claim of complete myBillBook pricing parity or fiscal-provider compliance.
- Verification: all 128 API integration tests passed with zero skips against
  disposable PostgreSQL, including the ₹222 reference calculation, split
  payments, charge-aware credit limits, original-value partial returns,
  cancelled-return replacement, supplier returns, outstanding and ledger reads,
  atomic input rejection and generated Swagger fields. All 34 domain tests,
  43 contract tests, shared-code checks and 22 workspace typecheck/test/build
  tasks passed. Existing desktop test script still reports no tests. No migration
  is needed for these optional JSON snapshots. Temporary working logs were
  removed after recording these results; original user-supplied captures remain.

#### Invoice draft/preview — 2026-11-26

- Implemented POST `/transactions/preview`, shared contracts/client/Swagger,
  portable catalogue/batch/unit/discount defaults, selected shipping snapshots,
  invoice preferences/terms and combined stock availability validation. Reuses
  posting preparation and financial calculations without writes or stock/number
  reservations. API usage and boundaries are in `docs/transactions.md`.
- Fresh Chrome draft: Sales Invoice #32 defaulted Auto Round Off on (the prior
  test used it; persistence source is unverified). Selecting the synthetic QA
  party displayed Bill To / Ship To. Due date stayed opt-in; Add Due Date exposed
  30 payment-term days and 26 Dec 2026 for invoice date 26 Nov. Draft discarded,
  no new invoice saved. No fresh network recording is claimed.
- Official reference guides confirm preset item discounts can be overridden,
  apply across wholesale/party prices and are superseded by before-tax invoice
  discounts. Wholesale uses a minimum-quantity threshold; party-specific pricing
  auto-populates when selecting a party. Sources:
  [item discount](https://knowledge.mybillbook.in/en/articles/1254355-how-to-set-default-item-level-discount-in-mybillbook),
  [wholesale](https://knowledge.mybillbook.in/en/help/articles/0666559-how-to-add-wholesale-price-of-an-item-in-mybillbook),
  [party pricing](https://knowledge.mybillbook.in/articles/3297679-how-to-use-party-wise-item-prices).
  These sources do not establish combined precedence, threshold equality,
  alternate-unit thresholds or price-history rules.
- Pending: wholesale/party-specific price storage and CRUD, synthetic precedence
  tests and automatic selection; historical invoice price lookup; frontend and
  offline adapters; persistent drafts; actual printed output. Preview supports
  regular/batch rates and explicit overrides and warns if unsupported pricing
  toggles are enabled. Fixed preset discount per line is a POS rule, not newly
  verified reference behavior. Full reference parity is not claimed.
- Verification: 130 API integration tests passed, zero skips, on disposable
  PostgreSQL. Preview tests prove unchanged financial/sync counts, tenant
  isolation, explicit-zero overrides, alternate-unit rates, preset discounts,
  before-tax priority, repeated-line overdraw, missing-device/state blockers,
  cross-godown duplicate serial rejection, shipping selection and posting parity.
  All 36 domain tests, 43 contract tests and 22 workspace typecheck/test/build
  tasks passed. Shared boundary checks passed. No migration is required. Temporary
  task logs were removed after recording the results; user-supplied captures
  were preserved. Wholesale/party-rate precedence remains unverified.

#### Wholesale / party pricing — 2026-11-27

- Implemented versioned per-item price books with wholesale configuration and
  party-specific rate CRUD. Shared contracts, typed client and Swagger expose
  GET/PATCH `/items/{id}/pricing` and PUT/DELETE
  `/items/{id}/pricing/parties/{partyId}`. Writes use owner checks, actor/request
  replay, optimistic versions, the business lock and atomic `item-pricing` sync.
  Read defaults are logical version 0. Migration 0022 adds tenant/item foreign
  keys and FORCE RLS. The item composite unique key is added before that FK;
  the initial migration attempt found the missing key and was corrected before
  any shared rollout. Endpoint integration details live in `docs/inventory.md`.
- Portable selection in `@pos/domain` feeds invoice preview: explicit override,
  party price, eligible wholesale, regular price. The relevant settings toggle
  controls each automatic source. Thresholds are per line in primary-unit
  thousandths and include equality. Preset item discounts follow price selection.
  Purchases continue using purchase rates. Posted financial snapshots and linked
  return amounts do not change when price records are edited. `priceSources`
  identifies preview provenance; it is not historical price-change reporting.
- Live Chrome research on synthetic REA Inventory QA Product (regular ₹20/PCS,
  1 PCS = 2 UNT): enabled Wholesale temporarily, saved ₹16 with minimum 3 PCS.
  At 3 PCS the draft showed Wholesale rate ₹16 and ₹48 total. Lowering to 2 PCS
  restored ₹20 and ₹40. Switching to UNT and selecting 3 UNT used ₹10 and ₹30;
  6 UNT qualified at ₹8 and ₹48. This verifies equality and converted-unit
  boundaries, despite UI help text saying “exceed”. No invoice was submitted.
- Party-price enabling produced “You cannot enable Party Wise Item Price since
  Batching is on”. Attempting to disable batching failed with “Please delete all
  the items with batches to disable batching”. The blocked changes were cancelled;
  existing batch items were not deleted or modified. Party/wholesale precedence
  could not be tested in that business; the later subham test below covers it.
- Restored the synthetic item's original no-wholesale configuration and verified
  its ₹20 sale / ₹0 purchase / With Tax / no GST / UNT defaults. Restored original
  Item Settings: batching, expiry alert and serial tracking on, 30 expiry days,
  wholesale and party pricing off, MRP and MRP discount off; reopened to verify.
  Existing unsaved user invoice tab was preserved. Findings are UI observations,
  not a new network recording; no retained raw capture is claimed.
- Explicit POS boundaries: party price beats wholesale, zero prices are allowed,
  fixed preset discounts are per line, at most 500 party entries per item, and
  advanced price books are supported on non-batched items even if the business
  also uses batching. Batched items retain batch defaults; their advanced-price
  additions/changes are rejected while dormant rates can be cleared. POS does
  not copy the reference business-wide batching/party-pricing incompatibility.
- Follow-up in the user-authorized **subham** test business: enabled wholesale
  and party pricing with batching off. Created REA Pricing QA 20261127 (regular
  ₹100, wholesale ₹80 at 3 PCS, 10% preset discount, 10 PCS opening stock) and
  REA Pricing QA Customer (no phone/email, zero opening balance). Saved its ₹90
  party price and reopened the editor to verify persistence. A fresh invoice
  line added at 3 PCS selected ₹90, discount ₹27 and total ₹243; changing to
  4 PCS retained ₹90, discount ₹36 and total ₹324 after recalculation. This
  verifies party-over-wholesale precedence and percentage discount application
  for this tax-free primary-unit case. Both drafts were discarded; no invoice
  was posted. Labelled fixtures and the two pricing toggles remain in subham.
  This is UI evidence, not a captured API contract. Manual-rate/quantity edits
  showed asynchronous repricing and are not claimed as reference parity.
- Pending: reference party update/removal, tax-flag and manual-override behavior,
  combined batching/advanced pricing, repeated-line
  wholesale behavior, service/serial pricing parity, price history, client/offline
  adapters. Do not claim complete parity.
- Verification: all 134 API integration tests passed with zero skips on
  disposable PostgreSQL. Migration 0022 was applied by the normal runner and
  safely rerun. Tests prove composite tenant/item ownership, FORCE RLS without
  tenant context, logical defaults without writes, optimistic concurrency,
  actor/request replay, atomic sync rollback, metadata deletion/clearing and
  cleanup after tracking-mode changes. The cleanup guard was corrected to
  compare price fields rather than JSON key order. Preview/post/return tests
  cover feature toggles, inclusive primary/secondary thresholds, explicit zero
  overrides and unchanged old invoice amounts after rate edits. All 37 domain
  tests, 44 contract tests and 22 workspace typecheck/test/build tasks passed.
  The existing desktop test command still has no tests. Shared Neon has not
  received 0022; apply it before deploying/using these endpoints there. Temporary
  task logs were removed after recording results; original user captures remain.

- Rollout verification on 2026-11-27: the full 134-test API integration suite
  passed on an isolated Neon clone with zero failures or skips. Migration 0022
  applied exactly once and safely reran on both clone and shared Neon; all
  24 pre-existing journal entries were preserved. Shared `pnpm neon:check`
  passed with TLS, restricted `pos_app`, 25 FORCE-RLS tables, a rolled-back
  pooled write check and tenantless zero-row reads. Local API against shared
  Neon returned 200 for health, OpenAPI, pricing GET and invoice preview;
  unauthenticated pricing GET returned 401. No public API business records
  were written during that smoke check. All 22 workspace tasks passed.

The temporary item-pricing verification Neon clone was deleted and its removal
verified. Task-owned rollout scripts/logs were removed after consolidating the
results here; user-supplied captures were preserved.

### Transaction list discovery — 2026-11-27

Backend `GET /transactions` now supports literal number/saved-party-name search,
payment status and overdue filters, stable sorting and summaries before
pagination. Shared contracts/client and Swagger expose the same fields.
Cancelled totals are separate; settlement includes linked returns and active
payments even after the selected invoice date range. No migration is needed.
Frontend/web/mobile integration, invoice editing and item reports remain open.
See docs/transactions.md for the integration example and exact summary semantics.

Verification: all 135 backend database integration tests passed with zero skips
on disposable PostgreSQL, including global summaries, pagination, status/overdue
filters, literal search, stable sorting, saved party names, later allocations
and return/cancellation settlement, tenant isolation and Swagger parameters.
All 46 contract tests, 37 domain tests and 22 workspace typecheck/test/build
tasks passed. Shared-boundary and formatting checks passed. Shared Neon was
not changed; this feature requires no schema migration.

## Web API performance

2026-11-27. The user requested a complete audit of current web API calls and a
retained backend handoff. [Web API performance](web-api-performance.md) is the
canonical report, with endpoint coverage, request counts and freshness/access
limitations. No backend contracts or shared Neon data were changed; unrelated
teammate edits were preserved.

| Status | ID | Work |
| --- | --- | --- |
| [x] | WAPI-01 | **Frontend audit and implementation.** Current live routes, auth lifecycle and preview-only routes traced. Shared focus/freshness/retry policy; same-scope read batching without identity caching; response-based category/godown updates; targeted inventory/financial invalidation; shared invoice/barcode/settings caches; lazy Party definitions; balance ID-set reuse; definition/profile cache separation; in-flight-only unit activity reuse. Fast responses are delivered before slow batch siblings, while the lock waits for all work. |
| [ ] | WAPI-02 | **Acceptance and latency.** Synthetic browser and shared unit checks cover request counts, stale focus, sorting, saves, cache reuse, retry, keyboard/draft behavior and scope/failure handling. Live backend latency/load, all screen-reader/device cases and packaged Windows remain unverified. Full workspace typecheck retains unrelated OnlineOrderQuotation optional selectedId and SalesInvoices ES2022/toSorted failures. Backend database tests skip without an explicit test database. |
| [ ] | WAPI-03 | **BE bulk party balances.** GET /parties/{id}/balance still requires N calls for N visible parties. Design bounded bulk/snapshot reads and aggregate semantics without storing derived balances. |
| [ ] | WAPI-04 | **BE warehouse stock.** GET /inventory/balances and /inventory/batches are per item. Design a paged warehouse-stock read to replace catalogue-wide fan-out; preserve batches, snapshots and RLS. |
| [ ] | WAPI-05 | **BE catalogue scale.** GET /inventory/items has no paging/search/projection contract. Add bounded query semantics and inspect real database plans before choosing optimizations. |
| [ ] | WAPI-06 | **BE item retry contract.** POST/PATCH/DELETE /items lack complete replay/lookup support for multi-step creation recovery. Consider GET /items/{id} and reviewed replay-safe mutations; preserve INVENTORY-WEB-03 ownership/security decisions. |
| [ ] | WAPI-07 | **BE verified response scope.** Evaluate response/session metadata that can safely eliminate a separate /account/me preflight. Do not weaken live membership or session-epoch enforcement. |
| [ ] | WAPI-08 | **BE timing and cache policy.** Instrument request/DB cost for catalogue, warehouse and financial reads; review private version/ETag and sensitive inventory/items cache directives. No production bottleneck/index claim is verified. Evaluate existing /sync/pull before proposing new polling APIs. |
| [x] | WAPI-09 | **Second pass over mutation paths.** The first audit missed normal Party edit-save invalidating detail/bank/all balances. Save commands now return confirmed snapshots and bank/opening flags; plain edits hydrate editor/detail caches and revalidate only list/filter membership. Consecutive edits use the returned version. Definition writes update cache from confirmed responses, multi-field saves share a scope check, archive/restore stop blind detail/bank invalidation, and cancelling an item editor no longer refetches the invoice catalogue. Bank/opening/version and incomplete-save recovery reads remain. Report rewritten in simple Hinglish. |
| [ ] | WAPI-10 | **BE bank acknowledgement.** Evaluate adding confirmed updatedAt alongside version to the sanitized PATCH /parties/{id}/bank-details acknowledgement so known profile/input state can be updated without extra reads. Preserve private-bank replay/sync restrictions. |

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
- [ ] STAFF-NAV-02: Attendance/payroll now has the session UI under STAFF-UI-01.
  Live payroll integration and the reference Activity screen remain unconnected;
  see STAFF-UI-02..05.

### Staff attendance and payroll UI — 2026-11-28

See [Staff attendance UI](staff-attendance.md) for the current routes, connections
and screenshot provenance. This is UI preview work, with no financial or
membership API changes.

- [x] STAFF-UI-01: Shared first-visit empty state, zero summaries, Add Staff form,
  populated/filtered lists, staff details/edit/deactivation, attendance codes,
  same-day check-in/out, overtime draft, settings and payment draft/history.
  Web route is connected; Manage Users remains in Settings too.
  Shared schemas infer draft types and shared domain helpers handle paise.
- [ ] STAFF-UI-02: Durable scoped adapter/API integration for employees, enrollment,
  attendance, settings and payments. The current screen is visibly session-only;
  reload/navigation/business switch resets its React state. Existing Manage Users
  membership/roles are not mapped to payroll staff. Not-added-to-attendance
  enrollment requires a reviewed shared identity contract.
- [ ] STAFF-UI-03: Payroll salary accrual/proration, last-month dues, cycle rules,
  overtime pay, expense posting, payment corrections and permissions remain
  unimplemented. Preview balances include only opening balances less preview
  payments. No ledger or expense entry is created and no money is transferred.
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
