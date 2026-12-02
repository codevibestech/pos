# Expenses UI preview

Web opens `/app/expenses` from the existing Accounting Solutions navigation.
`/app/expenses/new`, `/view/:id`, `/edit/:id` and `/reports/transactions` or
`/reports/categories` are connected within the same preview module. Reference
base/create URLs under `/app/home/vouchers/expense` redirect to the POS routes.
Shared presentation lives in `packages/ui/src/workspace/expenses`; portable
draft validation/catalogs live in `@pos/contracts` (`expense-preview.ts`).

## Connected flows

- The first visit is empty. Search, date presets/custom range, category filter,
  date/amount sorting and row/name activation work on preview records. Reports
  use those filtered records and shared `sumPaise` totals.
- Create/Edit collect category, prefix/sequence, original invoice number, date,
  payment mode and notes. GST reveals Select Party backed by the existing Parties API and
  tax/charge/discount controls. Expense items are a separate local catalog with
  product/service, price/tax inclusion, unit, HSN/SAC, GST rate and ITC metadata.
  The picker supports search, selection, creation and editing. Item selection
  snapshots values into the draft; later catalog edits do not rewrite a record.
- Save Preview validates the full draft, including retained hidden fields, and
  guards duplicate acceptance. Failed validation keeps the draft open. Cancel
  and unsaved navigation use the existing Don't Save / Save Changes convention.
- Category manager supports local creation/rename/archive. Archiving removes
  new-draft eligibility while retaining existing records. Settings store local
  prefix/sequence and image-display preferences; no image upload/render is done.
- Detail shows saved metadata, line amounts, discount and total. Delete is a
  guarded local soft-hide with confirmation; it never deletes reference data.

## Calculations and boundaries

No Expense API, ledger, stock movement, bank/provider transfer, GST report or
staff-payroll posting is connected. Everything is explicitly a session preview
and resets when the module unmounts/reloads or authenticated business/account
changes. No reference rows, contact details, staff names or expense numbers are
copied into the POS data. Numbering is editable preview text, not issued financial
numbering. Reusing an expense number is not currently a server-validated rule.

Money/quantity parsing and amounts use `@pos/domain`: exact paise, scaled quantity,
`calcInvoiceWithPricing`, no auto rounding, same-state GST and after-tax invoice
discount for this preview. These are explicit POS preview choices, not proof of
the reference application's tax, discount ordering or ITC accounting. The selected party ID/name is a session snapshot, not proof of tax jurisdiction.
ITC and image flags are collected preferences only. Unsupported financial and
platform behavior remains in `docs/project-backlog.md` under EXP-UI IDs.

## Reference scope — 2026-11-30

The user-authorized Chrome reference was
`https://mybillbook.in/app/home/vouchers/expense`. Read-only browsing inspected
the list, date menu, row Edit/Delete menu, an existing edit form, non-GST/GST
create layouts, expense item picker/new-item form, category manager/new/edit
dialogs, payment-mode options, charge/discount fields, quick numbering settings,
detail, keyboard shortcuts and both report empty layouts. Original report defaults
were This Week; list default was Last 365 Days. No Save/Save Item/Add-category,
Delete, Post or other reference mutation was executed. Unsaved create changes
were discarded and the browser was returned to the Expenses list.

Unknown delete controls were deliberately not clicked because they could mutate
immediately. Not every conditional field, populated report export, tax option,
bank-specific branch, role/plan or successful write was verified. No wire capture
or raw screenshots were saved; observations are UI evidence only. No complete
reference parity or financial correctness outside shared POS calculation tests
is claimed.

## Field/dependency recheck — 2026-11-30

The user-provided party-dropdown screenshot is retained in its original location.
Fresh read-only reference inspection confirmed GST-only Select Party, without an
Optional caption, the existing party list, six payment methods, and Payment Made
From after selecting UPI, Card, Netbanking, Bank Transfer or Cheque. The account
selector displayed the existing bank account. No extra cheque fields were
observed in this layout. No party or payment was saved. Quick Settings has an
Expense Prefix & Sequence Number switch that reveals Prefix/Sequence and the
computed number; Show Item Image on Invoice remains a preference. Inspection-only
changes were discarded; the reference returned to Cash & Bank without a save.

| Field/group | Implementation and dependency |
| --- | --- |
| Select Party | Real active Parties API, lazy open, debounced name/phone search, paged Load more, loading/empty/error/Retry and keyboard selection. ID plus name snapshot retained; no editable free-text party is fabricated. Clear party resets both. No Optional label or guessed required-party rule. |
| Expense Category | Session catalog/manager, now including missing Raw Material and Rent Expense. Expense categories have no implemented backend; Parties categories are a different resource and are not reused. |
| Expense Number / Quick Settings | Custom prefix/sequence switch; prefix starts blank and numbering starts at 1 in preview. Existing validated numbering controls are reused. Settings affect new drafts; this is not an issued financial sequence. |
| Original Invoice Number / Date / Note | Existing validated session metadata; original number is source-document text. No original invoice lookup or ledger link is invented. |
| Payment Mode | Select placeholder plus Cash/UPI/Card/Netbanking/Bank Transfer/Cheque. A mode alone does not prove payment occurred. |
| Payment Made From | Existing active bank metadata API, lazy loading, error/Retry/empty handling. Selected account ID/name retained for session detail/edit; changing mode clears the prior account. No bank transfer, ownership verification or reconciliation. Cash & Bank session-preview accounts are not passed off as persisted API accounts. |
| Add Item / tax / charges / discount | Existing expense-only local catalog and exact shared preview calculator; item type/unit/HSN/GST/ITC, editable quantities/prices, charge rows and discount controls retained. Expense catalog APIs and reference tax/ITC/stock behavior remain unverified. |
| Show Item Image | Preference only; no storage, upload or fiscal document rendering. |

Parties and bank reads use the existing typed client, selected-business session
lock and scoped query keys. No API, database schema or financial contract changed.
Successful expense writes, required-party/account rules, tax jurisdiction, ITC
posting, real numbering/settings/categories/items, statement rendering and role/
plan/device parity remain tracked as EXP-UI-02/03/04 in the single backlog.
