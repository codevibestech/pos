# Bank accounts and payment QR

The backend now manages tenant-owned bank account metadata and generates a static
UPI QR locally. Invoice Settings can independently select a display account and
a QR account. This does not connect to a bank, verify a UPI address, execute a
payment or reconcile statements. Running balances and statements are in
[Cash & Bank](cash-bank.md).

The myBillBook form was inspected, but live create/edit/selection requests could
not be recorded because browser use became disabled. The backend contract below
is POS's design, not a claim that private myBillBook endpoints were reproduced.

## Routes and access

All routes require a selected-business token and return `Cache-Control: no-store`.
Tenant identity comes only from that verified token.

| Method and path | Access | Purpose |
| --- | --- | --- |
| GET `/bank-accounts` | Any active member | Active accounts; `?includeArchived=true` includes archived accounts |
| GET `/bank-accounts/{id}` | Any active member | Full metadata, including archived state and optional opening entry |
| POST `/bank-accounts` | Owner | Create metadata and optional immutable opening entry |
| PATCH `/bank-accounts/{id}` | Owner | Edit active account metadata |
| POST `/bank-accounts/{id}/archive` | Owner | Recoverably archive an unselected account |
| POST `/bank-accounts/{id}/restore` | Owner | Restore an archived account |
| GET `/bank-accounts/{id}/payment-qr` | Any active member | Static UPI URI and scannable SVG for an active account with UPI |

The list is intended for the business's account selector and is currently
unpaginated. Owner-only writes and read access for all business roles are POS
policy; reference role parity was not tested. These are manually entered records,
not the creation or closure of an actual bank account at a financial institution.

## Shared contract

`@pos/contracts` owns schemas, inferred types, paths, limits, input normalization,
confirmation-field validation and selection eligibility. `@pos/api-client` owns
the typed calls. `@pos/payments` owns the portable UPI URI and QR encoding. It
uses the pinned MIT `qrcode-generator` package and no browser/server API or remote
QR service. Independent decoder tests use `jsqr` as a development dependency.

Create with client-generated UUIDv7 values:

```ts
const { bankAccount } = await client.bankAccounts.create({
  id: accountId,
  mutationId,
  name: "Shop account",
  details: {
    accountNumber: "00001234", // string: retain leading zeroes
    accountHolderName: "Example Shop",
    ifsc: "TEST0000001", // synthetic example, not a verified bank
    bankName: "Test Bank",
    branchName: "Test Branch",
  },
  upiId: null, // or a UPI address that the user supplies
  openingEntry: { id: openingId, amountPaise: 125_000, asOfDate: "2026-11-03" },
});
```

`openingEntry` is optional. Omission means no opening fact was recorded; it does
not fabricate a zero entry or an as-of date. Its amount is a signed safe integer
in paise; negative amounts represent a negative starting amount. Its calendar
date is explicit. No arithmetic is performed in the metadata service.

The opening entry is immutable, with a unique entry per account, and is protected
by the database append-only trigger. This task supplies no opening correction,
reversal, transfer, add/reduce money, running-balance or accounting-journal API.
Do not use an account PATCH to correct an opening. A future financial module
must define append-only correction/posting semantics before adding that workflow.
The existing party ledger is not reused as a pretend bank ledger.

`details` can be null for a named account without bank details. When supplied, it
must be a complete object. `upiId` is independently nullable, allowing a UPI-only
account. UI forms may use `bankDetailsFormSchema` to compare re-entered account
numbers, then omit the confirmation field from the API request.

Account names are trimmed and limited to 40 characters; account numbers are 1–18
digits preserved as strings. Holder/bank/branch names are trimmed, nonempty and
limited to 200 characters. IFSC is uppercased and checked against the eleven
character RBI layout. That format check does not verify a bank or ownership.
UPI syntax accepts a conservative POS set of ASCII letters/digits, dot, underscore
and hyphen before `@`, and letters/digits/dot/hyphen after it, up to 255 characters.
It is not a PSP lookup. Null clears optional data; empty strings are invalid.
UUID inputs normalize case for safe retries. Unknown fields are rejected.

The 40-character account-name and 18-character account-number UI limits were
observed. Other bounds and acceptance rules above are project policy.

PATCH uses `{mutationId, baseVersion, changes}`. Omitted values survive; `details`
replaces the whole object. Archive/restore use `{mutationId, baseVersion}`. Each
successful mutation increments the account version. Stale versions return 409;
fetch current data and reconcile with a fresh mutation ID. For transport failures
retry the identical request with its original ID. Replay is bound to the actor,
operation, account and normalized request and returns its original response.
Create and create replays return HTTP 201; other writes/replays return 200.

## Selecting the account and QR for invoices

```ts
const { invoiceSettings } = await client.invoiceSettings.current();
await client.invoiceSettings.patch({
  mutationId: selectionMutationId,
  baseVersion: invoiceSettings.version,
  changes: { bankAccountId: accountId, paymentQrBankAccountId: qrAccountId },
});
```

Both IDs must belong to the selected business and be active. The display account
must have bank details; the QR account must have a UPI ID. They may be the same
or different accounts. Null explicitly clears either selection. Missing,
cross-business, archived and ineligible selections return a generic 400 without
disclosing foreign account data. Composite foreign keys also enforce tenant
ownership at the database layer.

Account edits and settings edits acquire the same business lock first. Archiving
an account selected for either purpose returns 409. Removing details from the
display account or removing UPI from the QR account also returns 409. Clear the
relevant selection explicitly, then retry the account change at its current
version. Edits to other metadata, including replacing a UPI address, are versioned
and allowed; consumers must refresh the QR when `accountVersion` changes.
Archive/restore preserve original metadata/opening and never hard-delete records.

## QR response and payment boundary

`client.bankAccounts.paymentQr(id)` returns `{paymentQr}` containing account ID,
account version, UPI ID, payee name, `upiUri`, SVG and `verification: "unverified"`.
The payee name is the holder name if bank details exist, otherwise the account
name. The URI encodes `pa`, `pn` and `cu=INR`. It contains no amount, reference or
payment status; the payer's payment application collects the amount.

The QR uses medium error correction, a white background and a four-module quiet
zone. The SVG contains numeric paths, never interpolated user text. Frontends
can display the returned SVG or use the shared generator locally with cached
payment identity. The returned SVG is generated at runtime, not uploaded media;
S3 remains deferred. Rendering it on a finished invoice is still invoice-renderer
work. Physical payment-app scanning/collection has not been tested.

Generating/decoding a QR does not verify the address or prove funds were received.
No payment should be marked paid on the strength of this response. See Google's
[UPI intent documentation](https://developers.google.com/pay/india/api/android/in-app-payments)
for URI fields and provider confirmation requirements, and the
[RBI IFSC description](https://systemhealth.rbi.org.in/Scripts/FAQView.aspx_Id%3D60%281%29.html)
for the format validation source.

## Migration, sync and verification

Apply migration 0006 using normal Docker startup or `pnpm --filter api db:prepare`.
The local command reads root .env when present; an explicitly injected
DATABASE_URL takes precedence. Docker continues to inject its database URL and
does not copy the shared root environment file into images.
It adds `bank_accounts`, `bank_opening_entries` and nullable selection columns on
existing settings. Both new tables have FORCE RLS. The opening table has a
safe-integer amount constraint, unique account entry and append-only trigger.
Existing settings retain their values/version/audit fields; new selectors are null.

Every account mutation, its replay result and sync event commit in one tenant
transaction. `bank-account` events carry full metadata/opening, version and
`archivedAt`; archive/restore publish `op: "update"`. Creation with an opening
also publishes one `bank-opening-entry` create event. Invoice selection edits
publish the existing `invoice-settings` event. Retry emits no duplicate events.
Current balances are neither stored nor synced.

Client SQLite materialization, billing UI integration, snapshots and the mobile
sync loop remain separate adapter work. New-device API bootstrap can use the
list and Invoice Settings GET. Shipped clients need a rebuild to receive shared
changes. This work does not alter teammates' settings screens.

Run `pnpm check:shared`, `pnpm turbo run typecheck test`, and
`pnpm --filter api test:integration`. Database tests use disposable PostgreSQL
with a non-superuser/non-bypass-RLS role. QR tests independently decode the actual
generated SVG raster; they do not claim to verify a payment.

## Reference findings retained for future work

The inspected myBillBook Add Bank Account form showed Account Name, Opening
Balance, As Of Date, Add Bank Details, Account Number/Re-enter Account Number,
Holder Name, IFSC, Bank Name, Branch Name and optional UPI ID. Those were UI
requirements, not captured server validators or accounting rules.

A bounded search of nine earlier recordings found14 overlapping GET
`/api/web/bank_accounts/` records, all200 with `{hide_bank_logo_link,accounts:[]}`.
No nonempty account shape or successful create/edit/delete/opening/QR-selection
request was recorded. The invoice keys display_bank_account and
 display_qr_code_bank_account_id were strings, without proven ID/mode semantics.
These gaps remain VERIFY-04/05 in the backlog. Generated captures, manifests and
REA summaries were removed after consolidation; no banking/payment operation was
submitted in the reference account. Backend behavior above is independently tested.

## Cash & Bank web UI preview (2026-11-30)

Open Cash & Bank from the sidebar (`/app/cash-bank`; the reference-style
`/app/home/cash-bank` alias also opens it). Shared presentation lives in
`@pos/ui`; the web wrapper resets state for a different account/business.
Desktop route wiring remains with its owner. This screen is a session preview,
not an adapter to the bank metadata API above. Reload or leaving the module
resets its synthetic accounts and entries. No existing bank/account data is
copied from the reference app.

| Surface | Current behavior |
| --- | --- |
| Account column | Total balance, Cash in hand, Unlinked Transactions, bank names/numbers and separate selected-account transactions. Starts at zero, with no fabricated bank accounts. |
| Add New Account / Add New Bank | Same shared form as invoice preview: name, optional opening/date, optional bank-details switch; account number/confirmation, holder, IFSC, bank, branch and optional UPI. Leading zeros are retained. Validates before save and guards repeated submissions. |
| Bank details | Holder/name/number/IFSC/UPI/bank and branch; Update opens a view, then Edit. Opening facts are locked in POS after creation. Hidden bank fields clear only when saving with bank details disabled. |
| Delete Account | Confirmation-based preview hiding, with Show deleted accounts and Restore. Underlying facts and total balance are retained. This neither closes an actual bank account nor proves reference deletion behavior. |
| Share Bank Details | Shows details and per-field Copy / Copy All Details. Share Details opens the native share chooser if supported, otherwise copies the details; no recipient is selected automatically. Clipboard/share failure is retryable. |
| Add/Reduce Money | Account selector, Add/Reduce choice, current balance, date, positive amount with at most two decimals, calculated new balance and optional remarks. Preview reductions may produce negative balances. |
| Transfer Money | Different source/destination, current source balance, date, positive exact amount, destination/source results and optional remarks. Requires an added bank account. One session fact creates both account effects; the combined balance is unchanged. No money moves. |
| Transactions | Date/type/number/party/mode/paid/received/running balance and totals. Local entries have no party; do not invent one. Opening is counted once. Detail opens read-only facts; recorded entries are not edited/deleted in place. Running balances include prior entries outside the selected period. |
| Date filters | Today, Yesterday, This Week, Last Week, Last 7 Days, This Month, Previous Month, Last 30 Days, This Quarter, Previous Quarter, Current Fiscal Year, Previous Fiscal Year, Last 365 Days and Custom Date Range. POS weeks start Monday; fiscal years start April. Invalid custom ranges show feedback. These boundaries are POS policy pending reference edge-case verification. |
| Download Statement | CSV of the current account/date-filtered preview rows, exact decimal INR values, balance and remarks. Explicitly labeled preview; it is not the reference download format or a bank-issued statement. |
| Draft protection | Cancel/Close/Escape use Don't Save / Save Changes. Navigation/refresh protection and submission guards are shared with existing preview forms. |

Reference provenance: selected-business Chrome UI at
`https://mybillbook.in/app/home/cash-bank/`, inspected read-only on 2026-11-30.
Observed cash/unlinked/bank account selection, empty and populated transaction
tables, bank opening row detail, Add/Reduce and Transfer dialogs, optional
remarks, account dropdowns, add/view/edit bank forms, optional required bank
fields, share/copy dialog, all 14 date menu labels and Download Statement
triggering a Chrome download. Total Balance did not change the selected view.
The opening row detail exposed no save/delete action in the inspected view.
The reference edit form exposes opening/date fields; POS deliberately locks
those fields to preserve its append-only contract. Custom Date Range selection
was attempted but its calendar was not verified. No account/financial write,
delete or final Share Details submission was performed. No successful-save,
server validation, recipient delivery or file-content parity is claimed. A later
inspection found the user on an Expense create draft, which was left untouched.
Unfinished parity/integration is tracked only as CASH-UI-04/05 in the backlog.

Chrome Download history identified the reference statement as a PDF. Its contents
remain unverified. Cleanup of this task download was blocked because Computer
Use was not approved to use Explorer; the PDF remains in Downloads. No raw
traffic, download URL/signature or reference personal account values were saved
in the repository. Task verification screenshots/diagnostics were deleted after
consolidation; original user-provided material was preserved.

Table-row detail: clicking any cell opens the corresponding entry; the Type
button remains the keyboard action. Opening and Add/Reduce entries use the
reference-shaped Adjust Balance layout with read-only account, Add/Reduce state,
current account balance, recorded date/amount, balance immediately after that
entry and remarks. No Save or in-place correction is introduced. The supplied
reference screenshot is UI evidence, not approval to modify opening facts.
Transfer rows retain their source/destination detail. POS opening rows retain
their Opening label rather than inventing a reference transaction number.
