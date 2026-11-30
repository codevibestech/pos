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

## Integration behavior

- Generate UUIDs on the client for new records and mutations. Send the last read
  version as `baseVersion` for edits. An identical retry returns the original
  response. A stale version or mutation ID reused with a different actor or
  request returns 409. Keep the same ID for a network retry and use a new one for
  a changed edit.
- Party list filters include `search` on name/phone, `type` and `categoryId`.
  Search treats percent and underscore as literal characters. Sort by `name`
  or `createdAt` with `sortOrder=asc|desc`. An ID tie breaker keeps ordering
  deterministic within a dataset. `page` defaults to 1 and `perPage` defaults
  to 25 with a maximum of 100. `includeArchived=true` includes archived rows.
  Concurrent edits can shift offset pages. Names and phone numbers can repeat.
- Use `GET /api/parties?includeBalance=true` or
  `parties.list({ includeBalance: "true" })` to include signed `balancePaise`
  on each returned row. Positive amounts are receivable, negative amounts are
  payable, and zero means no current balance. The API computes balances for
  the requested page in one grouped query as of today's India date. The field
  is omitted by default. Use `parties.balance(id, { asOfDate })` for historical
  lookups.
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

- List search, category/type filters, name sorting, pagination, filtered counts
  and include-archived are server-backed. Search is debounced. Profile routes
  load by ID independently of the current list page. The list and detail sidebar
  use `includeBalance=true` for current row balances. All Parties counts active
  parties. Business-wide collect/pay totals are unavailable.
- Owners can create/edit profiles, manage categories and custom-field definitions,
  edit values, billing/shipping addresses and the default shipping address, save
  or clear bank metadata, archive eligible parties and restore archived parties.
  Other members get profile reads without requesting private bank details.
- Blank credit limit means null; explicit zero remains zero. Days/Weeks normalize
  to days. Months conversion remains blocked pending the user's backend decision.
  New opening entries are also blocked pending the explicit as-of-date decision;
  original opening facts on existing parties are read-only, never current balances.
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
- Greetings, SharedLedger, financial transactions/ledger/item reports, running
  balances, balance filters/sorting, import/export, reminders and invoice/payment
  creation remain unavailable. No fake financial rows or successful sends/exports
  are substituted. Category/custom-definition restore endpoints exist, but their
  archived-definition management UI is deferred; category archive never auto-clears
  party assignments.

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

[Transactions and party balances](transactions.md) documents the implemented
financial posting, history, balance and running-statement APIs, including original
opening entries. The web Parties screens still need adapters for these financial APIs. Outstanding
and ageing cover posted invoices. Import, provider lookups and messaging
remain in [the shared backlog](project-backlog.md).

Parties request policy (2026-11-27): the shared live adapter disables window-focus
refetch for list, count, categories, fields, detail and page balances, and uses a
30-second stale window. Staleness does not poll; stale route mounts/reconnects and
explicit invalidation still fetch. Plain profile saves apply their confirmed
response to the detail/editor cache and revalidate the list (normally four calls:
scope check, PATCH, scope check, list GET). They do not refetch bank metadata or
balances. Bank changes still reload the final versioned detail; opening changes
refresh financial reads. Category/custom-field responses update loaded definition
caches directly; a multi-field save uses one scope check and retains per-field
replay commands. Lifecycle writes revalidate list/count without blindly reloading
detail/bank; a changed visible ID set may still need balance reads. Changes from other clients
are not automatically discovered by returning to the tab; reload to request fresh
data. Each page still needs one balance request per party, in batches of five.
Balance query keys use a sorted ID set so reordering the same fresh page reuses
balances. Web reads started together share one live `/account/me` check; mutations
keep their existing coordinated scope check. Definition changes no longer use
timestamps to recreate profile/bank query keys. Embedded invoice Party definitions
load when Create Party opens, and saves invalidate invoice party queries.
See [the web API audit](web-api-performance.md). Identical
`balance` names in DevTools can refer to different party IDs.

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
