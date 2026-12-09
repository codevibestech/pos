# Cash & Bank

Implemented 2026-12-09 (DWP-040; BANK-01, CASH-UI-04). Cash & Bank shows the
balance of **Cash in hand** and every bank account, a running statement per
account, and lets the owner record money movements that are not invoices or
payments. It does not connect to a bank, reconcile bank statements or move money.

## Where balances come from

Nothing is stored as a balance. Every read derives it from these facts
(`@pos/domain` `cashBankStatement`, rules in `@pos/api-client`
`cash-bank-rules.ts`, shared by the API and desktop):

| Fact | Account | Effect |
|---|---|---|
| Bank account opening (`POST /bank-accounts` `openingEntry`) | That bank | Signed amount on its as-of date |
| Cash in hand opening (`cash-opening` entry) | Cash | Signed amount; one per business |
| Opening correction (`opening-correction` entry) | Cash or a bank | Signed difference, dated on the opening's date |
| Payments recorded on a Sales Invoice or Payment In | `cash` mode → Cash, others → `bankAccountId` | Received |
| Payments recorded on a Purchase Invoice or Payment Out | same | Paid |
| Cancellation of one of those documents | same | A `cancelled` reversal row on the cancellation date; the original row stays |
| `add` / `reduce` entry | Cash or a bank | Received / paid |
| `transfer` entry | From one account to another | `transfer-out` on the source, `transfer-in` on the destination |

Returns carry no payments, so they do not appear. Rows sort by date; on one day
openings come first, then corrections, then everything else in the order it was
recorded. A past statement never changes: corrections and cancellations are new
rows, never edits.

Entries are **append-only** (`cash_bank_entries`, RLS-enforced, update/delete
forbidden by trigger). To undo an entry, record an opposite one.

## Decisions (2026-12-09)

- **Cancellations:** reversal row on the cancellation date, original kept.
- **Opening fix:** dated correction on the opening's own date; the original
  opening entry is immutable.
- **Cash opening:** one `cash-opening` entry per business, corrected the same way.
- **Offline:** full desktop offline through the sync queue; Web uses the API.

## API

All routes are **owner-only** (reads too: balances show the business's money
position), require a selected-business token and return `Cache-Control: no-store`.
Full field docs and examples are in Swagger (tag "Cash & Bank").

| Method and path | Purpose |
|---|---|
| GET `/cash-bank/summary` | Balance of Cash in hand and every bank (archived flagged), total, and each account's `openingDate` |
| GET `/cash-bank/statement?account=&from=&to=` | Running statement of `cash` or a bank ID: `openingBalancePaise` before `from`, rows with `balancePaise`, totals |
| POST `/cash-bank/entries` | Record one entry (201); replay with the same `mutationId` returns the original |

Entry body: `{ id, mutationId, kind, account, toAccount, amountPaise, date, remarks }`.

- `kind`: `cash-opening`, `opening-correction`, `add`, `reduce`, `transfer`.
- `account`: `"cash"` or a bank account ID. `toAccount` only for `transfer` and
  must differ; `null` otherwise.
- `amountPaise`: integer paise. Positive for add/reduce/transfer; any non-zero
  sign for a correction; any sign for the cash opening.
- `date`: today or earlier (India). A correction must use the account's
  `openingDate` from the summary.

Errors: `400` invalid fields, future date, correction on another date, or an
account from another business in a statement; `409` archived/unknown bank,
second cash opening, correcting an account with no opening, reused ID or
`mutationId`; `403` not the current owner.

## Screens (Web and desktop)

`ConnectedCashBankView` (`@pos/ui`) replaces the session preview on
`/app/cash-bank`. The app supplies a `CashBankWorkspace`: the HTTP client on Web,
`createCashBankWorkspaceClient` over the `cashBankRequest` IPC on desktop.

- Sidebar: total, Cash in hand, active banks, archived banks on request.
- Account panel: bank details, current balance, opening date; **Set Opening
  Balance** (Cash, once), **Correct Opening Balance**, **Share Bank Details**,
  **Download Statement** (CSV, formula-like cells neutralised).
- **Add/Reduce Money** and **Transfer Money** record entries. Each exact
  request keeps one retry identity, so a retry after a lost response is not
  recorded twice.
- **Add New Account** creates a bank (with optional opening) on Web. Desktop
  does not offer it yet (its online bridge only reads banks).
- Non-owners see a notice instead of balances.

## Desktop offline

See [Sync](sync.md#offline-cash--bank-desktop-web-parity-phase-10).
