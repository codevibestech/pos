# Transactions and party balances

The backend posts sales, purchases, their linked returns, Payment In and Payment
Out. It reuses invoice/line snapshots, stock movements, the signed party ledger,
mutation replay and the business sync counter. New immutable tables hold posted
transaction facts, payment allocations and cancellation records.

## API and shared client

All routes require a business-scoped access token. Current owners can write.
Active business members can read. Granular permissions remain deferred.

| Method and path                       | Shared client method                      |
| ------------------------------------- | ----------------------------------------- |
| POST `/transactions`                  | `transactions.create(input)`              |
| GET `/transactions`                   | `transactions.list(query)`                |
| GET `/transactions/{id}`              | `transactions.get(id)`                    |
| POST `/transactions/returns`          | `transactions.createReturn(input)`        |
| POST `/transactions/payments`         | `transactions.createPayment(input)`       |
| POST `/transactions/{id}/allocations` | `transactions.allocatePayment(id, input)` |
| POST `/transactions/{id}/cancel`      | `transactions.cancel(id, input)`          |
| GET `/parties/{id}/balance`           | `parties.balance(id, query)`              |
| GET `/parties/{id}/ledger`            | `parties.ledger(id, query)`               |
| POST `/parties/{id}/opening-entry`    | `parties.createOpeningEntry(id, input)`   |

Shared schemas/types are in `@pos/contracts`, calculations in `@pos/domain`,
and transport in `@pos/api-client`. Swagger `/docs` and `/openapi.json` expose
these same schemas outside production.

## How to choose `supplyType`

`supplyType` tells the server how to split GST. Compare the saved business state
with the saved party state.

| Value   | When to use it                             | GST fields to display       |
| ------- | ------------------------------------------ | --------------------------- |
| `intra` | Business and party are in the same state   | `cgstPaise` and `sgstPaise` |
| `inter` | Business and party are in different states | `igstPaise`                 |

When both states are saved, omit `supplyType` from `POST /transactions/preview`
and use the resolved `input.supplyType` for posting. If either state is missing,
preview returns `supply_type_required` and `canPost: false`. Ask the user to
confirm the tax split, then send the selected value and preview again.
`POST /transactions` always requires `supplyType` and returns HTTP 400 if the
value conflicts with the two saved states. Changing the shipping address does
not change which saved states this API compares.

For a ₹100.00 taxable line at 18%, an `intra` invoice shows ₹9.00 CGST and ₹9.00
SGST. An `inter` invoice shows ₹18.00 IGST. Use the server's returned amounts.

## Posting invoices and payments

Send client-generated UUIDs for transaction/line IDs and `mutationId`. Reuse the
same mutation for an identical retry. Changed content or another actor reusing
that mutation returns 409. A successful retry returns its original response,
which can predate later payments or cancellation. GET retrieves current status.

An invoice carries `kind` (`sale` or `purchase`), `partyId`, `number`, `date`,
`supplyType`, optional `dueDate`, `lines`, optional `roundOff` and `payments`.
Each line supplies `id`, active `itemId`, `qtyMilli`, `ratePaise`, `gstRateBp`,
optional `cessRateBp`, `discountPaise` and `rateIsInclusive`. Quantities have
three decimal places, rates are basis points, and money is integer paise.
The server calculates totals and snapshots party identity/address and item
name/HSN/unit. Later master-data edits do not rewrite those documents.
Null due date means no due date. The UI can calculate a proposed date from the party credit period.

Invoice documents require a registered device in the session. Keep the existing
client-assigned `INV/{counter}/{financialYear}/{serial}` series, shared across
sales, purchases and returns, with unique numbers and at least four serial
digits. Number allocation stays on the device. Online adapters also need a
registered device and durable counter. Transaction dates use India calendar
YYYY-MM-DD and cannot be future dates. Invoice issue dates are stored separately
from ingestion timestamps. Legacy invoices retain a nullable unknown issue date.

A payment component has positive `amountPaise`, `mode` and optional
`bankAccountId`. Cash requires null bank account. Bank, UPI and cheque require
an active business bank account. Initial split payments cannot exceed the
invoice total. Record excess as a standalone advance. Modes record bookkeeping
metadata and do not execute transfers or confirm provider settlement.

Standalone payments use `kind` (`payment-in` or `payment-out`), `partyId`,
`number`, `date`, `payments`, and optional `allocations`. Allocation rows contain
`transactionId` and positive `amountPaise`. Payment In allocates to sales and
Payment Out to purchases of the same party. Each allocation is capped by the
invoice's current pending amount and the payment's remaining unallocated amount.
Later allocations can consume advances. Allocating changes settlement but does
not post the money to the party ledger a second time. Cancelling the payment
makes its allocations inactive and reopens the affected invoices.

## Resolve and preview an invoice

`POST /transactions/preview` / `client.transactions.preview(input)` resolves a
complete sales or purchase draft without saving it, allocating a number, emitting
sync events or reserving stock. It is current-owner only and uses the same invoice
preparation, tax calculations, payment and credit-limit checks as posting.

Supply client-generated invoice `id`, `partyId`, `kind`, `date` and line `id`,
`itemId`, `qtyMilli`. Unlike posting, omit `number` and `mutationId`. Line prices,
GST/cess, tax-inclusivity and discounts may be omitted for catalogue defaults.
Explicit overrides, including zero prices and zero discounts, are retained.

```ts
const preview = await client.transactions.preview({
  id: invoiceId,
  partyId,
  kind: "sale",
  date: "2026-11-26",
  lines: [{ id: lineId, itemId, qtyMilli: 1000 }],
});
// Show preview.invoice.totals, preview.issues and preview.warnings.
// After resolving blockers, assign the real device series number and mutation:
await client.transactions.create({ ...preview.input, number, mutationId });
```

The response contains normalized `input` for posting, an `invoice` candidate with
snapshots/totals, party billing/shipping data, balance as of the draft date, credit
limit, suggested due date, invoice settings/version, resolved document terms,
bank selectors, and item/batch/serial balances by godown. Existing item, godown,
batch and serial endpoints supply picker data before calling preview. Complete
tracked-item selections are required; this endpoint is not a persisted draft or
an empty-form bootstrap endpoint.

Regular prices are the fallback. Selected batches supply their own default rate
and tax-inclusivity; ambiguous mixed-batch defaults need explicit overrides.
Alternative-unit rates convert the primary-unit catalogue price using integer
arithmetic. Sale presets apply percentage discounts to the line gross, or a flat
fixed amount per line (POS policy); purchases do not inherit sales discounts.
Before-tax invoice discounts suppress preset item discounts. Explicit conflicting
item discounts still fail shared validation. Default selection rules are portable
in `@pos/domain`, so offline adapters can reuse them without calling the API.

See [how to choose `supplyType`](#how-to-choose-supplytype) for the GST split.
Due date remains opt-in:
`suggestedDueDate` uses the party's credit period, while input `dueDate` defaults
to null. Pass the suggested date explicitly to use it. The selected shipping
address defaults to the party's saved default, or send `shippingAddressId: null`
to use billing details. An explicit ID must belong to the party. Posting saves
`shippingAddressSnapshot`; later party changes do not alter that document.

`canPost` is false for stock overdraw, archived godowns, backdated allocations,
duplicate serials, receipt serials already in stock, a missing device or an
unconfirmed supply type. Demand is combined across repeated item lines. Schema,
selection, payment and credit-limit errors use normal HTTP 400/409 responses.
Preview cannot guarantee a later post: the real series number, permissions,
prices, master data and available stock may change; posting revalidates them.
Preview's normalized plain-product lines explicitly allocate Main Godown, so
its stock checks also apply when that input is posted.

Wholesale and party-specific rates are now stored by the versioned Items pricing
APIs; see `docs/inventory.md`. Their Item Settings toggles control automatic
selection for non-batched sales. Explicit line rates take priority; otherwise
POS chooses the matching party rate, eligible wholesale rate, then regular price.
Party precedence over wholesale was UI-verified in subham for primary units
without GST; wider tax/override parity remains in the backlog.
Wholesale thresholds compare each line's primary-unit quantity and include the
minimum itself. Batched items retain their batch defaults. `priceSources` in the
preview response lists the chosen source and price-book version per line.

UI preferences are returned for presentation, not treated as new tax or stock
rules. Rendering, frontend wiring, saved drafts and offline integration remain
separate work. Preview and shipping snapshots need no schema migration; the
pricing records require migration `0022_item_pricing`.

## Web Sales Invoices integration — 2026-11-28

The web list now passes search, payment status, overdue, date range, amount/date
sorting and page controls to `GET /transactions?kind=sale`. Cards use the server's
full-match summary. Settlement includes returns as well as payments, so it is
labelled **Settled**, not cash received. Sample invoices, their toggle and
detail/editor fallbacks have been removed. Empty lists show no invoices.

Create/duplicate uses the existing shared editor and typed client. Services,
plain products, batch/godown splits, serial selections and alternative selling
units are supported. Stock allocation quantities remain in the primary unit;
alternative-unit quantities must convert exactly to those allocations before
preview. Catalogue price/tax/discount defaults remain omitted unless the user
overrides them, so preview can resolve party/wholesale/batch pricing correctly.
Zero overrides survive. Duplicate copies saved item inputs; invoice-level
discounts, charges and payments start empty and must be reviewed.

Preview is an explicit action, not a request on every keystroke. An unchanged
successful preview is reused by Save. Changing party, date, shipping, line
inputs, notes, payment or pricing adjustments invalidates it. Stock/device
blockers prevent posting; posting still performs the final backend checks.
The preview displays server line amounts and tax totals. The editable table's
catalogue estimate is explicitly labelled and is not the payable total.
The preview is not a print/PDF or a persisted draft.

Save and Save & New share duplicate-submission protection, as does F7. Success
navigates to the confirmed invoice; Save & New starts a fresh identity. Owner
checks and current actor/business checks remain at the command boundary.
Money/quantity input uses shared exact scaling; extra decimal places are rejected
rather than silently rounded. Invalid drafts, future dates, conflicting rounding,
discounts, missing accounts and failed requests remain editable/retryable.
Backend validation issues are displayed with their field paths.

The browser registers a separate persistent device only after an explicit action,
through the existing auth switch operation. Invoice numbers use that device's
backend-issued counter and the document's financial year. **Sequence entry is
manual:** there is no trusted next-sequence/recovery API. The UI does not guess
from the current list page or introduce central numbering. Concurrent number
conflicts are rejected by the backend and remain correctable in the draft.

The detail's Record Payment In creates a new payment with an allocation to this
invoice. Positive amount, remaining balance, date, mode and account are validated.
This records bookkeeping, not a transfer. It does not consume an existing advance.
The linked Credit Note action posts original source-line IDs, selected return
quantities, split original allocations and original serials. Final return amounts
and remaining returnable quantities are checked by the backend. The source read
contains original quantities, so the return editor explicitly warns that earlier
returns can reduce availability; it does not present those quantities as a fresh
remaining balance or invent a refund estimate.

Unconfirmed online create/payment/return attempts are persisted **before** POST
in actor/business-scoped browser storage and serialized with Web Locks. They are
manual recovery records, not offline drafts or an automatic upload queue. A lost
response locks editing; retry and reopen use the exact original IDs, mutation and
payload. Confirmed success clears the record. A definite rejection of the first
attempt permits correction; a later permission/error response cannot disprove a
previous ambiguous commit, so that recovery record is retained. Storage failure
prevents sending a new write. Clearing browser data loses this recovery aid.

Catalogue/categories/godowns and payment accounts reuse scoped query caches.
Financial writes invalidate sales, balances and affected stock caches, including
batch/serial pickers, without refreshing unrelated settings/categories. Detail
uses the confirmed create/cancel response. Payment/return needs one source detail
refresh because its mutation response describes the new document. Locations and
availability start together under one scope check when their catalogue is warm.
No focus-based reload or background financial POST retry loop was introduced.
Existing auth refresh retries retain the original request identity.

The subsequent layout follow-up aligns invoice number/date controls at 40px,
keeps the prefix inline, stacks footer captions and groups split payments in
responsive cards. A single payment is labelled Amount received / Payment method;
only multiple splits show numbered section headings. Desktop/mobile geometry,
label behavior and lazy payment-account reads passed targeted browser checks;
financial payloads and API behavior are unchanged.

The linked Credit Note UI also reuses the original invoice-style view instead
of a separate simplified screen. Bill To/Ship To, original item columns, invoice
link, edit/preview toolbar and footer remain. The return controller supplies
notes, quantity/allocation/serial controls and guarded save/recovery callbacks.
Original invoice amounts are labelled; final return totals still require the
backend contract below. Desktop/mobile partial-save and UI checks passed with
the regular invoice regressions (five targeted browser cases), all 18 workspace
checks, shared boundaries and web build. Temporary visual captures were removed.

### Backend handoff: missing contracts and reasons

These are proposals, **not existing endpoints**. Keep append-only accounting and
device numbering when designing them; frontend integration did not change API code.

| Current endpoint / gap | Needed contract and reason |
| --- | --- |
| `POST /transactions`, device session has counter but no sequence metadata | A device/financial-year sequence high-water/recovery read. Manual sequence entry is currently necessary; the last visible sales page cannot identify numbers used by purchases/returns or another browser tab. This must not renumber issued documents centrally. |
| `GET /transactions/{id}` + `POST /transactions/returns` | A returnable-lines read and return preview, e.g. proposed `GET /transactions/{id}/returnable` and `POST /transactions/returns/preview`. Return editor needs remaining quantities, allocations/serials and exact original-price refund after earlier returns, discounts and rounding without paging through all party history. |
| `GET /transactions/{id}` | A linked settlements/history read with payment IDs, allocation dates, returns and cancellations. Current detail exposes initial payment components and aggregate settlement, not the complete later payment history. |
| `POST /transactions` / `POST /transactions/preview` | Approved per-document terms, display bank/QR and signature/line-text snapshot contract if these existing UI controls should be saved. Current payload has no such override fields; controls remain visible with explanations. Saved Invoice Settings and master-data HSN are not per-document overrides. |
| Posted invoice Edit / Edit History | A reviewed append-only correction/reissue and history contract. There is no invoice update API; never solve this by mutating ledger/invoice rows or pretending Save succeeded. |
| PDF, thermal, sharing, bulk export, e-invoice/e-way actions | Document-generation/export and applicable fiscal workflows are separate. No matching Sales Invoice API was found; these actions remain unavailable. A screen preview is not an exported legal document. |
| Ambiguous mutation recovery | An actor-bound mutation-result/status read would allow recovery/status confirmation without resending POST and help resolve a revoked-role/rejected replay. Current frontend conservatively retains the original attempt until confirmed. |

### Frontend work that is not a backend gap

Existing-advance selection/allocation UI (`POST /transactions/{id}/allocations`),
complete linked payment history presentation, quick-settings persistence,
standalone credit notes, local Online Store preview conversion and document printing/export remain separate work. The
backend already supports advance allocation; it must not be requested as a new
API. Desktop/mobile adapters and live database/physical print verification are
also separate. Web tests use synthetic contract-valid HTTP responses; no shared
Neon invoice, payment or return was created for this integration.
Run the matching backend migrations (including item pricing `0022`) through the
backend team's normal rollout before using its pricing paths. This frontend pass
did not apply database migrations or verify production financial writes.

Verification: the full 36-scenario browser suite passed, covering the API audit,
invoice create/preview/retry/recovery, fresh Save & New identities, linked payment
and partial return, all tracking modes, alternative units, non-owner actions and
1280px/390px layouts. After the final stock-read grouping change, all four affected
product/tracking/unit tests passed with the one-scope-check budget. All 18
workspace typecheck/test tasks, the web production build and shared-code checks
passed. Database integration cases still skip without an explicit disposable
database. Temporary browser screenshots were inspected and removed with the
last-run diagnostics; original user screenshots were preserved. No live latency,
screen-reader completeness or deployed accounting-write claim is made.

## Invoice discounts, charges and rounding

Sales and purchases accept optional `invoiceDiscount`, `additionalCharges` and
`manualRoundOffPaise` on the existing POST `/transactions`. The typed client
`transactions.create` uses the same shared validation as Swagger and the API.
Clients can preview using `calcInvoiceWithPricing` from `@pos/domain`; supply the
same integer values sent to the server. Existing `calcInvoice` behavior and
historical documents without pricing metadata remain supported.

```ts
await client.transactions.create({
  ...invoiceInput,
  invoiceDiscount: {
    timing: "after-tax", // or "before-tax"
    type: "percentage",
    rateBp: 1000, // 10%; alternatively type: "amount", amountPaise: 2466
  },
  additionalCharges: [
    {
      id: chargeId, // client-generated UUID, unique within this invoice
      name: "Delivery",
      amountPaise: 2000,
      gstRateBp: 1800,
      cessRateBp: 0,
    },
  ],
  roundOff: true,
});
```

- Before-tax discounts use the sum of item taxable values, excluding charges.
  They reduce each line's taxable value and recalculate GST/cess at its saved
  rates. Send zero item `discountPaise` with this mode. myBillBook disables item
  discounts in this mode; POS rejects overlapping explicit discounts rather than
  silently replacing them. Tax-inclusive item rates are backed out before applying
  this invoice discount.
- After-tax discounts use item totals plus charges and their taxes, after item
  discounts. They leave taxable amounts and GST/cess unchanged. Fixed discounts
  cannot exceed their applicable base; percentages range from 0 to 10000 bp.
- Up to 20 named, tax-exclusive charges carry independent GST/cess rates. Omitted
  charge tax rates mean zero. These are bookkeeping charges, not payment execution.
  Largest remainder allocation distributes discounts and charge tax components
  deterministically, retaining every paise. Charge return shares use item amounts
  after any before-tax discount; all-zero item amounts use quantities instead.
- A tax-inclusive line keeps its discounted price before invoice-level
  discounts, charges or rounding. For a ₹100 line inclusive of 18% intra-state
  GST, the taxable amount is ₹84.75, CGST is ₹7.62 and SGST is ₹7.63.
  Previously posted invoices continue to use their stored amounts.
- `roundOff: true` rounds the final net amount to the nearest rupee. Alternatively,
  send signed `manualRoundOffPaise` between -99 and 99, with automatic rounding
  off. These modes cannot be combined. Rounding cannot make the payable negative.
  The manual bound is an explicit POS rule; wider reference limits are unverified.

For two ₹100 taxable items at 5% and 18%, a ₹20 charge at 18% and a 10%
after-tax discount, the response includes:

```json
{
  "totals": {
    "taxablePaise": 22000,
    "cgstPaise": 1330,
    "sgstPaise": 1330,
    "igstPaise": 0,
    "cessPaise": 0,
    "subTotalPaise": 22194,
    "roundOffPaise": 6,
    "totalPaise": 22200
  }
}
```

The posted document also has `pricing.version: 1`, the original discount
configuration, applied `invoiceDiscountPaise`, calculated `additionalCharges`
and `roundOffMode`. Each line's optional `pricing` stores its before/after-tax
discount, charge component shares and signed rounding share. Item `totalPaise`
remains that item's taxable value plus tax; invoice `subTotalPaise` includes
charges and deducts the after-tax discount. Document tax totals include charges.
Use the posted document for the complete financial snapshot; summing just the
item rows in `invoice_lines` omits invoice adjustments.

Linked returns proportionally refund original charge/tax/discount shares along
with the selected quantities. They do not use current item prices or recalculate
current taxes. Returned `pricing.invoiceDiscount` retains the source configuration;
`invoiceDiscountPaise` and charge amounts describe the returned portion. Rounding
is returned from saved allocations, not applied afresh on each credit/debit note.
Repeated partial returns, including cancelled-return replacement, conserve the
original total. This automatic charge refund policy is a POS design decision;
reference return-charge choices remain unverified.

Payments, party balances, credit limits and outstanding/ageing use the final
invoice total. All writes still commit with stock movements, ledger, replay and
sync as one transaction. This adds JSON snapshot fields to existing immutable
records and requires no database migration. Frontend/mobile wiring is separate.

## Returns and cancellations

A return supplies `sourceId`, a new `id`, `mutationId`, `number`, `date`, and
`lines` with new `id`, original `sourceLineId` and `qtyMilli`. Party, direction,
prices and tax snapshots come from the original invoice. Returns cannot exceed
remaining original quantities. Remaining historical tax amounts are prorated
with integer arithmetic so partial returns, including cancellation of earlier
returns, conserve original paise when the remaining quantities are returned.
Paid-invoice returns can create party credits, which can be refunded through
Payment Out for customers or Payment In for suppliers.

Cancellation supplies new `id` and `mutationId`, `date` and `reason`. It appends
opposite ledger/stock effects and retains the source rows. A cancellation cannot
predate its source. Cancel active linked returns and allocated payments before
cancelling an invoice. Initial payments are reversed with their invoice in the
bookkeeping record. Corrections use cancellation followed by a new transaction.

## Derived financial reads

`transactions.list` accepts `partyId`, `kind`, `startDate`, `endDate`, `page`
and `perPage` (maximum 100), ordered by date descending then ID. Responses expose
source facts, cancellation, settled/remaining/unallocated paise, status and
`isOverdue`. Returns count toward settlement. These are current settlement values.

### Search, filters, sorting and list totals

`GET /transactions` and `client.transactions.list(query)` accept:

| Parameter                                 | Values / behavior                                                                                                                                                     |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kind`, `partyId`, `startDate`, `endDate` | Existing filters; dates include both boundaries.                                                                                                                      |
| `search`                                  | 1–120 characters after trimming; literal case-insensitive substring of the document number or **saved party name**. `%`, `_` and backslashes are ordinary characters. |
| `status`                                  | `unpaid`, `partial`, `paid`, `cancelled`, `posted`; partial includes partly paid invoices. Non-invoice documents use posted/cancelled.                                |
| `overdue`                                 | String `"true"` or `"false"`; due date before today in India, active invoice and remaining amount greater than zero. Undated invoices are not overdue.                |
| `sortBy`                                  | `date` (default), `number`, `partyName`, `totalPaise`, `remainingPaise`, `dueDate`. Text sorting is case-insensitive.                                                 |
| `sortDirection`                           | `asc` or `desc` (default). Null due dates sort last in either direction. UUID ascending breaks ties for stable pages.                                                 |
| `page`, `perPage`                         | Page 1–10000, size 1–100; defaults 1 and 25.                                                                                                                          |

Search/filter/sort run on the server before pagination. The response adds
`summary`, calculated across **all matches of those exact filters**, alongside
`totalCount` and the current page's `transactions`. An empty page beyond the last
page still returns the full matching count and summary.

Summary fields are `activeCount`, `cancelledCount`, `totalPaise`, `settledPaise`,
`remainingPaise`, `overduePaise` and `cancelledTotalPaise`. Active totals exclude
cancelled documents; their original amounts appear only in the cancelled total.
Use `kind: "sale"` for sales-only cards. Without a kind, totals combine all
matching document types and are **not net sales or a profit report**. Settlement
includes initial payments, active later allocations and active linked returns;
it does not mean cash received. Date filters select original documents and do
not discard subsequent settlement. These are current values, not an as-of report.
Names come from immutable posted snapshots, so renaming a party does not rewrite
historical search/sort behavior. Counts, rows and summary share the existing
business lock and tenant checks. No derived totals are stored or synced.

```ts
const result = await client.transactions.list({
  kind: "sale",
  search: "INV/C1",
  status: "partial",
  overdue: "true",
  sortBy: "remainingPaise",
  sortDirection: "desc",
  page: 1,
  perPage: 25,
});
// result.transactions: this page; result.summary: all matching invoices.
```

The shared schemas and typed client expose the same parameters as Swagger.
No migration is needed. Frontend screens must pass their controls to this API
and use its summary instead of calculating totals from a page.

`parties.balance` accepts optional `asOfDate` (default today in India). Positive
`balancePaise` means receivable, negative means payable, independently of the
party's customer/supplier label. Original opening entries are included exactly
once on their effective dates. Posted invoices include their initial payment
in their signed net ledger effect. Standalone payments and returns each post
once. Reversals take effect on their cancellation dates.

`parties.ledger` accepts `startDate`, `endDate`, `page` and `perPage`. It returns
opening/closing balances and signed movements with `runningBalancePaise`.
Opening balance includes all movements before the range. Running totals are
calculated before pagination, with deterministic ordering by date, opening-first,
creation timestamp and ID. Existing ledger rows lacking a posted transaction
use their India creation date. This party subledger has one signed net movement per invoice. General-ledger
account pairs remain separate accounting work.

Opening entries supplied at party creation already work. The additional opening
endpoint permits one original entry for an active existing party without any
accounting history, with `baseVersion`, `mutationId` and `openingEntry`. Originals
remain immutable. Opening correction entries need a separate reviewed contract.

## Migration and boundaries

Apply migrations through `0013_payment_allocation_date` using the
existing `db:prepare` workflow before starting the updated API. New tenant tables
have FORCE RLS, composite tenant references and append-only triggers. Posting,
stock, ledger, allocations, mutation replay and sync facts commit together under
the existing business lock. There are no mutable stored running balances.

Shared Neon migrations through 0013 were verified with TLS, 21 FORCE-RLS tables
and authenticated HTTP reads for transactions, outstanding and ageing. Legacy
invoice rows without a corresponding
posted transaction retain their original data. They need an explicit financial
backfill if populated, since payment/due-date/type facts cannot be inferred.
Legacy ledger entries continue contributing to balances. Check duplicate opening
facts before importing externally populated historical accounting data.

Payment discounts/write-offs,
separate credit/debit-note workflows, provider collections, exports, inventory
valuation and client offline adapters remain in the shared backlog. The source
myBillBook write contracts are still partly unverified. This implementation uses
explicit POS contracts and does not claim full reference behavior parity.

## Verification

The normal migration runner succeeded twice on disposable PostgreSQL. All 113
database integration tests passed with zero skips, including HTTP/client/Swagger,
partial returns with rounded taxes, cancellation, advances, concurrent allocations,
failed-write rollback, FORCE RLS, snapshot preservation, paged running totals,
historical settlement, ageing boundaries and concurrent credit checks.
Shared-code checks and all 22 workspace typecheck/test/build tasks passed.
The isolated Neon branch passed all 16 financial HTTP tests and was removed.

## Outstanding, ageing and sales credit limits

| Method and path            | Shared client method         |
| -------------------------- | ---------------------------- |
| GET `/reports/outstanding` | `reports.outstanding(query)` |
| GET `/reports/ageing`      | `reports.ageing(query)`      |

Both reports accept `asOfDate` (defaults to today in India), `direction`
(`receivable` or `payable`), `partyId`, `categoryId`, `page` and `perPage`.
Outstanding lists pending invoices. Ageing groups the same invoices by party
and reports undated, upcoming, due today, 1–15 days overdue, 16–30 days overdue
and 31 or more days overdue. Summaries cover all matching rows across pages.
Names and categories reflect the current party profile.

Reports use the effective dates of posted invoices, returns, allocations and
cancellations. Older allocations without a stored date fall back to their
creation date in India. Standalone allocations default to today and must follow
the payment, invoice and existing settlement dates. Unallocated payments appear
separately. Opening entries and legacy ledger movements contribute to the party
balance. Invoice reports cover posted invoices and their settlements.

The server checks the current signed party balance plus the unpaid part of a
new sale under the existing business write lock. Advances can offset exposure.
A null limit is unlimited and zero permits no positive exposure from a new
unpaid sale. A fully paid sale can proceed even if earlier debt exceeds the
limit. Exceeding a configured limit returns HTTP 409 with
`credit_limit_exceeded` before posting any effects.

### Sales and purchase stock allocations

On `POST /transactions`, a product sale or purchase line can include `stockAllocations`,
an array of `{godownId, batchId, qtyMilli}`. Use `main` for Main Godown and
`null` for an unbatched product. A batched product requires active batches
from that item. Allocation quantities use the primary unit, must add up
to the invoice line quantity, and must be unique by godown and batch.
Deductions against explicit allocations reject insufficient stock. Dated stock operations reject dates earlier than
the latest movement for the selected stock. Existing plain sales that omit
allocations retain their legacy Main Godown behavior.

Linked returns can specify the same allocation pairs with returned quantities.
A single remaining allocation can be inferred. For a split allocation,
supply the locations on a partial return, or omit the array to return all
remaining quantities on the line. Cancellation reverses the stored
allocations and retains existing payment and return dependency checks.
Batch archival is blocked once a batch has posted invoice history so those
allocations stay available for reversal.

Alternate-unit and serial invoices are described below.

### Alternate-unit sales and purchases

A sales or purchase line may supply `sellingUnit` matching the item's configured
alternative unit. `qtyMilli` and `ratePaise` describe that selling unit.
Stock allocation quantities use the item's primary unit. For an item with
`alternativeUnit: {unit: "UNT", primaryQtyMilli: 500}`, selling `1000`
quantity at `1000` paise records 1 UNT for ₹10 and deducts 500 primary
quantity thousandths. Supply explicit stock allocations for alternate-unit invoices.

The posted line saves `unitSnapshot`, `primaryUnitSnapshot`,
`primaryQtyPerUnitMilli`, and `stockQtyMilli`. Returns specify quantity
in the original selling unit and reuse the saved conversion. Partial
returns must convert exactly to primary-unit thousandths. The API returns
400 if a conversion needs finer precision or exceeds safe integers.
Cancellation reverses the stored primary quantities. Legacy invoices
without these new snapshots use their existing primary-unit quantities.

### Serialised product invoices

A serialised sale line supplies `serialSelections` with one
`{serialId, godownId}` for each whole primary unit. Use the IDs from the
serial availability API. Each serial must belong to that item and have
opening stock or a returned unit available at the selected godown.
The response retains `serialNumbersSnapshot` with the IDs and numbers.
The business transaction lock serializes posting so concurrent requests
cannot consume the same serial twice.

Linked returns may select remaining original serials at their original
godowns. A full remaining return can infer the serials. Partial returns
specify the serials being returned. Cancellation reverses those exact
movements. Reversing a return fails if its serial has since been sold
again, until the later sale is reversed. Dates must respect the serial's
latest stock movement. These reversal and availability rules are POS
implementation choices. Linked serial return and cancellation behavior
still require reference verification in myBillBook.

### Purchase receipts and supplier returns

Use `kind: "purchase"` on the existing transaction endpoint. Product receipts
can supply stock allocations to one or more active godowns and configured
batches. Serialised receipts supply selected serial IDs and godowns. Configure
new batch or serial identities through the Items API before posting. Receipt
serials must be out of stock at posting, and the same mutation ID replays
the original result.

Batch snapshots preserve numbers, manufacture/expiry dates, default sales
and purchase prices, and tax-inclusive flags. Invoice amounts use the supplied
line rate, tax and discount. Updating the batch later does not alter the
posted document. An unset batch default price remains null in the snapshot.

Linked purchase returns remove selected remaining original allocations
from the receipt. Cancellation restores a supplier return or removes
receipt stock, subject to existing linked-document and stock-availability
checks. Available quantities are checked within the original batch and godown.
Serials must be physically available there. All financial entries, stock
movements, snapshots and transaction sync events commit atomically.

POS requires stock movement dates to follow the latest movement for the
selected allocation or serial. These purchase validation and reversal rules
require separate comparison against myBillBook's remaining reference cases.

## Saved sales invoice revisions

`POST /transactions/{id}/revisions` (`client.transactions.revise`) saves a
correction without updating/deleting the original `posted_transactions`,
`invoices` or `invoice_lines` records. `transaction.version` starts at 1,
including legacy documents, and increments per successful revision. All current
transaction APIs resolve the latest snapshot. Raw original invoice rows remain
historical facts; use the APIs for the current invoice.

```ts
const saved = await client.transactions.get(invoiceId);
const updated = await client.transactions.revise(invoiceId, {
  id: revisionId, // new client-generated UUID
  mutationId, // reuse with identical input on retry
  baseVersion: saved.transaction.version,
  effectiveDate: "2026-11-28",
  reason: "Correct item quantity",
  invoice: {
    supplyType: "intra",
    dueDate: "2026-12-28",
    lines: [{ id: lineId, itemId, qtyMilli: 3000, ratePaise: 10000, gstRateBp: 1800 }],
  },
});
const history = await client.transactions.history(invoiceId, { page: 1, perPage: 25 });
```

`invoice` replaces the editable contents rather than merging a partial patch.
It accepts the existing invoice line selections, supply type, due date, shipping
selection, note, discounts, charges and rounding inputs. Omitted optional fields
use their documented creation defaults; carry them forward explicitly when
retaining them. Use `transactions.preview` for calculations/default selection,
then send the editable fields only. Do not send its identity/number/payments
fields into the revision's strict nested invoice object.

The route fixes the original ID, invoice number, party, issue date and kind.
Renumbering, changing party/date, purchase edits, initial-payment edits, fiscal
provider documents and edits with returns are not supported by this contract.
Only the current owner with a registered tenant device can revise. There must
be no initial payment, no active later payment allocation, no return history
(including cancelled returns), and no cancellation. A cancelled standalone payment
can release its allocation; the revision must still follow its dependency date.
The original party/newly selected items/godowns/batches must be valid and active.

The correction date cannot be in the future, precede the original issue date,
previous revisions, settlement dependencies or affected stock movements. The
server locks the business and checks `baseVersion`; a competing revision gets 409. Reload instead of blindly retrying stale edits. Changed retry payloads or
actors cannot reuse a mutation. An exact retry returns its original result,
which may be older than a subsequent edit; GET reads the latest version.

Stock is corrected by appending the opposite original allocation and the new
allocation on `effectiveDate`, atomically. Plain product edits also use explicit
Main Godown stock checks. Batches, godowns, alternate units and serial selections
retain the existing stock rules. Services produce no stock movements. A signed
party-ledger delta records the difference on the correction date. Tax, charge,
discount and credit-limit checks reuse the existing shared calculations; credit
checks remove the old invoice exposure before evaluating its replacement.
Failure of any step, including sync, rolls back all effects.

Outstanding/ageing reports select the revision effective on their `asOfDate`.
Party balance/ledger and stock history preserve the values before the correction.
Current invoice search, sorting and summaries use the latest snapshot. Later
allocations, returns and cancellation use that snapshot and cannot precede its
revision date. A linked return therefore uses the corrected original price and
remaining allocations; it does not use today's catalogue prices.

`GET /transactions/{id}/revisions` is available to current members. It returns
original/revised full snapshots newest first, with version, reason, actor,
correction date and creation timestamp; pages use 1–100 rows (default 25).
History is retained after invoice cancellation. The original creator/time stay
on the invoice; the revision identifies the editor/time separately. A successful
edit emits a versioned `transaction` update and an `invoice-revision` create in
the same sync transaction. Client/offline consumers must implement these events;
frontend screens remain owned by the frontend team.

Apply migration `0023_invoice_revisions` before starting this code. It adds the
composite tenant/invoice foreign key, version uniqueness, FORCE RLS and an
append-only trigger. No historical documents or balances are rewritten.

The existing `/transactions/preview` prepares a new standalone invoice; it does
not release an existing invoice's stock or subtract its balance for an edit.
Use shared `@pos/domain` calculations for an edit draft and let the revision
POST enforce stock, credit and dependencies. A dedicated edit-aware preview
remains in the backlog. Migration `0023_invoice_revisions` is required before
running these APIs because current list/report reads also use its projection.

`invoice` is a **full replacement** of editable contents, not a partial patch.
Initialize the edit draft from the current snapshot and preserve its notes, due
date, shipping selection, explicit line discounts/tax flags, invoice discount,
charges and rounding when unchanged. Omitting a defaulted field resets it.
History snapshots preserve the old values even after a successful replacement.

## Retained myBillBook reference findings

Consolidated from November 10–28 test-business web checks. These are observations
and uncertainty boundaries, not POS API contracts. Backend choices above remain
authoritative for POS. No new browser investigation ran during this cleanup.

- Sales list exposed paid/unpaid/cancelled, dates/search, report/bulk actions.
  Drafts exposed notes/terms, bank/QR/signatures, optional due date and columns.
  Repeat intervals were days/weeks/months/years with start/end and automatic
  numbering. OCR upload advertised PDF/JPG/JPEG/PNG up to 5 MB; scheduling and
  extraction were not executed successfully as complete workflows.
- Issued invoice actions included edit/history, duplicate, credit note, cancel,
  profit, print/PDF and sharing. Cancellation reasons included Order Cancelled,
  Duplicate, Wrong and Other, with warnings about linked payments. A visible
  enabled confirmation is not a verified successful cancellation/result.
- Invoice 25's ₹20 total/₹15 remaining followed a ₹5 return, not cash receipt.
  Invoice 27 separately received a ₹5 cash bookkeeping receipt against ₹20;
  stock did not move on payment. Duplicate opened an unsubmitted draft with
  received amount reset to zero. Linked return drafts retained original batch/
  quantity/prices and locked some discount/charge/payment controls.
- Batch split posting and alternate-unit stock effects were verified (see
  inventory guide). Serial sale 28 depleted/marked the selected serial Sold;
  manual sale price changing the displayed catalogue price was observed, but
  its general propagation rule was not established.
- Inclusive ₹20 at GST 3% with 10% after-tax discount produced ₹18, taxable
  19.42, CGST/SGST 0.29 each. Before-tax discount produced taxable 17.48,
  CGST/SGST 0.26 each. These are individual rounding samples.
- Mixed lines ₹100 at 5% and ₹100 at 18% totalled ₹223. After-tax 10% gave
  ₹200.70 with taxable ₹200 and GST ₹23; before-tax 10% gave taxable ₹180
  plus GST ₹20.70. Fixed ₹30 before-tax split ₹15 per line gave ₹189.55.
  A ₹20 charge with 18% GST added ₹23.60, unaffected by item before-tax
  discount; after-tax 10% on ₹246.60 yielded ₹221.94, auto-rounded +₹0.06
  to ₹222. Original price/proration/rounding algorithms are not proved by
  these samples alone; POS has explicit shared integer calculations/tests.
- Wholesale regular 20/wholesale 16/minimum 3 selected 3 PCS for 48 and
  2 PCS for 40. With 1 PCS = 2 UNT, 3 UNT used regular 10 (30), while
  6 UNT used wholesale 8 (48). Wider repeated-line/minimum cases remain open.
- BARELLY batching prevented party-price setup. Wholesale/party toggles were
  restored off and original wholesale value cleared; batch/serial enabled and
  expiry 30 were retained. In the user-authorized `subham` business, the
  synthetic `REA Pricing QA 20261127` item had opening 10, regular 100,
  wholesale 80/minimum 3, discount 10%. `REA Pricing QA Customer` had no
  phone/email and zero opening; saved party rate 90 survived reopen. Three
  units totalled 243 and four 324, showing party price over wholesale in that
  case. Pricing toggles remained on in this testing business.
- `subham` invoice 1 (`3327b2e3-94a2-4782-a3b2-b369a2c09dd6`) was created
  1 PCS/₹81, revised to 2 PCS/₹162, then given a ₹1 bookkeeping cash receipt.
  Shift+E reopened its editor and a settled 1 PCS/₹81 save succeeded. Reload
  showed Unpaid/received zero and no linked payment history; whether that receipt
  was deleted or unallocated was **not verified in that pass**. A November 29
  read-only follow-up found receipt 1 still listed with ₹1 received/₹0 settled;
  the party ledger showed ₹81 sale, ₹1 receipt and ₹80 balance while the invoice
  remained ₹81 unpaid. The current UI therefore shows the receipt retained and
  unallocated; the original edit request/server mutation sequence is still not
  captured. An older menu path had blocked editing with linked payment.
  These different paths are not a safe universal
  paid-edit rule. POS deliberately blocks its restricted revisions when payment,
  allocation, return or cancellation history prevents safe replacement.
- Reference history showed versions 1/2/3; selecting version 2 displayed 2 PCS/
  ₹162. A transient stale total was not used as the final save evidence; the
  confirmed form showed quantity 1, rate 90, discount 9 and total 81.
- BARELLY invoice 31 (`bc70335c-a40e-4484-b497-4be23148c2a7`) remained an
  unpaid ₹222 test invoice. Other synthetic invoices/returns remain reference
  bookkeeping. Do not remove them as part of documentation cleanup.
- Profit sample displayed sales 20, cost 10, tax zero, profit 10; cost/valuation
  method and historical correctness remain unverified. PDF options included
  duplicate/triplicate/all/thermal and thermal left/right margins. Actual POS
  output, recurrence, OCR, fiscal integrations and full platform parity remain
  backlog work.

Desktop financial-v1 issuance now reuses the shared catalogue/default, invoice and
return snapshot preparation used by these services. Registered-device local
numbering, immutable issued snapshots, stable allocation identities and reviewed
upload conflicts are documented in [the sync guide](sync.md#offline-financial-foundation-desktop-web-parity-phase-5).
This foundation does not enable the remaining Phase 6 production Sales screens.
