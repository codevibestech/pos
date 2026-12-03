# Parties API

The Parties API manages customers, suppliers, categories, addresses, custom
fields, credit settings and contact bank metadata. Request and response schemas
live in `@pos/contracts`. Web, desktop and mobile can use
`createApiClient(...).parties` from `@pos/api-client`. The development API
serves Swagger at `/docs` and the generated spec at `/openapi.json`.

Use a business-scoped access token. Active business members can read profiles and
definitions. Writes and bank detail reads require current owner membership. The
API gets the business and actor from the verified session.

| Method and path                    | Shared client method                | Result                                                                          |
| ---------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------- |
| GET `/parties`                     | `parties.list(query)`               | Lightweight profiles, optional balances, filtered count, page and per-page size |
| GET `/parties/summary`             | `parties.summary({asOfDate?})`      | Whole-business active-party count, collect/pay totals and overdue invoices      |
| POST `/parties`                    | `parties.create(input)`             | Created profile and optional original opening entry                             |
| GET `/parties/{id}`                | `parties.get(id)`                   | Full profile, including archived state and original opening entry               |
| PATCH `/parties/{id}`              | `parties.patch(id, input)`          | Updated profile                                                                 |
| POST `/parties/{id}/archive`       | `parties.archive(id, input)`        | Archived profile                                                                |
| POST `/parties/{id}/restore`       | `parties.restore(id, input)`        | Restored profile                                                                |
| GET `/parties/{id}/bank-details`   | `parties.bankDetails(id)`           | Owner-only bank metadata and party version                                      |
| PATCH `/parties/{id}/bank-details` | `parties.setBankDetails(id, input)` | Party ID, new version and whether metadata exists                               |

Categories and custom fields each expose the five operations below. Use
`parties.categories` for `/parties/categories` and `parties.customFields`
for `/parties/custom-fields`.

| Method relative to the definition collection | Client method                                   | Result                                                                          |
| -------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------- |
| GET collection                               | `list(query)`                                   | Definitions, count and paging. Categories include an active party count per row |
| POST collection                              | `create({ id, mutationId, name })`              | Created definition                                                              |
| PATCH `/{id}`                                | `rename(id, { mutationId, baseVersion, name })` | Renamed definition with the same ID                                             |
| POST `/{id}/archive`                         | `archive(id, { mutationId, baseVersion })`      | Archived definition                                                             |
| POST `/{id}/restore`                         | `restore(id, { mutationId, baseVersion })`      | Restored definition                                                             |

## Business-wide summary and balance filters (PLAN-018)

Call **GET `/parties/summary`** to populate the three cards. It is read-only and
requires `Authorization: Bearer <business-access-token>`. Active members,
including staff under the existing policy, may read. The business comes from the
verified token, never a header/body/query override. No schema migration is needed.
The response uses `Cache-Control: no-store`.

The only query is optional `asOfDate`: a valid positive-year calendar date in
`YYYY-MM-DD`, inclusive. Omit it for today in Asia/Kolkata. No path parameters or
body are used. Search, category, type, archive flags, sort and pagination are
rejected here, so table controls cannot silently change the cards.

| Response field           | Meaning                                                                                                                                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scope`                  | Always `"active-parties"`: all currently active profiles in this business.                                                                                                              |
| `asOfDate`               | Resolved inclusive financial cut-off date.                                                                                                                                              |
| `totalParties`           | Count of all active profiles, including settled parties and profiles with only future-dated financial facts. Current profile/archive state is used even for historical financial dates. |
| `toCollectPaise`         | Sum of positive net party balances, nonnegative safe integer paise.                                                                                                                     |
| `toPayPaise`             | Absolute sum of negative net party balances, nonnegative safe integer paise. Never subtract this from `toCollectPaise`.                                                                 |
| `overdueReceivablePaise` | Unpaid sales-invoice amounts with due dates strictly before the cut-off, for active parties.                                                                                            |
| `overduePayablePaise`    | Unpaid purchase-invoice amounts with due dates strictly before the cut-off, for active parties.                                                                                         |

All fields are required, non-null and calculated by the server. Balances include
opening entries and signed financial movements from sales, purchases, payments,
returns, revisions and reversals exactly once. A customer can have a payable
balance and a supplier can have a receivable balance.

Overdue amounts are **invoice outstanding**, not net party balances. They reuse
`GET /reports/outstanding` settlement rules: dated initial payments, allocations,
returns, effective revisions and cancellations. Openings have no due date here;
undated invoices and unallocated advances are not applied as overdue settlements.
Due today is not overdue. The overdue amount can therefore differ from the
collect/pay balance; these figures must not be added together. The existing
outstanding report also includes archived profiles, whereas these cards exclude
them. For reconciliation, compare invoices belonging to the same active parties.

Example:

```http
GET /parties/summary?asOfDate=2026-11-30
Authorization: Bearer <business-access-token>
```

Complete HTTP 200 response for five active parties:

```json
{
  "scope": "active-parties",
  "asOfDate": "2026-11-30",
  "totalParties": 5,
  "toCollectPaise": 100000,
  "toPayPaise": 500000,
  "overdueReceivablePaise": 25000,
  "overduePayablePaise": 0
}
```

These card amounts mean ₹1,000 to collect and ₹5,000 to pay. An empty business
returns the same shape with all five numeric values zero and its resolved date.
Swagger includes both complete responses.

Call **GET `/parties`** separately for the table. Existing optional parameters
remain compatible: `page` (1–10000, default 1), `perPage` (1–100, default 25),
`includeArchived` and `includeBalance` (string `true`/`false`, default omitted),
`search` (trimmed literal name/phone substring, 1–200 characters), `type`
(`customer`/`supplier`), `categoryId` (UUID), `sortBy` and `sortOrder`.
New optional `asOfDate` uses the same date/default rule, and
`balanceDirection=collect|pay|settled` filters before pagination. `sortBy` is
`name` (default), `createdAt` or `balance`; `sortOrder` is `asc` (default) or `desc`.
Balance sort compares signed numbers, with negative payables first ascending.
UUID ascending breaks ties. Omit a filter for all directions; unknown values are
invalid. Filtering/sorting works even when `includeBalance` is omitted.

For example, after reading the cards, use:

```http
GET /parties?asOfDate=2026-11-30&balanceDirection=collect&sortBy=balance&sortOrder=desc&includeBalance=true&page=1&perPage=1
Authorization: Bearer <business-access-token>
```

Complete HTTP 200 table response:

```json
{
  "parties": [
    {
      "id": "01900000-0000-7000-8000-000000000001",
      "businessId": "01900000-0000-7000-8000-000000000002",
      "name": "Sample customer",
      "type": "customer",
      "phone": null,
      "categoryId": null,
      "version": 1,
      "createdAt": "2026-11-30T00:00:00.000Z",
      "updatedAt": "2026-11-30T00:00:00.000Z",
      "archivedAt": null,
      "balancePaise": 100000
    }
  ],
  "totalCount": 1,
  "page": 1,
  "perPage": 1
}
```

`parties` is only this page; `totalCount` counts all matches before paging.
Out-of-range pages return an empty array but retain that count. The list field
schemas in Swagger describe every row field: `id` opens profile/financial APIs,
`version` is the profile edit base version, `categoryId` resolves through category
reads, `archivedAt` is null for active, and all timestamps come from the server.
`balancePaise` is omitted unless requested; positive means collect, negative pay,
zero settled. Other row fields remain current profile values at the financial
cut-off. With `includeArchived=true`, table counts/balances may include rows that
the global cards deliberately exclude. Never substitute table `totalCount` for
the global `totalParties` after filtering.

In the shared web/Windows adapter, load summary independently of table filters;
pass the same `asOfDate` when using historical views. Card clicks filter the table
and reset page 1; Balance header sorts on the server. Loading/failure shows a
placeholder rather than a fake zero. Summary failure has its own Retry, leaving
table reads usable. Refresh summary and list after party lifecycle/opening or
financial writes. Financial invalidation is scoped to the same user/business;
other clients' writes still require reload/reconnect or future sync integration.

| Status / code              | Trigger and action                                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 200                        | Summary/table result, including empty results.                                                                                 |
| 400 `validation_failed`    | Invalid date or filter, or an unknown query key. Correct `error.issues`; summary does not accept table filters.                |
| 401 `unauthorized`         | Missing/expired/invalid token. Sign in or refresh.                                                                             |
| 403 `forbidden`            | No selected business or membership revoked. Select an accessible business.                                                     |
| 404 `not_found`            | Selected business unavailable. Refresh business selection.                                                                     |
| 500 `internal_error`       | Unexpected failure or aggregate exceeds safe integer paise; no rounded/partial amount is returned. Report persistent failures. |
| 503 `database_unavailable` | Connection failure; retry this read.                                                                                           |

Application errors use `{ "error": { "code": "forbidden", "message": "..." } }`.
Validation errors use `{ "error": { "code": "validation_failed", "issues": [...] } }`;
each issue has a field `path`, string `code`, readable `message` and type-specific
details (for example `keys` for unknown fields). These are existing shared error
contracts. No SQL or credentials are returned. There are no mutation IDs, version
checks or sync writes on either GET operation.

## Integration behavior

- Generate UUIDs on the client for new records and mutations. Send the last read
  version as `baseVersion` for edits. An identical retry returns the original
  response. A stale version or mutation ID reused with a different actor or
  request returns 409. Keep the same ID for a network retry and use a new one for
  a changed edit.
- Party list filters include `search` on name/phone, `type` and `categoryId`.
  Search treats percent and underscore as literal characters. Sort by `name`, `createdAt` or signed `balance` with `sortOrder=asc|desc`. An ID tie breaker keeps ordering
  deterministic within a dataset. `page` defaults to 1 and `perPage` defaults
  to 25 with a maximum of 100. `includeArchived=true` includes archived rows.
  Concurrent edits can shift offset pages. Names and phone numbers can repeat.
- Use `GET /api/parties?includeBalance=true` or
  `parties.list({ includeBalance: "true" })` to include signed `balancePaise`
  on each returned row. Positive amounts are receivable, negative amounts are
  payable, and zero means no current balance. The API computes balances for
  all matching parties before filtering/sorting/paging, using the ledger through
  `asOfDate` (default today in Asia/Kolkata). The field is omitted by default.
  `balanceDirection=collect|pay|settled` filters by signed balance, not profile type.
  Use `parties.summary()` for global cards, never page-row sums.
- **Save & New** uses the same `POST /parties` as Save. Wait for the
  successful response before resetting the form. If the outcome is uncertain,
  resend the same party ID, mutation ID and payload. Start the next party with
  a fresh ID and mutation ID. The API allows two distinct parties to share a
  name or phone number. If bank details were included in the form, finish
  the separate bank save against the returned party ID before resetting.
- Profile PATCH merges fields. Omit a field to keep it or pass `null` for a
  nullable field to clear it. Billing uses `address`, `stateCode`, `city` and
  `pincode`. `shipping` replaces the collection and its default together.
  Preserve the UUID of an edited address. Supply up to 20 addresses with one
  default ID, or use `{ addresses: [], defaultAddressId: null }` to clear them.
- Credit is stored as `creditPeriodDays` and nullable `creditLimitPaise`.
  Defaults are 30 days and no limit configured. An explicit zero limit is
  retained. The UI adapter supplies normalized days. GSTIN, PAN and pincode
  receive format validation. DOB is checked against the current India date.
- Category names and custom field labels are unique within their active kind
  after trimming and case folding. Assign or clear `categoryId` with a party
  patch. Clear active assignments before archiving a category. Restoring a party
  drops its assignment if that category was archived meanwhile.
- `customValues` replaces the values array using stable `{ fieldId, value }`
  pairs. Renames preserve values. Archiving a field keeps existing values and
  blocks new or changed values for that field. Omit a value from the replacement
  array to clear it. A party can have up to 20 values, and a business can have up
  to 20 active custom field definitions.
- Optional `openingEntry` is accepted at creation with `id`, nonzero signed
  integer `amountPaise` and `asOfDate` in YYYY-MM-DD. Positive means receivable
  and negative means payable. Omit it for zero. PostgreSQL prevents edits or
  deletes to this original fact. Archive rejects a party with an opening entry,
  invoice or ledger entry.
- Save party bank metadata through its separate PATCH with the account number
  repeated as `confirmAccountNumber`. Other metadata can be omitted. Pass
  `details: null` to clear it. The bank write shares the party version. If bank
  save fails after profile creation, use the existing party ID and retry only
  the bank write. Full account details are returned only by the owner-only GET
  and stay out of general profile, sync and replay responses. Format checks
  provide no verification of bank or UPI identity.

```ts
const { party } = await client.parties.create({
  id: partyId,
  mutationId,
  name: "Example Supplier",
  type: "supplier",
  phone: "9990000000",
  creditPeriodDays: 14,
  openingEntry: { id: openingId, amountPaise: -25000, asOfDate: "2026-11-05" },
});

await client.parties.patch(party.id, {
  mutationId: editMutationId,
  baseVersion: party.version,
  changes: { categoryId, email: null },
});
```

## Storage and rollout

Migration `0008_parties.sql` retains legacy party IDs and contact columns, widens
the version and adds defaults for new fields. Legacy rows receive the customer
type and default credit period. The two new tables use FORCE RLS and composite
tenant foreign keys protect assignments and opening entries. A successful
mutation, replay record and `party`, `party-category` or `party-custom-field`
sync event commit in one transaction. A party archive publishes a tombstone.
The party create event includes the original opening entry.

Run the existing migration workflow for the intended database before starting
the updated API. The integration suite uses an isolated PostgreSQL container.
It covers HTTP and Swagger, category counts, authorization, tenant isolation,
bank data visibility, immutable openings, stale writes and retry behavior. A
disposable upgrade from 0007 through the normal migration runner preserved an
existing party and confirmed that its version can exceed the previous smallint
limit. Re-running the migration runner succeeded.

## Web integration (2026-11-06)

Web's existing `/app/home/parties` screens now use the shared typed client through
the coordinated session controller. Reads/writes are bound to the actor and
selected business under the same cross-tab refresh lock. This web delivery used
the existing backend routes, services and migrations.

In `@pos/ui`, `usePartiesAdapter` connects the route and workspace session to
`usePartyListing`, `usePartyProfile` and `usePartyDefinitions`. These cover
list filters and totals, profile and bank saves, and category/custom-field
changes respectively. `CreatePartyDialog` coordinates the form sections.
The party dialogs use the shared `WorkspaceForm`, and the list, detail and
report views compose their rows with `WorkspaceTable`.

- List search, category/type/balance filters, name and signed-balance sorting,
  pagination, filtered counts and include-archived are server-backed. Search is
  debounced. Profile routes load by ID independently of the current list page.
  The list and detail sidebar use `includeBalance=true` for row balances.
  `GET /parties/summary` serves the active-party count and the business-wide
  To Collect/To Pay totals. Clicking the cards filters the table and keeps the
  card totals independent of search, category, type and pagination. The API
  also returns overdue invoice totals, which the Parties cards do not display.
- Owners can create/edit profiles, manage categories and custom-field definitions,
  edit values, billing/shipping addresses and the default shipping address, save
  or clear bank metadata, archive eligible parties and restore archived parties.
  Other members get profile reads without requesting private bank details.
- Blank credit limit means null. Explicit zero remains zero. Days/Weeks normalize
  to days, and Months is disabled. An initial nonzero opening requires an As of
  Date. The editor can add one to an existing party before accounting activity
  through `POST /parties/{id}/opening-entry`. Saved opening facts are read-only
  and the list displays the separately calculated current balance.
- Full profiles and owner bank metadata load before editing. Stable address and
  custom-field IDs survive edits; values of archived definitions are retained.
  GST/pincode lookup is unavailable; State uses the existing verified shared catalog.
- Profile and bank writes are separate commits. An in-memory editor command
  retains the exact mutation/body/version for retry; after profile success, bank
  retry never recreates or repatches the profile. A failed attempted form is locked
  against edits until retry or explicit discard/reopen. Partial-save errors remain
  visible. Custom-definition batches retain completed steps and retry the failed
  step with the same mutation. These are not atomic multi-endpoint transactions.
- Recovery commands and raw bank metadata are not persisted in browser storage.
  Closing/reloading loses an unresolved in-memory retry: inspect/reload the party
  list before starting another creation if the earlier response was ambiguous.
  Stale version failures preserve the local draft; explicit discard/reopen loads
  fresh state. Invalid legacy contact values may require explicit correction before
  this full-form editor can save; they are never silently normalized on load.
- The party detail **Create Sales Invoice** action opens the Web invoice editor
  with the selected party. The other party document shortcuts still show an
  unavailable message. Category/custom-definition restore endpoints exist, and
  their archived-definition management UI is pending. Archiving a category
  leaves existing assignments in place.

Verification for this web pass: the complete existing auth/business/Parties
browser run passed 28 tests against the unmodified API on disposable PostgreSQL.
The additional list-failure/retry scenario and pagination recheck both passed
after the final error-state refinement (29 distinct browser scenarios overall).
Web/shared package checks passed directly: 90 Node tests, affected package/web
typechecks, desktop/mobile consumer typechecks, web production build and shared
boundary checks. `pnpm check:shared` and `pnpm turbo run typecheck test` were
attempted but the local pnpm launcher could not fetch registry.npmjs.org; direct
installed-tool checks above ran successfully instead. No new production/API/RLS
verification is claimed. The 360×520 bank-section screenshot was visually checked;
temporary browser output/screenshots were removed after recording these findings.

Parties request policy (updated 2026-11-30): the shared live adapter disables
window-focus refetch and uses a 30-second stale window. Staleness does not poll;
stale route mounts/reconnects, explicit invalidation and Retry fetch again. Each
list request includes its row balances; no per-party balance fan-out or separate
count probe is needed. Cards have one independent whole-business summary query.
Profile/lifecycle/opening changes invalidate list/summary; financial writes
invalidate list/summary and existing financial/inventory reads in the same scope.
Bank changes still reload versioned detail. Category/custom-field responses update
loaded definition caches, and multi-field saves retain their per-field retry
commands. Other-client changes are not automatically discovered on tab focus.
Web reads started together share the existing live scope check; writes retain
coordinated scope checks. Definition changes no longer use
timestamps to recreate profile/bank query keys. Embedded invoice Party definitions
load when Create Party opens, and saves invalidate invoice party queries.
See [the web API audit](web-api-performance.md). Identical
`balance` names in DevTools can refer to different party IDs.

### Live financial views in Web (2026-12-02)

Open a party's Transactions or Ledger tab from its profile. Transactions sends
the party ID and the selected document type, status or overdue filter, date range,
sort and page to `GET /transactions`. Sales invoice numbers open the existing
invoice detail. Ledger sends the party ID, date range and page to
`GET /parties/{id}/ledger`. It shows the API's opening and closing balances for
the selected period and the running balance from each entry. Positive values
are to collect and negative values are to pay. The statement already carries
the as-of closing balance, so it needs no extra balance request.

From All Parties, open Reports → Partywise Outstanding or Receivable Ageing
Report. Both apply the selected date, receivable/payable direction, optional
party/category and page to the existing `GET /reports/outstanding` and
`GET /reports/ageing` endpoints. Outstanding shows open invoices. Ageing
groups posted invoices by party and uses the backend's due-date buckets. The
summary amounts cover all matching pages. Opening balances and unallocated
payments are excluded from the invoice outstanding figure. The report displays
unallocated payments separately.

Reads use the signed-in actor and selected business, including when a report
URL is opened directly. The existing workspace invalidation refreshes cached
financial views after posting, payment, return, cancellation and revision.
For the underlying contract, see [Transactions and party balances](transactions.md).

Verification used the Web Parties browser suite and the HTTP transaction
integration suite on temporary native PostgreSQL. The two new browser
scenarios used controlled API responses to check filtered paging, signed
ledger rendering, retry and report navigation and totals. The HTTP suite
checked the actual ledger and posted-invoice report responses.

### Web parity audit (2026-12-02)

| myBillBook web behavior observed | POS Web status |
| --- | --- |
| All Parties, To Collect and To Pay filter the list. Name and balance header clicks reorder it. A no-match search and an empty category show the filtered empty state. Scrolling loads more rows while the URL still shows page 1. | Live API-backed table and whole-business cards, with explicit Previous/Next buttons. Exact vendor balance sort semantics remain unverified. |
| List Edit opens a prefilled form. Create and Edit expose Basic Details, address, credit, contact, bank and custom fields. Party Settings exposes definition editing and optional WhatsApp greetings. | Live master, addresses, credit, custom fields and private bank metadata. Smart Greetings explicitly reports unavailable. GSTIN/pincode are manual. |
| The detail screen opens Transactions and also provides Profile, Ledger and Item Wise Report. Applying Paid left the paid invoice visible and excluded the Payment In row for the sampled party. Ledger displayed opening, credit/debit and closing rows, with date and output controls. | Profile opens by default. Transactions and Ledger are live. Item Wise Report and ledger output actions are pending. |
| The observed party detail header kept the party name visible without a spinner beside it. | POS Web keeps the header steady while cached party details and custom-field definitions refresh in the background. Initial detail loading uses a skeleton. |
| Partywise Outstanding, Item Report By Party and Receivable Ageing each opened. Outstanding offers category, date and direction, Item Report offers category, party and date range, and Ageing provides party search and due/overdue buckets. | Outstanding and Ageing are live for posted invoices, with separate To Collect/To Pay filters. Closing balances by party including openings are a different calculation. A live item-by-party report API and UI are pending. |
| The create menu offers Payment In and additional document types. The ledger has download, print and sharing choices. | The Sales Invoice shortcut was clicked and the editor preselected the party. Other party shortcuts are pending. Ledger output, authorised sharing, reminders and email delivery are pending. |
| Bulk Add Parties opened a spreadsheet and its help dialog. Pending Actions showed a saved party-upload job with Resume. SharedLedger Portal opened a link dialog, and the separate sidebar view displayed read-only ledger rows and a Convert to Purchase option. | Bulk Action exposes Export Parties, which shows an unavailable message. Bulk upload, validation and job status are pending. SharedLedger Portal shows an unavailable message. Link access, statement sharing and conversion are pending. |

The audit used the open signed-in myBillBook and local POS Web apps for UI
observations. Vendor write and delivery controls were inspected without
submitting a party/settings change, sending a message, sharing a link, importing
rows, deleting a record or posting a transaction. The untouched POS invoice
draft was discarded. Reference Save & New, delete error cases, bulk commit,
delivery and other-role behavior still need controlled fixtures. The prior
private capture remains governed by the provenance below. The current UI checks
produced no new raw network capture.

See [Transactions and party balances](transactions.md) for the existing financial
contracts and [the project backlog](project-backlog.md#parties) for remaining
integration and acceptance work.

## Desktop integration (2026-11-10)

Desktop uses the same Parties list, detail views and adapter as web. Its
`/app/parties/:partyId` route opens a profile independently of the active list
page. The shared adapter covers party and definition management, profile and
shipping edits, and owner-only bank details and mutations.

Electron's main process accepts an explicit set of Parties operations over the
existing bridge. Each operation checks the actor and selected business under the
session lock. Profile and bank retries reuse the shared in-memory save command.
Desktop uses the shared list response for current row balances. Desktop manual
acceptance and the remaining financial views are pending.

## Retained myBillBook reference findings

Consolidated from the former backlog chronology on 2026-11-29. These are
observations from the selected test business on web (2026-11-04/05), not POS
endpoint contracts or proof of other-role/platform behavior.

### Capture provenance

The original user-supplied capture remains ignored/private at
`docs/investigations/parties/private/parties.har`: 156 records, 19,219,754 bytes,
SHA-256 `25a52faa23729fa1099e2864c428e5dbc4935b5788afc178b09cd3d7a69d420a`.
REA analyzed selected read/create/update/report responses. Later UI tests are
not all present in that original file. A temporary follow-up capture (41 records,
5,824,454 bytes; SHA-256
`98a536ea5124bb1e7d3f939d753c3bb15f417a1e4d7bdce3f99df1775f36a5a4`)
verified separate bank update and pincode responses and was deleted after
consolidation. Do not infer a retained capture from a digest alone.

### Confirmed vendor endpoint map

These paths belong to myBillBook, not the POS API.

| Vendor endpoint                                                          | Observed contract / limitation                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/web/contacts`                                                  | Page/per-page, name, category, receivable direction, sort and checkpoint parameters. Checkpoint responses may be deltas, not a complete list.                                                                                                                                                                                                             |
| `GET /api/web/contacts/balances_info`                                    | `to_collect`, `to_pay`, `overdue_collect`, `overdue_pay` totals.                                                                                                                                                                                                                                                                                          |
| `GET /api/web/contacts/{id}`                                             | Contact/tax metadata, opening/credit settings, custom values and addresses. Resources differ in optional fields.                                                                                                                                                                                                                                          |
| `POST /api/web/contacts`, `PUT /api/web/contacts/{id}`                   | Successful Customer create then Supplier edit. Full form included name/mobile/email, party type, GST registration/GSTIN/PAN, opening amount/direction, credit period/limit, contact name/DOB, billing/shipping, same-address flag, additional fields and user ID; PUT also supplied ID. This does not prove PATCH, omission/clear or duplicate semantics. |
| `GET /api/web/contacts/{id}/address`                                     | Shipping array with stable IDs, address fields, default flag and timestamps; requested shipping type and ascending order.                                                                                                                                                                                                                                 |
| `GET /api/web/ledger_category`                                           | Party category list/counts using `category_type=party`.                                                                                                                                                                                                                                                                                                   |
| `GET /api/web/vouchers`                                                  | Contact/date/type/page/sort/cancelled parameters; document, amounts, status, due/payment and action metadata. Non-All status wire filtering was not captured.                                                                                                                                                                                             |
| `GET /api/web/reports/`                                                  | `party_ledgers`, `item_report_by_party`, `all_party_balance`, `ageing_report`; common data/meta/params envelope.                                                                                                                                                                                                                                          |
| `GET /api/web/bulk_upload/status`, `POST /api/web/bulk_upload/get_sheet` | Status and sheet metadata. Opening the sheet workflow is not importing records. Private sheet URLs were not retained in public docs.                                                                                                                                                                                                                      |
| `GET /api/web/templates/reminder_templates`                              | Two selected birthday/milestone WhatsApp templates only; not a full template catalog.                                                                                                                                                                                                                                                                     |
| `PUT /api/web/contacts/{id}/update_bank_account`                         | Separate from contact save: account ID/number, IFSC, bank/branch/holder, UPI name/logo and user ID. Active response and branch save/read/restore observed; two writes do not prove atomicity.                                                                                                                                                             |
| `GET /api/web/pincodes/110001/district_state`                            | 200 Delhi; `000000` returned 400, “Pincode is not valid.” Prior city/state remained visible after failure. Provider outage and GST lookup were not verified.                                                                                                                                                                                              |

Reference money sometimes uses decimal strings and sometimes JSON numbers. POS
retains integer paise/scaled quantities. Blank mobile returned null, other blank
contact/tax strings could remain empty, DOB null and zero money `"0.0"`; these
samples do not establish universal null/clear/zero policy.

### UI and report observations

- Party type and balance direction are independent. Phone/name/category search
  worked. Duplicate displayed names/phones are not proof that every duplicate
  create is accepted. Balance sort appeared magnitude-based; signed semantics
  were not established.
- A second shipping address and default switch survived reload. Copying billing
  made separate address records; a permanent link was not proved. Credit period
  2 Weeks became 14 Days; 1 Month became 30 Days.
- Stable POS custom-field IDs deliberately avoid a reference rename problem:
  rename initially displayed blank, restoring the original name and fresh reload
  recovered the value. The interrupted unsaved edit was cancelled/recovered.
- Synthetic bank save/reload with blank IFSC/UPI succeeded; repeated-account
  mismatch was rejected in the UI. This is not bank ownership verification.
  Existing category-name duplicate was rejected; case/whitespace rules remain unknown.
- Invalid mobile/GST/PAN/email produced form errors, not verified server error
  contracts. A synthetic state-99 GST draft lacking blur errors is not a valid GST.
- Date range 1–5 November persisted across report tabs; one sample showed opening
  12,000 and zero period movement. Ledger report fields included voucher/date/
  serial/amount/running balance/debit/credit and opening/closing totals; optional
  TDS appeared. Item report fields included item/party/code and sale/purchase
  quantities/amounts. All-party report included category/GST/address, signed
  closing and To Collect/Pay totals/custom fields. Ageing exposed `due_tomorrow`,
  `due_upcoming`, `total_due`, `overdue_by_15_days`, `overdue_by_30_days`,
  `overdue_by_30_plus`, `total_overdue`; exact cutoffs remain unverified.
- The “Excel” download was CSV. Ledger output included metadata, period,
  opening/closing, debit/credit, due/payment status. Item CSV/PDF sample had
  2 PCS/12,000 sales and zero purchases. Outstanding CSV included identity,
  GST/address/category/custom fields. Large-volume output was not tested.
- Bulk template advertised 4,000 rows and 15 columns: mandatory Party Name,
  Mobile, GST, shipping street/pincode/city/state, billing equivalents, Party
  Type, Opening, Credit Period and Email. Empty job succeeded without count
  changes; nonempty/partial/duplicate/reset behavior remains unknown.
- SharedLedger was view-only in the tested flow; public-link authorization,
  conversion and expiry were not verified. Reminder UI alone is not delivery proof.

### Synthetic fixture status

- `REA Parties Test 20261104`, ID
  `24bcdbe9-cdd4-46c1-aeb8-77ec39c713b1`, was deleted with explicit user approval
  on November 5; list count fell 23 to 22. Earlier “remains” notes were superseded.
- `REA Parties Test Category Renamed` (zero parties) and restored-name
  `REA Test Field` definition remained for separately authorized cleanup.
- `REA Reminder Test 20261105`, ID
  `6450fbef-3ea3-46c8-befd-d216e8ec1389`, retained a synthetic ₹1 receivable.
  One authorized manual WhatsApp reminder was eventually observed as Read.
  No recipient phone/private link is recorded here. SMS/scheduled/provider
  behavior remains unknown. Do not resend or delete as part of documentation work.
