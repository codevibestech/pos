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

- [ ] **ONLINE-01.1** Map the existing merchant and shopper screens to the live API. The screens are present in the web redesign merged into main and currently use local preview callbacks.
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

### Step 3 — Bring orders into the merchant inbox

- [x] **ONLINE-04.1** Persist the online source and immutable line, customer and address snapshots. Keep the internal ID and quotation number distinct. Keep the online quotation as its own non-posting source until the broader quotation workflow tracked under FLOW-01 and LINK-01 is implemented.
- [x] **ONLINE-04.2** Add the paginated merchant list and detail routes. Support India-calendar date bounds, stable sorting and search by quotation number, recipient and mobile number.
- [x] **ONLINE-04.3** Add owner and manager reads, owner-only actions, open order cancellation, advisory expiry and a permanent invoice link after conversion.
- [ ] **ONLINE-04.4** Wire the designed screens to the typed client after locating their source.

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
- [ ] **ONLINE-07.3** Run the designed UI through catalogue publication, password sign-in, checkout, quotation search and invoice conversion.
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

- The web redesign merged into main includes the merchant and storefront UI.
  Both still use local preview data, and the storefront preview uses OTP. The
  password-based API includes `client.storefront.orders(slug, shopperToken,
  { page, perPage })` for live Past Orders. Live UI wiring and acceptance remain
  open.
- Phone verification and account recovery are future work. Current checkout
  follows the requested password flow.
- Automatic UPI settlement and refunds require a payment provider or a verified
  reconciliation integration. The current flow supports merchant-recorded receipts.
- MRP display, logistics, notifications, rich media and offline ordering are
  follow-up scope.
