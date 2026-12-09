# Online Orders and Online Store

**Reference review, 2026-11-29.** The merchant UI is already designed per the user.
The checked-out source and the available web redesign and integration refs show
the shared `/app/online-orders` navigation entry and the persisted
`showInOnlineStore` item setting. The initial checkout had no order views or live API adapter. The transaction contract has no quotation kind. Start by mapping the designed
screens to the proposed API before freezing field names or route shapes.

## Completed research and source review

- [x] **POS source review.** Confirmed the navigation entry and persisted item visibility flag, and checked the available refs for screens, adapters and APIs.
- [x] **Merchant inbox.** An enabled store showed its link, copy, View, Store Settings and share controls. The default range was Last 365 Days. The grid showed date, quotation number, party, amount, status and payment mode. The sampled row was **Open** and **Cash on Delivery**. Searching its displayed quotation number under “Invoice No. & Party name” found it. An unmatched value returned the empty state. Mobile Number mode and Custom dates were visible.
- [x] **Order detail.** Clicking the order number opened the standard **Quotation/Estimate** preview with the same quotation number and Open status. It showed a quotation date and expiry date, bill-to and ship-to details, item quantities, prices and taxes, and a delivery charge line. Download PDF, Print PDF and **Convert to Invoice** were visible. The inspected order had no separate Accept or Cancel action on that screen.
- [x] **Invoice conversion.** Convert to Invoice opened an editable **Create Sales Invoice** form with a new invoice number, prefilled party, shipping and lines, payment fields, and separate Save. The quote was ₹4,015, but the draft showed ₹15. One line changed from 2 units to 0 while the other stayed at 1. The reason for the quantity change is unverified. Received was ₹0. The draft was exited without saving and the order still showed Open.
- [x] **General store settings.** Enable Online Store, editable URL slug, business phone visibility, tagline, online order policy, COD, UPI and bank selector, and store branding visibility. The UPI note says payment goes directly to the selected bank.
- [x] **Price and stock settings.** MRP display, wholesale pricing, minimum order amount, delivery charge, free delivery above a minimum, limiting orders to current inventory and hiding out-of-stock items. Settings were inspected without saving.
- [x] **Customer storefront.** The public catalogue had item search, category selection, units and prices, company details, basket and Account. Cart showed quantities, item amount, GST and total. The checkout sequence was **Cart → Delivery Address → Payment**. Checkout required mobile login/sign-up by OTP before progressing. The test basket item was removed afterward.

Sources are the signed-in [Online Orders screen](https://mybillbook.in/app/home/vouchers/online_orders),
its linked public storefront, the [store feature guide](https://mybillbook.in/s/features/online-store/),
[COD and UPI checkout guide](https://knowledge.mybillbook.in/en/help/articles/4491872-how-to-enable-upi-and-cod-payments-on-your-online),
and [quotation conversion guide](https://knowledge.mybillbook.in/articles/3570742-how-to-convert-a-quotation-to-a-sales-invoice-in).
The payment guide documents at least one mode and a bank account with UPI ID
for UPI. The quotation guide describes retaining the source and updating stock
on conversion. This review did not send an OTP, place an order, post an invoice
or save store settings. Exact address fields, post-save order status, customer
tracking and cancellation, party creation, expiry enforcement, stock timing for
web orders, thresholds and role or platform differences remain unverified.

## Working checklist

Check an implementation item after its exit criteria have been verified.
Checked items record completed research, source review or verified implementation.

### Step 0 — Finish reference research and map the present UI

- [x] **ONLINE-01.1** Map the existing merchant and shopper screens to the live API. Completed source/served-Swagger assessment on 2026-11-30; see the integration mapping below. This checks planning only, not live UI integration or reference parity.
- [ ] **ONLINE-01.2** Use a permitted fixture to verify post-OTP address fields, payment options, order submission and numbering, party matching, tracking and notifications.
- [ ] **ONLINE-01.3** Verify reference invoice save, resulting order status, expiry, stock timing, reversal/cancellation and any role or platform differences. Record unresolved cases as POS decisions.

### Step 1 — Publish the store and catalogue

- [x] **ONLINE-02.1** Add versioned catalogue publication and general, delivery and stock preferences. Verify merchant access, normalized slug uniqueness, version conflicts and retry behavior. Payment configuration is tracked in Steps 2 and 5.
- [x] **ONLINE-02.2** Return public-safe store, category and item data for active, eligible items. Reuse `showInOnlineStore` and support customer search. Verify disabled stores and hidden items are unavailable.
- [x] **ONLINE-02.3** Define the fulfilment stock source, retail/wholesale pricing, minimum order and free-delivery thresholds, and delivery-charge tax treatment. Enforce the stock-order limit and out-of-stock visibility independently.

### Step 2 — Sign in shoppers and submit orders

- [x] **ONLINE-03.1** Add store-scoped phone and password registration and sign-in, with rate limits and expiring sessions separate from merchant sign-in.
- [x] **ONLINE-03.2** Validate the shipping address, eligible items, units, quantities, payment mode and stock policy on the server. Use shared calculations for pricing, GST and delivery. Reject stale terms and let the shopper request an updated quote for review.
- [x] **ONLINE-03.3** Submit COD or UPI orders with replay protection. A successful checkout creates one order and one non-posting quotation, with no stock reservation, ledger entry or recorded payment.
- [x] **ONLINE-03.4** Scope public lookup and order data to the right tenant. Use composite tenant references and FORCE RLS. Prevent cross-store replay and keep private customer details out of public responses, logs and broad sync streams.
- [x] **ONLINE-03.5** Add shopper-authenticated `GET` and `PUT` profile APIs, the shared API-client methods, validation, persistence, retry protection and Swagger documentation. Profile saves do not change existing order snapshots.
- [x] **ONLINE-03.6** Verify shopper profile persistence, store and account isolation, retry behavior and invalid input over HTTP on an isolated Neon branch. Applied migration `0026` to shared Neon after verification.
- [x] **ONLINE-03.7** Connect the live storefront Profile and Delivery Address forms to the saved profile APIs. The frontend adapter test verifies the shopper token, save payload and profile read after recreating the adapter.

### Step 3 — Bring orders into the merchant inbox

- [x] **ONLINE-04.1** Persist the online source and immutable line, customer and address snapshots. Keep the internal ID and quotation number distinct. Keep the online quotation as its own non-posting source until the broader quotation workflow tracked under FLOW-01 and LINK-01 is implemented.
- [x] **ONLINE-04.2** Add the paginated merchant list and detail routes. Support India-calendar date bounds, stable sorting and search by quotation number, recipient and mobile number.
- [x] **ONLINE-04.3** Add owner and manager reads, owner-only actions, open order cancellation, advisory expiry and a permanent invoice link after conversion.
- [x] **ONLINE-04.4** Connect the available APIs to the shared screens and web adapters. Implemented 2026-12-01; the remaining UI/API gaps are ONORD-08..18 in the project backlog.

### Step 4 — Preview and post the sales invoice

- [x] **ONLINE-05.1** Let the merchant explicitly link or create a party, preserving checkout snapshots and existing party details. Default the invoice ship-to from the order and validate the place of supply.
- [x] **ONLINE-05.2** Reuse the existing invoice preview. Show original and proposed quantities, units, prices, taxes, charges and totals. Require explicit review of edits, surface affected lines and block posting when allocations are invalid or quantities would silently drop.
- [x] **ONLINE-05.3** Revalidate stock, including godown, batch and serial constraints, at posting. Lock the source and commit the invoice, unique conversion link, stock and ledger facts, replay record and sync in one transaction. A retry returns the linked invoice. A failed post leaves the quotation open.

### Step 5 — Record collection and plan follow-up payment work

- [x] **ONLINE-06.1** Use existing Payment In and allocation when COD funds are received. Keep payment progress separate from invoice and fulfilment status, and verify a retried receipt cannot post twice.
- [x] **ONLINE-06.2** Add UPI account selection and a static payee QR. Confirm actual receipt through Payment In.
- [ ] **ONLINE-06.3** Track logistics, notifications, rich media and offline ordering as follow-up scope once their dependencies are ready.
- [ ] **ONLINE-06.4** Connect automated UPI confirmation and refunds after choosing a provider.

### Step 6 — Verify before release

- [x] **ONLINE-07.1** Add shared schemas, routes and typed client methods. Update Swagger in the same change as each endpoint and verify documented fields, permissions, workflows, errors and examples against actual behavior.
- [x] **ONLINE-07.2** Run shared checks and disposable PostgreSQL integration tests. Cover tenant isolation, unpublished stores, hidden items, shopper/merchant token separation, delivery thresholds, address/GST, stale pricing, stock and rollback on failed posting.
- [ ] **ONLINE-07.3** Complete disposable-database UI acceptance. Thirty-two synthetic browser scenarios passed for Online Orders, invoice regression and preview storefront compatibility on 2026-12-01. This is not a new database-backed financial or reference-parity verification; Docker was unavailable.
- [x] **ONLINE-07.4** Race two conversion attempts. Verify one invoice, one set of stock and ledger effects, and a stable source link. Record one COD receipt and verify retries leave the balance unchanged.

## Current backend scope

The checkout creates one immutable, non-posting online quotation. Its display
number is scoped to the business. `open` awaits merchant action, `invoiced`
keeps the permanent link to the posted invoice, and `cancelled` ends an open
order. The quotation expiry is advisory and displayed as 30 days from the
order date. Invoice posting always rechecks stock and the latest order state.
Invoice reversals and returns use the existing transaction workflow. The
historical order keeps its invoice link after reversal.

Checkout uses store-scoped phone and password accounts. The current flow does
not verify phone ownership. Shopper sessions expire after one hour and grant
no merchant access. Owners and managers can read customer data in their own
business. Only the current owner can cancel or invoice an order. A registered
merchant device supplies the invoice number.

The server uses published primary-unit retail rates or an eligible wholesale
tier when the owner enables it. It checks Main Godown availability according
to the stock policy and excludes archived or expired batches when checking
checkout stock. Minimum and free-delivery thresholds use the merchandise
amount including tax before delivery, with inclusive boundaries. Delivery
charges use the owner's configured GST rate. Checkout reserves no stock.
At invoicing, review the original quote beside the proposed invoice. If
merchant edits or stock changes invalidate the preview, refresh it and review
again. The original checkout shipping address is preserved through invoice
corrections.

The merchant records actual COD or reconciled UPI collection via Payment In.
UPI uses the saved merchant payee and a static QR. The shopper sees the order
amount, and the merchant sees the original bank account reference. No funds
are treated as collected until the merchant records them. Track settlement
through the linked invoice.

The typed client exposes `onlineStore`, `storefront` and `onlineOrders`.
Migrations `0024_online_store` and `0025_online_orders` add settings and
order records with forced tenant isolation. Order sync events contain only
lifecycle and invoice link data.

On 2026-11-30, both migrations were applied twice on an isolated Neon branch
and then applied to shared Neon. Each checksum matched once in the shared
journal, and the 26 previous entries were preserved. Shared verification
passed for the restricted role, TLS, 30 FORCE-RLS tables, tenantless reads
and the order-history trigger. API health and Swagger returned HTTP 200,
including all 13 documented Online Store and Online Orders operations.
The checkout-to-payment workflow was exercised on the isolated branch.
All 150 disposable PostgreSQL integration tests and all 22 workspace
typecheck, test and build tasks passed. The isolated branch was removed.
Live UI acceptance is tracked separately above.

## API workflow

| Method and path | Workflow and data to carry forward |
| --- | --- |
| `GET /businesses/current/online-store`, `PATCH /businesses/current/online-store` | Load the store and its version. The owner sends the last version as `baseVersion`, a new mutation UUID and only the settings that changed. Use the saved slug to open the storefront. |
| `GET /storefronts/{slug}/catalog` | Public catalogue. Use returned item IDs, primary units and available payment methods for checkout. Keep search and category filters when following `nextOffset`. |
| `POST /storefronts/{slug}/auth/register`, `POST /storefronts/{slug}/auth/login` | Send the shopper phone and password. Use the resulting shop-specific access token as `Authorization: Bearer <token>` on checkout and tracking. Sign in again after expiry. |
| `GET /storefronts/{slug}/profile`, `PUT /storefronts/{slug}/profile` | Read the saved delivery profile or replace it for the signed-in shopper in that store. The profile has name, street address, state code, city and six-digit PIN code. The phone is returned from the account and cannot be edited here. Reuse the same mutation UUID and body if a save response is lost. |
| `POST /storefronts/{slug}/checkout/quote`, `POST /storefronts/{slug}/orders` | Quote the basket, delivery address and payment method. Show the calculated terms. Submit the identical checkout fields, quote token and new mutation UUID. Follow a stale quote error by requesting fresh terms. |
| `GET /storefronts/{slug}/orders?page=1&perPage=25` | Load Past Orders with the shopper token. Render `orders`, then use `page`, `perPage` and `total` for pagination. Use `itemCount` for the line count and `paymentMethod` for the payment label. Send the row’s `id` to the order detail endpoint. |
| `GET /storefronts/{slug}/orders/{id}` | Track a shopper's own order using the ID from submission and the shopper token. Access is scoped to the published store. |
| `GET /online-orders`, `GET /online-orders/{id}` | Use the selected-business token of an owner or manager. Search or filter the inbox, then load the order's checkout snapshot and version by ID. |
| `POST /online-orders/{id}/cancel` | The current owner sends the current version, a mutation UUID and a reason. The order must be open. |
| `POST /online-orders/{id}/invoice-preview`, `POST /online-orders/{id}/invoice` | Select or create an active party. Preview the proposed sales draft and show it with the original quote. Fix blocking issues. Post the same draft and version with the review token, device-series number and a new mutation UUID. Use the returned invoice ID for subsequent settlement. |
| `POST /transactions/payments`, `GET /transactions/{id}` | Record and allocate actual collections to the invoice using the existing Payment In API. Use invoice detail as the source for remaining amount, reversal and settlement status. |

Swagger documents input and response fields and provides examples for COD,
UPI, cancellation, blocked preview and successful conversion. For errors,
handle the server's `error.code` and show `error.message` when available.
Validation returns `error.issues`, with a code, field path, message and any
rule-specific details. Keep the original mutation UUID and exact payload after
an uncertain write. A changed request needs a new mutation UUID.

## Release boundaries

- Web merchant routes and `/store/:slug` now use the existing live APIs. Explicit
  `/preview/online-orders` and `/preview/store/:slug` routes retain separate demo
  data, carts and OTP sessions. Desktop's platform adapter remains unchanged.
- Web Account → Past Orders uses `client.storefront.orders(slug, shopperToken,
  { page, perPage })` for the signed-in shopper's order history in that store.
  The list includes cancelled orders. Order Details loads the selected order's
  current summary and any UPI instructions using its ID from the list.
- Phone verification and account recovery are future work. Current checkout
  follows the requested password flow.
- Automatic UPI settlement and refunds require a payment provider or a verified
  reconciliation integration. The current flow supports merchant-recorded receipts.
- MRP display, logistics, notifications, rich media and offline ordering are
  follow-up scope.

## Web integration — 2026-12-01

The shared live mappings are in `packages/ui/src/workspace/online-orders/live.ts`.
Web injects the selected-business session controller for merchant operations and
a separate anonymous API client plus store-scoped shopper token for checkout.
No merchant token or refresh is used by shopper requests. The implementation does
not change API routes, schemas, migrations, ledger rules or deployed database data.

- Merchant settings load/save use current versions and only changed API fields.
  Saved delivery GST is retained. UPI selects active bank metadata. Store phone
  is read from the business profile; phone overrides, branding and MRP controls
  explain their missing persistence. Live taglines use the API's 160-character limit.
- Inbox search/date/page requests use server filtering and offsets. String
  quotation numbers, status, payment method and invoice links retain their real
  values. Totals are labelled unavailable; ascending sort is unavailable rather
  than sorting one server page. Row details load on demand.
- The inbox requests orders and store settings. The quotation also reads the
  business phone independently, so its arrival leaves the order and settings
  results in place. Matching pending reads share one request within the selected
  business adapter. A refresh after settlement sends a fresh request.
- Public catalogue uses server category/name search and Load more. It shows
  loaded counts, tier thresholds and tax-inclusive display prices. Boolean
  availability never becomes an invented stock quantity. Failed live reads
  never fall back to preview items.
- Password Sign in/Create account use the shared auth schemas, normalized phone
  and a one-hour store session. Credentials are never stored as drafts or sent
  from an exit prompt. Local logout clears this tab, without claiming revocation.
- Cart → Address → Payment retains a clearly labelled shared-calculator estimate.
  City, state and six-digit PIN are required. The address is held only in memory
  for this checkout; it is not an account-saved address and disappears on reload.
  Final COD/UPI confirmation requires a matching, unexpired server quote. Changed
  terms require review again. UPI uses the returned payee link/QR and never marks
  funds received. Known-order tracking reloads the available summary/status.
  Past Orders loads a page at a time and shows the order number, status, line
  count, total and payment method. Failed reads can be retried. An expired
  shopper session requires sign-in before showing order history again. Shopper
  detail still lacks the full shipping and item snapshots.
- Owner cancellation is a separate reason/version action that retains a cancelled
  quotation. Delete, Edit History, Edit, Duplicate, PDF and Print preserve their
  controls and explain the unavailable capability. Copy link identifies the URL
  as an authenticated merchant link. Document columns without original HSN/batch/date
  snapshots remain unavailable; policy is labelled current rather than presented
  as immutable checkout terms.
- Conversion reuses the invoice editor, real Parties, inventory allocation picker
  and registered-device numbering. It seeds the original quantity, price, GST,
  cess, inclusive mode and delivery charge into the actual draft, preserves
  checkout ship-to, and requires original/proposed preview approval. Missing
  original inventory items block conversion rather than silently disappearing.
  Posting sends the exact reviewed draft through `onlineOrders.invoice`, with
  the order version and review token. Inline payments are disabled; use the
  linked invoice's existing Payment In workflow for actual collection.

An explicitly submitted request is saved before sending, under a user/business
or slug-scoped recovery key and Web Lock. Ambiguous results retain the original
request, mutation UUID, version and tokens for explicit replay after reload.
This is recovery of an online attempt, not an offline posting queue. A definite
first rejection can unlock correction; a later rejection cannot erase an earlier
ambiguous attempt. Do not clear browser data to resolve an unconfirmed write.

Verification: shared boundaries and all 18 workspace typecheck/test tasks passed;
web and desktop builds passed. The 32 synthetic browser scenarios cover guarded
settings/conflicts, owner/manager behavior, password registration/login/expiry,
COD/UPI, changed terms, exact lost-response replay after reload, cancellation,
conversion and stale review, plus existing invoice allocation/payment/return and
preview-address regressions. Narrow screenshots were visually reviewed. Database
cases skipped without a disposable DB; Docker's daemon was unavailable. No shared
Neon or reference writes, commit or push were performed. Task screenshots and
Playwright output remain under ignored `apps/web/test-results` because the existing
execution-policy cleanup block was respected; no alternative deletion was used.

2026-12-01 layout follow-up: corrected the shared label-selector conflict in store
sign-in/registration, kept required markers inline, and compacted the dialog.
Delivery address now scrolls its fields inside a constrained container above the
action footer, including the live city/PIN fields. All 19 targeted Online Orders
and preview-address browser cases passed, with screenshots visually checked at
desktop, mobile and short heights. Shared checks, workspace checks and affected
web/desktop builds passed. ONORD-19/20 retain the fixes and verification limits;
the existing ignored test-artifact cleanup restriction still applies.

## Current UI/API integration mapping — 2026-11-30

This table records the assessment before the 2026-12-01 implementation above.
It remains the baseline for gaps that the available APIs cannot close.
The user requested assessment and a plan before implementation. Treat the existing
merchant/storefront UI as the intended interaction baseline. Preserve its routes,
layout, fields and visible actions; report missing backend support instead of
silently deleting controls or simulating successful writes. The confirmed auth
exception is phone/password for live shoppers, replacing the demo OTP flow.
Implementation tasks and acceptance gates are in the single
[project backlog](project-backlog.md), ONORD-08..18. No application or API source
was changed during this assessment.

Readiness evidence: the running API returned HTTP 200 for `/openapi.json`, exposing
all 13 operations listed above. `/health` returned HTTP 200 with `ok: true` on a
second check after an initial short timeout. Source review covered route mounts,
generated Swagger descriptions/examples, shared schemas/client, services and
existing integration-test source. The 150 database tests mentioned above are the
backend's retained verification record; they were not rerun in this planning pass.
No shopper account, order, settings, invoice, receipt or shared database data was
created or changed.

### What maps directly, and what does not

| UI surface | API support and mapping | Gap / required integration behavior |
| --- | --- | --- |
| Create Store, URL, enable/disable | `onlineStore.current/patch`; UI `enabled` maps to `published`; UI slug maps to nullable top-level `slug`. First save uses version 0 and must supply a slug before publication. | UI currently invents a locally unique slug. Propose an editable candidate; server uniqueness is authoritative. Preserve the draft on a slug/version conflict. Never migrate browser demo stores into live businesses. |
| Settings save | UI sends full `values`; API expects `{mutationId, baseVersion, changes}` and returns `{onlineStore:{slug,published,version,values,...}}`. | Shared explicit mapping and changed-field PATCH; retain the identical request/mutation ID after uncertain results. Split settings reads from order-list reads so an order permission/error does not destroy the settings screen. |
| Phone, tagline, policy | `hidePhone` is the inverse of `showBusinessPhone`; `policy` maps to `orderPolicy`; empty tagline/policy map to null. API tagline limit is 160; UI allows 200. Public phone comes from the business profile. | The editable store-specific phone field has no matching persistence contract. Do not quietly PATCH the business contact from Store Settings. Backend must support the intended override or agree an explicit UI change. Align tagline validation without silently truncating input. |
| Branding and MRP | Current UI persists `branding`/`showMrp`, displays a branding footer and optional item `mrpPaise`. | API has no matching settings or public MRP value. Backend additions are needed to honor these existing controls. Do not claim these preferences were saved by dropping them from PATCH. Media remains deferred. |
| Wholesale, stock and thresholds | `showWholesale` maps to `wholesaleEnabled`; `stockOnly` to `limitOrdersToStock`; `minimumOrderPaise` to `minOrderPaise`; free-delivery enabled/amount map to nullable `freeDeliveryFromPaise`. `hideOutOfStock` and delivery amount have direct fields. | Load server values, including its default stock limit of true, rather than overwriting them with preview defaults. Wholesale includes minimum quantity and tax-inclusion metadata; do not display an unconditional sample discount. |
| COD and UPI settings | `cashOnDelivery` maps to `codEnabled`; UPI availability derives from an eligible `upiBankAccountId`. Existing bank metadata APIs can supply active UPI accounts. | UI only has a UPI boolean and COD checkout. Add the bank selector and actual UPI choice/instructions using existing APIs; this is mainly frontend work, not a missing UPI API. At least one valid payment mode is required when publishing. |
| Delivery pricing | API adds GST using `deliveryGstRateBp`; preview UI describes the delivery field as a final charge with no separate tax. | Financial meaning must be agreed before wiring. With ₹100 untaxed goods and ₹10 delivery, preview is ₹110; API with 18% delivery GST is ₹111.80. Verified with existing shared calculators. Preserve an existing delivery tax setting in unrelated PATCHes; never reset it to zero to match the screen. Both tested calculators preserve paise without automatic rupee rounding. |
| Checkout readiness | Checkout requires the merchant business state and the shopper shipping state to calculate GST. Publishing/catalogue availability alone does not establish checkout readiness. | Business creation permits a missing state elsewhere in POS. Surface the existing business-profile prerequisite before enabling checkout; do not guess the state or modify teammate-owned Business Settings as part of this integration. |
| Merchant inbox | API list provides quotation number as a string, date, customer name/phone, total, version, `open/invoiced/cancelled`, payment method and invoice link. | UI types currently force numeric number, `open` and COD and expect a full quote per list row. Use a proper live view model from list summaries; do not fetch a detail per row or coerce `ON-000001` to a number. Render actual status/payment and expiry/link in detail. |
| Inbox search/sort/pages | Map `search` to `q`; API accepts dates/status and `offset/limit`, returning `nextOffset`. UI has ascending/descending date sort and exact total/page controls. | API is newest-first only and has no total. Backend sort/total support is needed for the existing behavior. Page size 25 can be sent as `limit:25`; keep a cursor/offset stack for Previous. Do not sort just one page or invent global totals. |
| Public catalogue | `onlineStore.catalog` has server name search, category filter, pages and category metadata. Items map `salePricePaise`, nested category, tax data and optional wholesale tier to presentation. | UI searches name and description and shows global All/filtered counts; API search is name-only and has no counts. It returns `inStock`, not exact available quantity, while the UI uses a quantity cap. Request the required public-safe search/count/availability contract; never expose private inventory or pretend boolean stock is an exact quantity. |
| Shopper login | POST register/login return `{accessToken,expiresAt}`. Password registration is 8–128 characters; existing login accepts 1–128, preserving spaces. Ten-digit Indian phone input normalizes to +91. | Replace OTP/send/resend/mock-code UI with explicit Sign in/Create account and password fields in the same modal design. Store-scoped sessions expire after one hour; no shopper refresh, recovery or server logout operation exists. Local sign-out can clear this tab's session but cannot claim server revocation. Merchant tokens/refresh must never be used. Phone ownership is not verified. |
| Saved Profile / Delivery Address | Shopper-authenticated `GET /storefronts/{slug}/profile` returns the saved profile and phone. `PUT` takes a `mutationId` and a complete `profile` with `name`, `address`, `stateCode`, `city` and six-digit `pincode`. | The live storefront loads the saved address after sign-in and saves changes from Account → Profile and checkout. The sign-in phone is read-only. |
| Cart quote and submission | Live quote requires shopper Bearer, basket, full shipping and payment mode; returns quote, a ten-minute `quoteToken` and expiry. Submit sends the identical fields plus token/mutation UUID. Order ID is server-returned. | UI currently quotes a cart before login/address/payment and submits `{id,cart,expectedQuote,payment}`. It needs a real checkout state machine and new recovery schema. Preserve early cart summary via an agreed estimate capability or clearly labelled shared-calculator estimate; final confirmation uses the server quote after address/payment. Never auto-confirm changed terms. |
| Success, Past Orders and own detail | The live storefront uses the store-scoped list and fetches details on demand. GET by order ID returns summary, status and any UPI instructions. | Full shopper-safe item and address snapshots still require a detail contract. |
| Delete / Edit History | UI has recoverable preview deletion, hides the row from shopper Past Orders, and shows real local creation/deletion entries. API only cancels an open order using version/mutation/reason and retains it as cancelled. | Delete is not a synonym for cancel. Agree backend hide/archive/delete visibility semantics and an authorized lifecycle/history read. Keep immutable order/invoice facts. Do not fake an audit history or replace Delete with cancellation without an explicit decision. |
| Quotation Edit/Duplicate/PDF/Print/Share | Buttons exist, but Edit/Duplicate/PDF/Print are already preview placeholders. Share copies an authenticated merchant URL. | No corresponding quotation mutation/history/document delivery APIs exist. Retain visible controls with honest capability feedback; track implementation separately. PDF/Print may use an approved client renderer rather than needing server endpoints. A merchant URL is not a public customer document link. |
| Invoice conversion | Real `/invoice-preview` and `/invoice` exist, with current order version, review token and registered-device numbering. Existing Parties, inventory/allocation, invoice and Payment In APIs are reusable. | Current preview uses order ID as a fake party ID, displays original lines outside live invoice input, initializes charges/payments independently, and has no live save actions. A conversion-specific adapter must seed real lines/charges and real party selection, compare original versus proposed terms, retain stock allocations and route posting through the online-order endpoint. Simply enabling generic invoice Save would omit source linkage and can drop displayed lines/delivery. |

### Integration rules the implementation must preserve

- Keep `/app/home/vouchers/online_orders`, quotation view/history/create and the
  public `/store/:slug` route. Give demos an explicit preview namespace/client;
  never fall back to local preview when live API access fails. Preview View links,
  carts, tokens and pending writes must not cross into live namespaces.
- Use the existing `@pos/api-client` methods. Reusable validation/mappings and live
  presentation belong in common packages; web supplies session/storage/navigation.
  Keep existing preview schemas available for demos. Do not force live payloads
  through their numeric-number/open/COD-only validators.
- Use selected-business live-role enforcement: owner/manager order reads; current
  owner settings writes/cancel/conversion. Settings GET permits an active member.
  Replace hardcoded `canWrite` and use scoped query keys, independent read errors
  and targeted invalidation rather than refetching everything on tab focus.
- Checkout saves no stock reservation, invoice, ledger or payment. UPI instructions
  are not confirmation of funds. Record actual receipts with existing Payment In
  and allocation after conversion; inline conversion payments are forbidden by the
  online invoice schema (`payments: []`). Keep payment and order status separate.
  Use returned payee snapshots/instructions, including a null QR after conversion;
  do not keep showing a stale payment instruction from current store settings.
- Preserve exact pending requests before sends and replay them after timeout/503
  or reload. Do not generate a new mutation UUID/requote an ambiguous success.
  Definite `checkout_changed` requires fresh terms and explicit review; invoice
  draft/version/availability changes invalidate its fifteen-minute review token.
- Fetch/link or explicitly create the real party before conversion; do not infer
  party ownership from shopper phone or overwrite an existing party/address.
  Preserve the order ship-to, original prices/quantities/delivery and reviewed
  edits. Use actual invoice/device numbering; no guessed next sequence.

Remaining cross-layer work includes full shopper order detail with item and
delivery address snapshots, shopper password recovery and server-side sign-out,
store phone override, branding/MRP, catalogue counts/search/availability,
merchant sorting and totals, and order visibility and history. The live
storefront supports a saved shopper profile and paged Past Orders with
on-demand summaries. The cart shows an early estimate followed by the
server-reviewed total. Customer-facing delivery-tax presentation remains an
open decision. See ONORD-08..18 in the backlog for remaining work and release
tests.

## Desktop integration — 2026-12-09 (DWP-032–034)

Desktop now renders Web's shared Online Orders screens through its own routes
(`/app/home/vouchers/online_orders`, `…/general-settings`,
`/app/home/vouchers/quotation/view|history|create/:orderId`). No API endpoint or
database schema changed; desktop calls the existing merchant endpoints through one
named IPC bridge (`onlineStoreRequest`, contract `online-orders-desktop.ts`).

These choices were approved by the user before implementation:

- **Offline reads — cache last read.** Store settings, the order list, quotation
  details and bank accounts are read online and saved, encrypted, in the
  business's desktop workspace. When the PC is offline the screens show the last
  saved copy with "Offline: showing Online Orders saved <time>"; cancelling,
  converting and store-settings changes are disabled until it reconnects.
- **Uncertain writes — same as Web.** Store-settings saves, cancellations and
  conversions store their exact request before sending. If no reply arrives,
  Online Orders shows "Recover online-store action" with **Retry original
  action** and blocks a different online-store change until it is resolved.
  Offline billing is not blocked. The generic desktop online IPC refuses these
  writes, so they always go through recovery.
- **Conversion numbering — keep the number for the order.** Desktop converts
  with Web's server review-token flow (preview → review → post). The invoice
  number comes from this PC's registered device series, the same series offline
  invoices use: desktop holds the next number for the order before posting, and
  offline issuance skips held numbers. A definite rejection (for example "Preview
  and review it again") keeps the number for that order's retry. **Release
  number** on the quotation frees it only if no later number used the series;
  otherwise it stays as a skipped number. A changed financial year takes that
  year's series. A held number is released automatically once the order is
  invoiced or cancelled elsewhere (unless its own post is still unconfirmed).
  The posted invoice reaches the local workspace with the next download.
- **Store links — default browser.** View and Copy link use the root
  `DESKTOP_WEB_ORIGIN` (exposed to desktop as `VITE_WEB_ORIGIN`) +
  `/store/<slug>`, opened in the default browser. Without it the screen shows
  "Store web address not configured". Quotation Copy link shares the Web merchant
  address the same way. The desktop window opens only http(s) links externally.

Quotation edit history, quotation deletion, store branding and MRP display stay
unavailable, as on Web.
