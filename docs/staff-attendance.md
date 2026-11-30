# Staff attendance and payroll UI

Web opens `/app/staff-attendance-payroll` from Staff Management → Attendance &
Payroll. `/app/staff-management` redirects there. Manage Users remains in both
Staff Management and Settings; it is a separate business-access workflow.

The shared screen and dialogs live in `packages/ui/src/workspace/staff`.
Portable preview schemas and status/type catalogs live in
`packages/contracts/src/staff-preview.ts`. Web supplies the authenticated
business/account key so switching scope resets all preview state. No desktop
routes or backend endpoints were changed.

The screen participates in the shared workspace surface/density selectors, using
the existing full-width panel, green header, color tokens and outlined captions.
Table scrolling stays inside its region and modal actions stay reachable in
narrow/short viewports.

## First visit and connections

- At the user's request on 2026-11-30, start with one explicitly labelled mock
  employee, Demo Staff (synthetic phone 9000000000, monthly salary ₹8,000, zero
  opening balance). No backend record is created. Removing it shows the first-
  staff onboarding state. A filtered empty result has a separate reset action.
- Add Staff opens the validated salary/opening-balance draft. Saving adds a row
  to this page session. Clicking its name opens details, edit/deactivate actions
  and payment history. Inactive staff remain available through the filter.
- P/A and the more menu mark the selected day. Half Day, Paid Leave, Weekly Off,
  overtime and resetting the manual status are connected. Dates before staff
  enrollment and future dates cannot be marked. Time entry validates same-day
  ordering; resetting both times does not change attendance.
- Settings control preview reminders, default presence, shift duration and weekly
  off. Weekly off precedes default presence; explicit marks take priority. Dates
  before enrollment and future dates receive no generated default.
- Clear Dues opens a payment draft, prefilled with the current positive preview
  balance. Salary/Advance, method, date and remarks are collected. Accepted
  payments appear once in history; the displayed as-of balance is opening balance
  less outgoing payments plus collected payments through the selected date,
  using shared integer-paise helpers.

## Boundaries and provenance

This is explicitly labelled **Session preview**. State is held in React memory
and resets when leaving/reloading this screen or changing business/account. It
does not write server data, persist payroll, grant access, send reminders, create
expenses, transfer money, capture location or calculate salary/overtime accrual.
Last Month Due stays unavailable rather than displaying an invented amount.

The seven user-supplied screenshots on 2026-11-28 establish the visible populated
table, staff form, attendance menu, type filter, settings, payment draft and time
picker. They do not establish wire contracts, first-time defaults, payroll math,
role enforcement or successful writes. The empty onboarding state, session
history, same-day time restriction and Monthly/Daily draft choices are POS UI
decisions; they are not claims of complete reference parity. Original user
screenshots are preserved. Unfinished work is tracked only in
`docs/settings-backlog.md` under STAFF-UI IDs.

Staff row/name activation now opens a full split detail view instead of a modal. The left staff list switches selection; Attendance shows monthly daily records and month navigation. Transactions shows preview payment history, Details shows the staff draft, and Payroll displays salary metadata with the accrual limitation. Header actions reuse payment/edit and deactivation flows. Keyboard Enter/Space on the row also opens detail. Back returns to the list.

Header follow-up (2026-11-30): the Make Payment split menu opens Collect Payment.
Collections are labelled separately in preview history and increase the signed
payable balance (or reduce a receivable). Month download exports a clearly named
attendance CSV containing dates, status, check-in/out and overtime minutes; it
does not claim to be a payslip. Edit locks payout type, cycle and opening amount/
direction while preserving name, phone, type and salary editing. Delete requires
confirmation and hides the staff record from this session's lists while retaining
attendance/payment facts internally. Deactivation remains reversible through the
inactive filter. Neither action changes membership/access. These are POS preview
connections based on the supplied controls, not verified reference wire semantics.

Tab layout follow-up: Details groups Staff Details, Salary Detail and Staff App Access cards. App permissions remain Not connected. Transactions supports Last 365/30 Days, This Month, All Dates and custom ranges plus Salary/Advance/Collection filtering, scoped to the selected staff. Payroll shares month selection with Attendance, shows recorded outgoing payments/collections for that month and expandable attendance counts; earnings, loan and previous month accrual remain unavailable. Current preview balance remains opening less outgoing plus collections, not a payroll total due.
